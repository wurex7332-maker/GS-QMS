<script setup>
import {ref,computed,inject,watch} from 'vue'
import {ElButton,ElInput,ElTag,ElRadioGroup,ElRadioButton,ElMessage} from 'element-plus'
import {accounts,actorKey,signers,advice,selfResults,progress,allowed} from './disposition'
const props=defineProps({record:Object,canLabel:Boolean})
const normal=computed(()=>props.record.decision==='合格')
const emit=defineEmits(['act'])
const actor=inject(actorKey)
const state=computed(()=>progress(props.record))
const options=computed(()=>allowed(props.record,actor.value).filter(a=>a!=='label'||props.canLabel))
const names={
  self:'IQC 自主处置', request:'提交工程和 QE', sign:'提交本人建议', apply:'采购特别申请',
  approve:'批准并明确处置',reject:'不批准，维持原处置',early:'提前结案',label:'确认已贴标'
}
const titles={iqc:'IQC 处置判断',engineering:'工程判定',qe:'QE 判定',buyer:'采购特别申请',manager:'品质经理复核'}
const entries={self:'IQC 自主处置',request:'IQC 提交异常',sign:'签署建议',apply:'采购特别申请',approve:'经理批准',reject:'经理不批准',early:'经理提前结案',label:'贴标记录'}
const mode=ref(''),result=ref(''),note=ref('')
watch([actor,()=>props.record,()=>props.canLabel],()=>{
  mode.value=options.value.length===1&&options.value[0]!=='early'?options.value[0]:''
  result.value='';note.value=''
},{immediate:true})
function select(id){
  mode.value=id
  result.value='';note.value=''
}
const choices=computed(()=>mode.value==='self'?selfResults:['sign','early','approve'].includes(mode.value)?advice:[])
const reasonLabel=computed(()=>({self:'判断依据',request:'异常原因',apply:'特别申请原因',early:'提前结案原因',sign:'签核意见（选填）',label:'贴标备注（选填）'}[mode.value]||'复核意见（选填）'))
const opinion=id=>state.value.opinions.find(e=>e.actor===id)
function submit(){
  if(choices.value.length&&!result.value)return ElMessage.warning('请选择结果')
  emit('act',{type:mode.value,result:result.value,note:note.value})
}
</script>
<template>
<section class="case-panel">
  <div class="case-head">
    <h2>{{normal?'贴标记录':titles[actor]}}</h2>
    <ElTag v-if="!normal" :type="state.result?'success':'warning'">{{state.result?'有效处置 · '+state.result:state.status}}</ElTag>
    <ElTag v-if="state.application" type="warning">采购申请待复核</ElTag>
    <b v-if="state.label&&(state.marked||canLabel)">{{state.marked?'已贴标 · ':state.result==='特采'?'可贴':'待贴标 · '}}{{state.label}}</b>
    <small>未放行 · 模拟签核</small>
  </div>
  <small v-if="record.decision==='待工程判定'&&!state.request&&!state.result">历史报告尚未线上提交。由 IQC 选择处置方式，保留原检验记录。</small>
  <div v-if="state.request" class="signatures">
    <div v-for="id in signers" :key="id">
      <b>{{id==='engineering'?'工程':'QE'}} 建议</b>
      <template v-if="opinion(id)">
        <strong>{{opinion(id).result}}</strong>　{{opinion(id).note}}
        <small>{{opinion(id).person}}　{{opinion(id).time}}</small>
      </template>
      <template v-else>未签 <small>{{state.decision?'已提前结案，无需补签':'等待 '+accounts[id]}}</small></template>
    </div>
  </div>
  <div v-if="state.history.length" class="case-history">
    <div v-for="e in state.history" :key="e.id">
      <small>{{e.time}}　{{e.person}}</small>
      <span>{{entries[e.type]}}　<b>{{e.result||e.label||''}}</b> {{e.note}}</span>
      <b v-if="e.effective">{{e.rule||'处置生效'}} · {{e.effective}}</b>
    </div>
  </div>
  <p v-if="state.application" class="case-notice">采购申请中，原判定流程继续，已有处置仍然有效。{{actor==='manager'&&!state.result?'正常复核须等待原判定完成。':''}}</p>
  <template v-if="options.length">
    <div v-if="options.length>1||options.includes('early')" class="choice-buttons">
      <ElButton v-for="id in options" :key="id" :type="mode===id?'primary':'default'" plain @click="select(id)">{{names[id]}}</ElButton>
    </div>
    <form v-if="mode" class="case-form" @submit.prevent="submit">
      <small v-if="mode==='request'">提交后由 {{accounts.engineering}} 和 {{accounts.qe}} 分别签署。签齐生效，分歧按 QE 建议。</small>
      <small v-if="mode==='sign'">只提交本人建议。双方签齐后按一致意见或 QE 建议生效。</small>
      <small v-if="mode==='apply'">仅生产急用或其他特殊事项申请，由品质经理复核。</small>
      <small v-if="mode==='early'" class="warning">提前结案将结束未签人员的待办，保留未签事实。必须填写原因并指定结果。</small>
      <ElRadioGroup v-if="choices.length" v-model="result" :aria-label="mode==='sign'?'本人建议':'处置结果'">
        <ElRadioButton v-for="c in choices" :key="c" :value="c">{{c}}</ElRadioButton>
      </ElRadioGroup>
      <ElInput v-model="note" :placeholder="reasonLabel" :aria-label="reasonLabel" type="textarea" :rows="2"/>
      <div class="case-submit"><small>{{accounts[actor]}}　·　{{record.id}}</small>
        <ElButton type="primary" native-type="submit">{{mode==='self'?'确认处置':mode==='early'?'确认提前结案':mode==='request'?'提交异常':mode==='apply'?'提交特别申请':mode==='approve'?'确认批准':mode==='reject'?'确认不批准':names[mode]}}</ElButton>
      </div>
    </form>
  </template>
  <small v-else-if="!normal&&!state.decision&&!state.request">等待 IQC 判断并提交异常，尚无签核待办。</small>
  <small v-if="!normal&&actor==='iqc' && !state.application">生产急用等特殊事项由采购另提申请，品质经理复核。可在页首切换演示账号。</small>
</section>
</template>
<style scoped>
.case-panel{padding:18px 24px;color:#18344f;margin-bottom:28px}
.case-head,.case-submit,.choice-buttons{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.case-head small,.case-submit button{margin-left:auto}
.case-head{padding-bottom:12px;border-bottom:1px solid var(--line)}
.choice-buttons,.case-form,.case-panel>small,.case-notice,.case-history,.signatures{margin-top:14px}
.case-notice{color:#845005;background:#fff6e5;padding:10px}
.case-form{display:grid;gap:12px}
.case-form .el-textarea{max-width:840px}
.case-history>div{display:grid;grid-template-columns:230px 1fr auto;gap:10px;padding:6px 0;overflow-wrap:anywhere}
.case-history b{color:#14685c}
.signatures{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.signatures div{background:#f2f7fc;border-radius:6px;padding:12px;overflow-wrap:anywhere}
.signatures b{margin-right:20px}
.choice-buttons button{margin:0}
</style>
