<script setup>
import {ref} from 'vue'
import {ElImage,ElButton,ElMessage} from 'element-plus'
import {Plus,Close} from '@element-plus/icons-vue'
import 'element-plus/es/components/image/style/css'
import 'element-plus/es/components/image-viewer/style/css'
import {thumbnail} from './imageFile'
const replacing=ref(-1)
function pick(index=-1){
  replacing.value=index
  input.value.multiple=index<0
  input.value.click()
}
const images=defineModel({default:()=>[]})
const input=ref()
async function add(files,index=-1){
  const destination=images.value
  for (const file of files) {
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)){
      ElMessage.warning('请选择 PNG、JPG 或 WebP 图片')
      continue
    }
    try{
      const image=await thumbnail(file)
      if(index<0)destination.push(image)
      else destination.splice(index,1,image)
    }catch{ElMessage.error('图片无法读取，请重新选择')}
  }
  if(input.value) input.value.value=''
}
defineExpose({add})
</script>
<template>
  <div class="qepics" @paste.stop="add($event.clipboardData.files)" @drop.prevent="add($event.dataTransfer.files)" @dragover.prevent tabindex="0">
    <div v-for="(url,i) in images" :key="i">
      <ElImage :src="url" :preview-src-list="images" :initial-index="i" fit="cover" preview-teleported/>
      <ElButton size="small" class="replace" aria-label="更换图片" @click="pick(i)">换</ElButton>
      <ElButton size="small" circle :icon="Close" aria-label="移除图片" @click="images.splice(i,1)"/>
    </div>
    <input ref="input" type="file" multiple hidden accept="image/png,image/jpeg,image/webp" @change="add($event.target.files,replacing)">
    <ElButton :icon="Plus" @click="pick()">添加图片</ElButton>
    <small>拖入或 Ctrl + V 粘贴 · 本机保存压缩副本</small>
  </div>
</template>
<style scoped>
.qepics{display:flex;align-items:center;gap:12px;padding:12px;flex-wrap:wrap;border:1px dashed #adc3d9;border-radius:6px;background:#f7fbff}
.qepics>div{position:relative;height:60px}.el-image{width:96px;height:60px;border-radius:4px}
.qepics>div .el-button{position:absolute;top:-8px;right:-8px}
.qepics>div .replace{left:0;right:auto;top:auto;bottom:0;padding:2px 4px;height:20px}
</style>
