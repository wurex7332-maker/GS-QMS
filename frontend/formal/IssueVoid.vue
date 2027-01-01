<script setup>
import {ref,onMounted,onBeforeUnmount} from 'vue'
import {ElAlert,ElButton,ElInput,ElMessage} from 'element-plus'
import {ElDialog,ElMessageBox,mayDiscard} from '../src/iqcDialog'
import {measureRequest,settleOwn} from './measurePending'
const props=defineProps(['record','actor','call'])
const emit=defineEmits(['finish'])
const {id,issue,ordinal,number,description,expected,projectVersion}=props.record
const refId={id,issue,ordinal},check={...refId,expected,projectVersion}
const request=measureRequest(props.actor,'voidIssue',refId)
const busy=ref(false),waiting=ref(!!request.read()),impact=ref(),reason=ref(''),error=ref(''),locked=ref(false)
// The confirmation layer lives outside the dialog. Cancel only our own layer.
let alive=true,cancelConfirm
onBeforeUnmount(()=>{alive=false;cancelConfirm?.()})
function finish(done){
  if(!alive)return
  if(done)ElMessage.success('问题 '+number+' 已整项作废，原记录可在「已作废」中查阅。')
  emit('finish',done)
}
function invalidate(){
  locked.value=true
  cancelConfirm?.()
  error.value='问题状态、项目或作废权限已变化，请返回台账核对。'
}
async function preview(){
  if(busy.value||waiting.value)return
  busy.value=true
  try{impact.value=await props.call('issueVoidPreview',check)}
  catch(e){if([403,409].includes(e.status))invalidate();else error.value='暂时无法读取作废影响，请稍后重试。'}
  finally{busy.value=false}
}
async function verify(){
  if(busy.value||!request.read())return
  busy.value=true
  try{
    const lookup=cancel=>request.lookup(({key})=>props.call('issueVoidReceipt',{...refId,key,cancel}))
    let r=await lookup(false)
    if(r.state==='unknown')r=await lookup(true)
    waiting.value=false
    if(r.state==='done')finish(true)
    else{locked.value=true;error.value='原请求未生效，请返回台账重新核对。'}
  }catch(e){
    if(e.status===403){
      try{
        if(await settleOwn(request,props.call,'voidIssue')){
          ElMessage.warning('作废权限已变化，本人请求已结束。请重新查阅台账。')
          finish(false);return
        }
      }catch{ /* keep the request pointer */ }
    }
    error.value='作废结果待核对，切勿重复提交。'
  }finally{busy.value=false}
}
async function submit(){
  if(locked.value||busy.value||waiting.value||!impact.value)return
  const text=reason.value.trim()
  if(!text){error.value='请填写作废原因';return}
  busy.value=true
  try{
    try{
      await ElMessageBox.confirm(({cancel})=>{
        cancelConfirm=cancel
        return '确认整项作废问题 '+number+'「'+description.slice(0,65)+'」？保留全部历史，停止未办事项。作废后不可恢复。'
      },'确认整项作废',
        {type:'warning',confirmButtonText:'确认作废',cancelButtonText:'返回核对',closeOnClickModal:false})
    }catch{return}finally{cancelConfirm=undefined}
    if(!alive||locked.value)return
    const payload={...check,impact:{...impact.value},confirmed:true,reason:text}
    await request.send('issueVoid',props.actor.epoch,payload,async({operation,...cmd})=>{
      try{return await props.call(operation,cmd)}
      catch(e){if([400,401,403,409,422].includes(e.status))request.rejected(cmd);throw e}
    })
    finish(true)
  }catch(e){
    if(!alive)return
    if(request.read()){
      waiting.value=true;busy.value=false
      return await verify()
    }
    if([403,409].includes(e.status))invalidate()
    else error.value=e.message
  }finally{busy.value=false}
}
onMounted(()=>{if(waiting.value)void verify();else void preview()})
const canLeave=async()=>!busy.value&&await mayDiscard(!waiting.value&&!!reason.value.trim(),'作废原因')
async function cancel(){if(await canLeave())finish(false)}
defineExpose({canLeave,invalidate,busy,dirty:()=>!!reason.value.trim()})
</script>
<template>
  <ElDialog :model-value="true" title="作废问题" width="min(560px,94vw)" :close-on-click-modal="false" :before-close="cancel">
    <div class="void-form" data-qe-editing>
      <b>{{number}}　{{description}}</b>
      <template v-if="impact">
        <div>共 {{impact.occurrences}} 次发生，历次措施 {{impact.measures}} 条，本次未结在用 {{impact.current}} 条。</div>
        <div>当前{{impact.closed?'已结案':'未结案'}}　·　{{impact.planned==='无'?'无验证或复查待办':'待办：'+impact.planned}}{{impact.assigned?' · 已指派的改善任务将停止':''}}</div>
        <small>作废后停止未办改善、验证和复查，从生效时起排除有效统计。保留原编号、图片、签核及历次记录。</small>
        <ElInput type="textarea" v-model="reason" :rows="3" maxlength="1000" :readonly="busy||locked||waiting"
          aria-label="作废原因" placeholder="填写作废原因（必填）"/>
      </template>
      <ElAlert v-if="error" type="warning" :closable="false" :title="error"/>
    </div>
    <template #footer>
      <ElButton :disabled="busy" @click="cancel">{{waiting?'返回台账':'取消'}}</ElButton>
      <ElButton v-if="waiting" type="primary" :loading="busy" @click="verify">核对作废回执</ElButton>
      <ElButton v-else-if="!impact&&!locked" :loading="busy" @click="preview">重新核对影响</ElButton>
      <ElButton v-else type="danger" plain :loading="busy" :disabled="locked" @click="submit">作废整项问题</ElButton>
    </template>
  </ElDialog>
</template>
<style scoped>.void-form{display:grid;gap:12px;max-height:60vh;overflow:auto;overflow-wrap:anywhere}.void-form small{line-height:1.6}</style>
