<script setup>
import {computed,ref} from 'vue'
import {ElMessage,ElButton,ElDialog,ElForm,ElFormItem,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElImage,ElDatePicker} from 'element-plus'
import {Plus} from '@element-plus/icons-vue'
import 'element-plus/es/components/date-picker/style/css'
import {copy,current,allowed,follow,ownerOptions,projectLabel,responsibilities,issueNumber,eventLabel,occurrenceNo,actionStart,again} from './model'
import {commit} from './store'
import {completion,isComplete} from './trial'
import {snapshot} from './inline.js'
import {ledgerRow} from './ledger.js'
import Pictures from './Pictures.vue'

const props=defineProps(['issue','project','user','editing','columns'])
const emit=defineEmits(['close'])
const access=computed(()=>allowed(props.project,props.user))
const engineers=computed(()=>ownerOptions(props.project))
const event=computed(()=>current(props.issue))
const closed=computed(()=>event.value.status==='已结案')
const form=ref(null),pics=ref()
const compare=computed(()=>[
  ['问题图',props.issue.pictures],
  ['原因图',props.issue.actions.flatMap(a=>a.causeImages||[])],
  ['对策图',props.issue.actions.flatMap(a=>a.images)],
  ['验证图',[...props.issue.actions.flatMap(a=>a.proof),...props.issue.events.flatMap(e=>e.priorProof||[])]]
])
function edit(kind,index=-1){
  const i=props.issue
  const a=i.actions[index]
  form.value={kind,index,owner:i.owner,detail:'',status:closed.value?'改善中':current(i).status,
    resp:i.resp,check:null,pictures:kind==='验证'?copy(a?.proof||[]):[],extra:copy(i.extra),
    action:a?{causeImages:[],...copy(a),finished:completion(a).actual,note:completion(a).note}:{causeImages:[],note:'',kind:'永久',owner:i.owner,cause:'',plan:'',due:'',finished:'',images:[]}}
}
if(props.editing)edit(closed.value?'复查':'跟进')
function submit(){
  const ok=commit(d=>{
    const p=d.projects.find(x=>x.code===props.project.code)
    const i=p.issues.find(x=>x.id===props.issue.id)
    const before=form.value.kind==='复发'?snapshot(ledgerRow(i,p)):null
    follow(p,i,props.user,form.value)
    if(before)current(i).before=before
    if(form.value.kind==='跟进')i.extra=copy(form.value.extra)
  })
  if(ok){form.value=null;ElMessage.success('已保存，台账与看板已同步')}
}
</script>
<template>
<ElDialog :model-value="true" width="min(1100px,96vw)" top="4vh" :close-on-click-modal="false" class="qe-detail" @close="emit('close')">
  <template #header>
    <div class="qflex"><b>{{project.code}} · {{occurrenceNo(issue)}}</b><h2>{{issue.title}}</h2><ElTag>{{issue.voided?'已作废':event.status}}</ElTag></div>
  </template>
  <div class="qflex qdesc">{{projectLabel(project)}} · {{issue.models.join(' / ')}}　{{issue.type}}　{{issue.grade}} 级　{{issue.part}} {{issue.number}}
    <span class="qright">登记人 {{issue.createdBy}}　主负责 {{project.lead}}</span>
  </div>
  <div class="qvoid" v-if="issue.voided">已作废　{{issue.voided.by}}　{{issue.voided.at}}　{{issue.voided.reason}}</div>
  <div class="qcompare" style="grid-template-columns:repeat(4,1fr)" v-if="compare.some(c=>c[1].length)">
    <div v-for="[name,urls] in compare" :key="name">
      <small>{{name}}　{{urls.length}} 张</small>
      <ElImage v-if="urls.length" :src="urls.at(-1)" :preview-src-list="urls" :initial-index="urls.length-1" fit="contain" preview-teleported/>
      <span v-else>暂无图片</span>
    </div>
  </div>
  <div class="qflex qstrip"><h2>原因与改善措施</h2>
    <small>责任类别　{{issue.resp}}</small>
    <ElButton v-if="!issue.voided&&!closed&&(access.qe||access.engineer&&issue.owner===user)" class="qright" type="primary" link :icon="Plus" @click="edit('措施')">添加措施</ElButton>
  </div>
  <ElTable :data="issue.actions" empty-text="暂无措施，可补充原因和对策">
    <ElTableColumn label="类型" prop="kind" width="72"/>
    <ElTableColumn label="原因分析" prop="cause" min-width="130"/>
    <ElTableColumn label="改善措施" prop="plan" min-width="170"/>
    <ElTableColumn label="负责人" prop="owner" width="79"/>
    <ElTableColumn label="预计完成" prop="due" width="113"/>
    <ElTableColumn label="实际完成日期" width="132"><template #default="{row}">{{completion(row).actual||'未完成'}}<small>{{completion(row).note}}</small></template></ElTableColumn>
    <ElTableColumn label="验证结果" width="117"><template #default="{row}">{{row.result||(row.finished?'待验证':'—')}}<small>{{row.verifier||(row.reportedVerifier?'原表 · '+row.reportedVerifier:'')}}</small><small v-if="row.recordedVerifier&&row.recordedVerifier!==row.verifier">填写 · {{row.recordedVerifier}}</small></template></ElTableColumn>
    <ElTableColumn label="操作" width="133"><template #default="{row,$index}">
      <small v-if="$index<actionStart(issue)">上次发生 · 只读</small>
      <template v-if="!issue.voided&&!closed&&$index>=actionStart(issue)">
        <ElButton v-if="access.qe||access.engineer&&row.owner===user" link type="primary" @click="edit('措施',$index)">更新</ElButton>
        <ElButton v-if="access.qe" link type="primary" :disabled="!isComplete(row)" :title="isComplete(row)?'填写验证结果':'请先更新原因、对策、负责人及实际完成日期'" @click="edit('验证',$index)">验证</ElButton>
      </template>
    </template></ElTableColumn>
  </ElTable>
  <div class="qflex qstrip"><h2>跟进记录</h2><small>{{issue.events.length}} 条</small>
    <small v-if="issue.check!=null">计划验证　{{project.phases[issue.check]}}</small>
  </div>
  <div class="qevents">
    <div v-for="(e,n) in [...issue.events].reverse()" :key="n" class="qflex">
      <b>{{eventLabel(issue,issue.events.length-1-n)}}<small>{{project.phases[e.stage]}}</small></b><small>{{e.date}}</small><div>{{e.detail}}
        <small v-if="e.before">原 {{e.before.serial}} · {{e.before.phase}} · {{e.before.title}} · {{e.before.cause}} · {{e.before.plan}} · {{e.before.state}}</small>
        <small v-if="e.imported">{{e.source}}　原表 NO {{e.imported.no||'—'}}　原阶段 {{e.imported.phase||'—'}}　原验证人 {{e.imported.verifier||'—'}}</small>
        <small v-if="e.action">{{e.action.kind}}对策　{{e.action.cause}}　{{e.action.plan}}　{{e.action.owner}}　{{e.action.reportedActual||e.action.finished||'尚未完成'}}</small>
        <ElImage v-for="(u,k) in e.pictures" :key="k" :src="u" :preview-src-list="e.pictures" :initial-index="k" fit="cover" preview-teleported/>
      </div>
      <small>{{e.author||e.verified||issue.createdBy}}</small><span>{{e.kind||'阶段记录'}} · {{e.status}}</span>
    </div>
  </div>
  <template #footer><div class="qflex">
    <ElButton @click="emit('close')">返回</ElButton>
    <small v-if="!access.qe">仅项目主负责或协助 QE 可确认结案</small>
    <div class="qright qflex" v-if="access.qe&&!issue.voided">
      <ElButton v-if="issue.check!=null" @click="edit('取消安排')">取消验证安排</ElButton>
      <template v-if="closed"><ElButton @click="edit('复查')">安排复查</ElButton><ElButton type="danger" plain @click="edit('复发')">复发重开</ElButton></template>
      <template v-else>
        <ElButton @click="edit('跟进')" :icon="Plus">增加跟进</ElButton>
        <ElButton v-if="access.qe" type="primary" @click="edit('结案')">确认结案</ElButton>
      </template>
    </div>
  </div></template>
  <ElDialog class="qe-edit-dialog" :model-value="!!form" width="650px" :title="(form?.kind==='复发'?issueNumber(issue,issue.events.filter(again).length+1):occurrenceNo(issue))+' · '+(form?.kind==='措施'?(form.index>=0?'更新措施':'添加措施'):form?.kind||'')" append-to-body destroy-on-close @close="form=null" :close-on-click-modal="false">
    <div v-if="form" @paste="pics?.add($event.clipboardData.files)" class="qeditor">
      <p>{{project.phases[project.stage]}}　·　{{issue.title}}　 /　 {{user}}</p>
      <ElForm label-position="top" class="qgrid">
        <template v-if="form.kind==='措施'">
          <ElFormItem label="对策类型"><ElSelect v-model="form.action.kind"><ElOption v-if="form.action.kind==='原表'" value="原表"/><ElOption value="临时"/><ElOption value="永久"/></ElSelect></ElFormItem>
          <ElFormItem label="改善负责人"><ElSelect v-model="form.action.owner" :disabled="access.engineer"><ElOption v-for="o in engineers" :key="o" :value="o"/></ElSelect></ElFormItem>
          <ElFormItem label="原因分析"><ElInput type="textarea" :rows="3" v-model="form.action.cause"/></ElFormItem>
          <ElFormItem label="改善措施"><ElInput type="textarea" :rows="3" v-model="form.action.plan"/></ElFormItem>
          <ElFormItem label="预计完成"><ElDatePicker v-model="form.action.due" value-format="YYYY-MM-DD"/></ElFormItem>
          <ElFormItem label="实际完成日期"><ElDatePicker v-model="form.action.finished" placeholder="留空表示未完成" value-format="YYYY-MM-DD"/></ElFormItem>
          <ElFormItem class="qwide" label="完成备注"><ElInput v-model="form.action.note"/></ElFormItem>
          <ElFormItem v-if="access.qe" class="qwide" label="责任类别"><ElSelect v-model="form.resp"><ElOption v-for="v in responsibilities" :key="v" :value="v"/></ElSelect></ElFormItem>
          <small v-if="form.index>=0" class="qwide">修改后需重新验证，历史结果保留在跟进记录中。</small>
        </template>
        <template v-else>
          <template v-if="form.kind==='跟进'">
            <ElFormItem label="问题状态"><ElSelect v-model="form.status"><ElOption v-for="v in ['待分析','改善中','待验证','暂时控制']" :key="v" :value="v"/></ElSelect></ElFormItem>
            <ElFormItem label="责任类别"><ElSelect v-model="form.resp"><ElOption v-for="v in responsibilities" :key="v" :value="v"/></ElSelect></ElFormItem>
            <ElFormItem label="改善负责人"><ElSelect v-model="form.owner"><ElOption v-for="v in engineers" :key="v" :value="v"/></ElSelect></ElFormItem>
            <ElFormItem v-for="c in columns.filter(x=>x[0].startsWith('extra')&&!x[3])" :key="c[0]" :label="c[1]"><ElInput v-model="form.extra[c[0]]"/></ElFormItem>
          </template>
          <ElFormItem v-if="form.kind==='验证'" :label="'验证结果 · '+form.action.plan" class="qwide">
            <ElSelect v-model="form.result"><ElOption v-for="v in ['有效控制','暂时控制','无效']" :key="v" :value="v"/></ElSelect>
          </ElFormItem>
          <ElFormItem class="qwide" :label="({验证:'验证依据、样品及不良数量',取消安排:'取消原因',复查:'复查说明',复发:'复发情况',结案:'有效控制及结案依据',跟进:'跟进内容'})[form.kind]">
            <ElInput type="textarea" :rows="3" v-model="form.detail"/>
          </ElFormItem>
        </template>
        <ElFormItem v-if="access.qe&&!['取消安排','复发','结案'].includes(form.kind)" class="qwide" label="安排验证阶段">
          <ElSelect v-model="form.check" clearable placeholder="选择本阶段或后续阶段"><ElOption v-for="(x,n) in project.phases" :label="x" :key="x" :value="n" :disabled="n<project.stage"/></ElSelect>
        </ElFormItem>
      </ElForm>
      <template v-if="form.kind==='措施'"><small>原因图</small><Pictures v-model="form.action.causeImages"/><small>对策图</small><Pictures ref="pics" v-model="form.action.images"/></template>
      <Pictures v-else ref="pics" v-model="form.pictures"/>
    </div>
    <template #footer><ElButton @click="form=null">取消</ElButton><ElButton type="primary" @click="submit">保存{{form?.kind}}</ElButton></template>
  </ElDialog>
</ElDialog>
</template>
