<script setup>
import {computed,inject,ref,defineAsyncComponent} from 'vue'
import {ElButton,ElTag} from 'element-plus'
import {ElDialog} from './iqcDialog'
import {Clock,ChatLineSquare} from '@element-plus/icons-vue'
import {actorKey,isIqc} from './disposition'
import {complaintKey} from './complaints'
import ComplaintRecords from './ComplaintRecords.vue'
const HistoryReports=defineAsyncComponent(()=>import('./HistoryReports.vue'))
const props=defineProps({batch:Object,batches:Array})
const actor=inject(actorKey),{complaints}=inject(complaintKey)
const open=ref('')
const process={'GS-1001':'右轴承位有毛刺','GS-1002':'配合偏紧','GS-1006':'外径偏大'}
const cases=computed(()=>complaints.value.filter(c=>c.code===props.batch.code))
const alerts=computed(()=>cases.value.filter(c=>isIqc(actor.value)?c.inspect:c.sign))
const history=computed(()=>props.batches.filter(b=>b.id!==props.batch.id&&b.code===props.batch.code&&b.records.length))
</script>
<template>
 <div class="part-alerts" :class="{attention:alerts.length||process[batch.code]}">
   <ElTag size="small" :type="alerts.length?'warning':'info'">料号提醒 · 模拟</ElTag>
   <div class="warnings">
     <div v-for="item in alerts" :key="item.id">客诉 · {{item.issue}}　{{item.hint}}</div>
     <span v-if="process[batch.code]">后制程 · {{process[batch.code]}}</span>
     <span v-else-if="!alerts.length">暂无当前提醒</span>
   </div>
   <ElButton size="small" :icon="Clock" @click="open='history'">检验历史（{{history.length}}）</ElButton>
   <ElButton size="small" :icon="ChatLineSquare" @click="open='cases'">客户投诉（{{cases.length}}）</ElButton>
 </div>
 <ElDialog v-if="open==='history'" :model-value="true" :title="batch.code+' · '+batch.name+'　同料号检验历史'" width="min(1280px,96vw)" top="4vh" append-to-body class="iqc-lookup" @close="open=''">
  <HistoryReports :batches="batches" :context="batch"/>
  <template #footer><ElButton @click="open=''">返回当前检验</ElButton></template>
 </ElDialog>
 <ComplaintRecords v-if="open==='cases'" :context="batch" :batches="batches" @close="open=''"/>
</template>
<style>
.el-dialog.iqc-lookup .el-dialog__header{background:white;color:#18364f;border-bottom:1px solid #e0ebf3;padding:6px 0 14px}
.el-dialog.iqc-lookup .el-dialog__title{color:#18364f}
.el-dialog.iqc-lookup .el-dialog__body{padding:10px 6px;max-height:73vh;overflow:auto}
</style>
<style scoped>
.part-alerts{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#eaf2fc;margin:0 0 7px;padding:6px 14px;border-radius:6px;font-size:13px}
.attention{background:#fff6e4;color:#77480b}
.warnings{flex:1;min-width:240px;overflow-wrap:anywhere;max-height:4.5em;overflow:auto;line-height:1.5}
.part-alerts .el-button{margin:0}
</style>
