<script setup>
import {ref} from 'vue'
import {ElRadioGroup,ElRadioButton} from 'element-plus'
import Pictures from './Pictures.vue'
const props=defineProps({entry:Object})
const slots=[['pictures','问题图'],['causeImages','原因图'],['images','对策图'],['proofImages','验证图']]
const active=ref('pictures'),picker=ref()
defineExpose({add:files=>picker.value?.add(files)})
</script>
<template>
  <div class="photo-edit">
    <ElRadioGroup v-model="active" size="small" aria-label="图片归属">
      <ElRadioButton v-for="[key,label] in slots" :key="key" :value="key">{{label}} {{entry[key]?.length||0}}</ElRadioButton>
    </ElRadioGroup>
    <Pictures ref="picker" :key="active" v-model="props.entry[active]"/>
  </div>
</template>
<style scoped>
.photo-edit{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:6px 12px;background:#f4f8fd}
.photo-edit :deep(.qepics){flex:1;padding:5px 10px;min-width:285px}
.photo-edit :deep(.qepics>div),.photo-edit :deep(.el-image){height:42px}
.photo-edit :deep(.el-image){width:65px}
</style>
