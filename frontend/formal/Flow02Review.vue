<script setup>
import {computed,nextTick,onBeforeUnmount,onMounted,reactive,ref,shallowRef} from 'vue'
import {ElButton,ElInput,ElRadioButton,ElRadioGroup} from 'element-plus'
import {ElDialog,mayDiscard} from '../src/iqcDialog'
import {advice} from '../../backend/src/flow02Contract'
import InitialReport from './InitialReport.vue'
import PartLookup from './PartLookup.vue'
import {inspectReferral,signLookup,signTracker,submitOpinion,recoverSignature} from './flow02Client'

// Mount once per task or pending receipt. A lost response can be checked
// even when the task no longer appears on the refreshed workbench.
const props=defineProps({actor:{type:Object,required:true},task:Object,call:{type:Function,required:true}})
const emit=defineEmits(['close','signed'])
const tracker=signTracker(props.actor)
const pending=ref(!!tracker.read()),busy=ref(false),problem=ref(''),choices=ref()
const record=shallowRef(),form=reactive({result:'',note:''})
const choiceRequired='请选择本人建议'
function onChoice(){
  if(problem.value===choiceRequired)problem.value=''
}
const scoped=props.task&&signLookup(props.call,props.task)
async function lookup(operation,data){
  try{return await scoped(operation,data)}
  catch(e){
    if([401,403,409].includes(e.status)&&!busy.value&&record.value)expire()
    throw e
  }
}
const protect=computed(()=>!!(busy.value||pending.value||form.result||form.note))
const seatName=props.task?.seat==='qe'?'QE':'工程'
let serial=0
async function close(){
  if(busy.value)return
  if(await mayDiscard(!!(form.result||form.note),'签核意见')&&!busy.value)emit('close')
}
defineExpose({protect:()=>protect.value,close})
async function load(){
  if(!props.task||pending.value||busy.value||document.hidden)return
  const token=++serial
  record.value=null
  problem.value=''
  try{
    const next=await inspectReferral(props.call,props.task)
    if(token===serial)record.value=next
  }catch(e){
    if(token!==serial)return
    problem.value=[403,409].includes(e.status)?'签署资格、待办或规则已变化，请核对。':'报告读取失败，请重试。'
  }
}
function expire(){
  serial++
  record.value=null
  problem.value='签核资格或资料已变化，已保留输入，请重新核对。'
}
function visibility(){
  if(document.hidden){
    serial++
    record.value=null
  }else load()
}
onMounted(()=>{
  load()
  document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
  serial++
  document.removeEventListener('visibilitychange',visibility)
})
async function submit(cancel=false){
  if(busy.value)return
  if(!pending.value){
    if(!record.value)return
    if(!form.result){
      problem.value=choiceRequired
      await nextTick()
      choices.value?.$el.querySelector('input')?.focus()
      return
    }
  }
  busy.value=true
  problem.value=''
  const token=++serial
  try{
    const result=pending.value?
      await recoverSignature(tracker,props.call,cancel):
      await submitOpinion(tracker,props.actor,props.task,record.value.rule,form,props.call)
    if(result.state==='settled'){
      record.value=null
      if(!form.result&&!form.note)emit('signed',result)
      else problem.value='本人签署请求已结束。当前无权查看回执，已保留输入，请由有权人员核对结果。'
    }else if(result.state==='done'){
      form.result=''
      form.note=''
      emit('signed',result)
    }else if(result.state==='void'){
      if(!props.task)emit('close')
      else problem.value='原请求未生效，请核对意见后重新提交。'
    }else problem.value='尚未查到回执，请再次核对或停止本次请求。'
  }catch(e){
    if([401,403,409].includes(e.status)){
      record.value=null
      problem.value='资格、待办或规则有变化，已保留输入，请重新核对。'
    }else problem.value=tracker.read()?'提交结果未确认，请核对回执。':'操作失败，已保留输入，请重新核对。'
  }finally{
    pending.value=!!tracker.read()
    busy.value=false
    if(token!==serial&&!pending.value&&!document.hidden&&form.result)load()
  }
}
</script>

<template>
  <ElDialog :model-value="true" title="待签核 · 初检报告" width="min(1230px,96vw)"
    :before-close="close" :show-close="!busy" :close-on-click-modal="false">
    <template v-if="record&&!pending">
      <PartLookup signing @invalid="expire" :call="lookup" :start-id="task.source" :paper="record.report.paper"/>
      <InitialReport :report="record.report"/>
    </template>
    <div v-else-if="!problem&&!pending" role="status">正在核对报告与签署资格…</div>
    <template #footer>
      <div class="sign-footer">
        <div v-if="problem" role="alert">{{problem}}</div>
        <div class="line">
          <ElButton :disabled="busy" @click="close">返回待办</ElButton>
          <template v-if="pending">
            <span>上次签署结果待确认，返回后仍可核对。</span>
            <ElButton :disabled="busy" @click="submit(true)">停止未生效请求</ElButton>
            <ElButton :loading="busy" type="primary" @click="submit()">核对签署回执</ElButton>
          </template>
          <template v-else-if="record">
            <b>我的建议 · {{seatName}}</b>
            <ElRadioGroup ref="choices" v-model="form.result" :disabled="busy" aria-label="本人建议" @change="onChoice">
              <ElRadioButton v-for="item in advice" :key="item" :value="item">{{item}}</ElRadioButton>
            </ElRadioGroup>
            <ElInput v-model="form.note" :disabled="busy" maxlength="2000" placeholder="签核意见（选填）" aria-label="签核意见（选填）"/>
            <ElButton type="primary" :loading="busy" @click="submit()">提交本人建议</ElButton>
          </template>
          <ElButton v-else-if="problem&&task" :disabled="busy" @click="load">重新核对</ElButton>
        </div>
        <small v-if="record&&!pending">
          <strong v-if="form.result&&!busy" role="status">已选择{{form.result}}，尚未提交</strong>
          双方签齐后生效，分歧按 QE 建议处理。
        </small>
      </div>
    </template>
  </ElDialog>
</template>
<style scoped>
.sign-footer{width:100%;text-align:left;display:grid;gap:6px}
.line{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.line .el-button{margin:0}
.line .el-input{flex:1 1 210px}
small{color:#526987}
[role=alert]{color:var(--el-color-danger-dark-2)}
</style>
