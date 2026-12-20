<script setup>
import {ElInput} from 'element-plus'
import {threadText} from './iqc'
defineProps({label:String,value:[String,Number,Object]})
defineEmits(['update:value'])
</script>
<template>
  <ElInput class="measure-value thread-reading" type="text" :model-value="threadText(value)"
    @update:model-value="$emit('update:value',$event)" :aria-label="label"
    :title="threadText(value)" placeholder="数字或文字"/>
</template>
<style scoped>
.thread-reading :deep(.el-input__inner){font:14px 'Microsoft YaHei',sans-serif}
</style>
