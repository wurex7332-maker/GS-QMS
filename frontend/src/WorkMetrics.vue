<script setup>
import {ref,computed,inject,watch,onUnmounted,defineAsyncComponent} from 'vue'
import {ElTable,ElTableColumn,ElRadioGroup,ElRadioButton,ElButton,ElDatePicker,ElSelect,ElOption,ElTag} from 'element-plus'
import {InfoFilled,ArrowLeft} from '@element-plus/icons-vue'
import {ElDialog} from './iqcDialog'
import {leadKey,operators} from './lead'
import {actorKey} from './disposition'
import {complaintKey} from './complaints'
import {dayText,statistics,personName,dateRange} from './iqcMetrics'
import MetricRules from './MetricRules.vue'
import TimelinessStrip from './TimelinessStrip.vue'
import WorkLog from './WorkLog.vue'
import {statusOf} from './iqc'
const DetailReport=defineAsyncComponent(()=>import('./Report.vue'))
const props=defineProps({batches:Array})
const {filters,reloadTemplates}=inject(leadKey),actor=inject(actorKey),{complaints,show}=inject(complaintKey)
import {loginKey} from './auth/business'
const auth=inject(loginKey,null)
const leader=computed(()=>actor.value==='leader'&&(!auth||auth.binding?.lead))
const clock=ref(Date.now()),timer=setInterval(()=>clock.value=Date.now(),60000)
onUnmounted(()=>clearInterval(timer))
watch(()=>props.batches,()=>clock.value=Date.now())
const today=computed(()=>dayText(new Date(clock.value)))
const dates=computed(()=>dateRange(filters.range,today.value,filters.dates))
const period=computed(()=>filters.range==='全部'?'全部期间':dates.value[0]===dates.value[1]?dates.value[0]:dates.value.join(' 至 '))
const person=computed(()=>leader.value?'all':actor.value)
const title=id=>id==='all'?'班组合计':personName(id)
const stats=id=>statistics(props.batches,complaints.value,dates.value,id,clock.value)
const summary=computed(()=>stats(person.value))
const people=computed(()=>{
 if(!leader.value)return []
 const ids=filters.person==='all'?[...operators,'unknown','all']:[filters.person]
 return ids.map(id=>({id,m:stats(id)})).filter(({id,m})=>id!=='unknown'||m.total.length||m.closed.length)
})
const metrics={
 started:['新增检验','批','建立时间'],initial:['初检完成','批','提交时间'],repeat:['复检完成','次','提交时间'],total:['完成合计','次','初检 + 复检'],closed:['业务完成','批','最终贴标'],
 due:['检验及时率','','按期初检 / 应完成'],accuracy:['检验准确率','','未被有效投诉 / 报告'],late:['超期','批','含超期未交'],affected:['投诉涉及报告','份','确认计入 · 去重'],
 missing:['缺少计时数据','批','未纳入及时率'],review:['待确认投诉报告','份','未扣减'],pending:['本人待办','批','不含共同待检'],soon:['临近超期','批','剩余 ≤ 12 小时'],overdue:['超期未交','批','仅初检']
}
const cards=['started','initial','repeat','closed','accuracy']
const categories=[
 {key:'due',label:'应完成'},
 {key:'onTime',label:'按时完成'},
 {key:'lateDone',label:'超期完成'},
 {key:'lateOpen',label:'超期未完成'}
]
const categoryName=k=>categories.find(v=>v.key===k)?.label
const outcome={onTime:'按时完成',late:'超期完成',overdue:'超期未完成'}
const columns=['initial','repeat','total','late','due','affected','accuracy']
const detail=ref(null),report=ref(null),rules=ref(false)
const val=(m,k)=>k==='due'?m.timelyRate:k==='accuracy'?m.accuracy:m[k].length
function ratio(m,k){
 if(k==='due'&&m.due.length)return m.timely+' / '+m.due.length
 if(k==='accuracy'&&m.total.length)return m.correct+' / '+m.total.length
 return ''
}
function changeRange(name){
 if(name==='自定义'&&!filters.dates.length)filters.dates=[today.value.slice(0,8)+'01',today.value]
 filters.range=name
}
function inspect(key,id=person.value){
 detail.value={key,id}
 report.value=null
}
const metric=computed(()=>detail.value?.key)
const timed=computed(()=>!!categoryName(metric.value)||metric.value==='late')
const queryTitle=computed(()=>categoryName(metric.value)||metrics[metric.value]?.[0]||'')
const timeColumns=computed(()=>timed.value||['started','missing','soon','overdue','pending'].includes(metric.value))
const caseTitle=computed(()=>report.value?.r?'检验报告 · '+report.value.r.id:'检验进度 · '+report.value?.b.id)

