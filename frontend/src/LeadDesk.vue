<script setup>
import {loginKey} from './auth/business'
import {computed,ref,inject,watch,onUnmounted} from 'vue'
const auth=inject(loginKey,null)
import {ElAutocomplete,ElDatePicker,ElButton,ElSelect,ElOption,ElRadioButton,ElRadioGroup,ElTable,ElTableColumn,ElInput,ElTag,ElIcon} from 'element-plus'
import {ElDialog,mayDiscard} from './iqcDialog'
import {ChatLineSquare,Tickets,Histogram,ArrowRight,Plus} from '@element-plus/icons-vue'
import {leadKey,operators,buckets,bucket,taskMatches,shortName,statusText,waitText} from './lead'
import {accounts,currentReport} from './disposition'
import {ownerOf,last,canWork,teamKey,pendingLabel,statusOf,workMatches} from './iqc'
import {sameBatch} from './iqcStorage'
import {complaintKey} from './complaints'
import WorkMetrics from './WorkMetrics.vue'
import {dateRange,inRange,suggestFrom,transferOptions,byDeadline,timing} from './iqcMetrics'
import WorkLog from './WorkLog.vue'
const props=defineProps({batches:Array})
const emit=defineEmits(['start','inspect','go'])
const {templateMode,versions,filters,transfer}=inject(leadKey)
const {complaints,show}=inject(complaintKey)
const now=ref(Date.now()),timer=setInterval(()=>now.value=Date.now(),60000)
onUnmounted(()=>clearInterval(timer))
watch(()=>props.batches,()=>now.value=Date.now())
const today=computed(()=>new Date(now.value).toLocaleDateString('sv-SE'))
const {markLabels}=inject(teamKey)
const picked=ref([]),taskTable=ref()
const members=[...operators,'']
const matching=(b,id)=>id==='all'||ownerOf(b)===id
const matchDate=d=>inRange(d,dateRange(filters.range,today.value,filters.dates))
const period=computed(()=>props.batches.filter(b=>matchDate(b.date)))
const rows=computed(()=>period.value.filter(b=>matching(b,filters.taskPerson)))
const pending=computed(()=>props.batches.filter(b=>workMatches(b,'全部')&&matching(b,filters.taskPerson)))
const allLots=computed(()=>filters.lotView)
const suppliers=computed(()=>[...new Set(props.batches.map(b=>b.supplier))])
const clockOf=b=>timing(b,now.value)
const stageOptions=['','检验中','待处置','待签核','采购复核中','待复检','待贴标','soon','overdue']
const statusTitle=s=>({'':'当前待办',soon:'临近超期',overdue:'超期未交'})[s]||s
const currentMatch=(b,s)=>['soon','overdue'].includes(s)?clockOf(b).kind===s:taskMatches(b,s)
const countFor=s=>pending.value.filter(b=>currentMatch(b,s)).length
const tasks=computed(()=>(allLots.value?period.value:pending.value).filter(b=>
  matching(b,filters.taskPerson)&&currentMatch(b,filters.state)&&
  (!filters.arrivalDates?.length||inRange(b.date,filters.arrivalDates))&&(!filters.supplier||filters.supplier===b.supplier)&&
  [b.id,b.code,b.name,b.supplier].join(' ').toLowerCase().includes(filters.text.trim().toLowerCase()))
  .sort((a,b)=>byDeadline(a,b,now.value)))
