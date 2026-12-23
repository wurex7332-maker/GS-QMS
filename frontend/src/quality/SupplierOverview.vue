<script setup>
import {computed,ref,watch} from 'vue'
import {ElButton,ElDatePicker,ElSelect,ElOption,ElTable,ElTableColumn,ElRadioGroup,ElRadioButton,ElCheckbox,ElInputNumber,ElForm,ElFormItem,ElMessage} from 'element-plus'
import {ElDialog,mayDiscard} from '../iqcDialog'
import {Download,Printer} from '@element-plus/icons-vue'
import 'element-plus/es/components/checkbox/style/css'
import {categories,colors,vendors,parts,annualPeriod as period,batchSummary,summarize,annualLots as lots,vendorsFor} from './samples'
import {score,delta,defaults,points,monthRange,priorMonth,coverageText} from './performance'
import {exportReport} from './supplierReport'
import MonthComparison from './MonthComparison.vue'
import SupplyTrend from './SupplyTrend.vue'
import Records from './Records.vue'

const scope=defineModel({required:true})
const settings=defineModel('settings')
const weights=defineModel('weights')
const draft=ref([])
watch(settings,open=>{if(open)draft.value=[...weights.value]})
async function closeSettings(){
 if(await mayDiscard(JSON.stringify(draft.value)!==JSON.stringify(weights.value),'评分调整'))settings.value=false
}
function save(){
  if(!draft.value.every(v=>Number.isFinite(v)&&v>=0&&v<=100))return ElMessage.warning('每项请输入 0 到 100 的分值')
  weights.value=[...draft.value]
  settings.value=false
}
const mode=computed(()=>scope.value.mode||'自定义')
const month=computed(()=>scope.value.dates[0].slice(0,7))
const previous=computed(()=>priorMonth(scope.value.dates[0]))
const compare=computed(()=>mode.value==='月度'&&scope.value.compare!==false)
function monthCaption(dates){
  const [start,end]=dates
  const name=start.slice(5,7)+' 月'
  if(end<period[0]||start>period[1])return name+'无数据'
  if(start<period[0])return name+'（'+Number(period[0].slice(8))+' 日起）'
  if(end>period[1])return name+'（至 '+Number(period[1].slice(8))+' 日）'
  return name
}
const label=computed(()=>{
  const [a,b]=scope.value.dates
  if(mode.value==='月度')return month.value.replace('-',' 年 ')+' 月'
  if(mode.value==='年度')return a.slice(0,4)+' 年'
  if(mode.value==='多月')return a.slice(0,7)+' 至 '+b.slice(0,7)
  return a+' 至 '+b
})
function switchMode(value){
  scope.value.mode=value
  if(value==='月度')scope.value.dates=monthRange('2026-11')
  else if(value==='年度')scope.value.dates=['2026-01-01','2026-12-31']
  else if(value==='多月')scope.value.dates=monthRange('2026-10','2026-12')
  else scope.value.dates=[...period]
}
const emit=defineEmits(['compare'])
const types=[...new Set(vendors.map(v=>v.type))]
const metric=ref(-1),request=ref(null),highlight=ref(null),selected=ref(0)
const filteredParts=computed(()=>parts.flatMap((p,i)=>!scope.value.types.length||scope.value.types.includes(p.type||'机加工')?[i]:[]))
const available=computed(()=>[...new Set((scope.value.item===-1?filteredParts.value:[scope.value.item]).flatMap(vendorsFor))])
function within([start,end]){
  return lots.filter(r=>scope.value.ids.includes(r.vendor)&&
    (scope.value.item===-1||scope.value.item===r.part)&&r.date>=start&&r.date<=end)
}
const source=computed(()=>within(scope.value.dates))
const oldRows=computed(()=>compare.value?within(previous.value):[])
function scored(g,before){
  const total=score(g,weights.value)
  return {...g,before,total,change:delta(total,score(before,weights.value))}
}
const groups=computed(()=>summarize(source.value,scope.value.ids,null).map(g=>
  scored(g,batchSummary(oldRows.value.filter(r=>r.vendor===g.i)))))
