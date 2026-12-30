<script setup>
import {computed,ref,watch,onUnmounted} from 'vue'
import Pictures from './IssuePictures.vue'
const props=defineProps(['editor','row','form','field','label','write','source','load'])
const map={cause:'causeImages',plan:'images',note:'noteImages'}
const entry=computed(()=>props.source??{
  get description(){return props.form[props.field]},
  set description(v){props.form[props.field]=v},
  images:props.form[map[props.field]]
})
const cache=ref({})
const get=file=>props.load?props.load(file):props.editor.image(props.row,file)
let serial=0
// Parent table layout creates a fresh context object on every reflow.
// Compare actual inputs independently; an object replacement is not a new photo.
watch([()=>entry.value.images?.join(','),()=>props.row?.expected,()=>props.row?.id,
  ()=>props.row?.issue,()=>props.row?.ordinal],async()=>{
  const n=++serial
  cache.value={}
  for(const id of entry.value.images??[]){
    if(id.startsWith('data:'))continue
    try{
      const img=new Image()
      img.src=await get(id);await img.decode()
      if(serial!==n)return
      const c=document.createElement('canvas'),k=Math.min(1,140/img.width,100/img.height)
      c.width=Math.max(1,img.width*k);c.height=Math.max(1,img.height*k)
      c.getContext('2d').drawImage(img,0,0,c.width,c.height)
      cache.value[id]=c.toDataURL()
    }catch{if(serial===n)cache.value[id]=null}
  }
},{immediate:true})
onUnmounted(()=>serial++)
</script>
<template>
  <Pictures :entry="entry" :write="write" :readonly="editor.blocked" :label="label" :cache="cache" :load-image="get"
    @processing="editor.processingImage"/>
</template>
<style scoped>
:deep(.thumb small){display:inline-flex;width:46px;height:31px;align-items:center;justify-content:center;font-size:11px;line-height:14px;text-align:center;vertical-align:middle}
</style>
