<script setup>
import {computed} from 'vue'
import {ElTable,ElTableColumn,ElTag} from 'element-plus'
const props=defineProps({items:Array})
const colors={新增:'success',修改:'warning',删除:'danger'}
const counts=computed(()=>Object.keys(colors).map(type=>({type,n:props.items.filter(r=>r.type===type).length})))
</script>
<template>
 <div class="changes">
  <div class="summary"><strong>变更明细</strong>
   <ElTag v-for="{type,n} in counts" :key="type" :type="colors[type]" size="small">{{type}} {{n}} 项</ElTag>
  </div>
  <ElTable v-if="items.length" :data="items" max-height="310" size="small">
   <ElTableColumn label="变更" width="75"><template #default="{row}"><ElTag :type="colors[row.type]" size="small">{{row.type}}</ElTag></template></ElTableColumn>
   <ElTableColumn prop="title" label="检验项目 / 字段" min-width="134"/>
   <ElTableColumn label="修改前" min-width="210"><template #default="{row}">{{row.before||'—'}}</template></ElTableColumn>
   <ElTableColumn label="修改后" min-width="210"><template #default="{row}">{{row.after||'—'}}</template></ElTableColumn>
  </ElTable>
 </div>
</template>
<style scoped>
.changes{padding:10px 0}.summary{display:flex;align-items:center;gap:8px;margin-bottom:8px}
</style>
