<script setup>
import {ref,computed,inject,watch} from 'vue'
import {ElButton,ElInput,ElTag,ElRadioGroup,ElRadioButton,ElMessage} from 'element-plus'
import {mayDiscard} from './iqcDialog'
import {reportSummary} from './iqc'
import {accounts,actorKey,signers,advice,selfResults,progress,allowed} from './disposition'
const props=defineProps({record:Object,historical:Boolean,canLabel:Boolean,readOnly:Boolean,labelHost:Object})
const normal=computed(()=>props.record.decision==='合格')
const emit=defineEmits(['act'])
const actor=inject(actorKey)
const state=computed(()=>progress(props.record))
const options=computed(()=>props.readOnly?[]:allowed(props.record,actor.value).filter(a=>a!=='label'||props.canLabel))
const names={
  self:'IQC 自主处置', request:'提交工程和 QE', sign:'提交本人建议', apply:'采购特别申请',
  approve:'批准并明确处置',reject:'不批准，维持原处置',early:'提前结案',label:'确认已贴标'
}
const totals=computed(()=>reportSummary(props.record))
const review=computed(()=>state.value.history.findLast(e=>e.review))
const who=e=>e?[e.person,e.time].filter(Boolean).join(' · '):''
const pendingSign=id=>state.value.waiting.includes(id)
const conclusion=computed(()=>{
 if(state.value.terminated&&!state.value.result)return '本轮已失效'
 if(state.value.result)return (props.historical?'当时处置 · ':'有效处置 · ')+state.value.result
 if(normal.value)return '检验合格'
 return state.value.waiting.length?'最终处置未生效':'待 IQC 处置'
})
const entries={self:'IQC 自主处置',request:'IQC 提交异常',sign:'签署建议',apply:'采购特别申请',approve:'经理批准',reject:'经理不批准',early:'经理提前结案',terminate:'采购申请已终止',label:'贴标记录'}
const mode=ref(''),result=ref(''),note=ref('')
watch([actor,()=>props.record,()=>props.canLabel,()=>props.readOnly],()=>{
  mode.value=options.value.length===1&&options.value[0]!=='early'?options.value[0]:''
  result.value='';note.value=''
},{immediate:true})
const hasInput=computed(()=>!!(result.value||note.value))
defineExpose({hasInput})
async function select(id){
  if(mode.value===id||!await mayDiscard(hasInput.value,'本次处置意见'))return
  mode.value=id
  result.value='';note.value=''
}
const choices=computed(()=>mode.value==='self'?selfResults:['sign','early','approve'].includes(mode.value)?advice:[])
const reasonLabel=computed(()=>({self:'判定说明（选填）',request:'异常原因（选填）',apply:'特别申请原因',early:'提前结案原因',sign:'签核意见（选填）',label:'贴标备注（选填）'}[mode.value]||'复核意见（选填）'))
const opinion=id=>state.value.opinions.find(e=>e.actor===id)
function submit(){
  if(choices.value.length&&!result.value)return ElMessage.warning('请选择结果')
  emit('act',{type:mode.value,result:result.value,note:note.value})
}
</script>
<template>
<section class="case-panel">
 <div class="case-head">
   <h2>{{record.type}} · {{historical?'当时判定与处置':'本轮判定与处置'}}</h2>
   <ElTag v-if="state.request" v-for="id in signers" :key="id" size="small" :type="opinion(id)?'success':pendingSign(id)?'warning':'info'">{{id==='qe'?'QE':'工程'}}{{opinion(id)?'已签':pendingSign(id)?'待签':'未签'}}</ElTag>
   <ElTag v-if="state.application" type="warning" size="small">采购复核中</ElTag>
   <b v-if="state.label&&(state.marked||canLabel)" class="success">{{historical?'当时':''}}{{state.marked?'已贴标 · ':state.result==='特采'?'可贴':'待贴标 · '}}{{state.label}}</b>
   <ElTag class="result" :type="state.result||normal?'success':'info'">{{conclusion}}</ElTag>
 </div>
 <div class="bands">
   <div><span>系统判别</span><b :class="{danger:totals.visualFailed||totals.over||totals.defects}">{{totals.text}}</b>
    <small v-if="totals.count">{{totals.count-totals.missing}} / {{totals.count}} 个读数</small>
    <small v-if="record.visual">外观{{record.visual.decision}}</small></div>
   <div :class="{current:options.includes('self')}">
    <span>IQC 人工判定</span><b :class="{danger:record.decision==='不合格'}">{{record.decision}}</b>
    <small>{{record.inspector||'历史未记录'}} · {{record.time}}</small><small v-if="record.note">{{record.note}}</small>
    <small v-if="state.request?.note">异常原因 · {{state.request.note}}</small>
    <small v-if="state.decision?.type==='self'&&state.decision.note">判定说明 · {{state.decision.note}}</small>
   </div>
   <div v-for="id in signers" :key="id" :class="{current:actor===id&&options.includes('sign')}">
    <span>{{id==='engineering'?'工程':'QE '}}建议</span>
    <template v-if="opinion(id)"><b>{{opinion(id).result}}</b><small>{{who(opinion(id))}}</small><small v-if="opinion(id).note">{{opinion(id).note}}</small></template>
    <template v-else-if="id==='engineering'&&record.engineering"><b>{{record.engineering.result}} · 历史补录</b><small>{{record.engineering.note}} {{record.engineering.time}}</small></template>
    <template v-else-if="state.request"><b>{{pendingSign(id)&&actor===id&&!readOnly?'待本人签署':'未签'}}</b>
     <small>{{state.terminated?'本轮失效，无需补签':state.decision?'已提前结案，无需补签':'等待 '+accounts[id]}}</small></template>
    <template v-else><b>{{normal||state.decision?'无需签核':'尚未送签'}}</b></template>
   </div>
   <div :class="{current:actor==='manager'&&state.application&&!readOnly}">
     <span>品质经理复核</span>
     <template v-if="state.application"><b>待复核</b><small>{{state.application.person}} · {{state.application.note}}</small></template>
     <template v-else-if="state.terminated"><b>采购申请已终止</b><small>{{who(review)}}</small><small>{{review.note}}</small></template>
     <template v-else-if="review"><b>{{entries[review.type]}} {{review.result}}</b><small>{{who(review)}}</small><small>{{review.note}}</small></template>
     <template v-else><b>无需复核</b><small>无采购特别申请</small></template>
   </div>
 </div>
 <p v-if="state.application" class="case-notice">采购申请期间，原流程和已有处置继续有效。</p>
 <div v-if="options.length>1||options.includes('early')" class="choice-buttons">
  <ElButton v-for="id in options" :key="id" :type="mode===id?'primary':'default'" plain @click="select(id)">{{names[id]}}</ElButton>
 </div>
 <Teleport :to="labelHost||'body'" :disabled="!labelHost||mode!=='label'">
 <form v-if="mode&&options.includes(mode)" class="case-form" @submit.prevent="submit">
   <b>{{labelHost&&mode==='label'?'检验合格 · 请贴合格标':mode==='sign'?'我的建议':names[mode]}}</b>
   <ElRadioGroup v-if="choices.length" v-model="result" :aria-label="mode==='sign'?'本人建议':'处置结果'">
     <ElRadioButton v-for="c in choices" :key="c" :value="c">{{c}}</ElRadioButton>
   </ElRadioGroup>
   <ElInput v-model="note" :placeholder="reasonLabel" :aria-label="reasonLabel"/>
   <ElButton :type="mode==='label'?'success':'primary'" native-type="submit">{{mode==='self'?'确认处置':mode==='early'?'确认提前结案':mode==='request'?'提交异常':mode==='apply'?'提交特别申请':mode==='approve'?'确认批准':mode==='reject'?'确认不批准':names[mode]}}</ElButton>
 </form>
 </Teleport>
 <div class="case-foot">
  <small v-if="mode==='early'" class="warning">提前结案须填写原因并指定结果。未签人保留未签，不再挂待办。</small>
  <small v-else-if="mode==='sign'||mode==='request'">{{accounts[actor]}}　双方签齐后生效，分歧按 QE 建议处理。</small>
  <small v-else-if="mode==='label'&&['挑选','加工'].includes(state.result)">确认仅记录已贴标。实物返回后再开始复检。</small>
  <small v-else-if="!readOnly&&options.length">{{accounts[actor]}}　·　{{record.id}}</small>
  <small v-else>检验事实、签核意见和处置分别保留。</small>
  <details v-if="state.history.length">
    <summary>签核与处置记录（{{state.history.length}}）</summary>
    <div v-for="e in state.history" :key="e.id" class="event">
      <small>{{e.time}}　{{e.person}}</small>
      <span>{{entries[e.type]}}　<b>{{e.result||e.label||''}}</b> {{e.note}}</span>
      <b v-if="e.effective">{{e.rule||'处置生效'}} · {{e.effective}}</b>
    </div>
  </details>
 </div>
