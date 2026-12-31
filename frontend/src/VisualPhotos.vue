<script setup>
import {inject,ref,computed,onUnmounted} from 'vue'
import {ElButton,ElInput,ElImage,ElMessage} from 'element-plus'
import {ArrowLeft,ArrowRight,Upload} from '@element-plus/icons-vue'
import {ElMessageBox} from './iqcDialog'
const props=defineProps({data:Object,round:String,editing:Boolean,encodeImage:Function})
const emit=defineEmits(['busy'])
const picker=ref(),index=ref(0),busy=ref(false),preview=ref(false)
const photos=computed(()=>props.data.photos||[])
const current=computed(()=>photos.value[index.value])
const sources=computed(()=>photos.value.map(p=>p.src))
const writable=computed(()=>props.editing&&!preview.value)
let replace=false,disposed=false
onUnmounted(()=>{disposed=true;emit('busy',false)})
function pick(one){
 replace=one
 picker.value.multiple=!one
 picker.value.value=''
 picker.value.click()
}
async function compress(file){
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>10*1024*1024)throw Error('请选择不超过 10 MB 的 JPG 或 PNG 图片')
 const image=await createImageBitmap(file)
 try{
  const scale=Math.min(1,1152/Math.max(image.width,image.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(image.width*scale))
  canvas.height=Math.max(1,Math.round(image.height*scale))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(image,0,0,canvas.width,canvas.height)
  return props.encodeImage?props.encodeImage(canvas):canvas.toDataURL('image/jpeg',0.82)
 }finally{image.close()}
}
async function update(files,one=false){
 if(!writable.value||busy.value||!files.length)return
 const at=index.value
 busy.value=true;emit('busy',true)
 try{
  const next=[]
  for(const file of files)next.push({src:await compress(file),caption:''})
  if(one){
    if(!await confirmEdit('替换',at))return
    next[0].caption=photos.value[at].caption
  }
  if(disposed)return
  const result=photos.value.slice()
  result.splice(one?at:result.length,one?1:0,...next)
  if(props.encodeImage&&result.length>10)throw Error('单份草稿最多可附 10 张外观图片')
  props.data.photos=result
  index.value=one?at:result.length-next.length
 }catch(e){ElMessage.error(e.message||'图片读取失败，请重试')}
 finally{if(!disposed){busy.value=false;emit('busy',false)}}
}
function paste(event){
 if(!event.clipboardData?.files?.length||!writable.value)return
 event.preventDefault()
 update([...event.clipboardData.files])
}
async function confirmEdit(action,at){
 try{
  await ElMessageBox.confirm('仅'+action+props.round+'第 '+(at+1)+' 张图片，其他轮次不变。',action+'图片',{confirmButtonText:action+'图片',cancelButtonText:'取消'})
  return true
 }catch{return false}
}
async function remove(){
 const at=index.value
 if(await confirmEdit('移除',at)){
  props.data.photos.splice(at,1)
  index.value=Math.max(0,Math.min(at,photos.value.length-1))
 }
}
function drop(event){
 if(writable.value)update([...event.dataTransfer.files])
}
const reading=inject('iqcReading',null)
async function select(i){
 if(!reading||await reading.authorize())index.value=i
}
function move(delta){select((index.value+delta+photos.value.length)%photos.value.length)}
</script>
<template>
<div class="evidence" @paste="paste" @dragover.prevent @drop.prevent="drop" tabindex="0">
 <div class="photo-tools">
  <h2>外观不良图片</h2><small>{{editing?'选填 · ':''}}{{round}} · {{photos.length}} 张</small>
  <ElButton v-if="editing" size="small" :disabled="busy" @click="preview=!preview">{{preview?'返回编辑':'预览判定人视图'}}</ElButton>
  <ElButton v-if="writable" :loading="busy" :icon="Upload" type="primary" plain @click="pick(false)">添加图片</ElButton>
  <input ref="picker" hidden type="file" accept="image/png,image/jpeg" @change="update([...$event.target.files],replace)"/>
 </div>
 <div class="photo-body">
  <div v-if="current">
   <div class="main-image">
    <component :is="reading?.image||ElImage" :src="current.src" :preview-src-list="sources" :initial-index="index" @switch="index=$event" fit="contain" preview-teleported alt="放大外观不良图片"/>
    <template v-if="photos.length>1">
     <ElButton class="prev" circle aria-label="上一张" :icon="ArrowLeft" @click="move(-1)"/>
     <ElButton class="next" circle aria-label="下一张" :icon="ArrowRight" @click="move(1)"/>
    </template>
   </div>
   <div class="thumbs"><b>{{index+1}} / {{photos.length}}</b>
    <ElButton v-for="(photo,i) in photos" :key="i" :aria-label="'查看图片 '+(i+1)" :type="index===i?'primary':'default'" @click="select(i)"><img :src="photo.src" alt=""/></ElButton>
   </div>
  </div>
  <div v-else class="empty">暂无图片</div>
  <div class="details">
   <template v-if="writable">
    <label>不良描述<ElInput type="textarea" :rows="2" v-model="data.note" aria-label="外观不良描述" placeholder="选填，描述位置和现象"/></label>
    <template v-if="current">
     <label>当前图片说明<ElInput v-model="current.caption" aria-label="当前图片说明" maxlength="100" placeholder="如样板 03 · 端面划伤"/></label>
     <div><ElButton :disabled="busy" @click="pick(true)">替换图片</ElButton><ElButton :disabled="busy" type="danger" plain @click="remove">移除图片</ElButton></div>
    </template>
    <div class="drop" tabindex="0">拖入图片或点击此处粘贴截图 · JPG / PNG</div>
    <small>图片随本轮记录保存，工程、QE 和品质经理可在原报告查看。</small>
   </template>
   <template v-else>
    <b>不良描述</b><span>{{data.note||'—'}}</span>
    <b>当前图片说明</b><span>{{current?.caption||'—'}}</span>
   </template>
  </div>
 </div>
</div>
</template>
<style scoped>
.evidence{border-top:1px solid var(--el-border-color-lighter);margin-top:12px;padding-top:10px}
.photo-body{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px;margin-top:10px}
.photo-tools,.thumbs{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.photo-tools small{margin-right:auto}
.main-image,.empty{background:var(--el-fill-color-light);position:relative;display:grid;place-items:center;border-radius:6px;min-height:105px}
.main-image .el-image{width:100%;height:254px}
.main-image .el-button{position:absolute;top:45%;background:#173752cc;color:white;border:0}
.prev{left:8px}.next{right:8px}
.thumbs{margin-top:8px;flex-wrap:nowrap;overflow:auto}
.thumbs b{white-space:nowrap}
.thumbs .el-button{margin:0;padding:2px;height:46px}
.thumbs img{height:40px;width:64px;object-fit:cover}
.details,.details label{display:grid;align-content:start;gap:10px;overflow-wrap:anywhere}
.drop{padding:15px;text-align:center;background:var(--el-fill-color-lighter);border:1px dashed var(--el-border-color);border-radius:6px}
.drop:focus{border-color:var(--el-color-primary)}
@media(max-width:1050px){.photo-body{grid-template-columns:minmax(0,1fr)}}
</style>
