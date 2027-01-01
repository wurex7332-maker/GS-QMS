<script setup>
import {ref,onMounted,onUnmounted} from 'vue'
import {ElButton,ElMessage} from 'element-plus'
import {measureReferences,settleOwn} from './measurePending'
const props=defineProps(['actor','call','editing'])
const items=ref([]),busy=ref(false)
const voidingOrImport=role=>role==='voidIssue'||role==='import'
function read(){items.value=measureReferences(props.actor)}
onMounted(()=>{read();window.addEventListener('qe-receipts',read)})
onUnmounted(()=>window.removeEventListener('qe-receipts',read))
async function verify(){
  if(props.editing||busy.value)return
  busy.value=true
  try{
    for(const {request,source} of measureReferences(props.actor)){
      const {role,...ref}=source,decision=role==='decision'
      try{
        const voiding=role==='voidIssue',importing=role==='import'
        const lookup=cancel=>request.lookup(({key})=>props.call(importing?'issueImportReceipt':voiding?'issueVoidReceipt':decision?'verifyReceipt':'measureReceipt',
          {...(importing?{id:source.id}:voiding||decision?ref:source),key,cancel}))
        let result=await lookup(false)
        if(result.state==='unknown')result=await lookup(true)
        ElMessage.info(result.state==='done'?'原操作已保存，请刷新核对。':'原请求已失效，无需重复确认。')
      }catch(e){
        if(e.status!==403||!await settleOwn(request,props.call,voidingOrImport(role)?role:decision))throw e
        ElMessage.info('本人原请求已结束。当前权限不能查看业务回执。')
      }
    }
  }catch{ElMessage.warning('尚未核实的请求已保留。请稍后重试，不要重复提交。')}
  finally{busy.value=false;read()}
}
</script>
<template>
  <div v-if="items.length&&!editing" class="measure-receipts">
    本账号有 {{items.length}} 条台账操作待核对，请勿重复提交。
    <ElButton type="warning" plain size="small" :loading="busy" @click="verify">核对本人措施请求</ElButton>
  </div>
</template>
<style scoped>
.measure-receipts{margin:10px 16px;padding:10px;background:#fff4e7;color:#874702;display:flex;align-items:center;gap:12px}
</style>