const listStats=computed(()=>detail.value?stats(detail.value.id):summary.value)
const entries=computed(()=>metric.value?listStats.value[metric.value==='accuracy'?'total':metric.value]:[])
const live=k=>['pending','soon','overdue'].includes(k)
const involved=row=>metric.value==='review'?row.linked.filter(c=>!c.assessment||c.assessment==='待确认'):row.included
function closeDetail(){
 if(report.value)report.value=null
 else detail.value=null
}
watch(actor,()=>{rules.value=false;detail.value=report.value=null})
</script>
<template>
<section class="work-stats">
 <div class="stats-head">
  <h2>{{leader?'班组概览':'我的检验'}}</h2>
  <ElRadioGroup size="small" :model-value="filters.range" @change="changeRange" aria-label="统计周期">
   <ElRadioButton v-for="v in ['今日','本周','本月','自定义','全部']" :value="v" :key="v">{{v}}</ElRadioButton>
  </ElRadioGroup>
  <ElDatePicker v-if="filters.range==='自定义'" v-model="filters.dates" type="daterange" value-format="YYYY-MM-DD" range-separator="至" :clearable="false" start-placeholder="统计起日" end-placeholder="统计止日" style="max-width:265px"/>
  <small v-else>{{period}}</small>
  <ElButton size="small" :icon="InfoFilled" @click="reloadTemplates() && (rules=true)">统计口径</ElButton>
  <div class="grow"/><slot/>
 </div>
 <TimelinessStrip :team="leader" :stats="summary" :categories="categories" @inspect="inspect"/>
 <div class="stats-cards">
  <ElButton v-for="k in cards" :key="k" class="stats-card" :class="k" :aria-label="metrics[k][0]+' '+val(summary,k)+metrics[k][1]" @click="inspect(k)">
   <span class="tile"><b>{{leader&&k==='accuracy'?'班组':''}}{{metrics[k][0]}}</b><strong>{{val(summary,k)}} <small>{{metrics[k][1]}}</small></strong>
    <small v-if="k==='accuracy'">{{summary.total.length?ratio(summary,k)+' 份':'暂无报告'}}</small>
   </span>
  </ElButton>
 </div>
 <div :class="{staff:leader}">
 <div class="mini-line">
  <template v-if="leader"><h2>工作量与检验质量</h2><small>工作量按提交日期，及时率按应完成日期</small><div class="grow"/>
    <small>仅筛选明细</small>
    <ElSelect v-model="filters.person" aria-label="筛选检验员" style="width:136px">
     <ElOption label="全部检验员" value="all"/><ElOption v-for="id in operators" :key="id" :value="id" :label="personName(id)"/>
    </ElSelect></template>
  <template v-else>
   <ElButton v-for="k in ['total','pending','soon','overdue']" :key="k" size="small" :class="k" @click="inspect(k)">{{metrics[k][0]}} {{val(summary,k)}} {{metrics[k][1]}}</ElButton>
   <small>待办不限日期</small>
  </template>
  <ElButton v-if="summary.missing.length" size="small" text @click="inspect('missing')">缺少计时数据 {{summary.missing.length}} 批</ElButton>
  <ElButton size="small" text @click="inspect('affected')">有效投诉涉及 {{summary.affected.length}} 份</ElButton>
  <ElButton size="small" v-if="summary.review.length" text @click="inspect('review')">待确认 {{summary.review.length}} 份</ElButton>
 </div>
  <ElTable v-if="leader" :data="people" size="small" :row-class-name="({row})=>row.id==='all'?'sum':row.id===actor?'mine':''">
   <ElTableColumn label="检验员" fixed width="126"><template #default="{row}"><ElButton v-if="row.id!=='unknown'" class="count-btn" size="small" text @click="filters.person=row.id">{{title(row.id)}}</ElButton><b v-else>{{title(row.id)}}</b><ElTag v-if="row.id===actor" size="small">本人</ElTag></template></ElTableColumn>
   <ElTableColumn v-for="k in columns" :key="k" :label="metrics[k][0]" :min-width="k==='affected'?132:['due','accuracy'].includes(k)?157:96" align="center">
    <template #default="{row}"><ElButton text size="small" class="count-btn" :aria-label="title(row.id)+metrics[k][0]" @click="inspect(k,row.id)">{{val(row.m,k)}}<span v-if="ratio(row.m,k)">（{{ratio(row.m,k)}}）</span></ElButton></template>
   </ElTableColumn>
  </ElTable>
 </div>
 <MetricRules v-if="rules" :day="today" :batches="batches" @close="rules=false"/>
 <ElDialog v-if="detail" :model-value="true" class="iqc-lookup" width="min(1200px,95vw)" :title="report?caseTitle:title(detail.id)+' · '+queryTitle" :before-close="closeDetail">
  <div v-show="!report" class="evidence">
   <div class="mini-line">
    <b>{{live(metric)?'当前全部未完成 · 不限日期':period}}</b>
    <template v-if="timed">
     <ElTag>按应完成日期统计</ElTag>
     <strong>及时率 {{listStats.timelyRate}}　{{listStats.due.length?ratio(listStats,'due')+' 批':'暂无应完成批次'}}</strong>
     <small>初检时限 2 个工作日 · 已提交按实际检验员，未提交按当前经办人</small>
    </template>
    <template v-else>
     <ElTag>{{metrics[metric][2]}}</ElTag>
     <strong>{{val(listStats,metric)}}{{metrics[metric][1]}}　{{ratio(listStats,metric)}}</strong>
    </template>
    <small v-if="metric==='accuracy'">投诉率 {{listStats.complaintRate}} · 涉及 {{listStats.affected.length}} 份报告</small>
    <small v-if="metric==='late'">含超期完成及超期未完成，共 {{entries.length}} 批</small>
    <small v-if="metric==='missing'">仅列缺计时的已建档批次，不推算建立时间。</small>
   </div>
   <div v-if="timed" class="mini-line time-tabs">
    <ElRadioGroup :model-value="metric" aria-label="时效明细分类" @change="k=>inspect(k,detail.id)">
     <ElRadioButton v-for="item in categories" :key="item.key" :value="item.key">{{item.label}} {{listStats[item.key].length}}</ElRadioButton>
    </ElRadioGroup>
    <small role="status">共 {{entries.length}} 批</small>
   </div>
   <ElTable :key="metric" :data="entries" size="small" max-height="49vh" :empty-text="timed?'所选期间没有'+queryTitle+'的初检批次':'本范围没有对应记录'">
    <ElTableColumn label="批次" prop="b.id" min-width="145" fixed/>
    <ElTableColumn v-if="timed" label="及时性" width="114" align="center">
     <template #default="{row}"><ElTag size="small" :type="row.clock.kind==='onTime'?'success':row.clock.kind==='late'?'warning':'danger'">{{outcome[row.clock.kind]}}</ElTag></template>
    </ElTableColumn>
    <ElTableColumn :label="metric==='closed'?'贴标人':metric==='started'?'建立人':'检验员 / 经办人'" width="122"><template #default="{row}">{{personName(row.person)}}</template></ElTableColumn>
    <ElTableColumn v-if="timeColumns" label="建立时间" min-width="142"><template #default="{row}">{{row.b.createdAt||'未记录'}}</template></ElTableColumn>
    <ElTableColumn v-if="timeColumns" label="应完成时间" min-width="142"><template #default="{row}">{{row.b.dueAt||'—'}}</template></ElTableColumn>
    <ElTableColumn :label="metric==='closed'?'最终贴标时间':'正式提交时间'" min-width="142"><template #default="{row}">{{row.time||row.r?.time||(row.r?'未记录':'未提交')}}</template></ElTableColumn>
    <ElTableColumn v-if="timeColumns" label="初检时效" min-width="136"><template #default="{row}">{{row.clock.label}}</template></ElTableColumn>
    <ElTableColumn v-if="timed" label="当前状态" min-width="98"><template #default="{row}">{{statusOf(row.b)}}</template></ElTableColumn>
    <ElTableColumn label="料号" prop="b.code" min-width="112"/>
    <ElTableColumn label="品名" prop="b.name" min-width="88"/>
    <ElTableColumn label="供应商" prop="b.supplier" min-width="108"/>
    <ElTableColumn label="报告 / 轮次" min-width="144"><template #default="{row}">{{row.r?.id||'未提交'}}<small>{{row.r?.type}}</small></template></ElTableColumn>
    <ElTableColumn v-if="['affected','accuracy','review','total','initial','repeat'].includes(metric)" label="投诉归属" min-width="127"><template #default="{row}">
      <ElButton v-if="involved(row)?.length" size="small" @click="show('',involved(row).map(c=>c.id))">{{metric==='review'?'待确认':'计入'}} {{involved(row).length}} 条</ElButton>
      <span v-else>{{row.linked?.length?'待确认':'—'}}</span>
    </template></ElTableColumn>
    <ElTableColumn label="操作" fixed="right" width="114" align="center"><template #default="{row}"><ElButton size="small" @click="report=row">{{row.r?'查看报告':'查看进度'}}</ElButton></template></ElTableColumn>
   </ElTable>
  </div>
  <div v-if="report&&!report.r" class="status-view">
   <b>{{report.b.name}} · {{report.b.code}}　{{report.b.supplier}}　{{report.b.qty}} 件</b>
   <p>当前经办人 {{personName(report.person)}}　{{statusOf(report.b)}} · 尚未提交初检报告</p>
   <p>建立 {{report.b.createdAt||'未记录'}}　应完成 {{report.b.dueAt||'未记录'}}　{{report.clock.label}}</p>
   <WorkLog :batch="report.b" expanded/>
  </div>
  <DetailReport v-if="report?.r" :key="report.r.id" :batch="report.b" :target="report.r.id" :batches="batches" read-only embedded/>
  <template #footer>
   <ElButton v-if="report" size="small" :icon="ArrowLeft" @click="report=null">返回统计明细</ElButton>
   <ElButton size="small" :icon="ArrowLeft" @click="detail=null;report=null">返回工作台</ElButton>
  </template>
 </ElDialog>
