<script setup>
import {computed} from 'vue'
import {ElTable,ElTableColumn,ElTag} from 'element-plus'
import LabelHistory from './LabelHistory.vue'
import PurchaseTrace from './PurchaseTrace.vue'
import Flow01Trace from './Flow01Trace.vue'
import VisualCheck from '../src/VisualCheck.vue'
import VisualPhotos from '../src/VisualPhotos.vue'
import {version,title,requirement} from './standards'
import {gaugeLegend} from '../src/iqcReading'
import {beijing} from './paperRows'

const props=defineProps({report:{type:Object,required:true}})
const points=computed(()=>props.report.body?.points.filter(p=>!p.retained)??[])
const kept=computed(()=>props.report.body?.points.filter(p=>p.retained)??[])
const width=computed(()=>Math.max(0,...points.value.map(p=>p.values.length)))
const results=computed(()=>new Map(props.report.system?.rows.map(r=>[r.row,r.samples])))
function summary(p){
  const states=results.value.get(p.row)
  const failures=states.filter(isBad)
  return failures.length?failures[0]+' '+failures.length:states.find(v=>v!=='正常')||'正常'
}
const isBad=v=>['超差','异常'].includes(v)
</script>
<template>
<section class="initial-report" aria-label="初检正式报告">
  <div class="strip">
    <b>初检结论</b><strong :class="{bad:report.decision==='不合格'}">{{report.decision}}</strong>
    <ElTag :type="report.status==='待处置'?'warning':'primary'">{{report.status}}</ElTag>
    <span v-if="report.flow?.effective">生效处置　{{report.flow.effective}}</span>
    <span v-if="report.labeling?.label">{{report.status==='待贴标'?'应贴':'已贴'}} · {{report.labeling.label}}</span>
    <strong v-if="report.status==='已完成'" class="completed">本批检验已完成</strong>
    <span>检验员　{{report.inspector}}</span><span>提交时间　{{beijing(report.submitted)}}</span>
  </div>
  <slot v-if="report.decision==='合格'" name="label"/>
  <div class="facts">
    <span>主报告号 / 批次　<b>{{report.paper.lot}}</b></span><span>初检报告号　<b>{{report.number}}</b></span>
    <span>收货单号　<b>{{report.paper.number}}</b></span><span>收货厂区　{{report.siteName}}</span>
    <span>料号　{{report.paper.code}}</span><span>供应商　{{report.paper.supplier}}</span>
    <span>数量　{{report.paper.quantity}} 件</span><span>来料日期　{{report.paper.received}}</span>
    <template v-if="!report.limited">
      <span>检验依据　{{report.body.basis}} {{report.body.drawing}} · {{report.body.revision}}</span>
      <span>检验模板　{{report.templateVersion?version(report.templateVersion):'本批手工建点'}}</span>
      <span>进入初检　{{beijing(report.started)}}</span><span>初检截止　{{beijing(report.due)}}</span>
    </template>
  </div>
  <template v-if="report.limited">
    <div v-if="report.defect!==null"><b>不良描述</b>　{{report.defect||'—'}}
      <VisualPhotos v-if="report.photos.length" :data="{photos:report.photos,note:report.defect}" round="初检"/>
    </div>
  </template>
  <template v-else>
    <div>
      <h2>检验点与实测数据 <small>{{points.length}} 个检验点</small></h2>
      <ElTable :data="points" row-key="row" max-height="485">
        <ElTableColumn label="点号" prop="no" fixed width="66"/>
        <ElTableColumn label="项目 / 标准与限值" fixed min-width="175"><template #default="{row}">
          <b>{{title(row)}}</b><small>{{requirement(row)}}</small>
          <small v-if="row.original&&row.name">{{row.original}}</small>
          <small v-if="row.readingMode">{{row.readingMode}}</small>
        </template></ElTableColumn>
        <ElTableColumn label="量具" prop="tool" min-width="94"/>
        <ElTableColumn v-for="n in width" :key="n" :label="'样板 '+n" min-width="104" align="center">
          <template #default="{row}"><span class="raw" :class="{bad:isBad(results.get(row.row)[n-1])}">{{row.values[n-1]??'—'}}</span></template>
        </ElTableColumn>
        <ElTableColumn label="备注" min-width="128"><template #default="{row}">{{row.remark||'—'}}</template></ElTableColumn>
        <ElTableColumn label="判别" width="102" align="center" fixed="right"><template #default="{row}">
          <strong :class="{bad:results.get(row.row).some(isBad)}">{{summary(row)}}</strong>
        </template></ElTableColumn>
      </ElTable>
      <details v-if="kept.length"><summary>保留记录（{{kept.length}}）· 不参与本轮判别</summary>
        <p v-for="p in kept" :key="p.row" class="raw">{{title(p)}}　{{requirement(p)}}　{{p.tool}}　{{p.values.map((v,i)=>'样板 '+(i+1)+' '+(v||'—')).join('　')}}　{{p.remark}}</p>
      </details>
    </div>
    <VisualCheck :qty="report.paper.quantity" round="初检" :data="{...report.body.visual,code:report.system.code,recommended:report.system.recommended}"/>
    <Flow01Trace v-if="report.flow" :report="report"/>
    <div v-else>
      <div class="strip"><b>系统判别</b><span>尺寸超差 {{report.system.over}} 项次</span><span>外观逐件异常 {{report.system.abnormal}} 项次</span></div>
      <p><b>IQC 人工判定</b>　{{report.decision}}　{{report.inspector}}　{{beijing(report.submitted)}}</p>
      <p class="raw"><b>判定说明</b>　{{report.body.note||'—'}}</p>
    </div>
    <small v-if="report.body.points.some(p=>p.readingMode==='通止组合')">{{gaugeLegend}}</small>
  </template>
  <slot v-if="report.decision!=='合格'" name="label"/>
  <LabelHistory :state="report.labeling"/>
  <PurchaseTrace :info="report.flow?.purchase"/>
</section>
</template>
<style scoped>
.initial-report{--pad:18px;max-width:none;margin:0;padding:0;background:transparent;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;min-width:0;color:#173553;font-size:14px;overflow-wrap:anywhere}
.initial-report>div,.initial-report :deep(.visual-check){margin:0;max-width:none;min-width:0;background:white;border-radius:10px;border:1px solid #dce6f0;padding:14px 18px}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(236px,1fr));gap:12px}
.initial-report .strip{display:flex;gap:8px 22px;align-items:center;flex-wrap:wrap;background:#eaf3ff;padding:12px 16px}
.completed{color:var(--el-color-success-dark-2)}
.bad{color:var(--el-color-danger-dark-2)}.raw{white-space:pre-wrap;overflow-wrap:anywhere}
h2{font-size:16px;margin:0 0 12px}small{font-weight:400;color:#526e8d}.initial-report :deep(.cell small){display:block}
.initial-report :deep(.el-table){--el-table-header-bg-color:#f3f7fc;--el-table-text-color:#193851;--el-table-header-text-color:#385575}
details{padding-top:12px}p{margin:10px 0 0}
</style>
