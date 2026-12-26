<script setup>
import {computed,ref,watch,nextTick,onDeactivated} from 'vue'
import {ElButton,ElMessage,ElTag,ElSelect,ElOption,ElDatePicker,ElTable,ElTableColumn,ElDialog,ElPagination,ElScrollbar} from 'element-plus'
import 'element-plus/es/components/scrollbar/style/css'
import {Filter,InfoFilled} from '@element-plus/icons-vue'
import 'element-plus/es/components/date-picker/style/css'
import 'element-plus/es/components/pagination/style/css'
import 'element-plus/es/components/empty/style/css'
import {stages,dates,replay,atStage,tally,ratio} from './projects'
import {ownerHistory} from '../qe/timeliness.js'
import TimelinessBoard from '../qe/TimelinessBoard.vue'
import {db,commit} from '../qe/store'
import {lanes} from '../qe/trial.js'
import {projectLabel,projectOptions} from '../qe/model'
import {hrefFor} from './iqcMenus'
import Identity from '../auth/Identity.vue'
import {loginKey} from '../auth/business'
import {inject} from 'vue'
const auth=inject(loginKey,null)
const trial=import.meta.env.DEV&&location.port==='5176'
const props=defineProps({view:{type:String,required:true}})
// 沿用现有看板路由，查询参数只负责直达页内的及时率视图。
const timePanel=ref()
const timely=ref(props.view==='qe'&&new URLSearchParams(location.search).get('qeTab')==='timeliness')
const visitedTime=ref(timely.value)
function updateAddress(){
  const url=new URL(location.href)
  if(timely.value)url.searchParams.set('qeTab','timeliness')
  else url.searchParams.delete('qeTab')
  if(url.href!==location.href)history.replaceState(history.state,'',url)
}
function tab(next){
  timely.value=next==='timeliness'
  if(timely.value)visitedTime.value=true
  updateAddress()
  const dest=timely.value?'list':next
  if(mode.value!==dest)switchTo(dest)
}
function leaveTiming(){
  if(timely.value){timely.value=false;updateAddress()}
}
watch(()=>props.view,view=>{if(view!=='qe')leaveTiming()})
onDeactivated(leaveTiming)
const projects=computed(()=>auth?db.projects.filter(p=>auth.binding.can('qeBoard',p)):db.projects)
const labels=computed(()=>new Map(projects.value.map(p=>[p.code,projectLabel(p)])))
const phases=p=>p.phases||stages
const stageName=(code,n)=>phases(projects.value.find(p=>p.code===code)||replay)[n]
const mode=computed(()=>props.view==='qe'?'list':props.view)
const selected=ref(auth?projects.value[0]?.code:'RX'),advanced=ref(false)
const filters=ref({}),rules=ref(false)
const table=ref(),details=ref(),start=ref(0),limit=4
const selectedProject=computed(()=>mode.value==='example'?replay:projects.value.find(p=>p.code===selected.value)||projects.value[0])
const fields=[
  ['group','项目组'],['lead','项目 QE'],['code','项目名称'],['stage','项目阶段'],['model','型号'],
  ['engineer','项目工程师'],['spec','规格'],['type','问题类别'],['owner','改善负责人'],['status','问题状态'],['resp','责任类别'],['grade','严重等级']
]
const groups=computed(()=>projectOptions(projects.value,'group',auth?[]:db.customGroups))
function selectGroup(value){
  const name=value?.trim()||''
  if(name&&!groups.value.includes(name)){
    if(!commit(d=>{d.customGroups=[...(d.customGroups||[]),name]}))return
    ElMessage.success('项目组「'+name+'」已加入筛选选项')
  }
  filters.value.group=name
}
function options(k){
  if(k==='owner')return ownerHistory(projects.value.flatMap(p=>p.issues))
  if(k==='stage') return [...new Set(projects.value.flatMap(p=>phases(p).slice(0,p.stage+1)))]
  if(k==='model')return [...new Set(projects.value.flatMap(p=>p.models))]
  if(k==='status')return ['待分析','改善中','待验证','暂时控制','待结案','已结案']
  const values=projects.value.flatMap(p=>p[k]?[p[k]]:p.issues.map(i=>i[k]))
  return [...new Set(values.filter(Boolean))]
}
const rows=computed(()=>{
  if(mode.value!=='list'){
    const p=selectedProject.value
    if(!p)return []
    return phases(p).slice(0,p.stage+1).map((_,i)=>atStage(p,i,mode.value==='example'?{}:filters.value))
  }
  const f=filters.value
  const matched=projects.value.filter(p=>['group','lead','engineer','spec','code'].every(k=>!f[k]||f[k]===p[k]))
    .filter(p=>!f.stage||phases(p).slice(0,p.stage+1).includes(f.stage))
    .map(p=>atStage(p,f.stage?phases(p).indexOf(f.stage):p.stage,f))
    .filter(s=>s.list.length)
  return lanes(matched).flatMap(lane=>lane.items)
})
const populations=computed(()=>mode.value==='list'?rows.value:rows.value.slice(-1))
const summary=computed(()=>tally(populations.value.flatMap(r=>r.list)))
const urgent=computed(()=>populations.value.filter(r=>r.urgent.length))
function distribution(field){
  const values={}
  for(const entry of summary.value.pending) (values[entry[field]]??=[]).push(entry)
  return Object.entries(values).sort(([a,x],[b,y])=>field==='grade'?a.localeCompare(b):y.length-x.length)
}
const grades=computed(()=>distribution('grade'))
const reasons=computed(()=>distribution('resp'))
const metrics=[['list','累计问题'],['closed','已结案'],['pending','未结案'],['urgent','A 级未结'],['verify','待验证'],['temp','暂时控制'],['relapsed','曾复发']]
const dialog=ref(false),title=ref(''),records=ref([]),active=ref(null),page=ref(1)
function show(t,list){
  title.value=t
  records.value=list
  active.value=null
  page.value=1
  dialog.value=true
}
function showRate(row,latest){
  const items=latest?row.fresh:row.list
  const n=latest?row.doneNew.length:row.closed.length
  show((row.project?projectLabel(row.project)+' · '+phases(row.project)[row.stage]+' · ':'')+(latest?'新增':'累计')+'结案率　'+n+' / '+items.length+'　'+ratio(n,items.length),items)
}
function inspect(issue){
  show(issue.id,[issue])
  active.value=issue
}
let listPosition=null
function returnDesk(){location.hash=auth?auth.binding.hash:'#/qe'}
function switchTo(next,code){
  if(mode.value==='list'){
    listPosition={table:table.value?.$el.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')?.scrollTop||0,
      urgent:details.value?.wrapRef?.scrollTop||0,top:window.scrollY}
  }
  if(code)selected.value=code
  location.hash=hrefFor(next==='list'?'qe':next).slice(1)
}
function first(){table.value?.setScrollTop(0);start.value=0}
function scroll({scrollTop}){start.value=Math.max(0,Math.min(rows.value.length-limit,Math.round(scrollTop/43)))}
function locate(r){
  if(!r.urgent.length || mode.value!=='list')return
  const unit=details.value?.wrapRef?.querySelector('[data-code="'+r.project.code+'"]')
  if(unit)details.value.setScrollTop(unit.offsetTop)
}
watch(rows, list=>{
  // 由侧栏进入阶段分析时，优先保留当前筛选结果里的项目。
  if(mode.value==='list' && list.length && !list.some(row=>row.project.code===selected.value)){
    selected.value=list[0].project.code
  }
  nextTick(()=>{
    if(mode.value==='list'&&listPosition){
      table.value?.setScrollTop(listPosition.table)
      details.value?.setScrollTop(listPosition.urgent)
      window.scrollTo(0,listPosition.top)
      listPosition=null
    }else{first();details.value?.setScrollTop(0)}
  })
})
</script>
<template>
  <div class="qe" :class="{'timely-view':timely}">
    <div class="qe-head">
      <div class="inline"><ElButton size="small" @click="returnDesk">‹ 返回工作台</ElButton>
      <h1>QE 项目问题看板</h1><ElTag v-if="trial" type="warning" effect="dark">QE 试改版 · QE-R9</ElTag></div>
      <div class="view-tabs" aria-label="项目问题看板视图">
        <ElButton v-for="[v,label] in [['list','项目进度对比'],['phase','阶段分析'],['timeliness','结案及时率']]" :key="v"
          text :class="{current:timely?v==='timeliness':mode===v}" :aria-pressed="timely?v==='timeliness':mode===v" @click="tab(v)">{{label}}</ElButton>
      </div>
      <div class="inline">
        <ElButton v-if="!auth" :type="mode==='example'?'primary':'default'" @click="tab('example')">跨阶段示例</ElButton>
        <ElButton :icon="InfoFilled" @click="timely?timePanel.showRules():rules=true">统计口径</ElButton>
        <Identity v-if="auth"/>
      </div>
    </div>
    <TimelinessBoard v-if="visitedTime" v-show="timely" ref="timePanel" :visible="timely" :projects="projects"/>
    <div class="qe-main" v-show="!timely">
      <div class="q-panel controls-q" v-if="mode==='list'">
        <div class="inline">
          <ElSelect :model-value="filters.group" clearable filterable :allow-create="!auth" default-first-option
            aria-label="项目组" placeholder="项目组 · 选择或输入" @change="selectGroup">
            <ElOption v-for="g in groups" :key="g" :label="g" :value="g"/>
            <template #footer><small>输入新组名后按回车，建项时可复用</small></template>
          </ElSelect>
          <ElSelect v-for="[key,name] in fields.slice(1,5)" clearable filterable :key="key" :aria-label="name" v-model="filters[key]" :placeholder="name+' · 全部'">
            <ElOption v-for="v in options(key)" :key="v" :label="key==='code'?labels.get(v):v" :value="v"/>
          </ElSelect>
          <ElButton :icon="Filter" @click="advanced=!advanced">{{advanced?'收起筛选':'更多筛选'}}</ElButton>
          <ElButton @click="filters={}">重置</ElButton>
        </div>
        <div v-if="advanced" class="inline extra">
          <ElDatePicker v-model="filters.range" value-format="YYYY-MM-DD" type="daterange" start-placeholder="首次登记起" end-placeholder="首次登记止"/>
          <ElSelect v-for="[key,name] in fields.slice(5)" clearable filterable :key="key" :aria-label="name" v-model="filters[key]" :placeholder="name">
            <ElOption v-for="v in options(key)" :key="v" :label="v" :value="v"/>
          </ElSelect>
        </div>
        <small v-else-if="Object.keys(filters).some(k=>filters[k]&&!['group','lead','code','stage','model'].includes(k))">已使用更多筛选条件，展开查看或重置。</small>
      </div>
      <div v-else class="q-panel q-row">
        <template v-if="mode==='example'">
          <b>PRD 第 6.2 节 · 独立示例</b>
          <span>甲在 TR 结案、TR2 复发、SS 再次结案。乙在 TR 新增、TR2 结案。</span>
        </template>
        <template v-else>
          <ElSelect v-model="selected" aria-label="分析项目" style="width:220px">
            <ElOption v-for="p in projects" :key="p.code" :value="p.code" :label="projectLabel(p)"/>
          </ElSelect>
          <span v-if="selectedProject">{{selectedProject.group}}　主负责 QE · {{selectedProject.lead}}　工程师 · {{selectedProject.engineer}}</span>
          <span>按阶段末回查，保留问题筛选</span>
        </template>
        <ElButton size="small" @click="switchTo('list')">‹ 返回项目对比</ElButton>
      </div>
      <div class="q-panel total">
        <button v-for="[k,name] in metrics.filter(([k])=>['list','closed','pending','urgent','verify'].includes(k))" :key="k" @click="show(name,summary[k])">
          <span>{{name}}</span><b :class="{urgent:k==='urgent'}">{{summary[k].length}}</b>
        </button>
        <button @click="showRate(summary,false)"><span>累计结案率</span><b class="good">{{ratio(summary.closed.length,summary.list.length)}}</b></button>
      </div>
      <div v-if="mode==='list'" class="board-lanes">
        <div v-for="lane in lanes(rows)" :key="lane.name" class="board-lane">
          <b>{{lane.name}}　{{lane.items.length}}</b>
          <div>
            <small v-if="!lane.items.length">暂无项目</small>
            <button v-for="s in lane.items" :key="s.key" @click="switchTo('phase',s.project.code)">
              <span>{{projectLabel(s.project)}}</span><small>{{phases(s.project)[s.stage]}} · 未结 {{s.pending.length}}</small>
            </button>
          </div>
        </div>
      </div>
      <div class="q-panel">
        <div class="q-row">
          <div class="inline"><h2>{{mode==='list'?'项目进度对比':'分阶段结案记录'}}</h2>
            <small>{{mode==='list'?(filters.stage||'各项目当前阶段')+' · 点击项目查看阶段，点 A 级数量定位':'下方分布和顶部汇总按最后一行统计'}}</small>
          </div>
          <div class="inline"><small>{{rows.length?start+1:0}}–{{Math.min(start+limit,rows.length)}} / 共 {{rows.length}} {{mode==='list'?'个项目':'个阶段'}}</small><ElButton size="small" @click="first">回到首行</ElButton></div>
        </div>
        <ElTable class="project-scroll" row-key="key" ref="table" :data="rows" :height="214" @scroll="scroll" empty-text="没有匹配的问题，请调整筛选" scrollbar-always-on>
          <ElTableColumn :label="mode==='list'?'项目名称 / 规格':'实际结束'" width="145" fixed><template #default="{row}">
            <ElButton size="small" link v-if="mode==='list'" :title="projectLabel(row.project)" @click="switchTo('phase',row.project.code)"><span class="project-name">{{projectLabel(row.project)}}</span></ElButton>
            <span v-else>{{(row.project.dates||dates)[row.stage]||'截至当前'}}</span>
          </template></ElTableColumn>
          <ElTableColumn label="阶段" min-width="63" show-overflow-tooltip><template #default="{row}">{{phases(row.project)[row.stage]}}</template></ElTableColumn>
          <ElTableColumn label="目标完成" width="100"><template #default="{row}">{{row.project.targets?.[row.stage]||'—'}}</template></ElTableColumn>
          <ElTableColumn v-for="[key,name] in metrics" :key="key" :label="name" :min-width="key==='urgent'?74:64" align="center">
            <template #default="{row}"><ElButton size="small" link :type="key==='urgent'&&row.urgent.length?'warning':'default'" @click="key==='urgent'&&row.urgent.length&&mode==='list'?locate(row):show(projectLabel(row.project)+' · '+phases(row.project)[row.stage]+' · '+name,row[key])">{{row[key].length}}</ElButton></template>
          </ElTableColumn>
          <ElTableColumn v-for="isNew in [true,false]" :key="String(isNew)" align="center" min-width="118" :label="isNew?'阶段新增结案率':'项目累计结案率'">
            <template #default="{row}">
              <ElButton size="small" link @click="showRate(row,isNew)">
                {{isNew?row.doneNew.length:row.closed.length}} / {{isNew?row.fresh.length:row.list.length}}　{{isNew?ratio(row.doneNew.length,row.fresh.length):ratio(row.closed.length,row.list.length)}}
              </ElButton>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div class="q-groups">
        <div class="q-panel" v-for="(dist,index) in [grades,reasons]" :key="index">
          <div class="q-row"><h2>{{index?'未结责任分布':'未结问题等级'}}</h2><ElButton size="small" @click="show('未结问题',summary.pending)">{{summary.pending.length}} 个</ElButton></div>
          <div class="chart">
            <button v-for="[label,items] in dist" :key="label" @click="show(label+' · 未结',items)">
              <span>{{label}}{{index?'':' 级'}}</span>
              <i><i :style="{width:ratio(items.length,summary.pending.length),background:label==='A'?'#d85c50':index?'#3978bb':'#119580'}"/></i>
              <b>{{items.length}}</b><span>{{ratio(items.length,summary.pending.length)}}</span>
            </button>
            <small v-if="!dist.length">无未结问题</small>
          </div>
        </div>
        <div class="q-panel">
          <div class="q-row"><h2>A 级未结问题</h2><ElButton size="small" type="warning" plain @click="show('A 级未结',summary.urgent)">{{urgent.length}} 个项目 · {{summary.urgent.length}} 条</ElButton><ElButton size="small" @click="details.setScrollTop(0)">回到首项</ElButton></div>
          <ElScrollbar ref="details" class="urgents" height="176px" always :tabindex="0" role="region" aria-label="按项目浏览 A 级未结问题">
            <div v-for="s in urgent" :key="s.key" :data-code="s.project.code">
              <div class="group-title">{{projectLabel(s.project)}}　{{phases(s.project)[s.stage]}}　{{s.urgent.length}} 条未结</div>
              <button v-for="i in s.urgent" :key="i.id" @click="inspect(i)"><b>{{i.id}}</b><span>{{i.title}}</span><span>{{i.owner}}</span><ElTag size="small" type="warning">{{i.event.status}}</ElTag></button>
            </div>
            <small v-if="!urgent.length">无 A 级未结问题</small>
          </ElScrollbar>
        </div>
      </div>
      <small>本机演示 · 按项目内问题编号去重。作废问题暂从作废阶段起排除，保留早期记录。日期筛选按首次登记。</small>
    </div>
    <ElDialog class="qe-movable" destroy-on-close v-model="dialog" :title="active?active.id+' · '+active.title:title" width="900px">
      <template v-if="active">
        <p>{{labels.get(active.project)||active.project}}　·　{{active.models.join(' / ')}}　·　{{active.grade}} 级　·　{{active.type}}　·　{{active.resp}}</p>
        <p>首次发现 {{stageName(active.project,active.first)}}　改善负责人 {{active.owner}}　主负责 QE {{active.lead}}</p>
        <ElTable :data="active.events">
          <ElTableColumn label="阶段" width="80"><template #default="{row}">{{stageName(active.project,row.stage)}}</template></ElTableColumn>
          <ElTableColumn label="统计时点" width="115" prop="date"/>
          <ElTableColumn label="状态" width="100" prop="control"/>
          <ElTableColumn label="验证记录" prop="detail"/>
          <ElTableColumn label="验证人" width="89" prop="verified"/>
          <ElTableColumn label="确认结案" width="99" prop="confirmed"/>
        </ElTable>
      </template>
      <template v-else>
        <small>共 {{records.length}} 条。结案率明细列出全部分母，已结案行为分子。点击「查看详情」核对截至当时的验证记录。</small>
        <ElTable :data="records.slice((page-1)*7,page*7)" row-key="id">
          <ElTableColumn prop="id" label="编号" width="106"/>
          <ElTableColumn label="问题描述" prop="title" min-width="155"/>
          <ElTableColumn label="最近记录日期" width="125" prop="event.date"/>
          <ElTableColumn label="等级" prop="grade" width="64"/>
          <ElTableColumn label="状态" width="113"><template #default="{row}"><ElTag :type="row.closed?'success':'warning'">{{row.event.recurrence?'复发重开':row.event.status}}</ElTag></template></ElTableColumn>
          <ElTableColumn label="负责人" prop="owner" width="95"/>
          <ElTableColumn label="操作" fixed="right" width="110"><template #default="{row}">
            <ElButton size="small" @click="active=row">查看详情</ElButton>
          </template></ElTableColumn>
        </ElTable>
        <ElPagination :page-size="7" v-model:current-page="page" :total="records.length" layout="prev,pager,next"/>
      </template>
      <template #footer><div class="inline board-back"><ElButton @click="dialog=false">‹ 返回看板</ElButton><ElButton v-if="active" @click="active=null">‹ 返回明细</ElButton></div></template>
    </ElDialog>
    <ElDialog class="qe-movable" destroy-on-close title="项目统计口径" v-model="rules" width="550px">
      <p>阶段新增按本阶段首次登记的问题统计，累计按截至该阶段全部问题统计。分子只计在相应时点已验证有效且由项目主负责或协助 QE 确认结案的问题。暂时控制仍为未结。</p>
      <p>按首次登记的模拟日期筛选。项目工程师、主负责 QE 和改善负责人分开筛选。跨阶段复发沿用原编号，曾复发按问题去重。分母为 0 显示 —。</p>
      <p>「跨阶段示例」单独演练问题甲、乙，不计入项目对比。示例均为只读数据，不接入正式业务。</p>
    </ElDialog>
  </div>
