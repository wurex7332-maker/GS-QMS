<script setup>
import {computed,ref,nextTick,onMounted,inject} from 'vue'
import {loginKey} from '../auth/business'
const auth=inject(loginKey,null)
import {ElMessage,ElButton,ElDialog,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElImage,ElDatePicker,ElAutocomplete,ElDropdown,ElDropdownMenu,ElDropdownItem,ElIcon} from 'element-plus'
import {Plus,Check,ArrowDown} from '@element-plus/icons-vue'
import {copy,today,current,allowed,follow,ownerOptions,projectLabel,responsibilities,eventLabel,occurrenceNo,actionStart,closureBlock} from './model'
import {commit} from './store'
import {pendingImages} from './imageFile'
import {discardChanges} from './discard'
import {canAssign,disableFuture,futureActual,needsReview,completion,isComplete,activeActions,effective,issueState,actionResult} from './trial'
import {snapshot} from './inline.js'
import {ledgerRow} from './ledger.js'
import VerificationPanel from './VerificationPanel.vue'
import ProgressEntry from './ProgressEntry.vue'
import PhotoEditor from './PhotoEditor.vue'
import Pictures from './Pictures.vue'

import {report,locate} from './feedback'
import {measureGap} from './formChecks'
const props=defineProps(['issue','project','user','intent','source'])
const emit=defineEmits(['close','home'])

