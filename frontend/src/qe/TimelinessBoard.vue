<script setup>
import {computed,ref,watch,nextTick,onMounted,onUnmounted} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElSelect,ElOption,ElTag,ElIcon,ElDatePicker,ElRadioGroup,ElRadioButton,ElDialog,ElInput} from 'element-plus'
import {DataAnalysis,RefreshRight,Tickets,Calendar,SetUp,EditPen,ArrowRight,Filter,Warning,InfoFilled,Search} from '@element-plus/icons-vue'
import {projectLabel} from './model.js'
import {localDay} from './trial.js'
import {compareProjects,days,verdict,ownerHistory} from './timeliness.js'
import {exampleProjects} from './timeExample.js'
const props=defineProps({projects:Array,visible:Boolean})
const preview=ref(false),sample=exampleProjects()
const projects=computed(()=>preview.value?sample:props.projects)
const today=ref(localDay())
function updateDay(){today.value=localDay()}
let timer
onMounted(()=>{timer=setInterval(updateDay,30000);window.addEventListener('focus',updateDay)})
onUnmounted(()=>{clearInterval(timer);window.removeEventListener('focus',updateDay)})
const period=ref('month'),month=ref(today.value.slice(0,7)),range=ref(null),cutoff=ref('')
const basis=ref('original'),extra=ref(false),filters=ref({}),rules=ref(false)
const metrics=[
 ['overall','综合结案及时率',DataAnalysis,'#206ccc','轮'],
 ['first','首次结案及时率',Tickets,'#008873','轮'],
 ['repeat','复发结案及时率',RefreshRight,'#7555bf','轮'],
 ['adjusted','调整后结案及时率',Calendar,'#516b82','轮'],
 ['improvement','改善及时率',SetUp,'#008873','条措施'],
 ['coverage','计划填写率',EditPen,'#206ccc','个问题']
]
const cards=computed(()=>metrics.map(([k,name,...rest])=>k==='adjusted'&&basis.value==='adjusted'?['original','原计划结案及时率',...rest]:[k,name,...rest]))
const limit=computed(()=>preview.value?'2026-12-31':today.value)
const cut=computed(()=>cutoff.value||limit.value)
const bounds=computed(()=>{
  if(period.value==='range'&&range.value)return range.value
  const [year,n]=month.value.split('-').map(Number)
  return [month.value+'-01',localDay(new Date(year,n,0))]
})
const results=computed(()=>compareProjects(projects.value,{start:bounds.value[0],end:bounds.value[1],cut:cut.value,basis:basis.value,filters:filters.value}))
const summary=computed(()=>results.value.summary)
const rows=computed(()=>results.value.rows)
const mainFields=[['group','项目组'],['lead','项目 QE']]
const extraFields=[['engineer','项目工程师'],['stage','阶段'],['model','型号'],['grade','等级'],['type','问题类别'],['owner','改善负责人'],['resp','责任类别'],['status','状态']]
const hasExtra=computed(()=>cutoff.value||extraFields.some(([k])=>filters.value[k]))
const choices=computed(()=>{
  const list=projects.value,issues=list.flatMap(p=>p.issues)
  const facts=issues.flatMap(i=>[i,...i.events.flatMap(e=>[e.before,e.snapshot].filter(Boolean))])
  const values={lead:list.flatMap(p=>[p.lead,...p.assist||[]]),stage:list.flatMap(p=>p.phases.slice(0,p.stage+1)),
    model:facts.flatMap(i=>i.models||[]),owner:ownerHistory(issues),
    status:[...new Set(['待分析','改善中','待验证','暂时控制','待结案','已结案',...issues.flatMap(i=>i.events.map(e=>e.status))])]}
  return Object.fromEntries([...mainFields,...extraFields].map(([key])=>[key,[...new Set((values[key]||(['group','engineer'].includes(key)?list:facts).map(o=>o[key])).filter(Boolean))]]))
})
function reset(){
  filters.value={};period.value='month';month.value=limit.value.slice(0,7);range.value=null;cutoff.value=''
  basis.value='original';extra.value=false
}
function setSource(v){preview.value=v;reset()}
const selection=ref({key:'overall',code:''})
const subset=ref('全部'),search=ref(''),record=ref(null)
const projectTable=ref(),details=ref()
function choose(key,code=''){
  selection.value={key,code}
  subset.value='全部';search.value='';record.value=null
  nextTick(()=>details.value?.setScrollTop(0))
}
function initial(){
  const row=preview.value&&rows.value.find(s=>s.repeat.total)
  if(row)choose('repeat',row.code)
  else choose(summary.value.overall.total?'overall':'coverage')
  nextTick(()=>projectTable.value?.setScrollTop(0))
}
watch(results,initial,{immediate:true})
watch(()=>props.visible,v=>{if(!v){rules.value=false;record.value=null}})
const selected=computed(()=>rows.value.find(r=>r.code===selection.value.code)||summary.value)
const selectedBasis=computed(()=>['original','adjusted'].includes(selection.value.key)?selection.value.key:basis.value)
const mode=computed(()=>selection.value.key)
const metric=computed(()=>{
  const key=mode.value,group=selected.value
  if(key.startsWith('band'))return {rows:group.ages[Number(key.slice(4))].rows}
  const value=group[key]
  return Array.isArray(value)?{rows:value}:value
})
const categories={first:'首次结案',repeat:'复发结案',overall:'综合结案',original:'原计划结案',adjusted:'调整后结案',improvement:'改善措施',coverage:'计划填写',overdue:'逾期未结',closedLate:'延期结案',today:'今日到期',reviewMeasures:'改善待核对',unknown:'结案待核对',incomplete:'计划不完整'}
const title=computed(()=>categories[mode.value]||('逾期 '+selected.value.ages[Number(mode.value.slice(4))]?.name))
const measureMode=computed(()=>mode.value==='improvement'||mode.value==='reviewMeasures')
const coverage=computed(()=>mode.value==='coverage'||mode.value==='incomplete')
function passes(r){
  if(coverage.value)return r.complete
  const obj=r.measure||r
  const done=r.measure?obj.finished:obj.actual
  return done&&done<=obj[selectedBasis.value]
}
const shown=computed(()=>metric.value.rows.filter(r=>(subset.value==='全部'||Boolean(passes(r))===(subset.value==='是'))&&
  [r.id,r.serial,r.label,r.title,r.measure?.owner,r.measure?.plan,r.owner].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())))
