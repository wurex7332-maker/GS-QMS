<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElTag,ElImage} from 'element-plus'
import {ArrowLeft} from '@element-plus/icons-vue'
import LedgerFiles from './LedgerFiles.vue'
import LedgerTrail from './LedgerTrail.vue'
import {issueNumber} from './model.js'
const props=defineProps(['groups','project','tones','user','columns'])
defineEmits(['back','inspect'])
const selected=ref('')
const matching=computed(()=>props.groups.filter(g=>g.length>1&&!g.at(-1).voided))
const rows=computed(()=>matching.value.flat())
const active=computed(()=>matching.value.find(g=>g[0].id===selected.value)||matching.value[0])
const output=computed(()=>[...props.columns.filter(c=>c[0]!=='state'),['state','当时状态',110,false]])
</script>
<template>
  <section class="repeat-view">
    <div class="qstrip qflex">
      <ElButton :icon="ArrowLeft" @click="$emit('back')">返回原筛选</ElButton>
      <h2>再次发生明细</h2><ElTag>{{matching.length}} 个问题</ElTag>
      <small>再次发生 {{rows.length-matching.length}} 次，含首次共 {{rows.length}} 行</small>
      <div class="qright qflex"><LedgerFiles :project="project" :user="user" :columns="output" :rows="rows" :editable="false"/></div>
    </div>
    <ElTable :data="rows" row-key="serial" max-height="380" scrollbar-always-on
      :row-class-name="({row})=>row.id===active?.[0].id&&!row.historical?'highlight':''" @row-click="row=>selected=row.id"
      empty-text="本项目尚无再次发生记录">
      <ElTableColumn label="NO" width="84" fixed><template #default="{row}"><ElButton link type="primary">{{row.serial===issueNumber(row)?row.serial:'↳ '+row.serial}}</ElButton></template></ElTableColumn>
      <ElTableColumn label="发生类型" width="104"><template #default="{row}"><ElTag :type="row.serial===issueNumber(row)?'info':'primary'">{{row.serial===issueNumber(row)?'首次发现':'再次发生'}}</ElTag></template></ElTableColumn>
      <ElTableColumn label="问题点说明" min-width="185"><template #default="{row}"><div class="qflex">
        <ElImage v-if="row.pictures?.length" class="qthumb" :src="row.pictures[0]" fit="cover" :preview-src-list="row.pictures" preview-teleported/><b>{{row.title}}</b>
      </div></template></ElTableColumn>
      <ElTableColumn v-for="[key,label,width] in [['phase','阶段',75],['cause','原因分析',147],['plan','改善措施',162],['owner','负责人',85],['actual','实际完成日期',125]]"
        :key="key" :label="label" :min-width="width"><template #default="{row}">{{row[key]||'—'}}</template></ElTableColumn>
      <ElTableColumn label="当时状态" width="110"><template #default="{row}"><ElTag :type="tones[row.state]">{{row.state}}</ElTag></template></ElTableColumn>
      <ElTableColumn label="操作" width="118" fixed="right"><template #default="{row}">
        <small v-if="row.historical">历史 · 只读</small><ElButton v-else link type="primary" @click="$emit('inspect',row)">查看履历</ElButton>
      </template></ElTableColumn>
    </ElTable>
    <div class="qstrip qflex"><small>含当前已结案的问题。按最新一次状态统计，历史行仅供对照。</small></div>
  </section>
  <LedgerTrail v-if="active" :key="active[0].id" :group="active" :selected="active.at(-1).serial" :tones="tones" :project="project" :user="user" :readonly="true" @inspect="$emit('inspect',$event)"/>
</template>
<style scoped>
.repeat-view :deep(.highlight){--el-table-tr-bg-color:#ebf5ff}
.repeat-view :deep(.el-table__row){cursor:pointer}
</style>
