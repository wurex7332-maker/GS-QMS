<script setup>
import {ref,nextTick} from 'vue'
import {ElTag,ElInput,ElButton} from 'element-plus'
import {Close} from '@element-plus/icons-vue'

// The editor owns all draft state so a temporary authority check can preserve
// an unfinished rename. The label is never used as a key or an identity.
const props=defineProps({draft:Object,disabled:Boolean})
const emit=defineEmits(['remove','invalid'])
const input=ref()
const tokens=value=>value.split(/[,，、\r\n\t]+/).map(v=>v.trim()).filter(Boolean)
function clear(){
  props.draft.editIndex=null
  props.draft.modelText=''
}
function finish(){
  if(props.disabled)return false
  const {models,modelText,editIndex}=props.draft
  // A stored name can itself contain separators. Only new entries use bulk parsing.
  if(editIndex!==null){
    const value=modelText.trim()
    if(value===models[editIndex].name||!value){clear();return true}
    if(value.length>100||/[\u0000-\u001f]/.test(value)){
      emit('invalid','改名时请只输入一个型号，最多 100 字，不能换行')
      return false
    }
    models[editIndex].name=value
    clear()
    return true
  }
  const labels=tokens(modelText)
  if(labels.some(v=>v.length>100)){
    emit('invalid','每个型号最多 100 字')
    return false
  }
  if(models.length+labels.length>200){
    emit('invalid','一个项目最多保留 200 个适用型号')
    return false
  }
  for(const name of labels)models.push({name})
  clear()
  return true
}
async function edit(index){
  if(!finish())return
  props.draft.editIndex=index
  props.draft.modelText=props.draft.models[index].name
  await nextTick()
  input.value?.select()
}
function keydown(event){
  if(event.isComposing||event.keyCode===229||props.disabled)return
  if(event.key==='Escape'&&props.draft.editIndex!==null){
    event.stopPropagation()
    clear()
  }
  if(event.key==='Enter'){
    event.preventDefault()
    finish()
  }
}
function change(value){
  if(props.draft.editIndex===null&&/[,，、]$/.test(value))finish()
}
function paste(event){
  const text=event.clipboardData?.getData('text/plain')
  if(!text||props.disabled)return
  event.preventDefault()
  const {value,selectionStart,selectionEnd}=event.target
  if(props.draft.editIndex!==null&&/[\r\n\t]/.test(text.trim())){
    emit('invalid','改名时只能粘贴一个型号，请先结束改名再批量添加')
    return
  }
  props.draft.modelText=value.slice(0,selectionStart)+text.trim()+value.slice(selectionEnd)
  finish()
}
defineExpose({finish})
</script>
<template>
  <div class="qe-model-box" :class="{'is-disabled':disabled}">
    <ElTag v-for="(item,index) in draft.models" :key="item.id??index" size="small"
      :effect="draft.editIndex===index?'dark':'light'">
      <ElButton link :disabled="disabled" :title="'改名 · '+item.name" @click="edit(index)">{{item.name}}</ElButton>
      <ElButton link :disabled="disabled" :icon="Close" aria-label="移除型号" :title="'移除型号 · '+item.name"
        @click="finish()&&emit('remove',index)"/>
    </ElTag>
    <ElInput ref="input" v-model="draft.modelText" :disabled="disabled"
      :aria-label="draft.editIndex===null?'添加适用型号':'修改适用型号'"
      :placeholder="draft.editIndex===null?'输入或粘贴型号':'输入新名称'"
      @paste="paste" @keydown="keydown" @input="change" @blur="finish"/>
    <small>{{draft.models.length}} 个型号</small>
  </div>
</template>
<style scoped>
.qe-model-box{display:flex;align-items:center;flex-wrap:wrap;gap:6px;width:100%;padding:5px 8px;background:white;
  box-shadow:inset 0 0 0 1px var(--el-border-color);border-radius:4px;max-height:132px;overflow:auto}
.qe-model-box:focus-within{box-shadow:inset 0 0 0 1px var(--el-color-primary)}
.qe-model-box.is-disabled{background:var(--el-disabled-bg-color)}
.qe-model-box .el-input{flex:1 1 155px;min-width:120px;height:28px}
.qe-model-box :deep(.el-input__wrapper){padding:0 3px;box-shadow:none;background:transparent}
.qe-model-box .el-tag{height:auto;min-height:24px;max-width:100%;padding:0 5px}
.qe-model-box :deep(.el-tag__content){display:flex;align-items:center;gap:4px;min-width:0}
.qe-model-box .el-button{font-size:13px;margin:0;color:inherit;padding:2px;white-space:normal;overflow-wrap:anywhere;line-height:18px;min-width:0}
.qe-model-box .el-button:last-child{flex:none}
.qe-model-box .el-button:focus-visible{outline:1px solid currentColor}
.qe-model-box small{margin-left:auto}
</style>
