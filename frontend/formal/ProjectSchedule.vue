<script setup>
import {ElTable,ElTableColumn,ElTag} from 'element-plus'
import {stageLane} from './qePlan.js'
defineProps({project:Object,historical:Boolean,inline:Boolean})
function label(name){
  const lane=stageLane(name)
  return lane!==name&&['试产','销售样'].includes(lane)?name+' · '+lane:name
}
</script>
<template>
    <ElTable :data="project.phases" row-key="id" max-height="335" :border="inline" :row-class-name="({$index})=>inline&&$index===project.current?'current-row':''" scrollbar-always-on>
      <ElTableColumn type="index" label="顺序" width="68"/>
      <ElTableColumn label="阶段名称" min-width="120"><template #default="{row}">{{inline?label(row.name):row.name}}</template></ElTableColumn>
      <ElTableColumn label="目标完成日期" min-width="128"><template #default="{row}">{{row.target||(inline?'未设置':'—')}}</template></ElTableColumn>
      <ElTableColumn label="实际结束日期" min-width="128"><template #default="{row}">{{row.end||'—'}}</template></ElTableColumn>
      <ElTableColumn :label="historical?'当时状态':'阶段状态'" width="112">
        <template #default="{$index}">
          <ElTag v-if="$index===project.current" size="small">当前阶段</ElTag>
          <span v-else>{{$index<project.current?'已结束':'未开始'}}</span>
        </template>
      </ElTableColumn>
    </ElTable>
</template>
