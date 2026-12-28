<script setup>
import {ElCheckboxGroup,ElCheckbox,ElFormItem,ElInput,ElDatePicker} from 'element-plus'
const model=defineModel()
defineProps(['current'])
</script>
<template>
 <p>公司统一日历 · 北京时间　{{current?'V'+current.version+' · '+current.author:'尚未配置'}}</p>
 <div class="dates">
   <ElFormItem label="生效起日"><ElDatePicker v-model="model.from" type="date" value-format="YYYY-MM-DD" :clearable="false"/></ElFormItem>
   <ElFormItem label="有效至"><ElDatePicker v-model="model.to" type="date" value-format="YYYY-MM-DD" :clearable="false"/></ElFormItem>
 </div>
 <ElFormItem label="常规工作日">
  <ElCheckboxGroup v-model="model.week"><ElCheckbox v-for="(name,i) in ['一','二','三','四','五','六','日']" :key="i" :value="(i+1)%7">周{{name}}</ElCheckbox></ElCheckboxGroup>
 </ElFormItem>
 <ElFormItem label="休息日"><ElDatePicker v-model="model.off" type="dates" value-format="YYYY-MM-DD" placeholder="多选公司休息日" @clear="model.off=[]"/></ElFormItem>
 <ElFormItem label="补班日"><ElDatePicker v-model="model.on" type="dates" value-format="YYYY-MM-DD" placeholder="多选公司补班日" @clear="model.on=[]"/></ElFormItem>
 <ElFormItem label="公司通知依据"><ElInput v-model.trim="model.notice" maxlength="240" placeholder="填写通知编号或名称"/></ElFormItem>
 <p>保存后整份日历立即生效。请覆盖今天及后续工作日，已有检验的截止时间保持不变。</p>
</template>
<style scoped>
.dates{display:flex;gap:12px;flex-wrap:wrap}
.el-checkbox{margin-right:14px}
</style>
