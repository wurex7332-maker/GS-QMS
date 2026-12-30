<script setup>
import {computed,onMounted,onUnmounted,ref,shallowRef} from 'vue'
import {ElButton,ElMessage} from 'element-plus'
import Flow02Review from './Flow02Review.vue'
import {signTracker} from './flow02Client'

const props=defineProps({actor:Object,call:Function})
const emit=defineEmits(['refresh'])
const tracker=signTracker(props.actor)
const selection=shallowRef(),review=ref(),pending=ref(!!tracker.read())
const opened=computed(()=>!!selection.value)
const locked=computed(()=>opened.value||pending.value)
function inspect(task){
  if(opened.value)return
  pending.value=!!tracker.read()
  selection.value={task:pending.value?undefined:task}
}
function close(){
  pending.value=!!tracker.read()
  selection.value=null
}
function finished(receipt){
  close()
  const message=receipt.state==='settled'?'本人签署请求已结束。当前无权查看业务回执。':
    receipt.effective?'双方已签齐，生效处置为'+receipt.effective:
    '本人建议已保存，签署时尚待'+(receipt.waiting==='qe'?'QE':'工程')+'签署。'
  if(receipt.state==='settled')ElMessage.warning(message)
  else ElMessage.success(message)
  emit('refresh')
}
function beforeUnload(event){
  if(review.value?.protect()||pending.value){
    event.preventDefault()
    event.returnValue=''
  }
}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
defineExpose({opened,locked,inspect})
</script>
<template>
  <div v-if="pending&&!opened" class="sign-pending" role="status">
    本账号有签署请求待核对。确认结果前请勿重复签署或切换账号。
    <ElButton size="small" type="warning" plain @click="inspect()">核对本人签署请求</ElButton>
  </div>
  <Flow02Review v-if="opened" ref="review" :actor="actor" :task="selection.task"
    :call="call" @close="close" @signed="finished"/>
</template>
<style scoped>
.sign-pending{margin:10px 16px;padding:10px;background:#fff4e7;color:#784313;border-radius:8px}
</style>
