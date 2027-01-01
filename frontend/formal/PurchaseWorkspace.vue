<script setup>
import {computed,ref,shallowRef,nextTick,onMounted,onBeforeUnmount} from 'vue'
import {ElButton,ElInput,ElMessage,ElRadioGroup,ElRadioButton} from 'element-plus'
import {ElDialog,mayDiscard} from '../src/iqcDialog'
import {advice} from '../../backend/src/flow02Contract'
import {checkReceipt,makeDecision,nextReview,names,stage,purchaseTracker} from './purchaseReview'
import InitialReport from './InitialReport.vue'

const props=defineProps({actor:Object,call:Function})
const emit=defineEmits(['refresh'])
const tracker=purchaseTracker(props.actor)
const pending=ref(!!tracker.read()),opened=ref(false),busy=ref(false),error=ref('')
const current=shallowRef(),documentView=shallowRef(),mode=ref(''),note=ref(''),result=ref('')
const noteBox=ref(),group=ref()
const locked=computed(()=>opened.value||pending.value)
const dirty=computed(()=>!!(note.value||result.value||mode.value&&mode.value!=='apply'))
const choices=computed(()=>documentView.value?.item.choices??[])
const caption=computed(()=>mode.value==='apply'?'特别申请原因':mode.value==='early'?'提前结案原因':'复核意见（选填）')
let seq=0
defineExpose({opened,locked,open,invalidate})
function invalidate(){
  if(!opened.value)return
  seq++
  documentView.value=null
  error.value='授权或单据状态已变化，已保留本人输入。请重新核对。'
}
function reset(){
  note.value=result.value=mode.value=error.value=''
  documentView.value=undefined
}
async function close(){
  if(busy.value||!await mayDiscard(dirty.value,'本单意见')||busy.value)return
  seq++
  reset()
  current.value=null
  opened.value=false
  emit('refresh')
}
function display(data){
  const {report,item,flow,signing,trace}=data
  return {...report,status:report.labeling?.stage??item.stage,flow:{...flow,signing,purchase:trace,effective:item.effective}}
}
async function read(row){
  const n=++seq
  if(document.hidden)return
  const {purpose,report,expected}=row
  const data=await props.call('purchaseReadV2',{purpose,report,expected})
  data.report.labeling=data.labeling
  if(seq===n&&opened.value&&!document.hidden)documentView.value=data
}
async function open(row){
  if(opened.value)return
  pending.value=!!tracker.read()
  reset()
  opened.value=true
  if(pending.value)return
  current.value=row
  if(row.purpose==='apply'&&row.choices.length)mode.value='apply'
  await recheck()
}
async function recheck(){
  if(!opened.value||busy.value||pending.value||!current.value||document.hidden)return
  const row=current.value
  documentView.value=null
  error.value=''
  try{await read(row)}
  catch(e){
    if(row===current.value&&opened.value&&!documentView.value)error.value=[401,403,409].includes(e.status)?
      '单据、规则或授权已变化，未提交输入仍保留。请返回清单核对。':'读取失败，输入仍保留，请重试。'
  }
}
function visibility(){
  if(!opened.value)return
  if(document.hidden){seq++;documentView.value=null}
  else recheck()
}
async function choose(action){
  if(busy.value||mode.value===action||!await mayDiscard(!!(note.value||result.value),'本单意见'))return
  if(!choices.value.includes(action)||busy.value)return
  mode.value=action
  result.value=note.value=error.value=''
  await nextTick()
  if(action==='early')noteBox.value?.focus()
}
async function advance(receipt){
  reset()
  current.value=null
  if(receipt.action==='apply'){
    ElMessage.success('采购特别申请已提交，原流程继续。')
    return finish()
  }
  try{
    const next=nextReview((await props.call('purchaseQueue',{})).items,receipt)
    if(!next){ElMessage.success('复核已保存，暂无下一张可正常审核的待办');return finish()}
    current.value=next
    await read(next)
    if(documentView.value)ElMessage.success('已保存，已打开下一张待复核报告')
    else error.value='复核已保存，请重新核对下一单。'
  }catch{error.value='复核已保存，下一单未能打开，请返回清单刷新。'}
}
function finish(){
  seq++
  opened.value=false
  emit('refresh')
}
async function send(){
  let data
  try{data=makeDecision(current.value,mode.value,result.value,note.value)}
  catch(e){
    error.value=e.message
    if(error.value.includes('原因'))noteBox.value?.focus()
    else group.value?.$el.querySelector('input')?.focus()
    return
  }
  return tracker.send('purchaseSubmit',props.actor.epoch,data,async({operation,...body})=>{
    try{return await props.call(operation,body)}
    catch(e){
      if([400,401,403,409,422].includes(e.status))tracker.rejected({operation,key:body.key})
      throw e
    }
  })
}
async function submit(cancel=false){
  if(busy.value||!pending.value&&!documentView.value)return
  busy.value=true
  error.value=''
  try{
    const response=pending.value?await checkReceipt(props.call,tracker,cancel):await send()
    if(!response)return
    if(response.state==='done')return await advance(response)
    if(response.state==='settled'){
      documentView.value=null
      error.value='请求已结束，当前无权查看原回执。请返回核对。'
      if(!dirty.value)ElMessage.warning(error.value)
    }else if(response.state==='void'){
      if(!current.value)return finish()
      documentView.value=null
      await read(current.value)
      error.value='请求未生效，请核对本单后重新提交。'
    }else error.value='尚未查到回执，可再次核对或停止未生效请求。'
  }catch(e){
    documentView.value=null
    error.value=tracker.read()?'提交结果待核对，请勿重复提交。':e.message||'保存失败，输入已保留。'
  }finally{
    pending.value=!!tracker.read()
    busy.value=false
  }
}
function beforeUnload(e){
  if(busy.value||pending.value||dirty.value){e.preventDefault();e.returnValue=''}
}
onMounted(()=>{
  window.addEventListener('beforeunload',beforeUnload)
  window.addEventListener('focus',recheck)
  document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
  seq++
  window.removeEventListener('beforeunload',beforeUnload)
  window.removeEventListener('focus',recheck)
  document.removeEventListener('visibilitychange',visibility)
})
</script>
<template>
 <div v-if="pending&&!opened" class="pending">
  采购特别申请有待核对的请求。
  <ElButton size="small" type="warning" plain @click="open()">核对本人采购请求</ElButton>
 </div>
 <ElDialog v-if="opened" :model-value="true" :before-close="close" :show-close="!busy"
    :title="current?.purpose==='review'?'品质经理复核 · 采购特别申请':'采购特别申请'" width="min(1230px,96vw)">
  <InitialReport v-if="documentView&&!pending" :key="current.report" :report="display(documentView)"/>
  <div v-else-if="!pending&&error&&dirty" class="retained">
    <b>本人未提交的输入 · 仅供核对</b>
    <p v-if="result">{{result}}</p><p v-if="note">{{note}}</p>
  </div>
  <div v-else-if="!pending&&!error" role="status">正在核对单据…</div>
  <template #footer>
   <div class="purchase-footer">
    <div v-if="error" role="alert">{{error}}</div>
    <div class="line">
     <ElButton :disabled="busy" @click="close">返回清单</ElButton>
     <template v-if="pending">
      <ElButton :disabled="busy" @click="submit(true)">停止未生效请求</ElButton>
      <ElButton type="primary" :loading="busy" @click="submit()">核对采购回执</ElButton>
     </template>
     <template v-else-if="documentView">
      <b>{{current.paper}} · {{stage(current)}}</b>
      <template v-if="current.purpose==='review'">
       <ElButton v-for="a in choices" :key="a" :disabled="busy" plain
         :type="a==='early'?'warning':mode===a?'primary':'default'" @click="choose(a)">{{a==='early'?'提前结案':a==='reject'?'不批准，维持原处置':'批准并明确处置'}}</ElButton>
      </template>
     </template>
     <ElButton v-else-if="current&&error" :disabled="busy" @click="recheck">重新核对</ElButton>
    </div>
    <div class="line" v-if="mode&&choices.includes(mode)&&!pending">
     <ElRadioGroup v-if="mode==='early'||mode==='approve'" ref="group" v-model="result" aria-label="新处置结果" :disabled="busy">
      <ElRadioButton v-for="value in advice" :key="value" :value="value">{{value}}</ElRadioButton>
     </ElRadioGroup>
     <ElInput v-model="note" ref="noteBox" :aria-label="caption" :placeholder="caption" :disabled="busy" maxlength="2000"/>
     <ElButton type="primary" :loading="busy" @click="submit()">{{names[mode]}}</ElButton>
    </div>
    <small v-if="mode==='early'">提前结案须明确原因和处置结果。未签仍为未签，原待办将结束。</small>
    <small v-else-if="mode==='apply'">提交申请不改变原有处置，不中止双签。</small>
   </div>
  </template>
 </ElDialog>
</template>
<style scoped>
.purchase-footer{display:grid;gap:8px;text-align:left;width:100%}
.line{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.line .el-button{margin:0}
.line .el-input{flex:1 1 230px}
[role=alert]{color:var(--el-color-danger-dark-2)}
.retained{white-space:pre-wrap;overflow-wrap:anywhere}
.pending{margin:12px 0;padding:12px;background:#fff4e7;color:#784702}
small{color:#596e89}
</style>