watch([search,subset],()=>nextTick(()=>details.value?.setScrollTop(0)))
const longOverdue=computed(()=>summary.value.overdue.filter(r=>days(cut.value,r[basis.value])>7))
const short=d=>d?(d.slice(0,4)===cut.value.slice(0,4)?d.slice(5):d):'—'
function judgment(r,key){
  if(r.measure){
    const m=r.measure
    if(m.warning)return '待核对'
    if(!m[key])return '计划不完整'
    if(!m.finished)return m[key]>cut.value?'未到期':m[key]===cut.value?'今日到期':'逾期 '+days(cut.value,m[key])+' 天'
    return m.finished<=m[key]?'按期改善':'延期 '+days(m.finished,m[key])+' 天'
  }
  return verdict(r,key,cut.value)
}
const tone=text=>/按期|提前/.test(text)?'success':text.startsWith('逾期')?'danger':text==='未到期'?'info':'warning'
const counts=m=>m.count+' / '+m.total
const width=m=>m.total?(100*m.count/m.total)+'%':'0'
const marker=key=>selection.value.key===key
const notes=r=>r.all.flatMap(m=>m.changes.map(change=>({...change,n:m.n}))).sort((a,b)=>a.date.localeCompare(b.date))
const disabledDate=d=>localDay(d)>limit.value
const tableClass=({row})=>row.code===selection.value.code?'chosen-project':''
defineExpose({showRules:()=>rules.value=true})
</script>
<template>
<div class="timing">
  <section class="time-panel controls">
    <div class="line">
      <ElRadioGroup :model-value="preview" size="small" aria-label="数据来源" @change="setSource">
        <ElRadioButton :value="false">本机台账</ElRadioButton><ElRadioButton :value="true">图稿示例</ElRadioButton>
      </ElRadioGroup>
      <ElDatePicker v-if="period==='month'" v-model="month" class="month" type="month" :clearable="false" aria-label="统计月份" format="YYYY 年 MM 月" value-format="YYYY-MM"/>
      <ElDatePicker v-else v-model="range" type="daterange" :clearable="false" value-format="YYYY-MM-DD" start-placeholder="开始日期" end-placeholder="结束日期"/>
      <div class="project-filters">
        <ElSelect v-model="filters.code" clearable filterable placeholder="全部项目" aria-label="项目">
          <ElOption v-for="p in projects" :key="p.code" :label="projectLabel(p)" :value="p.code"/>
        </ElSelect>
        <ElSelect v-for="[k,label] in mainFields" :key="k" v-model="filters[k]" clearable filterable :placeholder="label+' · 全部'" :aria-label="label">
          <ElOption v-for="v in choices[k]" :key="v" :value="v" :label="v"/>
        </ElSelect>
      </div>
      <div class="line">
        <ElButton :icon="Filter" :aria-expanded="extra" @click="extra=!extra">{{extra?'收起筛选':'更多筛选'}}{{hasExtra?' · 已筛选':''}}</ElButton>
        <ElButton link type="primary" @click="reset">重置</ElButton>
      </div>
      <div class="line push"><small>统计依据</small>
        <ElRadioGroup v-model="basis" aria-label="统计依据">
          <ElRadioButton value="original">原预计完成日期</ElRadioButton>
          <ElRadioButton value="adjusted">调整后预计完成日期</ElRadioButton>
        </ElRadioGroup>
      </div>
    </div>
    <div class="line advanced" v-if="extra">
      <ElRadioGroup v-model="period" size="small" @change="v=>{if(v==='range'&&!range)range=[...bounds]}">
        <ElRadioButton value="month">按月</ElRadioButton><ElRadioButton value="range">自定义区间</ElRadioButton>
      </ElRadioGroup>
      <ElDatePicker v-model="cutoff" class="cut" type="date" value-format="YYYY-MM-DD" aria-label="统计截止日" :disabled-date="disabledDate" :placeholder="'截至 '+limit"/>
      <ElSelect v-for="[k,label] in extraFields" :key="k" v-model="filters[k]" clearable filterable :placeholder="label+' · 全部'" :aria-label="label">
        <ElOption v-for="v in choices[k]" :key="v" :label="v" :value="v"/>
      </ElSelect>
    </div>
  </section>

  <div class="metric-grid">
    <ElButton v-for="[key,label,ic,color,unit] in cards" :key="key" class="metric" :class="{selected:marker(key)&&!selection.code}"
      :style="{'--ink':color}" @click="choose(key)" :aria-label="label+'明细'">
      <span class="metric-top"><ElIcon><component :is="ic"/></ElIcon>{{label}}<ElIcon><ArrowRight/></ElIcon></span>
      <span class="metric-num"><b>{{summary[key].rate}}</b><small>{{summary[key].total?counts(summary[key])+' '+unit:key==='coverage'?'无有效问题':'无到期记录'}}</small></span>
    </ElButton>
  </div>

  <section class="time-panel">
    <div class="line panel-title">
      <h2>项目及时率对比</h2><small>{{rows.length}} 个项目 · 按期 / 应结案</small>
      <div class="line push totals">
        <ElButton size="small" text type="success" @click="choose('overall');subset='是'">按期 {{summary.overall.count}}</ElButton>
        <ElButton size="small" text type="warning" @click="choose('closedLate')">延期结案 {{summary.closedLate.length}}</ElButton>
        <ElButton size="small" text type="danger" @click="choose('overdue')">逾期未结 {{summary.overdue.length}}</ElButton>
        <ElButton v-if="summary.today.length" size="small" text @click="choose('today')">今日到期 {{summary.today.length}}</ElButton>
      </div>
    </div>
    <ElTable ref="projectTable" :data="rows" row-key="code" :row-class-name="tableClass" scrollbar-always-on
      max-height="233" empty-text="筛选范围内没有有效问题，请调整条件" class="rates">
      <ElTableColumn fixed label="项目" min-width="119"><template #default="{row}"><b>{{row.label}}</b></template></ElTableColumn>
      <ElTableColumn prop="phase" label="阶段" width="62"/>
      <ElTableColumn v-for="[key,name] in [['first','首次'],['repeat','复发'],['closedLate','延期结案'],['overdue','逾期未结']]" :key="key" :label="name" :width="key==='first'||key==='repeat'?77:80" align="center">
        <template #default="{row}"><ElButton size="small" :class="{marked:row.code===selection.code&&marker(key)}" text
          :type="key==='closedLate'?'warning':key==='overdue'?'danger':'primary'" :aria-label="row.code+' '+name+'明细'" @click="choose(key,row.code)">{{Array.isArray(row[key])?row[key].length:counts(row[key])}}</ElButton></template>
      </ElTableColumn>
      <ElTableColumn v-for="[key,label] in [['original','原计划结案及时率'],['adjusted','调整后结案及时率'],['improvement','改善及时率'],['coverage','计划填写率']]"
        :key="key" :label="label" :min-width="['original','adjusted'].includes(key)?172:125">
        <template #default="{row}">
          <ElButton size="small" text class="ratio-btn" :class="{marked:row.code===selection.code&&marker(key)}" :aria-label="row.code+' '+label" @click="choose(key,row.code)">
            <span v-if="['original','adjusted'].includes(key)" class="track"><i :style="{width:width(row[key]),background:key==='original'?'#3378cc':'#089883'}"></i></span>
            <b :class="['adjusted','improvement'].includes(key)?'green':'blue'">{{row[key].rate}}</b><small>{{counts(row[key])}}</small>
          </ElButton>
        </template>
      </ElTableColumn>
      <ElTableColumn fixed="right" label="操作" width="112"><template #default="{row}">
        <ElButton size="small" @click="choose('overall',row.code)">查看明细</ElButton>
      </template></ElTableColumn>
    </ElTable>
  </section>

  <div class="bottom-grid">
    <section class="time-panel aging">
      <div class="line panel-title"><h2>逾期未结天数分布</h2><small class="push">筛选范围 · {{summary.overdue.length}} 轮</small></div>
      <ElButton v-for="(age,n) in summary.ages" :key="age.name" class="bucket" text size="small"
        :class="{marked:marker('band'+n)}" @click="choose('band'+n)">
        <span>{{age.name}}</span><span class="track"><i :style="{background:['#ecb044','#e89032','#db574a','#c93e38','#9d302c'][n],width:summary.overdue.length?100*age.rows.length/summary.overdue.length+'%':'0'}"></i></span>
        <b>{{age.rows.length}}</b><small>{{summary.overdue.length?Math.round(100*age.rows.length/summary.overdue.length)+'%':'—'}}</small>
      </ElButton>
      <div class="line warning"><ElIcon><Warning/></ElIcon>超过 7 天 {{longOverdue.length}} 轮，含 A 级 {{longOverdue.filter(r=>r.grade==='A').length}} 轮
        <ElButton size="small" class="push" @click="choose('overdue')">查看逾期</ElButton>
      </div>
    </section>
    <section class="time-panel detail-panel" aria-live="polite">
      <div class="line panel-title">
        <h2>{{selected.label||'全部项目'}} · {{title}}明细</h2>
        <small>{{shown.length}} {{measureMode?'条措施':coverage?'个问题':'轮'}}</small>
        <small v-if="mode==='repeat'&&selected.repeat.total" class="recap">原计划 {{counts(selected.originalRepeat)}} · 调整后 {{counts(selected.adjustedRepeat)}}</small>
        <div class="line push">
          <ElInput v-model="search" clearable :prefix-icon="Search" size="small" style="width:155px" placeholder="编号、问题或人员"/>
          <ElRadioGroup v-if="metric.total!=null" size="small" v-model="subset">
            <ElRadioButton value="全部">全部</ElRadioButton>
            <ElRadioButton value="是">{{coverage?'完整':'按期'}}</ElRadioButton>
            <ElRadioButton value="否">{{coverage?'不完整':'未按期'}}</ElRadioButton>
          </ElRadioGroup>
        </div>
      </div>
      <ElTable ref="details" :data="shown" max-height="221" scrollbar-always-on empty-text="此范围没有匹配记录" class="detail-table">
        <ElTableColumn fixed label="编号" width="105"><template #default="{row}">{{row.project}} · {{row.serial}}</template></ElTableColumn>
        <ElTableColumn :label="measureMode?'改善措施':'问题点说明'" min-width="135"><template #default="{row}">
          {{row.measure?row.measure.plan||'待补措施':row.title}}<small class="line2">{{row.measure?'措施 '+row.measure.n:row.repeat?'复发':'首次'}} · {{row.measure?.owner||row.owner||'待指定'}}</small>
        </template></ElTableColumn>
        <ElTableColumn label="原预计完成" width="97"><template #default="{row}">{{short((row.measure||row).original)}}</template></ElTableColumn>
        <ElTableColumn label="调整后预计" width="97"><template #default="{row}">{{short((row.measure||row).adjusted)}}</template></ElTableColumn>
        <ElTableColumn :label="measureMode?'实际完成':'实际结案'" width="96"><template #default="{row}">{{short(row.measure?(row.measure.warning?row.measure.recordedFinish:row.measure.finished):row.actual)}}</template></ElTableColumn>
        <ElTableColumn v-if="coverage" label="计划填写" width="108"><template #default="{row}"><ElTag :type="row.complete?'success':'warning'" size="small">{{row.complete?'已完整':'待补日期'}}</ElTag></template></ElTableColumn>
        <ElTableColumn v-else-if="mode==='reviewMeasures'" label="待核对原因" min-width="195">
          <template #default="{row}">{{row.measure.warning}}</template>
        </ElTableColumn>
        <template v-else>
          <ElTableColumn v-for="k in ['original','adjusted']" :key="k" :label="k==='original'?'原计划判定':'调整后判定'" width="107">
            <template #default="{row}"><ElTag size="small" :type="tone(judgment(row,k))">{{judgment(row,k)}}</ElTag></template>
          </ElTableColumn>
        </template>
        <ElTableColumn fixed="right" label="操作" width="112"><template #default="{row}">
          <ElButton size="small" @click="record=row">查看履历</ElButton>
        </template></ElTableColumn>
      </ElTable>
      <div v-if="shown.length" class="sample">
        <b>{{shown[0].project}} · {{shown[0].serial}}　{{shown[0].title}}</b>
        <span>改善完成 {{short(shown[0].finish)}}　实际结案 {{short(shown[0].actual)}}　等待验证 {{shown[0].wait==null?'—':shown[0].wait+' 天'}}</span>
        <div v-if="notes(shown[0]).length">最近调期　{{notes(shown[0]).at(-1).reason||'未记录'}}　{{notes(shown[0]).at(-1).author}}　{{notes(shown[0]).at(-1).date}}</div>
      </div>
    </section>
  </div>
  <div class="line explanation"><ElIcon><InfoFilled/></ElIcon>
    <span>{{preview?'图稿示例 · 独立模拟数据':'本机台账'}}　截至 {{cut}}　按预计完成日期归期。改善按措施统计，填写率按有效问题统计。</span>
    <ElButton size="small" type="warning" plain @click="choose('incomplete')">计划不完整 {{summary.incomplete.length}}</ElButton>
    <ElButton v-if="summary.unknown.length" size="small" @click="choose('unknown')">结案待核对 {{summary.unknown.length}} 轮</ElButton>
    <ElButton v-if="summary.reviewMeasures.length" size="small" type="warning" @click="choose('reviewMeasures')">改善待核对 {{summary.reviewMeasures.length}} 条</ElButton>
  </div>
  <ElDialog :model-value="!!record" class="qe-movable time-history" width="min(925px,95vw)" top="6vh" destroy-on-close @close="record=null" :title="record?record.project+' · '+record.serial+'　'+record.title:'结案履历'">
    <template v-if="record">
      <div class="line"><ElTag>{{record.repeat?'复发':'首次'}}</ElTag>{{record.label}}　{{record.stage}}　{{record.grade}} 级　{{record.status}}<small class="push">截至 {{cut}}</small></div>
      <div class="history-grid">
        <div v-for="[key,label] in [['original','原预计完成'],['adjusted','调整后预计'],['finish','改善完成'],['actual','实际结案']]" :key="key">
          <small>{{label}}</small><b>{{record[key]||'—'}}</b>
          <span v-if="['original','adjusted'].includes(key)">{{verdict(record,key,cut)}}</span>
        </div>
      </div>
      <p v-if="record.warning" class="bad">待核对 · {{record.warning}}，本轮未计入结案及时率。</p>
      <h3>取期依据</h3>
      <p v-if="record.active.some(m=>m.warning)">待核对措施暂不计入改善及时率的分子和分母，正常措施仍独立统计。</p>
      <p>在用措施取最晚日期。{{record.complete?'': '尚未填写完整，未纳入结案及时率。'}}{{record.wait!=null?'等待验证 '+record.wait+' 天。':''}}</p>
      <ElTable :data="record.all" border empty-text="未记录改善措施">
        <ElTableColumn prop="n" label="序号" width="60"/>
        <ElTableColumn label="改善措施" min-width="158"><template #default="{row}">
          {{row.plan||'—'}}<small v-if="row.cause" class="line2">原因 · {{row.cause}}</small>
        </template></ElTableColumn>
        <ElTableColumn prop="owner" label="负责人" width="88"/>
        <ElTableColumn v-for="[k,label] in [['original','原预计完成'],['adjusted','调整后预计'],['finished','实际完成']]" :key="k" :label="label" width="115">
          <template #default="{row}">{{(k==='finished'&&row.warning?row.recordedFinish:row[k])||'—'}}</template>
        </ElTableColumn>
        <ElTableColumn label="统计状态" width="130"><template #default="{row}">{{row.excluded?.type||row.warning||(!row.adjusted?'缺日期':row.adjusted===record.adjusted?'在用 · 最晚':'在用')}}</template></ElTableColumn>
      </ElTable>
      <h3>日期变更</h3>
      <p v-if="!notes(record).length">本轮无可追溯的日期变更。</p>
      <p v-for="(c,n) in notes(record)" :key="n">措施 {{c.n}}　{{c.from||'未填写'}} → {{c.to||'未填写'}}　{{c.author||'未记录'}}　{{c.date}}　{{c.from&&c.to>c.from?'延期原因 · '+(c.reason||'未记录'):''}}</p>
      <h3>处理与验证记录</h3>
      <div class="event-row" v-for="(e,n) in record.history" :key="n">
        <span>{{e.date||'日期待核对'}}</span><b>{{e.kind||e.status}}</b><span>{{e.detail||'—'}}</span><span>{{e.confirmed||e.author||e.verified||'—'}}</span>
      </div>
    </template>
    <template #footer><ElButton @click="record=null">‹ 返回明细</ElButton></template>
  </ElDialog>
  <ElDialog v-model="rules" class="qe-movable" title="结案及时率 · 统计口径" width="650px">
    <p>按预计完成日期归期，统计截至所选日期已到期的轮次。按期结案数除以应结案数，分母为零显示「—」。跨月改期会改变两种口径的分母。</p>
    <p>一个问题每次有效结案后确认复发才另计一轮。实际结案取 QE 确认的日期，复查不覆盖结案日期。今日到期未结单列，次日起算逾期。</p>
    <p>原计划取各在用措施最初可查的预计日期中最晚一天，调整后取最新日期中最晚一天。排除已取消和已被替代项。无变更记录时沿用现有预计完成日期。推迟原因仅显示原有记录。</p>
    <p>改善及时率按每条到期在用措施的实际完成日期计算。计划填写率按截至统计日最新轮次计划完整的有效问题数除以全部有效问题数，包含未到期问题。未设日期的轮次不进入结案及时率。</p>
    <p>选改善负责人时，整项结案仍核对该问题的所有在用措施，改善及时率仅统计该负责人的措施。图稿示例独立计算，不写入台账。</p>
  </ElDialog>