const awaiting=computed(()=>complaints.value.filter(c=>!c.assessment||c.assessment==='待确认').map(c=>c.id))
const selected=ref(null),to=ref(''),reason=ref(''),logs=ref(false)
// 弹窗保持打开时的原单。异批刷新后使用最新对象提交，本批变动或移除时须重新核对。
const transferTarget=computed(()=>{
 if(!selected.value)return null
 const current=props.batches.find(b=>b.id===selected.value.id)
 return current&&sameBatch(current,selected.value)?current:null
})
const changes=computed(()=>props.batches.flatMap(b=>(b.activity||[]).filter(a=>['组长转交','接手工作'].includes(a.type)&&matchDate(a.time.slice(0,10))).map(a=>({...a,lot:b.id}))).sort((a,b)=>b.time.localeCompare(a.time)))
const follow=computed(()=>complaints.value.filter(c=>c.state==='跟进中'))
const revisions=computed(()=>versions.value.filter(v=>matchDate(v.time.slice(0,10))).reverse())
const shortcuts=[['客户投诉维护','关联批次与图片，设置检验提醒',ChatLineSquare,show],['检验模板管理','新建、调整和查阅共用标准',Tickets,()=>templateMode.value='standards'],['供应商品质看板','查看绩效、尺寸与配合分析',Histogram,()=>emit('go','A')]]
const load=id=>props.batches.filter(b=>ownerOf(b)===id&&workMatches(b,'全部')).length
async function cancelTransfer(){
 if(await mayDiscard(to.value||reason.value,'转交信息'))choose(null)
}
const transferTip=computed(()=>!transferTarget.value?'批次已更新，请取消后重新核对':!to.value?'请选择接手人':!reason.value.trim()?'请填写转交原因':'仅变更经办人，保留历史署名')
function choose(b){selected.value=b;to.value='';reason.value=''}
watch(()=>tasks.value.map(b=>b.id).join('|'),()=>{picked.value=[];taskTable.value?.clearSelection()})
function pickStage(s){
 if(!s||s==='来料')openList(s)
 else {filters.state=s;if(['soon','overdue'].includes(s))filters.lotView=false}
}
function mark(list){
 if(list.length&&list.every(b=>tasks.value.includes(b)&&canWork(b,'leader')&&pendingLabel(b)))markLabels(list.map(pendingLabel))
}
function openList(s='',id=filters.taskPerson){
 Object.assign(filters,{lotView:s==='来料',state:s,taskPerson:id,text:'',arrivalDates:[],supplier:''})
 taskTable.value?.clearSort()
 taskTable.value?.setScrollTop(0)
 choose(null)
}
watch(()=>[filters.range,filters.dates],()=>{if(allLots.value)openList('来料')})
async function confirm(){
 if(transferTarget.value&&await transfer(transferTarget.value,to.value,reason.value))choose(null)
}