</section>
</template>
<style scoped>
.work-stats{min-width:0}.stats-head,.mini-line{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.stats-head{margin-bottom:10px}.grow{flex:1}.stats-head .el-button,.mini-line .el-button{margin:0}
.stats-cards,.staff{background:#fff;border:1px solid #dce6f0;border-radius:10px;overflow:hidden}
.stats-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:9px}
.stats-cards .stats-card{margin:0;height:auto;padding:9px 16px;min-width:0;justify-content:flex-start;border:none;border-right:1px solid #e5edf5;border-radius:0;white-space:normal;text-align:left;color:#284563}
.stats-cards .stats-card:last-child{border:none}
.stats-card :deep(>span){max-width:100%}
.tile{display:grid;grid-template-columns:auto auto;align-items:baseline;gap:2px 10px;line-height:1.2;text-align:left;font-size:14px}
.tile b{grid-column:1/-1;font-weight:600}
.tile strong{font-size:20px;color:#1466b4;font-variant-numeric:tabular-nums;white-space:nowrap}
.tile small,.mini-line small,.stats-head small{color:#566f87;font-size:13px;font-weight:400}
.tile strong small{display:inline}
.accuracy strong{color:#087f72}.soon{color:#a05c09}.overdue{color:#bf392c}
.stats-card:hover,.stats-card:focus-visible{background:#eef6ff}
.mini-line{min-height:32px;padding:4px 2px}.staff{margin-top:9px}.staff>.mini-line{padding:6px 14px}
.staff>.mini-line .el-button{color:#276397;font-size:13px}
.time-tabs{padding:6px 0 13px}.time-tabs :deep(.el-radio-group){gap:2px 0}
.status-view{line-height:1.7}
.work-stats :deep(.el-table .count-btn){font-size:14px;height:26px;color:#1766b2;padding-inline:5px;font-weight:600}.count-btn span{color:#62748a;font-size:13px;font-weight:400}
.staff :deep(.el-table td.el-table__cell){height:31px;padding-block:0}
.staff :deep(.el-table th.el-table__cell){height:31px;padding-block:0}
.staff :deep(.sum td.el-table__cell){background:#eff6fc}.staff :deep(.el-table .cell){padding-inline:5px}
@container iqc (max-width:1010px){
 .stats-cards .stats-card{padding:8px 10px}
 .stats-cards{grid-template-columns:repeat(4,minmax(0,1fr)) minmax(182px,1.3fr)}
 .tile{gap:2px 6px}
 .stats-head{gap:7px}
}
.staff :deep(.mine td.el-table__cell){background:var(--el-color-primary-light-9)}
</style>
