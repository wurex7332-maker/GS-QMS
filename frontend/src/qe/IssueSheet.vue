<script setup>
import {computed,ref,nextTick} from 'vue'
import {ElMessage,ElButton,ElDialog,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElImage,ElDatePicker,ElAutocomplete} from 'element-plus'
import {Plus,Check,ArrowDown} from '@element-plus/icons-vue'
import {copy,current,allowed,follow,ownerOptions,projectLabel,responsibilities,eventLabel,occurrenceNo,actionStart,closureBlock} from './model'
import {commit} from './store'
import {pendingImages} from './imageFile'
import {completion,isComplete} from './trial'
import {snapshot} from './inline.js'
import {ledgerRow} from './ledger.js'
import VerificationPanel from './VerificationPanel.vue'
import ProgressEntry from './ProgressEntry.vue'
import PhotoEditor from './PhotoEditor.vue'
import Pictures from './Pictures.vue'

const props=defineProps(['issue','project','user'])
const emit=defineEmits(['close'])
const access=computed(()=>allowed(props.project,props.user))
const event=computed(()=>current(props.issue))
const closed=computed(()=>event.value.status==='已结案')
const first=computed(()=>actionStart(props.issue))
const actions=computed(()=>props.issue.actions.slice(first.value))
const canEdit=computed(()=>!props.issue.voided&&!closed.value)
const canAdd=computed(()=>canEdit.value&&(access.value.qe||access.value.engineer&&props.issue.owner===props.user))
const canVerify=computed(()=>canEdit.value&&access.value.qe)
const canChange=row=>canEdit.value&&row.index>=first.value&&(access.value.qe||access.value.engineer&&row.a.owner===props.user)
const draft=ref(null),verify=ref(null),operation=ref(null),error=ref('')
const busy=computed(()=>draft.value!==null||verify.value!==null||operation.value!==null)
const table=ref(),showAll=ref(false)
const number=n=>String(n-first.value+1).padStart(2,'0')
const count=computed(()=>actions.value.filter(a=>a.result&&a.verifier&&isComplete(a)).length)
const reason=computed(()=>closureBlock(props.issue))
const columns=[['kind','对策类型',95],['cause','原因分析',160],['plan','改善措施',188],['owner','负责人',104],['due','预计完成',133],['finished','实际完成日期',140],['note','完成备注',136]]
const photos={cause:'causeImages',plan:'images',note:'noteImages'}
const rows=computed(()=>{
  const list=props.issue.actions.map((a,index)=>({a,index}))
  if(draft.value)list[draft.value.index]={a:draft.value.action,index:draft.value.index,writing:true}
  return list
})
function value(a,key){
  if(key==='finished')return completion(a).actual
  if(key==='note')return completion(a).note
  return a[key]
}
function owners(text,done){
  const names=ownerOptions(props.project)
  done(names.filter(v=>names.includes(text)||v.includes(text)).map(value=>({value})))
}
function reset(){
  draft.value=null;verify.value=null;operation.value=null;error.value=''
}
function reveal(selector){
  nextTick(()=>requestAnimationFrame(()=>{
    const row=table.value?.$el.querySelector(selector)
    row?.scrollIntoView({block:'nearest',inline:'nearest'})
    row?.querySelector('.measure-plan textarea')?.focus()
  }))
}
function edit(row,key){
  if(busy.value||(row?!canChange(row):!canAdd.value))return
  const i=props.issue,a=row?.a
  const shared=actions.value.findLast(x=>x.cause?.trim())?.cause||''
  const action=a?{images:[],causeImages:[],noteImages:[],...copy(a),finished:completion(a).actual,note:completion(a).note}:
    {kind:'永久',owner:i.owner||'',cause:shared,plan:'',due:'',finished:'',note:'',images:[],causeImages:[],noteImages:[]}
  draft.value={index:row?row.index:i.actions.length,action,resp:i.resp,check:null,adding:!row,shared:!row&&!!shared}
  reveal('.writing')
  if(key&&key!=='plan')nextTick(()=>requestAnimationFrame(()=>table.value?.$el.querySelector('.writing .measure-'+key+' textarea,.writing .measure-'+key+' input')?.focus()))
}
function saveAction(){
  const d=draft.value
  if(!d.action.plan.trim())return error.value='请填写改善措施'
  submit({kind:'措施',detail:'',action:d.action,index:d.adding?-1:d.index,resp:d.resp,check:d.check})
}
function openCheck(row){
  if(busy.value)return
  verify.value=row.index
  reveal('.el-table__expanded-cell')
}
function begin(kind){
  operation.value={kind,detail:'',pictures:[],check:null}
}
function submit(form){
  if(!form)return
  error.value=''
  if(form.kind==='复查'&&form.check==null)return error.value='请选择复查阶段'
  if(form.kind!=='措施'&&!form.detail.trim())return error.value='请填写'+form.kind+'说明'
  const ok=commit(db=>{
    const p=db.projects.find(x=>x.code===props.project.code)
    const i=p.issues.find(x=>x.id===props.issue.id)
    const before=form.kind==='复发'?snapshot(ledgerRow(i,p)):null
    follow(p,i,props.user,form)
    if(before)current(i).before=before
  },msg=>error.value=msg)
  if(ok){reset();ElMessage.success(form.kind==='结案'?'已确认结案':'已保存'+form.kind)}
}
function closeIssue(){
  const detail=actions.value.map((a,n)=>number(first.value+n)+' '+a.plan+' · '+a.result+' · '+(a.evidence||'见验证记录')).join('\n')
  submit({kind:'结案',detail})
}
function logImages(e){
  return [...new Set([...(e.pictures||[]),...(e.priorProof||[]),...[e.before,e.action,e.priorAction].flatMap(a=>[...(a?.pictures||[]),...(a?.images||[]),...(a?.noteImages||[]),...(a?.causeImages||[]),...(a?.proof||[]),...(a?.proofImages||[])])])]
}
</script>
<template>
<ElDialog :model-value="true" width="min(1360px,95vw)" top="4vh" :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" class="qe-detail" @close="emit('close')">
  <template #header>
    <div class="qflex">
      <h2>{{project.code}} · {{occurrenceNo(issue)}}　{{issue.title}}</h2>
      <ElTag>{{issue.voided?'已作废':event.status}}</ElTag>
      <Pictures readonly label="问题" :model-value="issue.pictures"/>
    </div>
    <div class="qflex qdesc">{{projectLabel(project)}}　{{issue.models.join(' / ')}}　{{issue.type}}　{{issue.grade}} 级　{{issue.part}} {{issue.number}}
      <ElTag size="small">{{project.phases[event.ledgerStage??event.stage]}}</ElTag>
      <span class="qright">登记人 {{issue.createdBy}}　主负责 {{project.lead}}</span>
    </div>
  </template>
  <div class="qvoid" v-if="issue.voided">已作废　{{issue.voided.by}}　{{issue.voided.at}}　{{issue.voided.reason}}</div>
  <div class="qflex qstrip"><h2>原因与改善措施</h2>
    <small>责任类别　{{issue.resp}}</small>
    <small v-if="canAdd" class="qright">点击已有单元格直接编辑</small>
    <ElButton v-if="canAdd" type="primary" plain :disabled="busy||!!pendingImages" :icon="Plus" @click="edit()">添加措施</ElButton>
  </div>
  <div class="measure-wrap">
  <ElTable ref="table" :data="rows" empty-text="暂无措施，可添加改善措施" row-key="index" border scrollbar-always-on
    :expand-row-keys="verify===null?[]:[verify]" :row-class-name="({row})=>row.writing?'writing':''" max-height="360">
    <ElTableColumn type="expand" width="1" class-name="hidden-toggle" label-class-name="hidden-toggle">
      <template #default="{row}">
        <div v-if="verify===row.index" class="measure-verify">
          <VerificationPanel :user="user" :project="project" :issue="issue" :index="row.index" @done="reset" @cancel="reset"/>
        </div>
      </template>
    </ElTableColumn>
    <ElTableColumn label="序号" width="56" align="center"><template #default="{row}">{{row.index<first?'历史':number(row.index)}}</template></ElTableColumn>
    <ElTableColumn v-for="[k,label,w] in columns" :key="k" :min-width="w">
      <template #header>{{label}} <small v-if="k==='cause'" class="optional">选填</small><em v-if="k==='plan'">*</em></template>
      <template #default="{row}">
        <div v-if="row.writing" :class="'measure-'+k">
          <PhotoEditor v-if="photos[k]" v-model="row.a[k]" v-model:images="row.a[photos[k]]" :label="label" :clearable="k==='cause'"/>
          <ElSelect v-else-if="k==='kind'" v-model="row.a.kind" size="small" :aria-label="label">
            <ElOption v-for="v in ['临时','永久']" :key="v" :value="v"/>
            <ElOption v-if="row.a.kind==='原表'" value="原表"/>
          </ElSelect>
          <ElAutocomplete v-else-if="k==='owner'" v-model="row.a.owner" size="small" :aria-label="label" :disabled="access.engineer" :fetch-suggestions="owners" :debounce="0" :suffix-icon="ArrowDown"/>
          <ElDatePicker v-else v-model="row.a[k]" :aria-label="label" size="small" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width:100%"/>
        </div>
        <template v-else>
          <button class="action-cell" :aria-label="number(row.index)+' '+label+' '+(value(row.a,k)||'空白')" :disabled="busy||!canChange(row)" @click="edit(row,k)">{{value(row.a,k)||'—'}}</button>
          <Pictures v-if="photos[k]" readonly :label="label" :model-value="row.a[photos[k]]||[]"/>
        </template>
      </template>
    </ElTableColumn>
    <ElTableColumn label="验证结果" width="105" align="center"><template #default="{row}">
      <span v-if="row.writing">—</span>
      <template v-else>
        <ElTag :type="row.a.result==='有效控制'?'success':row.a.result==='无效'?'danger':row.a.result?'warning':'info'" size="small">{{row.a.result==='无效'?'改善无效':row.a.result||(isComplete(row.a)?'待验证':'待完成')}}</ElTag>
        <small>{{row.a.recordedVerifier||row.a.verifier||row.a.reportedVerifier}}</small>
        <Pictures readonly label="验证依据" :model-value="row.a.proof||[]"/>
      </template>
    </template></ElTableColumn>
    <ElTableColumn label="操作" width="98" fixed="right" align="center"><template #default="{row}">
      <ElButton v-if="row.writing" link type="primary" @click="reset">取消</ElButton>
      <small v-else-if="row.index<first">只读</small>
      <small v-else-if="row.index===verify">验证中</small>
      <ElButton v-else-if="canVerify&&isComplete(row.a)" type="primary" size="small" :link="!!row.a.result" plain :disabled="busy" @click="openCheck(row)">{{row.a.result?'查看验证':'验证'}}</ElButton>
      <small v-else-if="canVerify">{{!row.a.plan?'待补措施':!row.a.owner?'待补负责人':'待填完成日期'}}</small>
      <small v-else>{{canChange(row)?'可编辑':'只读'}}</small>
    </template></ElTableColumn>
  </ElTable>
  </div>
  <div v-if="draft" class="qflex action-save">
    <b>{{draft.adding?'新增':'编辑'}}措施 {{number(draft.index)}}</b>
    <small v-if="error" role="alert">{{error}}</small>
    <small v-else-if="!draft.action.owner">负责人可后补，验证前须指定</small>
    <small v-else>{{draft.shared?'已带出本次已有原因，可清空或另填':draft.adding?'原因选填，结案前至少保留一条明确原因':'修改措施后需要重新验证'}}</small>
    <template v-if="access.qe">
      <ElSelect v-model="draft.resp" aria-label="责任类别" size="small" style="width:128px"><ElOption v-for="v in responsibilities" :key="v" :value="v"/></ElSelect>
      <ElSelect v-model="draft.check" clearable aria-label="安排验证阶段" placeholder="安排验证阶段" size="small" style="width:146px">
        <ElOption v-for="(name,n) in project.phases" :key="name" :value="n" :label="name" :disabled="n<project.stage"/>
      </ElSelect>
    </template>
    <ElButton class="qright" type="primary" :icon="Check" :disabled="!!pendingImages" @click="saveAction">保存措施</ElButton>
  </div>
  <div class="qflex trail-heading"><h2>操作履历</h2><small>记录进展不增加措施或发生次数</small>
    <small v-if="issue.check!=null">计划验证　{{project.phases[issue.check]}}</small>
    <ElButton class="qright" link type="primary" @click="showAll=!showAll">{{showAll?'收起记录':'全部记录（'+issue.events.length+'）'}}</ElButton>
  </div>
  <ProgressEntry v-if="canVerify" :issue="issue" :project="project" :user="user" :disabled="busy" schedule/>
  <div class="qevents">
    <div v-for="(e,n) in [...issue.events].reverse().slice(0,showAll?issue.events.length:3)" :key="n" class="qflex">
      <b>{{eventLabel(issue,issue.events.length-1-n)}}<small>{{project.phases[e.stage]}}</small></b>
      <small>{{e.date}} {{e.time||''}}</small>
      <div class="event-detail">{{e.detail}}
        <small v-if="e.before">原 {{e.before.serial}} · {{e.before.phase}} · {{e.before.title}} · {{e.before.cause}} · {{e.before.plan}} · {{e.before.state}}</small>
        <small v-if="e.imported">{{e.source}}　原表 NO {{e.imported.no||'—'}}　原阶段 {{e.imported.phase||'—'}}　原验证人 {{e.imported.verifier||'—'}}</small>
        <small v-if="e.action">{{e.action.kind}}对策　{{e.action.owner}}　{{completion(e.action).actual||'尚未完成'}}　{{completion(e.action).note}}</small>
        <ElImage v-for="(u,k) in logImages(e)" :key="k" :src="u" :preview-src-list="logImages(e)" :initial-index="k" fit="cover" preview-teleported/>
      </div>
      <small>{{e.author||e.verified||issue.createdBy}}</small><span>{{e.kind||'阶段记录'}} · {{e.status}}</span>
    </div>
  </div>
  <template #footer>
    <div v-if="operation" class="qflex action-save">
      <b>{{operation.kind}}</b>
      <ElSelect v-if="operation.kind==='复查'" v-model="operation.check" aria-label="复查阶段" placeholder="选择复查阶段" style="width:158px">
        <ElOption v-for="(name,n) in project.phases" :key="name" :value="n" :label="name" :disabled="n<project.stage"/>
      </ElSelect>
      <PhotoEditor v-model="operation.detail" v-model:images="operation.pictures" :label="operation.kind+'说明'" compact/>
      <ElButton @click="reset">取消</ElButton>
      <ElButton type="primary" :disabled="!!pendingImages" @click="submit(operation)">保存{{operation.kind}}</ElButton>
      <small v-if="error" role="alert">{{error}}</small>
    </div>
    <div v-else class="qflex">
      <ElButton :disabled="busy" @click="emit('close')">返回</ElButton>
      <small v-if="!access.qe">仅项目主负责或协助 QE 可确认结案</small>
      <div class="qright qflex" v-if="access.qe&&!issue.voided">
        <ElButton v-if="issue.check!=null" link :disabled="busy" @click="begin('取消安排')">取消验证安排</ElButton>
        <template v-if="closed"><ElButton @click="begin('复查')">安排复查</ElButton><ElButton type="danger" plain @click="begin('复发')">复发重开</ElButton></template>
        <template v-else-if="verify===null">
          <small>已验证 {{count}} / {{actions.length}} 条　{{error||reason||(actions.length>1?'请综合核对全部措施，确认后整项结案':'验证有效，确认后整项结案')}}</small>
          <ElButton type="primary" :disabled="busy||!!reason||!!pendingImages" @click="closeIssue">确认结案</ElButton>
        </template>
      </div>
    </div>
  </template>
