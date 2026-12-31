<script setup>
import {inject,ref,watch} from 'vue'
import {ElButton,ElImage} from 'element-plus'
import {ArrowLeft,ArrowRight} from '@element-plus/icons-vue'
const props=defineProps({images:Array,edit:Boolean,busy:Boolean})
defineEmits(['replace','remove'])
const reading=inject('iqcReading',null)
const index=ref(0),mainImage=ref()
async function select(i){
  if(!reading||await reading.authorize())index.value=i
}
defineExpose({preview:()=>mainImage.value?.showPreview()})
watch(()=>props.images.length,(n,prev)=>index.value=Math.max(0,n>prev?n-1:Math.min(index.value,n-1)))
</script>
<template>
 <div class="gallery">
  <div class="photo">
   <component :is="reading?.image||ElImage" ref="mainImage" v-if="images.length" :src="images[index]" :preview-src-list="images" :initial-index="index" @switch="index=$event" fit="contain" preview-teleported alt="点击放大投诉图片"/>
   <span v-else>暂无图片</span>
   <template v-if="images.length>1">
    <ElButton circle class="prev" :icon="ArrowLeft" aria-label="上一张" @click="select((index+images.length-1)%images.length)"/>
    <ElButton circle class="next" :icon="ArrowRight" aria-label="下一张" @click="select((index+1)%images.length)"/>
   </template>
  </div>
  <div class="bar" v-if="images.length">
    <b>{{index+1}} / {{images.length}}</b><small>点击主图放大</small>
    <template v-if="edit">
     <ElButton size="small" :disabled="busy" @click="$emit('replace',index)">替换</ElButton>
     <ElButton size="small" type="danger" plain :disabled="busy" @click="$emit('remove',index)">移除图片</ElButton>
    </template>
  </div>
  <div class="bar" v-if="images.length>1">
   <ElButton v-for="(image,i) in images" :key="i" :type="index===i?'primary':'default'" :aria-label="'图片 '+(i+1)" class="thumb" @click="select(i)"><img :src="image" alt=""/></ElButton>
  </div>
 </div>
</template>
<style scoped>
.gallery{min-width:0}.photo{position:relative;border-radius:8px;overflow:hidden;background:#edf3f9;display:grid;place-items:center;height:232px}.photo .el-image{width:100%;height:232px}.photo .el-button{position:absolute;top:calc(50% - 16px);background:#12324dcc;color:white;border:0}.prev{left:10px}.next{right:10px}.bar{display:flex;align-items:center;gap:10px;overflow-x:auto;margin-top:9px}.bar .el-button{margin:0}.thumb{padding:2px;height:48px}.thumb img{height:42px;width:64px;object-fit:cover}
</style>
