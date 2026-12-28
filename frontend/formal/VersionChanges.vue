<script setup>
import {computed,ref,watch} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {totals} from './standards'

const props=defineProps({items:{type:Array,required:true}})
const counts=computed(()=>totals(props.items))
const colors={新增:'success',修改:'warning',删除:'danger'}
const expanded=ref(new Set())
watch(()=>props.items,()=>expanded.value.clear())
function toggle(index){
  if(expanded.value.has(index))expanded.value.delete(index)
  else expanded.value.add(index)
}
</script>
<template>
  <div class="version-changes">
    <div class="summary">
      <b>变更明细</b>
      <template v-if="items.length">
        <ElTag type="success" size="small">新增 {{counts.added}} 个检验点</ElTag>
        <ElTag type="warning" size="small">修改 {{counts.modified}} 个检验点<span v-if="counts.fields">，涉及 {{counts.fields}} 个字段</span></ElTag>
        <ElTag type="danger" size="small">删除 {{counts.removed}} 个检验点</ElTag>
        <span v-if="counts.header">模板信息 {{counts.header}} 项</span>
      </template>
      <span v-else>暂无变更</span>
    </div>
    <ElTable v-if="items.length" :data="items" max-height="290" size="small">
      <ElTableColumn label="变更" width="74"><template #default="{row}">
        <ElTag :type="colors[row.type]" size="small">{{row.type}}</ElTag>
      </template></ElTableColumn>
      <ElTableColumn label="点号" width="68"><template #default="{row}">{{row.no||'—'}}</template></ElTableColumn>
      <ElTableColumn label="检验项目" prop="title" min-width="126"/>
      <ElTableColumn label="变更字段" min-width="146">
        <template #default="{row,$index}">
          {{row.field}}
          <ElButton v-if="row.original" size="small" class="raw" :aria-expanded="expanded.has($index)" @click="toggle($index)">
            {{expanded.has($index)?'收起原文':'查看原文'}}
          </ElButton>
        </template>
      </ElTableColumn>
      <ElTableColumn v-for="(key,i) in ['before','after']" :key="key" :label="i?'修改后':'修改前'" min-width="152">
        <template #default="{row,$index}">
          <span :class="{updated:i&&row.after}">{{row[key]||'—'}}</span>
          <div v-if="row.original&&expanded.has($index)" class="source">原文 · {{row.original[i]}}</div>
        </template>
      </ElTableColumn>
    </ElTable>
  </div>
</template>
<style scoped>
.version-changes{margin:14px 0}
.summary{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px}
.summary>span:not(.el-tag),.source{font-size:13px;color:#526782}
.updated{font-weight:600;color:#193f65}
.raw{margin:2px 0 2px 5px}
</style>