</section>
</template>
<style scoped>
.case-panel{color:#18344f;overflow:hidden}
.case-head,.choice-buttons,.case-form,.case-foot{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:13px 18px}
.case-head .result{margin-left:auto}
.bands{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));background:#f7f9fc;border-block:1px solid #dae6ef}
.bands>div{border-right:1px solid #dce6ef;padding:10px 16px;overflow-wrap:anywhere}
.bands>div:last-child{border-right:none}.bands span{font-size:13px;color:#516e86}
.bands b{font-size:15px;display:block;margin:4px 0}
.bands .current{box-shadow:inset 0 3px #409eff;background:#eaf4ff;color:#1469c4}
.bands small{font-size:12px}
.choice-buttons{padding-bottom:6px}
.case-form .el-input{flex:1;min-width:175px}
.case-foot{border-top:1px solid var(--line);padding-block:10px;justify-content:space-between}
.case-notice{color:#845005;background:#fff6e5;padding:9px 16px}
details[open]{width:100%}summary{cursor:pointer;color:#2072cf;font-size:13px}
.event{display:grid;grid-template-columns:265px 1fr auto;gap:10px;padding:6px 0;overflow-wrap:anywhere}
.event b{color:#14685c}
@media(max-width:1050px){.bands>div{padding:10px 8px}}
</style>
