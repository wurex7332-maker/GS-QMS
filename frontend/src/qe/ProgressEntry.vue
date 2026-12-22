<script setup>
import {ref,computed,watch} from 'vue'
import {ElButton,ElMessage,ElSelect,ElOption} from 'element-plus'
import {recordProgress,copy} from './model.js'
import {commit} from './store'
import {pendingImages} from './imageFile'
import PhotoEditor from './PhotoEditor.vue'
import {report} from './feedback'
import {discardChanges} from './discard'
const props=defineProps({issue:Object,project:Object,user:String,disabled:Boolean,schedule:Boolean,notes:Map})
const container=ref()
const check=ref(null)
// 台账内切换问题或筛选时，未记录的进展按问题临时保留，不写入业务履历。
const cached=props.notes?.get(props.issue.id)
const detail=ref(cached?.text||''),photos=ref(cached?.images||[]),error=ref('')
const dirty=computed(()=>!!(detail.value||photos.value.length||check.value!=null))
if(props.notes)watch([detail,photos],()=>{
  if(dirty.value)props.notes.set(props.issue.id,{serial:props.issue.serial,text:detail.value,images:photos.value})
  else props.notes.delete(props.issue.id)
},{flush:'sync'})
async function clearProgress(){
  if(await discardChanges(dirty.value)){detail.value='';photos.value=[];check.value=null;error.value=''}
}
defineExpose({dirty})
function save(){
  error.value=''
  const ok=commit(db=>{
    const p=db.projects.find(x=>x.code===props.project.code)
    recordProgress(p,p.issues.find(x=>x.id===props.issue.id),props.user,detail.value,copy(photos.value),check.value)
  },msg=>report(error,msg,'textarea',container.value))
  if(ok){check.value=null;detail.value='';photos.value=[];ElMessage.success('进展已记入履历')}
}
</script>
<template>
  <div ref="container" class="progress-wrap" @input="error=''">
    <div class="qflex progress-entry" :inert="!!disabled">
      <PhotoEditor compact v-model="detail" v-model:images="photos" label="最新进展" :placeholder="disabled?'请先保存或取消当前操作，再记录进展':'填写最新进展，例如试产安排、送样时间或复测情况'"/>
      <ElSelect v-if="schedule" v-model="check" clearable aria-label="进展验证阶段" placeholder="安排验证阶段" style="width:146px">
        <ElOption v-for="(name,n) in project.phases" :key="name" :value="n" :label="name" :disabled="n<project.stage"/>
      </ElSelect>
      <ElButton v-if="dirty" size="small" @click="clearProgress">放弃进展</ElButton>
      <ElButton type="primary" plain :disabled="!!pendingImages||!!disabled" @click="save">记录进展</ElButton>
    </div>
    <small v-if="error" role="alert">{{error}}</small>
  </div>
</template>
<style scoped>
.progress-entry{margin:8px 0}
.progress-entry .el-button{height:39px}
small[role=alert]{color:#b63126}
</style>