const access=computed(()=>allowed(props.project,props.user))
const event=computed(()=>current(props.issue))
const closed=computed(()=>event.value.status==='已结案')
const first=computed(()=>actionStart(props.issue))
const actions=computed(()=>activeActions(props.issue))
const canEdit=computed(()=>!props.issue.voided&&!closed.value)
const canFollow=computed(()=>access.value.qe&&(!auth||auth.binding.can('follow',props.project)))
const canAdd=computed(()=>canEdit.value&&(canFollow.value||access.value.engineer&&canAssign(props.issue,props.user)))
const canVerify=computed(()=>canEdit.value&&authorization.value)
const canChange=row=>canEdit.value&&!row.a.disposition&&row.index>=first.value&&(canFollow.value||access.value.engineer&&row.a.owner===props.user)
const draft=ref(null),verify=ref(null),operation=ref(null),error=ref('')
const busy=computed(()=>draft.value!==null||verify.value!==null||operation.value!==null||decision.value!==null)
const table=ref(),showAll=ref(false)
const number=n=>String(n-first.value+1).padStart(2,'0')
const count=computed(()=>actions.value.filter(effective).length)
const reason=computed(()=>closureBlock(props.issue))
const authorization=computed(()=>access.value.qe&&!props.issue.voided&&(!auth||auth.binding.can('close',props.project)))
const state=computed(()=>issueState(props.issue))
const review=ref(null),progress=ref(null),decision=ref(null)
const expanded=computed(()=>verify.value??decision.value?.index)
const outstanding=computed(()=>rows.value.filter(r=>r.index>=first.value&&!r.a.disposition&&!effective(r.a)))
const blocker=computed(()=>outstanding.value[0])
const targets=computed(()=>rows.value.filter(r=>r.index>=first.value&&!r.a.disposition&&r.a.plan?.trim()&&r.index!==decision.value?.index))
let baseline=''
function rememberForm(){baseline=JSON.stringify(draft.value||operation.value||decision.value)}
function editingChanged(){
  const input=draft.value||operation.value||decision.value
  return !!(input&&JSON.stringify(input)!==baseline||review.value?.dirty||pendingImages.value)
}
async function cancelEdit(){
  if(await discardChanges(editingChanged()))reset()
}
function hasInput(){return editingChanged()||!!progress.value?.dirty}
defineExpose({hasInput})
async function requestClose(done){
  if(!await discardChanges(hasInput()))return
  if(typeof done==='function')done()
  else {
    emit('close')
    if(done==='home')emit('home')
  }
}
function choose(row,kind){
  decision.value={kind,index:row.index,replacement:null,detail:''}
  if(targets.value.length===1)decision.value.replacement=targets.value[0].index
  rememberForm()
  reveal('.el-table__expanded-cell')
}
const blockingText=computed(()=>{
  if(pendingImages.value)return '正在处理图片，请稍候'
  if(busy.value)return '请先保存或取消当前操作'
  if(!blocker.value)return reason.value
  const {index,a}=blocker.value
  return '措施 '+number(index)+' '+measureGap({...a,...completion(a)})+(outstanding.value.length>1?'，共 '+outstanding.value.length+' 条待处理':'')
})
function locateBlocker(){
  if(!actions.value.length)return edit()
  if(!blocker.value)return edit(rows.value.find(r=>r.index>=first.value&&!r.a.disposition),'cause')
  const index=blocker.value.index
  locate('[data-measure="'+index+'"]',table.value.$el,false)
}
onMounted(()=>{
  if(!authorization.value)return
  if(props.intent==='立即验证'&&!closed.value){
    const row=outstanding.value.find(r=>isComplete(r.a)&&(!r.a.result||r.a.reviewMissing))||outstanding.value.find(r=>isComplete(r.a))
    if(row)openCheck(row)
  }
  if(props.intent==='执行复查'&&closed.value)begin('复查通过')
})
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
  decision.value=null;draft.value=null;verify.value=null;operation.value=null;error.value=''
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
    {kind:'永久',owner:access.value.engineer?props.user:i.owner||'',cause:shared,plan:'',due:'',finished:'',note:'',images:[],causeImages:[],noteImages:[]}
  draft.value={index:row?row.index:i.actions.length,action,resp:i.resp,check:null,adding:!row,shared:!row&&!!shared}
  rememberForm()
  reveal('.writing')
  if(key&&key!=='plan')nextTick(()=>requestAnimationFrame(()=>table.value?.$el.querySelector('.writing .measure-'+key+' textarea,.writing .measure-'+key+' input')?.focus()))
}
function saveAction(){
  const d=draft.value
  if(futureActual(d.action))return report(error,'实际完成日期不能晚于今天','.writing .measure-finished',table.value.$el)
  if(!d.action.plan.trim())return report(error,'措施 '+number(d.index)+' 请填写改善措施','.writing .measure-plan',table.value.$el)
  submit({kind:'措施',detail:'',action:d.action,index:d.adding?-1:d.index,resp:d.resp,check:d.check})
}
function openCheck(row){
  if(busy.value)return
  if(progress.value?.dirty)return report(error,'请先记录或放弃当前进展，再验证措施','.qe-detail .progress-entry textarea')
  verify.value=row.index
  reveal('.el-table__expanded-cell')
}
function begin(kind){
  operation.value={kind,detail:'',pictures:[],check:null}
  rememberForm()
}
function submit(form){
  if(!form)return
  error.value=''
  if(form.kind==='复查'&&form.check==null)return report(error,'请选择复查阶段','.qe-detail [aria-label="复查阶段"]')
  if(form.kind==='替代措施'&&form.replacement==null)return report(error,'请选择另一条在用措施','.disposition [aria-label="替代措施"]')
  if(form.kind!=='措施'&&!form.detail.trim())return report(error,'请填写'+form.kind+'说明',decision.value?'.disposition input[aria-label="处理原因"]':'.qe-detail .el-dialog__footer textarea')
  const ok=commit(db=>{
    const p=db.projects.find(x=>x.code===props.project.code)
    const i=p.issues.find(x=>x.id===props.issue.id)
    const before=form.kind==='复发'?snapshot(ledgerRow(i,p)):null
    follow(p,i,props.user,form)
    if(before)current(i).before=before
  },msg=>error.value=msg)
  if(ok){
    reset()
    const done={'结案':'已确认结案','复查通过':'复查结果已保存，问题保持已结案','复发':'已重开问题，原结案记录保留','取消安排':'复查安排已取消','替代措施':'已标记替代，原措施保留在履历','取消措施':'措施已取消，处理原因已记录'}
    ElMessage.success(done[form.kind]||'已保存'+form.kind)
  }
}
function closeIssue(){
  if(progress.value?.dirty)return report(error,'请先记录或放弃当前进展','.qe-detail .progress-entry textarea')
  const detail=actions.value.map(a=>number(props.issue.actions.indexOf(a))+' '+a.plan+' · '+a.result+' · '+(a.evidence||'见验证记录')).join('\n')
  submit({kind:'结案',detail})
}
const logRoot=ref()
function revealLog(index){
  nextTick(()=>logRoot.value?.querySelector('[data-disposition="'+index+'"]')?.scrollIntoView({block:'nearest'}))
}
function logImages(e){
  return [...new Set([...(e.pictures||[]),...(e.priorProof||[]),...[e.before,e.action,e.priorAction].flatMap(a=>[...(a?.pictures||[]),...(a?.images||[]),...(a?.noteImages||[]),...(a?.causeImages||[]),...(a?.proof||[]),...(a?.proofImages||[])])])]
}
</script>
<template>
<ElDialog :model-value="true" width="min(1360px,95vw)" top="4vh" :draggable="false"
  :close-on-click-modal="false" :before-close="requestClose" :close-on-press-escape="true" class="qe-detail qe-movable" @close="emit('close')">
  <template #header>
    <div class="qflex" data-qe-grip>
      <h2>{{project.code}} · {{occurrenceNo(issue)}}　{{issue.title}}</h2>
      <ElTag>{{state}}</ElTag>
      <Pictures readonly label="问题" :model-value="issue.pictures"/>
    </div>
    <div class="qflex qdesc" data-qe-grip><span>{{projectLabel(project)}}　{{issue.models.join(' / ')}}　{{issue.type}}　{{issue.grade}} 级　{{issue.part}} {{issue.number}}</span>
      <ElTag size="small">{{project.phases[event.ledgerStage??event.stage]}}</ElTag>
      <span class="qright">登记人 {{issue.createdBy}}　主负责 {{project.lead}}</span>
    </div>
  </template>
  <div class="qvoid" v-if="issue.voided">已作废　{{issue.voided.by}}　{{issue.voided.at}}　{{issue.voided.reason}}</div>
  <div v-if="canVerify" class="decision-summary qflex" :class="{ready:!reason}">
    <div><b>{{!reason?'已满足结案条件':blocker?'还需处理措施 '+number(blocker.index):'尚未满足结案条件'}}</b>
      <div>{{reason||'请核对整项验证结果和依据，确认后问题将结案。'}}<span v-if="blocker&&actions.length>1">　无需继续执行时，使用措施行的「更多」标记替代或取消。</span></div>
    </div>
    <span class="qright">有效控制　<b>{{count}} / {{actions.length}}</b> 条在用措施</span>
  </div>
  <div class="qflex qstrip"><h2>原因与改善措施</h2>
    <small>责任类别　{{issue.resp}}</small>
    <small v-if="canAdd" class="qright">{{pendingImages?'正在处理图片':busy?'请先保存或取消当前操作':'点击已有单元格直接编辑'}}</small>
    <ElButton v-if="canAdd" type="primary" plain :disabled="busy||!!pendingImages" :icon="Plus" @click="edit()">添加措施</ElButton>
  </div>
  <div class="measure-wrap" @input="error=''">
  <ElTable ref="table" :data="rows" empty-text="暂无措施，可添加改善措施" row-key="index" border scrollbar-always-on
    :expand-row-keys="expanded==null?[]:[expanded]" :row-class-name="({row})=>row.writing?'writing':''" max-height="360">
    <ElTableColumn type="expand" width="1" class-name="hidden-toggle" label-class-name="hidden-toggle">
      <template #default="{row}">
        <div v-if="verify===row.index" class="measure-verify">
          <VerificationPanel ref="review" :user="user" :project="project" :issue="issue" :index="row.index" @done="reset" @cancel="cancelEdit"/>
        </div>
        <div v-else-if="decision?.index===row.index" class="measure-verify disposition">
          <div class="qflex">
            <b>处理措施 {{number(row.index)}}</b>
            <ElButton size="small" :type="decision.kind==='替代措施'?'primary':'default'" v-if="targets.length" @click="decision.kind='替代措施'">标记为已被替代</ElButton>
            <ElButton size="small" :type="decision.kind==='取消措施'?'primary':'default'" @click="decision.kind='取消措施'">取消措施</ElButton>
          </div>
          <div class="qflex">
            <ElSelect v-if="decision.kind==='替代措施'" v-model="decision.replacement" aria-label="替代措施" placeholder="请选择替代措施" style="width:236px">
              <ElOption v-for="r in targets" :key="r.index" :value="r.index" :label="number(r.index)+' · '+r.a.plan"/>
            </ElSelect>
            <ElInput v-model="decision.detail" style="flex:1 1 250px;width:auto;min-width:200px" aria-label="处理原因" :placeholder="decision.kind==='替代措施'?'填写替代原因（必填）':'填写取消原因（必填）'"/>
            <ElButton @click="cancelEdit">取消本次操作</ElButton>
            <ElButton type="danger" plain @click="submit(decision)">{{decision.kind==='替代措施'?'确认替代':'确认取消措施'}}</ElButton>
          </div>
          <small v-if="error" role="alert">{{error}}</small>
          <small v-else>原措施和处理原因保留在履历中，不再单独验证。确认后不可直接修改原措施。</small>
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
          <ElDatePicker v-else :disabled-date="k==='finished'?disableFuture:undefined" v-model="row.a[k]" :aria-label="label" size="small" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width:100%"/>
        </div>
        <template v-else>
          <button class="action-cell" :aria-label="number(row.index)+' '+label+' '+(value(row.a,k)||'空白')" :disabled="busy||!canChange(row)" @click="edit(row,k)">{{value(row.a,k)||'—'}}</button>
          <Pictures v-if="photos[k]" readonly :label="label" :model-value="row.a[photos[k]]||[]"/>
        </template>
      </template>
    </ElTableColumn>
    <ElTableColumn label="处理结果" width="113" align="center"><template #default="{row}">
      <span v-if="row.writing">—</span>
      <template v-else>
        <ElTag :type="row.a.disposition?'info':effective(row.a)?'success':row.a.result==='无效'?'danger':row.a.result?'warning':'info'" size="small">{{actionResult(row.a)}}</ElTag>
        <small>{{row.a.recordedVerifier||row.a.verifier||row.a.reportedVerifier}}</small>
        <Pictures readonly label="验证依据" :model-value="row.a.proof||[]"/>
      </template>
    </template></ElTableColumn>
    <ElTableColumn label="操作" width="178" fixed="right"><template #default="{row}">
      <ElButton v-if="row.writing" size="small" class="qe-row-action" @click="cancelEdit">取消</ElButton>
      <small v-else-if="row.index<first">只读</small>
      <ElButton v-else-if="row.a.disposition" size="small" class="qe-row-action" @click="showAll=true;revealLog(row.index)">查看原因</ElButton>
      <small v-else-if="row.index===expanded">已展开</small>
      <div v-else-if="canVerify" class="qe-actions">
        <ElButton :data-measure="row.index" v-if="isComplete(row.a)" :type="row.a.result?'default':'primary'" size="small" :disabled="busy" @click="openCheck(row)">{{row.a.result?'查看验证':'验证'}}</ElButton>
        <ElButton v-else :data-measure="row.index" type="warning" plain size="small" :disabled="busy" @click="edit(row,!row.a.plan?.trim()?'plan':!row.a.owner?.trim()?'owner':'finished')">{{!row.a.plan?'补措施':!row.a.owner?'补负责人':'补完成日期'}}</ElButton>
        <ElDropdown trigger="click" :disabled="busy" @command="choose(row,$event)">
          <ElButton size="small" :disabled="busy" :aria-label="'措施 '+number(row.index)+' 更多'">更多<ElIcon><ArrowDown/></ElIcon></ElButton>
          <template #dropdown><ElDropdownMenu>
            <ElDropdownItem command="替代措施" v-if="rows.some(r=>r.index>=first&&r.index!==row.index&&!r.a.disposition&&r.a.plan?.trim())">标记为已被替代</ElDropdownItem>
            <ElDropdownItem command="取消措施">取消措施</ElDropdownItem>
          </ElDropdownMenu></template>
        </ElDropdown>
      </div>
      <small v-else>{{canChange(row)?'可编辑':'只读'}}</small>
    </template></ElTableColumn>
  </ElTable>
  </div>
  <div v-if="draft" class="qflex action-save">
    <b>{{draft.adding?'新增':'编辑'}}措施 {{number(draft.index)}}</b>
    <small v-if="error" role="alert">{{error}}</small>
    <small v-else-if="pendingImages">正在处理图片，请稍候</small>
    <small v-else-if="issue.actions[draft.index]?.result&&needsReview(issue.actions[draft.index],draft.action)" class="blocked">原因、措施或实际完成日期已变更，保存后须重新验证</small>
    <small v-else-if="!draft.action.owner">负责人可后补，验证前须指定</small>
    <small v-else>{{draft.shared?'已带出本次已有原因，可清空或另填':draft.adding?'原因选填，结案前至少保留一条明确原因':'仅补充备注、图片或调整预计日期可保留原验证'}}</small>
    <template v-if="access.qe">
      <ElSelect v-model="draft.resp" aria-label="责任类别" size="small" style="width:128px"><ElOption v-for="v in responsibilities" :key="v" :value="v"/></ElSelect>
      <ElSelect v-if="!auth||canVerify" v-model="draft.check" clearable aria-label="安排验证阶段" placeholder="安排验证阶段" size="small" style="width:146px">
        <ElOption v-for="(name,n) in project.phases" :key="name" :value="n" :label="name" :disabled="n<project.stage"/>
      </ElSelect>
    </template>
    <ElButton class="qright" type="primary" :icon="Check" :disabled="!!pendingImages" @click="saveAction">保存措施</ElButton>
  </div>
  <div v-if="canVerify&&!reason&&!busy" class="conclusion">
    <b>整项结案核对</b>　✓ 已记录明确原因　　✓ 无待处理措施　　✓ 已有有效验证依据
    <div v-for="a in actions" :key="issue.actions.indexOf(a)">措施 {{number(issue.actions.indexOf(a))}} · {{a.plan}}　{{a.evidence}}</div>
  </div>
  <div class="qflex trail-heading"><h2>操作履历</h2><small>记录进展不增加措施或发生次数</small>
    <small v-if="issue.resumeOn&&issue.resumeOn>today()">延期至 {{issue.resumeOn}} · {{issue.deferred}}</small>
    <small v-else-if="issue.check!=null">计划验证　{{project.phases[issue.check]}}</small>
    <ElButton class="qright" size="small" @click="showAll=!showAll">{{showAll?'收起记录':'全部记录（'+issue.events.length+'）'}}</ElButton>
  </div>
  <ProgressEntry ref="progress" v-if="canFollow&&canEdit" :issue="issue" :project="project" :user="user" :disabled="busy" :schedule="canVerify"/>
  <div ref="logRoot" class="qevents">
    <div v-for="(e,n) in [...issue.events].reverse().slice(0,showAll?issue.events.length:3)" :key="n" class="qflex">
      <b>{{eventLabel(issue,issue.events.length-1-n)}}<small>{{project.phases[e.stage]}}</small></b>
      <small>{{e.date}} {{e.time||''}}</small>
      <div class="event-detail" :data-disposition="['取消措施','替代措施'].includes(e.kind)?e.actionIndex:null">{{e.detail}}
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
      <ElButton v-if="source!=='工作台'" size="small" @click="requestClose('home')">‹ 返回工作台</ElButton>
      <ElButton size="small" @click="requestClose()">‹ 返回{{source}}</ElButton>
      <b>{{operation.kind}}</b>
      <ElButton v-if="operation.kind==='复查通过'" link type="danger" @click="operation.kind='复发'">复查发现再次发生</ElButton>
      <ElSelect v-if="operation.kind==='复查'" v-model="operation.check" aria-label="复查阶段" placeholder="选择复查阶段" style="width:158px">
        <ElOption v-for="(name,n) in project.phases" :key="name" :value="n" :label="name" :disabled="n<project.stage"/>
      </ElSelect>
      <PhotoEditor v-model="operation.detail" v-model:images="operation.pictures" :label="operation.kind+'说明'" compact/>
      <ElButton @click="cancelEdit">取消</ElButton>
      <ElButton :type="operation.kind==='复查通过'?'success':operation.kind==='复查'?'primary':'danger'" :plain="['取消安排','复发'].includes(operation.kind)" :disabled="!!pendingImages" @click="submit(operation)">{{operation.kind==='复发'?'确认复发重开':operation.kind==='取消安排'?'确认取消复查':'保存'+operation.kind}}</ElButton>
      <small v-if="error" role="alert">{{error}}</small>
    </div>
    <div v-else class="qflex">
      <ElButton v-if="source!=='工作台'" size="small" @click="requestClose('home')">‹ 返回工作台</ElButton>
      <ElButton size="small" @click="requestClose()">‹ 返回{{source}}</ElButton>
      <small v-if="error&&!busy" role="alert">{{error}}</small>
      <small v-if="!access.qe">仅项目主负责或协助 QE 可确认结案</small>
      <div class="qright qflex" v-if="authorization">
        <ElButton v-if="issue.check!=null&&closed" type="danger" plain :disabled="busy" @click="begin('取消安排')">取消复查安排</ElButton>
        <template v-if="closed"><ElButton v-if="issue.check!=null&&issue.check<=project.stage" type="primary" @click="begin('复查通过')">复查通过</ElButton><ElButton @click="begin('复查')">{{issue.check!=null?'调整复查':'安排复查'}}</ElButton><ElButton type="danger" plain @click="begin('复发')">复发重开</ElButton></template>
        <template v-else-if="verify===null">
          <small :class="{blocked:!!blockingText}" role="status">{{blockingText||'在用措施均已有效控制，可确认结案'}}</small>
          <ElButton v-if="reason&&!busy&&actions.length" type="warning" plain size="small" @click="locateBlocker">{{blocker?'定位措施 '+number(blocker.index):'补充原因'}}</ElButton>
          <ElButton type="success" :disabled="!!blockingText" @click="closeIssue">确认结案</ElButton>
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
.blocked{color:#92520b}
.measure-wrap :deep([data-measure]:focus){outline:2px solid #e6a23c;outline-offset:2px}
em,small[role=alert]{color:#bd362f}
.trail-heading{margin-top:15px;padding:8px 0 2px;border-top:1px solid #dce7f2}
.event-detail{white-space:pre-line}
.qevents{max-height:195px;overflow:auto}
.qevents>.qflex{font-size:13px;padding:7px 0}
.decision-summary,.conclusion{padding:11px 15px;border-radius:6px;background:#fff6e8;color:#955715;border:1px solid #ffe4bc;line-height:1.65}
.decision-summary.ready,.conclusion{background:#edfaf5;color:#067862;border-color:#bce8d9}
.conclusion{margin-top:10px}
.disposition{padding:12px 18px;background:#f1f7ff;border-left:3px solid #3895ff}
.disposition .qflex{margin-bottom:9px;flex-wrap:wrap}
.event-detail[data-disposition]{color:#1765ae}
</style>