</ElDialog>
</template>
<style scoped>
.measure-wrap :deep(.optional){display:inline;font-weight:400;font-size:12px}
.qdesc{margin:8px 0 0}
.measure-wrap{container-type:inline-size}
.measure-wrap :deep(.hidden-toggle){visibility:hidden}
.measure-wrap :deep(.el-table__expanded-cell){padding:0!important}
.measure-wrap :deep(.writing td){background:#edf6ff!important}
.measure-wrap :deep(.cell){padding-inline:7px!important}
.measure-verify{position:sticky;left:0;width:calc(100cqw - 12px)}
.action-cell{border:0;background:none;text-align:left;font:inherit;line-height:1.45;color:inherit;white-space:pre-wrap;overflow-wrap:anywhere;padding:4px 2px;width:100%;min-height:30px}
.action-cell:enabled{cursor:text}
.action-cell:enabled:hover{background:#edf6ff;box-shadow:inset 0 -1px #3594f4}
.action-save{flex-wrap:wrap;gap:10px;background:#f4f9ff;padding:9px 12px;border:1px solid #dae8f5}
.action-save b{color:#1565b2}
em,small[role=alert]{color:#bd362f}
.trail-heading{margin-top:15px;padding:8px 0 2px;border-top:1px solid #dce7f2}
.event-detail{white-space:pre-line}
.qevents{max-height:195px;overflow:auto}
.qevents>.qflex{font-size:13px;padding:7px 0}
</style>
