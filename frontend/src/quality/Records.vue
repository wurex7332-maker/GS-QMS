<script setup>
import { computed, ref, watch } from 'vue'
import {ElButton,ElTable,ElTableColumn,ElPagination,ElTag} from 'element-plus'
import {ElDialog} from '../iqcDialog'
import { vendors, parts, mm, outside } from './samples'
const props=defineProps({request:Object})
const emit=defineEmits(['close'])
const opened=ref(false)
const report=ref(null)
const page=ref(1)
const rows=computed(()=>props.request?.rows || [])
const part=computed(()=>parts[report.value?.part])
watch(()=>props.request,r=>{
  if(!r)return
  page.value=1
  report.value=r.report || null
  opened.value=true
},{immediate:true})
function back(){
  if (report.value && rows.value.length) report.value=null
  else opened.value=false
}
</script>
<template>
  <ElDialog v-model="opened" width="min(890px, 94vw)" class="quality-records" :title="report?'原始检验报告 · '+report.report:request?.title" @closed="emit('close')">
    <template v-if="report">
      <div class="facts-grid">
        <span>来料批次　{{report.lot}}</span><span>供应商　{{vendors[report.vendor].name}}</span>
        <span>初检日期　{{report.date}}</span><span>检验员　陈敏（演示）</span>
        <span>零件　{{part.code}} · {{part.name}}</span><span>检验依据　DW-{{part.code}} · {{part.version}} 版</span>
      </div>
      <ElTable :data="part.points" row-key="number">
        <ElTableColumn label="项目 / 要求" width="231"><template #default="{row}">{{row.number}} {{row.position}} · {{row.name}}<small>{{mm(row,2)}} ～ {{mm(row,10)}} mm</small></template></ElTableColumn>
        <ElTableColumn v-for="n in 5" :key="n" :label="'样品 '+n" align="center" min-width="92">
          <template #default="{row,$index}">
            <b :class="{out:outside(report.points[$index][n-1]),mark:request?.point===$index && request?.bin===report.points[$index][n-1]}">{{mm(row,report.points[$index][n-1])}}</b>
          </template>
        </ElTableColumn>
      </ElTable>
      <div class="facts-grid">
        <span>原始初检　<ElTag :type="report.initial==='合格'?'success':'danger'">{{report.initial}}</ElTag></span>
        <span>最新处置　<b>{{report.result}}</b></span>
        <span v-if="report.previous">改判前　{{report.previous}}　→　{{report.result}}</span>
      </div>
      <small>独立模拟记录 · 红字为超差值，底色标出所查读数。“—”为缺测。此处只读，不更改原始初检结果。</small>
    </template>
    <div v-show="!report">
      <div class="range">{{request?.context}}　·　共 {{rows.length}} {{request?.bin!=null?'件':'批'}}</div>
      <ElTable max-height="44vh" :data="rows.slice((page-1)*7,page*7)" :row-key="row=>row.lot.report+'-'+row.j" empty-text="当前范围没有明细">
        <ElTableColumn prop="lot.date" label="初检日期" width="121"/>
        <ElTableColumn v-if="request?.overview" label="供应商 / 料号" width="130"><template #default="{row}">{{vendors[row.lot.vendor].name}}<small>{{parts[row.lot.part].code}}</small></template></ElTableColumn>
        <ElTableColumn prop="lot.lot" label="来料批次" min-width="121"/>
        <ElTableColumn v-if="request?.bin!=null" label="样品" width="85"><template #default="{row}">第 {{row.j+1}} 件</template></ElTableColumn>
        <ElTableColumn label="初检" prop="lot.initial" width="95"/>
        <ElTableColumn label="最新有效结果" min-width="158"><template #default="{row}">{{row.lot.result}} <ElTag v-if="row.lot.previous" type="info">原{{row.lot.previous}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="原始报告" width="166"><template #default="{row}"><ElButton size="small" @click="report=row.lot">{{row.lot.report}}</ElButton></template></ElTableColumn>
      </ElTable>
      <ElPagination v-if="rows.length>7" v-model:current-page="page" :page-size="7" :total="rows.length" layout="prev,pager,next"/>
    </div>
    <template #footer><ElButton @click="back">{{report&&rows.length?'返回明细':request?.backLabel || '返回看板'}}</ElButton></template>
  </ElDialog>
</template>
<style>
.quality-records .el-dialog__body{max-height:65vh;overflow-y:auto}
.quality-records .facts-grid{margin:12px 0 18px;display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px;background:#f4f8fc;color:#23425a}
.quality-records .range{margin-bottom:14px}
.quality-records .el-table td.el-table__cell{height:48px}
.quality-records .el-pagination{justify-content:center;margin-top:14px}
.quality-records .out{color:#bf3e31}
.quality-records .mark{background:#ffefd7;box-shadow:0 0 0 5px #ffefd7}
</style>
