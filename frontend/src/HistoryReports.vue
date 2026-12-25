<script setup>
import {ref,computed,nextTick,watch} from 'vue'
import {ElButton,ElInput,ElTable,ElTableColumn,ElRadioGroup,ElRadioButton,ElSelect,ElOption,ElDatePicker,ElTag,ElPagination} from 'element-plus'
import {ArrowLeft,Search} from '@element-plus/icons-vue'
import {last,statusOf,tone,workMatches,inspectionClosed} from './iqc'

import Report from './Report.vue'
const props=defineProps({batches:Array,context:Object})
const emit=defineEmits(['detail','desk'])
const filters=()=>({text:'',supplier:'',dates:[],inspector:'',result:'',state:'全部报告'})
const f=ref(filters()),selected=ref(null),page=ref(1)
const lastRow=ref('')
const listHost=ref(null)
const tableScroll=()=>listHost.value?.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')
const popup=()=>props.context&&listHost.value?.closest('.el-dialog__body')
let y=0,x=0
function view(batch){
  y=props.context?popup()?.scrollTop||0:window.scrollY
  x=tableScroll()?.scrollLeft||0
  lastRow.value=batch.id
  selected.value=batch
  emit('detail',true)
  nextTick(()=>props.context?popup()?.scrollTo(0,0):window.scrollTo(0,0))
}
function back(){
  selected.value=null
  emit('detail',false)
  nextTick(()=>{
    tableScroll()?.scrollTo(x,0)
    if(props.context)popup()?.scrollTo(0,y)
    else window.scrollTo(0,y)
  })
}
const rows=computed(()=>props.batches.filter(b=>b.records.length&&(!props.context||b.code===props.context.code&&b.id!==props.context.id)).map(batch=>{
 const r=last(batch),first=batch.records[0]
 const decisions=batch.records.flatMap(r=>r.actions||[]).filter(e=>e.effective)
 const effective=decisions.at(-1)?.effective||''
 const signed=batch.records.flatMap(r=>{
   const events=r.actions||[]
   const dual=events.some(e=>e.type==='sign'&&e.effective==='特采')
   return events.filter(e=>e.type==='sign'?dual&&e.result==='特采':e.effective==='特采').map(e=>e.person)
 })
 return {batch,time:r.time||'',inspector:r.inspector||'历史未记录',initial:first.decision,effective,status:statusOf(batch)==='草稿'?'复检中':statusOf(batch),signed:[...new Set(signed)].join('、'),active:workMatches(batch,'全部'),closed:inspectionClosed(batch)}
}).sort((a,b)=>b.time.localeCompare(a.time)))
const suppliers=computed(()=>[...new Set(rows.value.map(r=>r.batch.supplier))])
const inspectors=computed(()=>[...new Set(rows.value.flatMap(r=>r.batch.records.map(s=>s.inspector||'历史未记录')))])
const filtered=computed(()=>rows.value.filter(({batch,effective})=>{
 const q=f.value
 if(q.supplier&&batch.supplier!==q.supplier||q.result&&effective!==q.result)return false
 const match=[batch.id,batch.code,batch.name,batch.supplier,...batch.records.map(r=>r.id)].join(' ').toLowerCase().includes(q.text.trim().toLowerCase())
 return match&&batch.records.some(r=>(!q.inspector||(r.inspector||'历史未记录')===q.inspector)&&
 (!q.dates?.length||r.time?.slice(0,10)>=q.dates[0]&&r.time?.slice(0,10)<=q.dates[1]))
}))
const list=k=>filtered.value.filter(r=>k==='全部报告'||(k==='处理中'?r.active:r.closed))
const visible=computed(()=>list(f.value.state))
watch(f,()=>page.value=1,{deep:true})
</script>
<template>
 <div class="history-reports">
  <section ref="listHost" v-show="!selected" class="ledger">
    <div class="filters">
      <ElDatePicker v-if="!context" type="daterange" v-model="f.dates" value-format="YYYY-MM-DD" range-separator="至" start-placeholder="检验起日" end-placeholder="检验止日" style="max-width:260px"/>
      <ElInput v-model="f.text" :prefix-icon="Search" placeholder="批次、报告号、料号或品名" aria-label="搜索历史报告" clearable style="width:240px"/>
      <ElSelect v-model="f.supplier" clearable filterable placeholder="全部供应商" style="width:148px"><ElOption v-for="s in suppliers" :key="s" :value="s"/></ElSelect>
      <ElSelect v-model="f.inspector" clearable placeholder="全部检验员" style="width:145px"><ElOption v-for="s in inspectors" :key="s" :value="s"/></ElSelect>
      <ElSelect v-model="f.result" placeholder="全部处置" clearable style="width:118px"><ElOption v-for="s in ['接受入库','特采','挑选','加工','退货']" :key="s" :value="s"/></ElSelect>
      <ElButton @click="f=filters()">重置</ElButton>
    </div>
    <div class="tabs">
      <ElRadioGroup v-model="f.state"><ElRadioButton v-for="k in ['全部报告','已完成','处理中']" :key="k" :value="k">{{k}} {{list(k).length}}</ElRadioButton></ElRadioGroup>
      <small>按批次展示正式报告 · 不含未检及初检草稿</small>
    </div>
    <ElTable :row-class-name="({row})=>row.batch.id===lastRow?'returned-row':''" :data="visible.slice((page-1)*10,page*10)" empty-text="没有匹配的正式检验报告">
      <ElTableColumn label="最近检验时间" min-width="130"><template #default="{row}">{{row.time.slice(0,10)}}<small>{{row.time.slice(11)}}</small></template></ElTableColumn>
      <ElTableColumn label="批次 / 报告数" min-width="145"><template #default="{row}"><b>{{row.batch.id}}</b><small>{{row.batch.records.length}} 份</small></template></ElTableColumn>
      <ElTableColumn v-if="!context" label="零件 / 料号" min-width="102"><template #default="{row}">{{row.batch.name}}<small>{{row.batch.code}}</small></template></ElTableColumn>
      <ElTableColumn label="供应商" prop="batch.supplier" min-width="108"/>
      <ElTableColumn label="最近检验员" prop="inspector" min-width="117"/>
      <ElTableColumn label="初检结论" min-width="98"><template #default="{row}"><b :class="tone(row.initial)">{{row.initial}}</b></template></ElTableColumn>
      <ElTableColumn label="有效处置" min-width="92"><template #default="{row}">{{row.effective||'—'}}</template></ElTableColumn>
      <ElTableColumn label="批次状态" min-width="99"><template #default="{row}"><ElTag :type="tone(row.status)" size="small">{{row.status}}</ElTag></template></ElTableColumn>
      <ElTableColumn label="特采签署人" min-width="122"><template #default="{row}">{{row.signed||'—'}}</template></ElTableColumn>
      <ElTableColumn label="操作" width="113" align="center" fixed="right"><template #default="{row}"><ElButton size="small" @click="view(row.batch)">{{context?'查看详情':'查看报告'}}</ElButton></template></ElTableColumn>
    </ElTable>
    <ElPagination class="pager" v-model:current-page="page" :page-size="10" :total="visible.length" layout="total, prev, pager, next"/>
  </section>
  <template v-if="selected">
    <div class="back-line">
    <ElButton v-if="!context" size="small" :icon="ArrowLeft" @click="emit('desk')">返回 IQC 工作台</ElButton>
    <ElButton size="small" :icon="ArrowLeft" @click="back">{{context?'返回同料号列表':'返回查询结果'}}</ElButton>
    </div>
    <Report :batch="selected" :batches="batches" :embedded="!!context" read-only/>
  </template>
 </div>
</template>
<style scoped>
.filters,.tabs{padding:14px 18px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.tabs{justify-content:space-between;padding-top:0}
:deep(.returned-row td.el-table__cell){background:#ebf5ff}
.pager{justify-content:flex-end;padding:12px 20px}
.history-reports{min-width:0}.ledger{background:white;border-radius:9px;border:1px solid var(--line);overflow:hidden}
.back-line{margin-bottom:12px}@media print{.back-line,.filters,.tabs,.ledger{display:none!important}}
</style>