const primary=computed(()=>groups.value.length===1?groups.value[0]:scored({
  ...batchSummary(source.value),name:groups.value.length+' 家合计',color:'#173956',i:-1
},batchSummary(oldRows.value)))
const active=computed(()=>groups.value.find(g=>g.i===selected.value)||groups.value[0])
const all=computed(()=>scope.value.ids.length===available.value.length)
const trend=computed(()=>groups.value.length>7?[primary.value,active.value]:groups.value.length>1?[primary.value,...groups.value]:groups.value)
const title=computed(()=>scope.value.ids.length===1?primary.value.name:
  (all.value?'全部':'已选')+' '+groups.value.length+' 家')
async function report(print){
  const item=parts[scope.value.item]
  try{
    await exportReport({vendor:active.value,label:label.value,coverage:coverageText(scope.value.dates),
      item:item?item.code+' · '+item.name:'全部料号',weights:[...weights.value],compare:compare.value,
      priorCoverage:coverageText(previous.value)},print)
  }catch{ElMessage.error('生成报告失败，请重试')}
}
function byType(type){
  scope.value.types=type
  scope.value.item=-1
  selectAll()
}
function selectAll(){scope.value.ids=[...available.value]}
function byPart(){
  const subset=scope.value.ids.filter(id=>available.value.includes(id))
  scope.value.ids=subset.length?subset:[...available.value]
}
function reset(){
  scope.value={mode:'月度',dates:monthRange('2026-11'),item:-1,ids:vendors.map((_,i)=>i),types:[]}
  metric.value=-1;selected.value=0
}
function show(s,j){
  const subset=j==='n'?s.done:j==='pending'?s.rows.filter(r=>r.category===null):s.done.filter(r=>r.category===j)
  const name=j==='n'?'已定案':j==='pending'?'未定案':categories[j]
  request.value={title:s.name+' · '+name,context:scope.value.dates.join(' 至 '),overview:true,
    rows:subset.map(lot=>({lot})).sort((a,b)=>b.lot.date.localeCompare(a.lot.date))}
}
</script>
<template>
  <div class="controls overview-filter">
    <ElRadioGroup :model-value="mode" @change="switchMode" aria-label="统计周期">
      <ElRadioButton v-for="m in ['月度','多月','年度','自定义']" :key="m" :value="m">{{m}}</ElRadioButton>
    </ElRadioGroup>
    <template v-if="mode==='月度'">
      <ElDatePicker :model-value="month" type="month" value-format="YYYY-MM" format="YYYY 年 MM 月" :clearable="false" style="width:164px" @update:model-value="v=>scope.dates=monthRange(v)"/>
      <ElCheckbox :model-value="compare" @change="v=>scope.compare=v">对比上月</ElCheckbox>
    </template>
    <ElDatePicker v-else-if="mode==='多月'" :model-value="scope.dates.map(v=>v.slice(0,7))" type="monthrange" value-format="YYYY-MM" format="YYYY-MM" range-separator="至" :clearable="false" style="width:235px" @update:model-value="v=>scope.dates=monthRange(...v)"/>
    <ElDatePicker v-else-if="mode==='年度'" :model-value="month.slice(0,4)" type="year" value-format="YYYY" format="YYYY 年" :clearable="false" style="width:148px" @update:model-value="v=>scope.dates=[v+'-01-01',v+'-12-31']"/>
    <ElDatePicker v-else v-model="scope.dates" type="daterange" value-format="YYYY-MM-DD" range-separator="至" :clearable="false" style="width:248px"/>
    <div class="row"><small>工艺 / 品类</small><ElSelect :model-value="scope.types" multiple clearable collapse-tags collapse-tags-tooltip aria-label="工艺或品类" placeholder="全部类别" @change="byType" style="width:152px">
      <template #header><ElButton size="small" @click="byType([])">全部类别</ElButton></template>
      <ElOption v-for="t in types" :key="t" :label="t" :value="t"/>
    </ElSelect></div>
    <div class="row"><small>供应商</small><ElSelect v-model="scope.ids" filterable multiple :reserve-keyword="false" collapse-tags collapse-tags-tooltip aria-label="供应商多选" placeholder="搜索供应商" style="width:177px">
      <template #tag><span class="supplier-label">{{scope.ids.length===1?title:(all?'全部':'已选')+' '+scope.ids.length+' 家'}}</span></template>
      <template #header><div class="between"><ElButton class="iqc-drill" size="small" type="primary" @click="selectAll">全选</ElButton><ElButton class="iqc-drill" size="small" @click="scope.ids=[]">清空</ElButton></div></template>
      <ElOption v-for="i in available" :key="i" :label="vendors[i].name+' · '+vendors[i].type" :value="i"/>
    </ElSelect></div>
    <div class="row"><small>料号</small><ElSelect v-model="scope.item" filterable aria-label="概览料号" style="width:155px" @change="byPart">
      <ElOption :value="-1" label="全部料号"/>
      <ElOption v-for="i in filteredParts" :key="i" :value="i" :label="parts[i].code+' · '+parts[i].name"/>
    </ElSelect></div>
    <div class="end row"><ElButton @click="reset">重置</ElButton></div>
  </div>
  <div v-if="!source.length" class="blank">
    <div>{{scope.ids.length?'该范围没有模拟来料，请调整日期或料号。':'请选择供应商。'}}　<ElButton @click="reset">恢复全部</ElButton></div>
  </div>
  <div v-else class="board a-board">
    <div class="panel a-head">
      <div class="score-card">
        <svg viewBox="0 0 64 64" width="64" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="none" stroke="#41607b" stroke-width="5"/>
          <circle cx="32" cy="32" r="28" fill="none" stroke="#64e6c6" stroke-width="5" stroke-linecap="round" transform="rotate(-90 32 32)" pathLength="100" :stroke-dasharray="(primary.total||0)+' 100'"/>
          <path d="M21 39V30 M28 39V23 M35 39V27 M42 39V19" stroke="white" stroke-width="3" stroke-linecap="round"/>
        </svg>
        <div><b>综合得分 · {{groups.length}} 家</b><div><span class="data">{{points(primary.total)}}</span> / 100</div>
          <span>{{compare?'较上月 '+primary.change:'已定案 '+primary.n+' 批'}}</span>
        </div>
      </div>
      <div v-for="(cat,j) in categories" :key="cat" class="press" role="button" tabindex="0" @click="show(primary,j)" @keydown.enter="show(primary,j)">
        <div class="between"><span class="key"><i :style="{background:colors[j]}"/>{{cat}}率</span><small>{{primary.counts[j]}} 批</small></div>
        <div class="mini-num"><span class="data" :class="{b:j===0,a:j===1}">{{primary.rates[j]}}</span></div>
        <small>计分系数　{{weights[j]}}%</small>
      </div>
    </div>
    <div class="grid overview">
      <div class="panel trend-panel">
        <div class="section"><h2>{{mode==='月度'?'供应商月度对比':title+(mode==='自定义'?' · 每周趋势':' · 每月趋势')}}</h2><div class="row">
          <template v-if="mode==='月度'">
            <small v-if="compare" :title="coverageText(previous)"><span class="previous">■</span> {{monthCaption(previous)}}</small>
            <small><span class="a">■</span> {{monthCaption(scope.dates)}}</small>
          </template>
          <ElSelect v-model="metric" aria-label="趋势指标" style="width:142px">
            <ElOption label="综合得分" :value="-1"/>
            <ElOption v-for="(cat,j) in categories" :key="cat" :label="cat+'率'" :value="j"/>
          </ElSelect>
        </div></div>
        <MonthComparison v-if="mode==='月度'" :groups="groups" :metric="metric" :weights="weights" :compare="compare" :selected="active.i" @select="i=>selected=i"/>
        <template v-else>
          <div class="legend"><span v-for="s in trend" :key="s.i" tabindex="0" @mouseenter="highlight=s.i" @mouseleave="highlight=null"
            @focus="highlight=s.i" @blur="highlight=null" :class="{active:highlight===s.i}">
            <i class="dot" :style="{background:s.color}"/>{{s.i===-1?'所选合计':s.name}}</span></div>
          <SupplyTrend :groups="trend" :metric="metric" :weights="weights" :monthly="mode!=='自定义'" :highlight="highlight"/>
        </template>
      </div>
      <div class="panel single-report">
        <div class="section"><h2>供应商绩效报告</h2><ElSelect :model-value="active.i" @change="i=>selected=i" filterable aria-label="报告供应商" style="width:191px">
          <ElOption v-for="g in groups" :key="g.i" :value="g.i" :label="g.name+' · '+g.type"/>
        </ElSelect></div>
        <div class="report-summary">
          <div class="between">
            <div><h2>{{active.name}}</h2><small>{{label}} · {{active.n}} 批已定案</small></div>
            <div class="b"><small>综合得分</small><strong>{{points(active.total)}}</strong> 分</div>
          </div>
          <div class="report-rates"><div v-for="(c,i) in categories" :key="c"><small>{{c}}率</small><b>{{active.rates[i]}}</b></div></div>
        </div>
        <div class="between report-actions">
          <small>单家 · A4 一页</small>
          <div><ElButton :icon="Printer" @click="report(true)">打印</ElButton><ElButton :icon="Download" type="primary" @click="report(false)">下载 PDF</ElButton></div>
        </div>
      </div>
    </div>
    <div class="panel supplier-list">
      <div class="section"><div class="row"><h2>供应商绩效明细</h2><span class="chip soft">{{label}}</span>
        <small>已定案 {{primary.n}} 批　·　未定案 {{primary.pending}} 批</small></div>
        <div class="row"><small>点供应商选报告，点批数查明细</small>
        <ElButton v-if="scope.item!==-1" size="small" @click="emit('compare')">查看同料号对比 →</ElButton></div>
      </div>
      <ElTable :data="groups" row-key="name" :row-class-name="({row})=>row.i===active.i?'focusrow':''" @row-click="row=>selected=row.i" max-height="280" scrollbar-always-on>
        <ElTableColumn label="供应商" min-width="123"><template #default="{row}"><ElButton class="iqc-drill" size="small" @click="selected=row.i"><i class="dot" :style="{background:row.color}"/><b>{{row.name}}</b></ElButton></template></ElTableColumn>
        <ElTableColumn label="工艺 / 品类" prop="type" width="104"/>
        <ElTableColumn v-for="k in ['n','pending']" :key="k" :label="k==='n'?'已定案':'未定案'" width="83" align="right">
          <template #default="{row}"><ElButton class="iqc-drill" size="small" @click.stop="show(row,k)">{{row[k]}} 批</ElButton></template>
        </ElTableColumn>
        <ElTableColumn v-for="(c,j) in categories" :key="j" :label="c+'率'" align="right" min-width="112">
          <template #default="{row}"><ElButton class="iqc-drill" size="small" @click.stop="show(row,j)"><b :class="{b:!j,a:j===1}">{{row.rates[j]}}</b>　<small>{{row.counts[j]}} 批</small></ElButton></template>
        </ElTableColumn>
        <ElTableColumn v-if="compare" label="较上月" width="86" align="right">
          <template #default="{row}"><span :class="{b:+row.change>0,red:+row.change<0}">{{row.change}}</span></template>
        </ElTableColumn>
        <ElTableColumn label="综合得分" prop="total" width="125" sortable align="right">
          <template #default="{row}"><span v-if="row.n" class="score-line"><i :style="{width:row.total+'%'}"/></span><b>{{points(row.total)}}</b></template>
        </ElTableColumn>
      </ElTable>
    </div>
    <div class="between scope-note"><small>综合得分按已定案批数加权，同批只计最新结果。未定案单列。</small><small>模拟数据覆盖 {{coverageText(scope.dates)}}{{compare?'　·　上月 '+coverageText(previous):''}}</small></div>
  </div>
  <ElDialog :before-close="closeSettings" v-model="settings" title="评分设置" width="430px">
    <p>每批按最终结果计分，满分 100 分。调整仅用于当前看板演示，两期使用相同分值。</p>
    <ElForm label-width="110px" style="margin-top:20px">
      <ElFormItem v-for="(c,i) in categories" :key="c" :label="c">
        <ElInputNumber v-model="draft[i]" :aria-label="c+'分值'" :min="0" :max="100" :precision="1"/>　分
      </ElFormItem>
    </ElForm>
    <template #footer><ElButton @click="draft=[...defaults]">恢复示例值</ElButton><ElButton @click="closeSettings">取消</ElButton><ElButton type="primary" @click="save">应用评分</ElButton></template>
  </ElDialog>
  <Records v-if="request" :request="request" @close="request=null"/>
