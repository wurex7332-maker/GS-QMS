<script setup>
import {inject,onBeforeUnmount,ref} from 'vue'
import {ElButton,ElImage,ElImageViewer} from 'element-plus'
import {ArrowLeft,ArrowRight} from '@element-plus/icons-vue'

// This adapter is provided only within the formal inspection lookup.
// Give the fullscreen viewer the one authorized image, never a cached carousel.
defineOptions({inheritAttrs:false})
const props=defineProps({src:String,previewSrcList:Array,initialIndex:Number,fit:String,alt:String})
const emit=defineEmits(['switch'])
const reading=inject('iqcReading')
const opened=ref(false),busy=ref(false)
let active=true
async function run(fn){
  if(!active||busy.value)return
  busy.value=true
  try{
    if(await reading.authorize()&&active)fn()
  }finally{busy.value=false}
}
function move(delta){
  run(()=>{
    const count=props.previewSrcList.length
    if(opened.value)emit('switch',(props.initialIndex+delta+count)%count)
  })
}
function key(e){
  if(!opened.value||props.previewSrcList.length<2||!['ArrowLeft','ArrowRight'].includes(e.key))return
  e.preventDefault()
  e.stopPropagation()
  move(e.key==='ArrowLeft'?-1:1)
}
function showPreview(){
  return run(()=>{
    opened.value=true
    window.addEventListener('keydown',key,true)
  })
}
function close(){
  window.removeEventListener('keydown',key,true)
  opened.value=false
  if(active)void reading.authorize()
}
onBeforeUnmount(()=>{active=false;close()})
defineExpose({showPreview})
</script>
<template>
  <ElImage :src="src" :fit="fit" :alt="alt" role="button" tabindex="0" style="cursor:zoom-in"
    @click="showPreview" @keydown.enter.prevent="showPreview"/>
  <ElImageViewer v-if="opened" :url-list="[src]" teleported @close="close">
    <template #progress>
      <div class="reader-controls">
        <ElButton v-if="previewSrcList.length>1" aria-label="放大图上一张" :disabled="busy" circle :icon="ArrowLeft" @click="move(-1)"/>
        <span>{{initialIndex+1}} / {{previewSrcList.length}}</span>
        <ElButton v-if="previewSrcList.length>1" aria-label="放大图下一张" :disabled="busy" circle :icon="ArrowRight" @click="move(1)"/>
      </div>
    </template>
  </ElImageViewer>
</template>
<style scoped>
.reader-controls{display:flex;gap:16px;align-items:center;white-space:nowrap;color:white}
</style>
