<script setup>
import {ref} from 'vue'
import {ElImage,ElButton,ElMessage} from 'element-plus'
import {Plus,Close} from '@element-plus/icons-vue'
import 'element-plus/es/components/image/style/css'
import 'element-plus/es/components/image-viewer/style/css'
const images=defineModel({default:()=>[]})
const input=ref()
async function add(files){
  const destination=images.value
  for (const file of files) {
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)){
      ElMessage.warning('请选择 PNG、JPG 或 WebP 图片')
      continue
    }
    try{
      const bitmap=await createImageBitmap(file)
      const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height))
      const canvas=document.createElement('canvas')
      canvas.width=Math.round(bitmap.width*scale)
      canvas.height=Math.round(bitmap.height*scale)
      const context=canvas.getContext('2d')
      context.fillStyle='white'
      context.fillRect(0,0,canvas.width,canvas.height)
      context.drawImage(bitmap,0,0,canvas.width,canvas.height)
      bitmap.close()
      destination.push(canvas.toDataURL('image/jpeg',0.84))
    }catch{ElMessage.error('图片无法读取，请重新选择')}
  }
  if(input.value) input.value.value=''
}
defineExpose({add})
</script>
<template>
  <div class="qepics" @drop.prevent="add($event.dataTransfer.files)" @dragover.prevent tabindex="0">
    <div v-for="(url,i) in images" :key="i">
      <ElImage :src="url" :preview-src-list="images" :initial-index="i" fit="cover" preview-teleported/>
      <ElButton size="small" circle :icon="Close" aria-label="移除图片" @click="images.splice(i,1)"/>
    </div>
    <input ref="input" type="file" multiple hidden accept="image/png,image/jpeg,image/webp" @change="add($event.target.files)">
    <ElButton :icon="Plus" @click="input.click()">添加图片</ElButton>
    <small>拖入或 Ctrl + V 粘贴 · 本机保存压缩副本</small>
  </div>
</template>
<style scoped>
.qepics{display:flex;align-items:center;gap:12px;padding:12px;flex-wrap:wrap;border:1px dashed #adc3d9;border-radius:6px;background:#f7fbff}
.qepics>div{position:relative;height:60px}.el-image{width:96px;height:60px;border-radius:4px}
.qepics>div .el-button{position:absolute;top:-8px;right:-8px}
</style>
