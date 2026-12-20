<script setup>
import { ElButton, ElTable, ElTableColumn, ElTag } from 'element-plus'
defineProps({ rows:Array, library:Boolean })
const emit=defineEmits(['open'])
const action=(row,library)=>library?'查看完整报告':row.todo?'查看并签核':'查看详情'
</script>

<template>
  <ElTable :data="rows" class="list-table" row-key="report.id">
    <ElTableColumn label="初检单 / 批次" min-width="145">
      <template #default="{row}"><b class="mono">{{ row.report.id }}</b><small>{{ row.report.lot }}</small></template>
    </ElTableColumn>
    <ElTableColumn label="零件 / 料号" min-width="112">
      <template #default="{row}"><b>{{ row.report.part }}</b><small>{{ row.report.code }}</small></template>
    </ElTableColumn>
    <ElTableColumn label="初检结论" width="105">
      <template #default="{row}"><ElTag type="danger">{{ row.report.result }}</ElTag></template>
    </ElTableColumn>
    <ElTableColumn label="特采单 / 情况" min-width="144">
      <template #default="{row}"><b>{{ row.sheet?.id || '未发起' }}</b><small>{{ row.reason }}</small></template>
    </ElTableColumn>
    <ElTableColumn label="签核进度" min-width="140">
      <template #default="{row}"><ElTag :type="row.tone">{{ row.status }}</ElTag><small>{{ row.count }}</small></template>
    </ElTableColumn>
    <ElTableColumn label="等待人员 / 处理情况" min-width="182">
      <template #default="{row}">{{ row.summary }}</template>
    </ElTableColumn>
    <ElTableColumn label="操作" width="135" align="center">
      <template #default="{row}"><ElButton :type="row.todo&&!library?'primary':'default'" @click="emit('open',row.report.id)">{{ action(row,library) }}</ElButton></template>
    </ElTableColumn>
  </ElTable>
  <div v-for="row in rows" :key="row.report.id" class="list-card">
    <div class="line"><b>{{ row.report.id }} · {{ row.report.part }}</b><ElTag :type="row.tone">{{ row.status }} {{ row.count }}</ElTag></div>
    <small>{{ row.report.lot }} · 初检{{ row.report.result }}</small>
    <p>{{ row.sheet?.id || '未发起特采' }} · {{ row.reason }}</p>
    <div class="line"><small>{{ row.summary }}</small>
      <ElButton :type="row.todo&&!library?'primary':'default'" @click="emit('open',row.report.id)">{{ action(row,library) }}</ElButton>
    </div>
  </div>
</template>