</template>
<style scoped>
.qe{min-width:990px;color:#18344c;font-size:14px;line-height:1.55}
.qe-head,.q-row,.inline,.total,.total button,.chart button,.urgents button{display:flex;align-items:center;justify-content:space-between;gap:12px}
.qe-head,.qe-head .inline,.controls-q .inline{flex-wrap:wrap}
.qe .controls-q .el-select{min-width:120px}
.qe-head{padding:14px 20px;background:#fff;border-bottom:1px solid var(--line)}
.qe-head h1{font-size:21px}
.qe.timely-view{min-width:0}
.qe .view-tabs{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.view-tabs .el-button{font-size:15px;height:37px;border-radius:0;color:#50677e}
.view-tabs .el-button.current{box-shadow:inset 0 -3px #2684eb;color:#146acb;font-weight:600}
.project-name{display:block;max-width:126px;overflow:hidden;text-overflow:ellipsis}
.qe .project-scroll :deep(.el-table__header .cell){font-size:13px}
.inline{justify-content:flex-start;gap:10px}
.qe-main{padding:12px 16px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.q-panel{background:white;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.qe .el-button+.el-button{margin-left:0}
.qe .board-back{justify-content:flex-start}
.qe-main :deep(.el-table__row .el-button--small:not(.is-link)){width:88px;height:26px}
.controls-q{padding:10px 16px}
.controls-q .el-select{flex:1}
.extra{margin-top:12px;flex-wrap:wrap}
.extra .el-select{min-width:120px}
.extra :deep(.el-range-editor){flex-grow:0;width:263px}
.total{gap:0;padding:10px 0}
.qe button:not(.el-button){font:inherit;border:0;background:transparent;cursor:pointer;color:inherit;text-align:left}
.qe button:not(.el-button):hover{background:#edf6ff}
.qe .total button{flex:1;padding:2px 20px;border-right:1px solid var(--line);font-size:14px}
.total b{font-size:24px}
.urgent{color:#c34838}.good{color:#088172}
.q-row{padding:10px 16px;min-height:44px}
.qe .q-panel :deep(.el-table td.el-table__cell){height:43px;padding:0}
.qe :deep(.el-table th.el-table__cell){height:40px;padding:0}
.qe :deep(.el-table .cell){padding:0 6px}
.qe :deep(.el-table .el-button.is-link){color:#1768ab}
.qe :deep(.el-table .el-button--danger.is-link){color:#ba342c}
.q-groups{display:grid;grid-template-columns:1fr 1.15fr 1.7fr;gap:12px}
.qe .chart{display:grid;align-content:space-evenly;padding:0 18px 10px;height:176px}
.chart button,.urgents button{width:100%;padding:5px 0}
.chart button>span{width:60px}
.chart button>span:last-child{text-align:right}
.chart button>i{background:#edf1f6;flex:1}
.chart i{display:block;height:9px;border-radius:4px}
.urgents{height:176px}
.urgents :deep(.el-scrollbar__view){position:relative;padding:0 23px 0 12px}
.group-title{background:#f1f5fa;padding:5px 10px;font-weight:600;position:sticky;top:0;z-index:1}
.qe :deep(.el-scrollbar__wrap){overscroll-behavior:contain}
.qe :deep(.el-scrollbar__bar.is-vertical){width:14px;right:2px;background:#e1ebf5;border-radius:8px;opacity:1;z-index:4}
.qe :deep(.el-scrollbar__bar.is-vertical .el-scrollbar__thumb){background:#537da6;border:2px solid #e1ebf5;border-radius:8px;opacity:1}
.qe :deep(.el-scrollbar__bar.is-vertical .el-scrollbar__thumb:hover){background:#1768ab}
.project-scroll :deep(.el-table__cell:last-child .cell){padding-right:20px}
.urgents button{padding:8px 10px!important}
.urgents b{color:#1768ab;width:68px}
.urgents button span:first-of-type{flex:1}
.qe :deep(.el-dialog__header){background:transparent}
.qe :deep(.el-dialog__footer){font-family:inherit;margin:0}
.qe :deep(.el-dialog td.el-table__cell){height:48px}
@container qe (max-width:1300px){.q-row{gap:5px}.q-groups{grid-template-columns:1fr 1fr 1.6fr}.q-row h2{font-size:15px}.qe .total button{padding-inline:10px}}
.board-lanes{display:flex;overflow-x:auto;gap:10px;margin-bottom:12px}
.board-lane{flex:1 0 236px;background:#fff;padding:8px 12px;border:1px solid #dae6f5;border-radius:7px}
.board-lane>b{font-size:14px;color:#244e7c}
.board-lane>div{max-height:98px;overflow-y:auto;margin-top:4px}
.board-lane button{cursor:pointer;width:100%;display:flex;justify-content:space-between;background:#f4f8fe;color:#1468b8;border:0;border-radius:4px;padding:6px;margin:2px 0;gap:4px;text-align:left}
.board-lane small{color:#516b88;white-space:nowrap}
.board-lane button:hover{background:#e1efff}
</style>
