<script setup>
import {computed,ref,onUnmounted} from 'vue'
import {ElButton,ElInput,ElImage,ElMessage} from 'element-plus'
import {Plus,Close,Refresh} from '@element-plus/icons-vue'
import {evidencePng} from './draftImage'
import {ElMessageBox} from '../src/iqcDialog'
const props=defineProps({entry:Object,cache:Object,write:Boolean,compact:Boolean,label:String,placeholder:String})
const emit=defineEmits(['processing'])
const choose=ref(),busy=ref(false),replace=ref(-1)
const src=file=>file.startsWith('data:')?file:props.cache[file]
const gallery=computed(()=>props.entry.images.map(src).filter(Boolean))
let active=true
onUnmounted(()=>{active=false})
function select(index){
  replace.value=index
  choose.value.click()
}
async function load(files,index=-1){
  if(!active||busy.value||!props.write)return
  const selected=[...files].filter(f=>f.type.startsWith('image/'))
  if(!selected.length)return
  if(index<0&&props.entry.images.length+selected.length>10)return ElMessage.warning('每条记录最多添加 10 张图片')
  if(index>=0&&!await confirmImage(index,'替换'))return
  if(!active)return
  busy.value=true;emit('processing',true)
  try{
    const loaded=[]
    for(const file of selected){
      if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error()
      const bitmap=await createImageBitmap(file)
      try{
        const scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height))
        const canvas=document.createElement('canvas')
        canvas.width=Math.max(1,Math.round(bitmap.width*scale))
        canvas.height=Math.max(1,Math.round(bitmap.height*scale))
        canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
        loaded.push(evidencePng(canvas))
      }finally{bitmap.close()}
    }
    if(!active)return
    if(index>=0)props.entry.images.splice(index,1,loaded[0])
    else props.entry.images.push(...loaded)
  }catch{ElMessage.error('图片读取失败，请使用 PNG、JPEG 或 WebP 图片')}
  finally{busy.value=false;emit('processing',false)}
}
function paste(e){
  if(e.clipboardData.files.length){e.preventDefault();load(e.clipboardData.files)}
}
async function confirmImage(index,action){
  try{
    await ElMessageBox.confirm('保存后将'+action+'当前记录的第 '+(index+1)+' 张图片，此前的正式履历保留。',action+'图片？',
      {confirmButtonText:action+'图片',cancelButtonText:'取消'})
    return active
  }catch{return false}
}
async function remove(index){
  if(await confirmImage(index,'移除'))props.entry.images.splice(index,1)
}
</script>
<template>
  <div v-if="write||entry.images.length" class="qi-images" :class="{write,compact}" @drop.prevent="load($event.dataTransfer.files)" @dragover.prevent @paste="paste">
    <ElInput v-if="write" v-model="entry.description" type="textarea" :aria-label="label" :placeholder="placeholder||label" maxlength="4000" resize="none" :autosize="{minRows:compact?1:2,maxRows:6}"/>
    <div class="images">
      <span v-for="(file,i) in entry.images" :key="i" class="thumb">
        <ElImage v-if="src(file)" :src="src(file)" fit="cover" :preview-src-list="gallery" :initial-index="gallery.indexOf(src(file))" preview-teleported hide-on-click-modal :alt="label+' '+(i+1)"/>
        <small v-else>{{cache[file]===null?'图片不可用':'加载中'}}</small>
        <template v-if="write">
          <ElButton size="small" link :icon="Refresh" :disabled="busy" aria-label="替换图片" title="替换图片" @click="select(i)"/>
          <ElButton size="small" link :icon="Close" type="danger" aria-label="移除图片" :disabled="busy" title="移除图片" @click="remove(i)"/>
        </template>
      </span>
      <template v-if="write">
        <input hidden ref="choose" type="file" accept="image/jpeg,image/png,image/webp" :multiple="replace<0"
          @change="load($event.target.files,replace);$event.target.value=''"/>
        <ElButton size="small" type="primary" plain class="plus" :loading="busy" :icon="Plus" aria-label="添加图片" title="添加图片，也可拖入或粘贴" @click="select(-1)"/>
      </template>
    </div>
  </div>
</template>
<style scoped>
.write{border:1px solid #c7d6e8;background:white;padding:3px 6px;border-radius:4px}
.write:focus-within{border-color:var(--el-color-primary)}
.images,.thumb,.compact{display:flex;align-items:center;gap:4px}
.images{flex-wrap:wrap}.compact{flex:1;min-width:0}.compact .el-textarea{flex:1}.compact .images{max-width:45%}
.qi-images :deep(textarea){box-shadow:none!important;padding:2px 0;font:14px/1.5 "Microsoft YaHei UI",sans-serif}
.thumb .el-image{width:46px;height:31px;border-radius:4px;vertical-align:middle}
.thumb .el-button{margin:0;padding:0}.images .plus{width:25px;margin-left:auto;padding:0}
</style>