</div>
</template>
<style scoped>
.timing{padding:12px 16px;display:grid;gap:12px;grid-template-columns:minmax(0,1fr);font-size:14px;container-type:inline-size}
.time-panel,.timing .metric{background:white;border:1px solid #dae4ef;border-radius:9px;min-width:0;overflow:hidden}
.line{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.line .push{margin-left:auto}
.timing .el-button+.el-button{margin-left:0}
.controls{padding:12px 16px}
.project-filters{display:grid;grid-template-columns:minmax(0,1.2fr) repeat(2,minmax(0,1fr));gap:10px;flex:1 0 420px;max-width:528px;align-items:center}
.project-filters .el-select{min-width:0}
.controls :deep(.month.el-date-editor){width:153px}
.controls :deep(.cut.el-date-editor){width:166px}
.advanced{border-top:1px solid #e5ebf2;padding-top:12px;margin-top:12px;display:grid;grid-template-columns:130px 166px repeat(3,minmax(0,1fr))}
.advanced .el-select{min-width:0}
@container (min-width:1540px){
 .advanced{grid-template-columns:130px 166px 1.28fr 1fr 1fr 1fr 1.18fr 1.28fr 1.18fr 1fr}
}
.metric-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.timing .metric{height:auto;padding:12px 13px;text-align:left;color:#19354d;white-space:normal}
.timing .metric:hover,.timing .metric.selected{border-color:var(--ink);background:color-mix(in srgb,var(--ink) 4%,white)}
.metric :deep(>span){display:grid;gap:7px;width:100%;justify-content:stretch}
.metric-top,.metric-num{display:flex;align-items:center;gap:8px}
.metric-top{font-weight:600;line-height:20px}
.metric-top .el-icon:first-child{color:var(--ink);width:27px;height:27px;border-radius:6px;background:color-mix(in srgb,var(--ink) 10%,white);font-size:18px}
.metric-top .el-icon:last-child{margin-left:auto;color:#8fa5bb}
.metric-num{align-items:baseline;flex-wrap:wrap;gap:5px 10px}
.metric-num b{font:650 28px/34px 'Segoe UI',sans-serif;color:var(--ink)}
.timing small{color:#5c7187;font-size:13px;line-height:18px}
.panel-title{min-height:46px;padding:8px 16px}
h2{font-size:16px;margin:0;line-height:23px;overflow-wrap:anywhere}
h3{font-size:15px;margin:15px 0 6px}
p{margin:6px 0 10px;line-height:1.7}
.totals{gap:2px}
.timing :deep(.el-table th.el-table__cell){background:#f4f7fb;color:#425970;font-weight:600}
.timing :deep(.el-table .cell){padding:0 6px;line-height:20px;font-size:13px;word-break:normal;overflow-wrap:anywhere}
.timing :deep(.el-table .el-button--small){height:26px;padding:0 8px;width:auto;font-size:13px}
.timing :deep(.el-table .el-button.is-text){padding:0 4px}
.timing :deep(.el-table td.el-table__cell){height:46px;padding:3px 0}
.timing :deep(.el-table .el-table__cell:last-child .el-button){width:85px}
.timing :deep(.el-table .el-table__cell:last-child .cell){padding-right:17px}
.timing :deep(.el-table tr.chosen-project){--el-table-tr-bg-color:#edf6ff}
.timing :deep(.el-table tr.chosen-project td:first-child){box-shadow:inset 3px 0 #308cf5}
.timing :deep(.el-table .cell:first-child){padding-left:9px}
.timing :deep(.el-table .el-button.marked),.timing .bucket.marked{background:#deedff;box-shadow:inset 0 0 0 1px #a7cdfd}
.timing .ratio-btn :deep(>span){display:flex;gap:5px}
.ratio-btn b{font:650 14px 'Segoe UI'}
.ratio-btn small{font:13px 'Segoe UI'}
.track{display:block;background:#e7eef6;border-radius:6px;height:7px;width:39px;overflow:hidden}
.track i{display:block;height:100%;border-radius:6px}
.green{color:#008674}.blue{color:#216dce}
.bottom-grid{display:grid;grid-template-columns:minmax(325px,29%) minmax(0,1fr);gap:12px}
.aging{align-self:start;padding-bottom:4px}
.timing .bucket{display:flex;width:calc(100% - 24px);margin:0 12px!important;padding:0 6px;height:30px;font-size:13px}
.bucket :deep(>span){width:100%;display:grid;grid-template-columns:76px 1fr 23px 38px;gap:8px;text-align:right;align-items:center}
.bucket :deep(>span>span:first-child){text-align:left}
.bucket .track{width:100%;height:9px}
.warning{color:#99550b;padding:10px 13px;border-top:1px solid #edf1f6;margin-top:7px;font-size:13px;gap:5px}
.line2{display:block}
.sample{margin:8px 13px 12px;background:#f3f8fe;padding:8px 13px;border-left:3px solid #4497ef;line-height:22px;font-size:13px;overflow-wrap:anywhere}
.sample b{margin-right:14px}
.explanation{font-size:13px;color:#536c86}
.history-grid{display:grid;grid-template-columns:repeat(4,1fr);background:#eff6ff;padding:12px;margin-top:12px}
.history-grid b{display:block;font-size:16px;margin:5px 0}
.event-row{display:grid;grid-template-columns:103px 100px 1fr 86px;gap:8px;padding:8px 0;border-top:1px solid #e4ebf2;overflow-wrap:anywhere}
@container (max-width:1320px){
 .timing .metric{padding:10px}
 .metric-top .el-icon:last-child{display:none}
 .metric-num b{font-size:25px}
 .metric-num small{font-size:12px}
 .recap{display:none}
}
@container (max-width:1180px){
 .metric-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
 .timing .metric{padding:8px 11px}
 .metric-num b{font-size:24px;line-height:28px}
 .metric :deep(>span){gap:3px}
}
@container (max-width:960px){
 .bottom-grid{grid-template-columns:minmax(0,1fr)}
 .project-filters{max-width:100%;flex-basis:390px;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
 .project-filters :deep(.el-select__wrapper){padding-inline:8px;gap:4px}
}
@container (max-width:825px){.advanced{grid-template-columns:130px 166px repeat(2,minmax(0,1fr))}}
@container (max-width:700px){.advanced{grid-template-columns:repeat(auto-fit,minmax(166px,1fr))}}
@container (max-width:680px){.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
