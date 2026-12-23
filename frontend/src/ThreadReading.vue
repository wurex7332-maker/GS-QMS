<script setup>
import {ElInput} from 'element-plus'
import {threadText} from './iqc'
defineProps({id:String,label:String,value:[String,Number,Object],readonly:Boolean})
defineEmits(['update:value'])
</script>
<template>
  <div class="thread-reading">
    <span v-if="readonly" class="original">{{threadText(value)||'—'}}</span>
    <ElInput v-else :id="id" class="measure-value" type="text" :model-value="threadText(value)"
      @update:model-value="$emit('update:value',$event)" :aria-label="label"
      :title="threadText(value)" placeholder="填写实际结果"/>
  </div>
</template>
<style scoped>
.thread-reading :deep(.el-input__inner){font:14px 'Microsoft YaHei',sans-serif}
.original{white-space:pre-wrap;overflow-wrap:anywhere}
</style>