</template>
<style scoped>
.legend {display:flex;gap:12px;flex-wrap:wrap;padding:6px 20px 0;color:var(--dim);font-size:13px}
.legend span{cursor:default}
.legend .active{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
.kb .trend-panel .plot {height:155px}
.kb .trend-panel .monthly {height:163px;margin-top:3px}
.supplier-label {color:var(--text);font-size:14px}
.kb .overview-filter {gap:12px;flex-wrap:wrap;height:auto;min-height:60px;padding:12px 16px}
.overview-filter :deep(.el-radio-button__inner){padding-inline:11px}
.kb .a-board {grid-template-rows:100px minmax(252px,auto) auto auto;gap:12px}
.kb .a-head{grid-template-columns:235px repeat(5,minmax(0,1fr))}
.kb .a-head>div {padding:0 16px}
.kb .trend-panel{min-width:0}.kb .a-head .score-card{min-width:0;background:#163854;color:white;flex-direction:row;align-items:center;gap:14px;height:100%}
.kb .overview{grid-template-columns:minmax(0,1fr) minmax(425px,34%)}
.previous{font-size:18px;color:#a8c3e4}
.report-summary{margin:0 16px;background:#f6faff;border:1px solid #d5e5fb;border-radius:7px;padding:9px 13px}
.report-summary .b{text-align:right}
.report-summary strong{font:600 27px/1.1 'Segoe UI'}
.report-rates{display:flex;justify-content:space-between;border-top:1px solid var(--line);margin-top:7px;padding-top:6px;text-align:center}
.report-actions{margin:10px 16px 0}
.score-line{width:44px;background:#e6edf6;height:5px;border-radius:4px;display:inline-block;margin:0 9px 3px 0}
.score-line i{display:block;height:100%;border-radius:4px;background:#4386ce}

.kb .supplier-list :deep(.cell){white-space:nowrap;padding-inline:8px}
.kb .scope-note{padding:0 3px}

@media (max-height:840px){.kb .supplier-list :deep(.el-scrollbar__wrap){max-height:clamp(136px,calc(100vh - 630px),238px)!important}}
@container iqc (max-width:1244px){.kb .a-head>div{padding-inline:10px}.kb .a-board {grid-template-rows:100px auto auto auto}.trend-panel{padding-bottom:8px}}
@container iqc (max-width:1120px){
 .kb .a-board{grid-template-rows:auto auto auto auto}
 .kb .overview{grid-template-columns:minmax(0,1fr)}
 .kb .a-head{grid-template-columns:repeat(3,minmax(0,1fr))}
 .kb .a-head>div,.kb .a-head .score-card{padding:10px 12px;height:auto;min-height:86px}
 .kb .report-actions,.kb .section{flex-wrap:wrap;gap:8px}
 .kb .report-actions{padding-bottom:12px}
}
</style>