function enter(b){
 const own=canWork(b,'leader')
 emit('inspect',b,own&&b.draft?'':own&&statusOf(b)==='待复检'?'@recheck':currentReport(b)?.id)
}
</script>
<template>
<div class="lead">
 <WorkMetrics :batches="batches">
  <ElButton @click="logs=true">转交履历</ElButton>
  <ElButton type="primary" :icon="Plus" @click="emit('start')">开始来料检验</ElButton>
  <ElButton v-if="!auth||auth.binding.keys.has('reports')" @click="emit('go','reports')">历史报告查询</ElButton>
 </WorkMetrics>
 <div class="live-strip">
  <ElButton class="arrival" size="small" @click="openList('来料')">来料 {{rows.length}} 批 · {{filters.range}}</ElButton>
  <ElButton v-for="s in stageOptions" :key="s" :class="s" size="small" :type="s===filters.state?'primary':'default'" @click="openList(s)">{{statusTitle(s)}} {{countFor(s)}}</ElButton>
  <small>不限统计日期</small>
 </div>
 <div class="grid">
  <div>
   <section class="card">
    <div class="bar">
     <h2>{{allLots?'来料明细':'当前待办'}}</h2><ElTag size="small">{{tasks.length}} 批</ElTag>
     <ElRadioGroup size="small" :model-value="filters.taskPerson==='all'?'all':filters.taskPerson==='leader'?'leader':'other'" aria-label="任务范围" @change="id=>openList(allLots?filters.state:'',id)">
      <ElRadioButton value="all">全部团队</ElRadioButton><ElRadioButton value="leader">我的任务</ElRadioButton>
     </ElRadioGroup>
     <ElSelect v-model="filters.taskPerson" aria-label="任务经办人" placeholder="共同待检" style="width:120px">
      <ElOption label="全部经办人" value="all"/><ElOption v-for="id in members" :key="id" :label="shortName(id)" :value="id"/>
     </ElSelect>
     <div class="spacer"/>
     <ElSelect :model-value="filters.state" @change="pickStage" placeholder="全部未完成"  aria-label="任务环节" style="width:128px"><ElOption label="全部来料" value="来料"/><ElOption label="全部未完成" value=""/><ElOption v-for="s in [...buckets,'未检','草稿','待处置','待签核','采购复核中','soon','overdue']" :key="s" :label="statusTitle(s)" :value="s"/></ElSelect>
     <ElInput v-model="filters.text" clearable aria-label="筛选团队任务" placeholder="批次、料号、品名或供应商" style="width:205px"/>
    </div>
    <div class="bar subfilters">
     <ElDatePicker v-model="filters.arrivalDates" type="daterange" size="small" value-format="YYYY-MM-DD" range-separator="至" start-placeholder="来料起日" end-placeholder="来料止日" style="max-width:250px"/>
     <ElSelect v-model="filters.supplier" aria-label="任务供应商" size="small" clearable filterable placeholder="全部供应商" style="width:148px"><ElOption v-for="s in suppliers" :key="s" :value="s"/></ElSelect>
     <small>{{allLots?'按来料日期 · 已完成只读':'跨期保留 · 超期优先'}}</small><div class="spacer"/>
     <ElButton size="small" @click="openList('','all')">{{allLots?'返回当前待办':'重置任务筛选'}}</ElButton>
    </div>
    <div class="bar" v-if="filters.state==='待贴标'">
      <small>{{picked.length?'实际贴标后再确认。':'请先勾选本人已完成贴标的批次。'}}</small>
      <ElButton type="success" size="small" :disabled="!picked.length" @click="mark(picked)">批量确认已贴标（{{picked.length}}）</ElButton>
    </div>
    <ElTable :data="tasks" size="small" ref="taskTable" row-key="id" @selection-change="picked=$event" :max-height="420" empty-text="当前条件下无匹配批次，请调整筛选">
     <ElTableColumn v-if="filters.state==='待贴标'" type="selection" width="40" :selectable="b=>canWork(b,'leader')&&!!pendingLabel(b)"/>
     <ElTableColumn label="批次号" prop="id" min-width="144" fixed sortable><template #default="{row}"><ElButton v-if="last(row)" text size="small" class="lot-button" @click="emit('inspect',row,currentReport(row).id)">{{row.id}}</ElButton><b v-else>{{row.id}}</b></template></ElTableColumn>
     <ElTableColumn label="料号" prop="code" min-width="124" sortable/>
     <ElTableColumn label="品名" prop="name" min-width="86" sortable/>
     <ElTableColumn label="供应商" prop="supplier" min-width="118" sortable/>
     <ElTableColumn label="数量" prop="qty" min-width="76" sortable/>
     <ElTableColumn label="初检时效" width="172" sortable :sort-method="(a,b)=>byDeadline(a,b,now)">
      <template #default="{row}"><b :class="clockOf(row).kind">{{clockOf(row).label}}</b><small v-if="row.dueAt">截止 {{row.dueAt.slice(5,16)}}</small></template>
     </ElTableColumn>
     <ElTableColumn label="经办人" width="96"><template #default="{row}">{{shortName(ownerOf(row))}}</template></ElTableColumn>
     <ElTableColumn label="当前环节" width="94"><template #default="{row}"><ElTag size="small" :type="bucket(row)==='已完成'?'success':bucket(row)==='检验中'?'primary':'warning'">{{bucket(row)}}</ElTag><small v-if="allLots">{{statusOf(row)}}</small></template></ElTableColumn>
     <ElTableColumn label="工作进度" min-width="132"><template #default="{row}">{{statusText(row)}}</template></ElTableColumn>
     <ElTableColumn label="来料日期" prop="date" width="125" sortable/>
     <ElTableColumn label="建立时间" prop="createdAt" width="152" sortable><template #default="{row}">{{row.createdAt||'未记录'}}</template></ElTableColumn>
     <ElTableColumn label="等待时间" min-width="94"><template #default="{row}">{{workMatches(row,'全部')?waitText(row,now):'—'}}</template></ElTableColumn>
     <ElTableColumn label="操作" width="184" align="center" fixed="right"><template #default="{row}">
      <div class="task-actions">
      <ElButton v-if="canWork(row,'leader')&&pendingLabel(row)" type="success" size="small" @click="mark([row])">确认已贴标</ElButton>
      <ElButton v-else-if="last(row)||canWork(row,'leader')" :type="canWork(row,'leader')&&(!last(row)||statusOf(row)==='草稿')?'primary':canWork(row,'leader')&&statusOf(row)==='待复检'?'warning':'default'" size="small" @click="enter(row)">{{canWork(row,'leader')&&statusOf(row)==='草稿'?'继续检验':canWork(row,'leader')&&statusOf(row)==='待复检'?'开始复检':last(row)?'查看报告':'开始检验'}}</ElButton>
      <ElButton v-if="workMatches(row,'全部')" size="small" class="transfer-action" @click="choose(row)">转交</ElButton>
      </div>
     </template></ElTableColumn>
    </ElTable>
    <div class="bar"><small>处置中含待签核与采购复核。等待从最近一次操作起算，仅供参考。</small></div>
   </section>
  </div>
  <aside>
   <section class="card"><div class="bar"><h2>管理快捷入口</h2></div>
    <ElButton v-for="[label,hint,icon,run] in (!auth||auth.binding.iqcBoard?shortcuts:shortcuts.slice(0,2))" :key="label" class="shortcut" text @click="run()"><ElIcon class="task-icon" :class="'task-'+icon.name" aria-hidden="true"><component :is="icon"/></ElIcon><span><b>{{label}}</b><small>{{hint}}</small></span><ElIcon><ArrowRight/></ElIcon></ElButton>
   </section>
   <section class="card"><div class="bar"><h2>管理提醒</h2></div>
    <div class="bar"><span>客诉待确认<small>等待核对检验归属</small></span><div class="spacer"/><ElButton size="small" @click="show('待确认')">{{awaiting.length}} 条待确认</ElButton></div>
    <div class="bar"><span>客诉跟进<small>{{follow[0]?.issue?.slice(0,18)||'暂无跟进事项'}}</small></span><div class="spacer"/><ElButton size="small" @click="show('跟进中')">{{follow.length}} 条</ElButton></div>
    <div class="bar"><span>模板更新记录<small>{{revisions[0]?.code||'期间内暂无更新'}}</small></span><div class="spacer"/><ElButton size="small" @click="templateMode='history'">{{revisions.length}} 项</ElButton></div>
    <div class="bar"><span>团队转交<small>期间内转交和接手记录</small></span><div class="spacer"/><ElButton size="small" @click="logs=true">{{changes.length}} 次</ElButton></div>
   </section>
  </aside>
  <ElDialog :model-value="!!selected" title="转交工作" :close-on-click-modal="true" width="min(630px,94vw)" append-to-body class="iqc-lookup" :before-close="cancelTransfer">
   <div v-if="selected" class="transfer">
    <b>{{selected.id}} · {{selected.name}}</b><small>{{selected.code}}　{{selected.supplier}}　{{selected.qty}} 件</small>
    <div class="flow">{{shortName(ownerOf(selected))}}　 → 　{{to?shortName(to):'请选择接手人'}}<small>{{statusText(selected)}}</small></div>

    <label>转交给<ElSelect v-model="to" aria-label="转交给" placeholder="选择接手人"><ElOption v-for="id in operators.filter(i=>i!==ownerOf(selected))" :key="id" :value="id" :label="shortName(id)+' · 当前 '+load(id)+' 批未完成'"/></ElSelect></label>
    <label>转交原因<ElAutocomplete v-model="reason" aria-label="转交原因" :fetch-suggestions="suggestFrom(transferOptions)" :debounce="0" clearable placeholder="下拉选择、补充说明或自定义原因" style="width:100%"/></label>

    <WorkLog :batch="selected" expanded/>
   </div>
   <template #footer><small role="status">潘武 · {{transferTip}}</small><div class="spacer"/><ElButton @click="cancelTransfer">取消</ElButton><ElButton type="primary" :disabled="!transferTarget||!to||!reason.trim()" @click="confirm">确认转交</ElButton></template>
  </ElDialog>
 </div>
 <ElDialog title="转交履历" v-model="logs" width="min(840px,90vw)" append-to-body>
  <ElTable :data="changes" max-height="460" empty-text="本期间暂无交接"><ElTableColumn prop="time" label="时间" width="166"/><ElTableColumn prop="lot" label="批次"/><ElTableColumn label="操作人 / 动作"><template #default="{row}">{{accounts[row.actor]}}<small>{{row.type}}</small></template></ElTableColumn><ElTableColumn prop="detail" label="交接与原因" min-width="200"/></ElTable>
 </ElDialog>
