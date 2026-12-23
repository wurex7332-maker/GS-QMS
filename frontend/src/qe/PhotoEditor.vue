<script setup>
import {ref} from 'vue'
import {ElInput} from 'element-plus'
import Pictures from './Pictures.vue'
defineProps({label:String,placeholder:String,compact:Boolean,clearable:Boolean})
const text=defineModel({default:''})
const photos=defineModel('images',{default:()=>[]})
const picker=ref(),drag=ref(false)
function paste(e){
  if(!e.clipboardData?.files?.length)return
  e.preventDefault()
  picker.value.add(e.clipboardData.files)
}
function drop(e){
  drag.value=false
  picker.value.add(e.dataTransfer.files)
}
</script>
<template>
  <div class="photo-field" :class="{compact,drag}" @paste.stop="paste" @dragover.prevent.stop="drag=true" @dragleave="drag=false" @drop.prevent.stop="drop">
    <ElInput v-model="text" type="textarea" :aria-label="label" :autosize="{minRows:compact?1:2,maxRows:6}" :placeholder="placeholder||label" resize="none"/>
    <div class="field-bottom">
      <button v-if="clearable&&text" type="button" @click="text=''">清空</button>
      <Pictures ref="picker" :label="label" v-model="photos"/>
    </div>
  </div>
</template>
<style scoped>
.photo-field{display:flex;flex-direction:column;justify-content:space-between;gap:6px;width:100%;min-width:0;background:white;padding:6px 7px;border:1px solid #cfdbe9;border-radius:5px}
.photo-field.compact{flex:1;min-height:40px;flex-direction:row;align-items:center;gap:8px;padding:6px 8px}
.photo-field:focus-within,.photo-field.drag{border-color:#2787ee;box-shadow:0 0 0 1px #288aff20}
.photo-field.drag{background:#e4f2ff}
.photo-field :deep(.el-textarea__inner){padding:0;box-shadow:none;background:transparent;line-height:19px;font-size:13px;color:#203b55}
.compact .el-textarea{flex:1;min-width:75px}
.field-bottom{display:flex;align-items:end;gap:5px}
.field-bottom button{border:0;background:none;font:inherit;font-size:12px;color:#1471cd;cursor:pointer;white-space:nowrap;padding:0}
.field-bottom :deep(.q-pics){flex:1}
.compact .field-bottom{max-width:44%}
</style>
