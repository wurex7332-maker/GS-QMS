<script setup>
import {confirmRemoval} from './discard'
import {ref} from 'vue'
import {ElImage,ElButton,ElMessage} from 'element-plus'
import {Plus,Close,Refresh} from '@element-plus/icons-vue'
import 'element-plus/es/components/image/style/css'
import 'element-plus/es/components/image-viewer/style/css'
import {thumbnail,pendingImages} from './imageFile'
const props=defineProps({label:String,readonly:Boolean})
const images=defineModel({default:()=>[]})
const input=ref(),busy=ref(false)
let replacing=-1
function pick(index){
  replacing=index
  input.value.multiple=index<0
  input.value.click()
}
async function add(files,index=-1){
  if(busy.value||props.readonly||!files?.length)return
  busy.value=true
  pendingImages.value++
  try{
    const next=[...images.value]
    for(const file of Array.from(files)){
      if(!/^image\/(png|jpeg|webp)$/.test(file.type)){
        ElMessage.warning('请选择 PNG、JPG 或 WebP 图片')
        continue
      }
      const image=await thumbnail(file)
      if(index<0)next.push(image)
      else next.splice(index,1,image)
    }
    images.value=next
  }catch{ElMessage.error('图片读取失败，原图已保留，请重新选择')}
  finally{
    pendingImages.value--
    busy.value=false
    if(input.value)input.value.value=''
  }
}
async function removeImage(index){
  if(await confirmRemoval('移除第 '+(index+1)+' 张'+props.label+'图片，保存后生效。','移除图片？','移除图片')){
    images.value=images.value.filter((_,n)=>n!==index)
  }
}
defineExpose({add})
</script>
<template>
  <div v-if="!readonly||images.length" class="q-pics" :class="{view:readonly}">
    <span v-for="(url,i) in (readonly?images.slice(0,1):images)" :key="i" class="q-pic">
      <ElImage :src="url" fit="cover" :preview-src-list="images" :initial-index="i" preview-teleported hide-on-click-modal :alt="label+'图片 '+(i+1)"/>
      <span v-if="readonly&&images.length>1" class="count">{{images.length}}</span>
      <template v-if="!readonly">
        <button type="button" class="remove" :disabled="busy" :aria-label="'移除'+label+'图片 '+(i+1)" title="移除图片" @click="removeImage(i)"><Close/></button>
        <button type="button" class="replace" :disabled="busy" :aria-label="'更换'+label+'图片 '+(i+1)" title="更换图片" @click="pick(i)"><Refresh/>更换</button>
      </template>
    </span>
    <template v-if="!readonly">
      <input type="file" hidden ref="input" :aria-label="label+'图片文件'" accept="image/png,image/jpeg,image/webp" @change="add($event.target.files,replacing)"/>
      <ElButton class="q-plus" size="small" :icon="Plus" plain type="primary" :loading="busy" :aria-label="'添加'+label+'图片'" :title="'上传'+label+'图片，也可拖入或粘贴'" @click="pick(-1)"/>
    </template>
  </div>
</template>
<style scoped>
.q-pics{display:flex;min-width:0;gap:7px;align-items:flex-end;flex-wrap:wrap}
.q-pics.view{flex:none;align-items:center}
.q-pic{position:relative;display:inline-flex;flex:none}
.q-pic .el-image{width:52px;height:34px;border-radius:4px;border:1px solid #d5e0ed;background:#edf3fa}
.view .el-image{width:42px;height:30px}
.count{position:absolute;bottom:0;right:0;font-size:11px;line-height:16px;color:white;background:#16324ecc;border-radius:4px;padding:0 4px;pointer-events:none}
.q-pic button{cursor:pointer;display:flex;align-items:center;justify-content:center;position:absolute;padding:1px;z-index:1}
.q-pic svg{width:11px;height:11px}
.remove{right:-5px;top:-5px;border-radius:50%;width:17px;height:17px;color:#435c73;border:1px solid #ccdaea;background:white}
.remove:hover{color:#c32929}
.replace{left:0;bottom:0;right:0;color:white;background:#19354cd9;font-size:11px;height:18px;border:0;border-radius:0 0 4px 4px;opacity:0}
.q-pic:hover .replace,.replace:focus-visible{opacity:1}
.q-pics .q-plus{margin-left:auto;padding:0;width:24px;flex:none;border-radius:4px}
</style>