</div>
</template>
<style scoped>
.live-strip{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:9px}
.live-strip .el-button{margin:0}
.live-strip .arrival{background:#eef6ff;color:#165eaa;border-color:#bdd8f2}
.soon{color:#ad5a06}.overdue,.late{color:#bc3930}.onTime{color:#087c69}
.subfilters{padding-top:0!important}
.lead .card .bar{gap:7px;padding:8px 12px}
.lead .card :deep(.el-table td .cell){white-space:normal;overflow-wrap:anywhere}
.lead .grid>div>.card .subfilters{padding-top:0}
.lead .grid>div>.card{margin-top:9px}
.live-strip .el-button--primary{color:white}

.lead{padding:10px 16px 26px;max-width:1680px;margin:auto}.line,.bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.spacer{flex:1}.lead .el-button{margin:0}.lead .metrics .el-button{min-width:0;padding-inline:4px}.bar{padding:12px 16px}.bar+.bar{border-top:1px solid #ebf0f6}.lead small{color:#576e85;display:block;line-height:1.6;font-weight:400}.card{background:white;border:1px solid #dae5f0;border-radius:10px;min-width:0;overflow:hidden;margin-top:14px;box-shadow:0 2px 6px #144e8010}.overview .bar{border-bottom:1px solid #e9eff6}.metrics{display:flex}.metrics .el-button{flex:1;height:auto;padding:17px 8px;border:0;border-radius:0;border-right:1px solid #e6edf5}.metrics b{font-size:24px;margin-top:6px;display:block;color:#146abd}.metrics .el-button:nth-child(2) b{color:#068477}.metrics .el-button:nth-child(4) b{color:#b4690f}.metrics small{display:inline}.metrics .el-icon{margin-left:16px;color:#87a4bc}.chosen{background:#e9f4ff}.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(285px,28%);gap:16px;align-items:start}.grid>div,.grid aside{min-width:0}.shortcut{width:100%;height:auto;justify-content:start;padding:16px;text-align:left;white-space:normal;line-height:1.6}.shortcut :deep(>span){width:100%;display:flex;gap:10px;text-align:left}
.shortcut .task-icon{width:36px;height:36px;flex:0 0 36px;padding:0;font-size:21px;border-radius:9px;background:#e6f2ff;color:#1766bb}
.shortcut .task-ChatLineSquare{background:#fff1df;color:#b9570a}
.shortcut .task-Tickets{background:#dff6f1;color:#067869}

.shortcut :deep(.task-icon svg){width:21px;height:21px}
.shortcut .el-icon:last-child{margin-left:auto}.transfer{padding:12px 16px}.transfer label{display:block;margin:16px 0;line-height:2}.flow{padding:16px;background:#eff5fc;border-radius:7px;margin:12px 0}.task-actions{display:grid;grid-template-columns:92px 52px;gap:6px;justify-content:center;align-items:center}
.task-actions .el-button{width:100%}
.task-actions .transfer-action{grid-column:2}
.lead :deep(.el-table .el-button){height:26px;font-size:13px;padding:0 9px;text-decoration:none}
.lead :deep(.el-table .el-button.is-text){padding:0 3px;color:#185aa9;font-weight:600}
.lead :deep(.el-table .el-button.lot-button){max-width:100%;white-space:normal;height:auto;min-height:22px;overflow-wrap:anywhere;text-align:left}
.lead :deep(.el-table .el-button:not(.is-text)){background:#f4f7fa;color:#304865;border-color:#cfdbe8}
.lead :deep(.el-table .el-button:not(.is-text):hover){color:#165fae;background:#eaf4ff;border-color:#83bdfa}
.lead :deep(.el-table .el-button:is(.el-button--primary,.el-button--success,.el-button--warning)){background:var(--el-button-bg-color);border-color:var(--el-button-border-color);color:white}
.lead :deep(.el-table .el-button:is(.el-button--primary,.el-button--success,.el-button--warning):hover){background:var(--el-button-hover-bg-color);border-color:var(--el-button-hover-border-color);color:white}
.lead :deep(.el-table .cell){font-size:13px}
.lead :deep(.el-table__row){cursor:default}

@container iqc (max-width:1140px){.grid{grid-template-columns:minmax(0,1fr)}.grid>aside:not(.card){display:grid;grid-template-columns:1fr 1fr;gap:16px}}
@container iqc (max-width:850px){.metrics .el-icon{display:none}.metrics b{font-size:19px}.lead{padding:10px}.lead .bar{padding:10px}.grid>aside:not(.card){grid-template-columns:1fr}.line{gap:6px}}
</style>
