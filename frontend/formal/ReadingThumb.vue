<script setup>
import {ref,onMounted,onBeforeUnmount} from 'vue'
import {ElButton} from 'element-plus'

const props=defineProps({call:Function,startId:String,row:Object})
const emit=defineEmits(['preview','revoked'])
const preview=ref(''),failed=ref(false)
let active=true
async function load(){
  failed.value=false
  try{
    const {photos}=await props.call('partPhotos',{startId:props.startId,id:props.row.id,thumbnail:true})
    if(!active)return
    if(photos.length)preview.value=photos[0]
    else failed.value=true
  }catch(e){
    if(!active)return
    if(e.status===403)emit('revoked')
    else failed.value=true
  }
}
onMounted(load)
onBeforeUnmount(()=>{active=false})
</script>
<template>
  <ElButton v-if="preview" size="small" class="thumb" :aria-label="'放大 '+row.reference+' 投诉图片'" @click.stop="emit('preview')">
    <img :src="preview" alt="投诉缩略图"/> ×{{row.images}}
  </ElButton>
  <ElButton v-else-if="failed" size="small" @click.stop="load">重试缩略图</ElButton>
  <small v-else>读取中…</small>
</template>
<style scoped>
.thumb{height:auto;padding:2px 5px 2px 2px}
.thumb img{width:52px;height:38px;border-radius:3px;object-fit:cover;margin-right:5px}
</style>
