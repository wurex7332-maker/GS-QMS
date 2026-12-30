<script setup>
import {lanes} from './qePlan.js'
import {computed,nextTick,reactive,watch,ref} from 'vue'
import {assists as assistantNames,projectSelection,qeRoster} from './projectRoster.js'
import ProjectRoster from './ProjectRoster.vue'
import {ElInput,ElSelect,ElOption,ElButtonGroup} from 'element-plus'
import {Grid,User,Search,RefreshLeft} from '@element-plus/icons-vue'
import {ElButton,ElIcon,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {Calendar,FolderOpened,Tickets,Warning,Finished,Clock,ArrowRight,Plus} from '@element-plus/icons-vue'
import '../src/qe/desk.css'

// Preserve QeDesk sections. A visible record is not evidence of a stage,
// urgency, completion, assignment or verification result.
const props=defineProps({data:Object,lists:Object,selected:String,emptyReason:Function,actor:Object,scroll:Object,full:Boolean})
const emit=defineEmits(['open','inspect','project','issues','queue'])
const ledgers=computed(()=>props.data.issues??[])
const issueInfo=row=>ledgers.value.find(r=>r.id===row.project.id)
const metric=name=>name==='未结案'?'open':name==='A 级未结'?'high':null
const total=name=>ledgers.value.reduce((sum,r)=>sum+r[metric(name)],0)
const queue=computed(()=>props.data.queue)
const countFor=name=>name==='暂时控制'?queue.value.temporary.length:queue.value.items.filter(r=>r.group===name).length
const focus=ref(props.scroll.issueFocus??''),work=ref()
watch(focus,value=>{props.scroll.issueFocus=value})
function openStat(name,area){
  if(area==='verify')return emit('queue',name)
  if(name==='暂时控制'){
    focus.value=focus.value===name?'':name
    nextTick(()=>work.value?.scrollIntoView({block:'nearest'}))
    return
  }
  if(!metric(name))return emit('open',area)
  focus.value=focus.value===name?'':name
  nextTick(()=>work.value?.scrollIntoView({block:'nearest'}))
}
const cards=computed(()=>props.lists.projects??[])
const entries=computed(()=>props.data.qe?.rows??[])
const projectCount=computed(()=>cards.value.length+entries.value.length)
const current=({project:p})=>p.phases[p.current]
const next=({project:p})=>p.phases[p.current+1]
const supervisor=computed(()=>props.data.rights.some(r=>r.area==='projects'&&r.profile==='supervisor'))
// Workbench owns a separate in-memory return position for home and the full project list.
const defaults=()=>({group:'',stage:'',search:'',person:'',role:'全部',plan:'',peopleTop:0,detailTop:0,detailLeft:0})
const filters=reactive(props.scroll.query??={...defaults(),byPerson:false})
const previous=props.scroll.previous??=ref(null)
let locate=props.data.locate
const created=props.scroll.created
delete props.scroll.created
if(created&&created===props.data.locate&&entries.value.some(r=>r.project.id===created)&&
    (filters.byPerson||filters.group||filters.stage||filters.search)){
  const position=Object.fromEntries(Object.entries(props.scroll).filter(([key])=>key.startsWith('lane:')||key==='left'))
  previous.value={position,query:{...filters}}
  Object.assign(filters,defaults(),{byPerson:false})
}
function restoreQuery(){
  locate=null
  const {query,position}=previous.value
  Object.assign(props.scroll,position)
  Object.assign(filters,query)
  previous.value=null
}
const byPerson=computed(()=>supervisor.value&&filters.byPerson)
const source=computed(()=>byPerson.value?entries.value.filter(r=>r.supervised):entries.value)
const groups=computed(()=>new Set(source.value.map(r=>r.project.group)))
const stages=computed(()=>new Set(source.value.map(r=>current(r).name)))
const filtered=computed(()=>supervisor.value?projectSelection(source.value,filters):entries.value)
const roster=computed(()=>qeRoster(filtered.value))
function reset(){
  Object.assign(filters,defaults())
  for(const key in props.scroll)if(key.startsWith('lane:')||key==='left')props.scroll[key]=0
}
watch([groups,stages],()=>{
  if(!supervisor.value){previous.value=null;filters.byPerson=false;Object.assign(filters,defaults());return}
  if(!groups.value.has(filters.group))filters.group=''
  if(!stages.value.has(filters.stage))filters.stage=''
},{immediate:true})
watch(()=>[filters.group,filters.stage,filters.search],()=>{
  filters.peopleTop=filters.detailTop=filters.detailLeft=0
  filters.plan=''
},{flush:'sync'})
const leads=computed(()=>entries.value.filter(r=>r.project.lead===props.actor.person).length)
const managed=computed(()=>entries.value.filter(r=>r.transfer).length)
const assists=computed(()=>entries.value.filter(r=>r.project.assist.includes(props.actor.person)).length)
function duty({project:p,transfer}){
  if(p.lead===props.actor.person)return '主负责 QE'
  return p.assist.includes(props.actor.person)?'协助 QE':transfer?'主管管理':'授权查阅'
}
function reveal(card,row){
  if(locate!==row.project.id)return
  locate=null
  nextTick(()=>card.scrollIntoView({block:'nearest',inline:'nearest'}))
}
const colors=['#3678dc','#089989','#865dcc','#d98a19']
const canSee=area=>props.data.menu.includes(area)
const indicators=[
  ['我的项目','projects',FolderOpened,'#3678dc'],['未结案','issues',Tickets,'#526477'],
  ['A 级未结','issues',Warning,'#cf423e'],['当前待验证','verify',Finished,'#078677'],
  ['待确认结案','verify',Finished,'#197a58'],['暂时控制','issues',Clock,'#b66b08']
]
const stats=computed(()=>indicators.filter(([,area])=>canSee(area)))
const tasks=computed(()=>new Set(props.data.tasks.map(row=>row.id)))
const follow=computed(()=>[
  ...ledgers.value.flatMap(p=>p.recent.map(i=>({...i,project:p.id,defect:p.name+' · '+p.spec+' / '+i.number+'　'+i.description,result:i.grade+' 级 · 未结案'}))),
  ...(props.lists.issues??[])
].filter(r=>!focus.value||(focus.value==='未结案'?r.project:focus.value==='暂时控制'?queue.value?.temporary.includes(r.id):r.grade==='A'))
  .sort((a,b)=>Number(tasks.value.has(b.id))-Number(tasks.value.has(a.id))||Number(b.grade==='A')-Number(a.grade==='A')))
</script>
<template>
<div class="qdesk">
  <main>
    <div class="qstats" v-if="!full&&stats.length">
      <button v-for="[name,area,ic,color] in stats" :key="name" :style="{'--accent':color}" :disabled="area!=='projects'&&(metric(name)?!ledgers.length:!queue)"
        :aria-label="name" @click="openStat(name,area)">
        <ElIcon><component :is="ic"/></ElIcon>
        <span>{{name}}<b v-if="area==='projects'">{{projectCount}}</b><b v-else-if="metric(name)&&ledgers.length">{{total(name)}}</b><b v-else-if="queue&&!metric(name)">{{countFor(name)}}</b><small v-else>暂未接入</small></span>
        <ElIcon><ArrowRight/></ElIcon>
      </button>
    </div>
    <template v-if="canSee('projects')">
      <div class="qlabel qflex"><h2>我的项目</h2><template v-if="supervisor">
          <ElButtonGroup>
            <ElButton :icon="Grid" :type="byPerson?'default':'primary'" :aria-pressed="!byPerson" @click="filters.byPerson=false">按项目</ElButton>
            <ElButton :icon="User" :type="byPerson?'primary':'default'" :aria-pressed="byPerson" @click="filters.byPerson=true">按 QE</ElButton>
          </ElButtonGroup>
          <small>所辖项目 {{roster.total}} 个　涉及 QE {{roster.people.length}} 人</small>
          <small v-if="managed!==entries.length&&!byPerson">可管理 {{managed}} 个项目　·　可查阅 {{entries.length}} 个</small>
        </template>
        <small v-else-if="managed||data.qe?.assign">可管理 {{managed}} 个项目　·　可查阅 {{entries.length}} 个</small><small v-else>{{leads}} 个主负责　·　{{assists}} 个协助</small>
        <div class="qright qflex">
          <ElButton v-if="!full" link type="primary" @click="$emit('open','projects')">全部项目 {{projectCount}} ›</ElButton>
          <ElButton v-if="data.qe?.self||data.qe?.assign" type="primary" :icon="Plus" @click="$emit('project',null,'create')">建立项目</ElButton>
        </div>
      </div>
      <div v-if="supervisor" class="qflex qe-criteria">
        <ElSelect v-model="filters.group" aria-label="项目组" placeholder="全部项目组" clearable filterable>
          <ElOption v-for="g in groups" :key="g" :label="g" :value="g"/>
        </ElSelect>
        <ElSelect v-model="filters.stage" aria-label="当前阶段" placeholder="全部阶段" clearable filterable>
          <ElOption v-for="s in stages" :key="s" :label="s" :value="s"/>
        </ElSelect>
        <ElInput v-model="filters.search" clearable :prefix-icon="Search" placeholder="搜索项目名称、规格或 QE 姓名"/>
        <ElButton :icon="RefreshLeft" @click="reset">重置</ElButton>
        <ElButton v-if="previous" @click="restoreQuery">返回原查询</ElButton>
        <small class="qright">{{byPerson?'仅显示主管获授权的项目':'仅显示当前账号获授权的项目'}}</small>
      </div>
      <ProjectRoster v-if="byPerson" :ledgers="ledgers" :people="roster.people" :filters="filters" @project="(row,mode)=>$emit('project',row,mode)"/>
      <div v-else class="qcards" @scroll="scroll.left=$event.target.scrollLeft" @vue:mounted="v=>v.el.scrollLeft=scroll.left||0">
        <div v-for="(lane,i) in lanes(filtered)" :key="lane.name" class="qe-lane" :style="{'--accent':colors[i%4]}">
          <div class="lane-label"><b>{{lane.name}}</b><span v-if="lane.items.length">{{lane.items.length}} 个项目</span></div>
          <div class="qe-lane-body" :class="{compact:!full}" @scroll="scroll['lane:'+lane.name]=$event.target.scrollTop"
            @vue:mounted="v=>v.el.scrollTop=scroll['lane:'+lane.name]||0">
            <small v-if="!lane.items.length" class="lane-empty">暂无项目</small>
            <section v-for="row in lane.items" :key="row.project.id" @vue:mounted="v=>reveal(v.el,row)" :class="{selected:row.project.id===selected}">
              <div class="qflex"><h2>{{row.project.name}} · {{row.project.spec}}</h2><ElTag size="small">{{current(row).name}}</ElTag><small class="qright">{{duty(row)}}</small></div>
              <div class="qflex"><small>{{row.project.group}}</small><small class="qright">主负责 {{row.members.find(m=>m.id===row.project.lead)?.name}}</small></div>
              <div class="qflex"><small>工程师　{{row.project.engineer||'未填写'}}</small><small v-if="supervisor" class="qright">协助 {{assistantNames(row)}}</small></div>
              <div class="qflex"><small><ElIcon><Calendar/></ElIcon> 本阶段目标 {{current(row).target||(supervisor?'未设置':'未填写')}}</small></div>
              <div v-if="issueInfo(row)" class="qflex"><small>未结案 {{issueInfo(row).open}}　A 级未结 {{issueInfo(row).high}}</small>
                <ElButton size="small" class="qright" type="primary" link @click="$emit('project',row,'issues')">进入台账 ›</ElButton>
              </div>
              <div class="qflex qfoot">
                <ElButton size="small" :icon="Clock" @click="$emit('project',row,'history')">变更记录</ElButton>
                <ElButton class="qright" size="small" @click="$emit('project',row,'edit')">{{row.edit?'项目设置':'查看项目'}}</ElButton>
                <ElButton v-if="row.edit&&next(row)" size="small" type="primary" @click="$emit('project',row,'advance')">进入 {{next(row).name}}</ElButton>
              </div>
            </section>
          </div>
        </div>
      </div>
      <div v-if="cards.length&&!byPerson" class="qcards">
        <div class="unstaged" style="--accent:#3678dc">
          <div class="qe-lane-body compact">
            <small v-if="!cards.length" class="lane-empty">{{emptyReason('projects')}}</small>
            <section v-for="s in cards" :key="s.id" :class="{selected:s.id===selected}">
              <div class="qflex"><h2><i></i>{{s.progress||'项目进度待核对'}}</h2></div>
              <div class="qflex"><small>{{s.result||'阶段待核对'}}</small><span class="qright">已结案　— / —</span></div>
              <div class="qflex qfoot"><small>{{tasks.has(s.id)?'本人待办':'授权查阅'}}</small>
                <ElButton class="qright" type="primary" size="small" @click="$emit('inspect',s)">查看明细 ›</ElButton>
              </div>
            </section>
          </div>
        </div>
      </div>
    </template>
    <div v-if="!full" class="qwork" ref="work">
      <section v-if="canSee('issues')">
        <div class="qflex qstrip"><h2>{{focus||'优先跟进'}}</h2><ElButton v-if="focus" link @click="focus=''">清空筛选</ElButton><small v-else>本人待办优先</small>
          <ElButton class="qright" type="primary" link @click="$emit('issues')">问题台账</ElButton>
        </div>
        <ElTable :data="follow" :max-height="340" scrollbar-always-on row-key="id" :empty-text="emptyReason('issues')"
          :row-class-name="({row})=>row.id===selected?'current-row':''">
          <ElTableColumn label="问题描述" min-width="180"><template #default="{row}"><b>{{row.defect||row.progress||'暂无描述'}}</b></template></ElTableColumn>
          <ElTableColumn label="当前状态" min-width="132"><template #default="{row}">{{row.result||'—'}}<small v-if="tasks.has(row.id)">本人待办</small></template></ElTableColumn>
          <ElTableColumn label="操作" width="116" fixed="right"><template #default="{row}"><ElButton size="small" @click="row.project?$emit('issues',row.project,row.id):$emit('inspect',row)">查看明细</ElButton></template></ElTableColumn>
        </ElTable>
      </section>
      <section v-if="canSee('verify')">
        <div class="qflex qstrip"><h2>验证安排</h2>
          <ElButton type="primary" link class="qright" @click="$emit('queue','当前待验证')">验证清单</ElButton>
        </div>
        <button v-for="row in queue?.items??[]" :key="row.issue" class="qcheck" @click="$emit('queue',row.group,row.issue)">
          <b>{{row.group}}</b><span>{{row.project}} · {{row.number}}　{{row.description}}</span><ElIcon><ArrowRight/></ElIcon>
        </button>
        <small class="lane-empty" v-if="!queue?.items.length&&!lists.verify?.length">{{emptyReason('verify')}}</small>
        <button v-for="row in lists.verify" :key="row.id" class="qcheck" @click="$emit('inspect',row)">
          <b>{{tasks.has(row.id)?'本人待办':'授权查阅'}}</b><span>{{row.progress||row.defect||'查看明细'}}</span>
          <ElIcon><ArrowRight/></ElIcon>
        </button>
      </section>
    </div>
  </main>
</div>
</template>
<style scoped>
.qdesk .qe-criteria{padding:10px 14px;flex-wrap:wrap;border:1px solid #dce5ef;border-radius:8px;background:white;margin-bottom:12px}
.qe-criteria>.el-select{width:190px;max-width:100%}
.qe-criteria>.el-input{width:300px;max-width:100%}
.qdesk .qlabel:has(.el-button-group){padding-block:12px}
.qdesk .qlabel .el-button-group{display:flex}
.qdesk .qlabel .el-button-group .el-button:first-child{margin-right:-1px}
.qdesk .qcards{display:flex;align-items:stretch;overflow-x:auto;padding-bottom:5px}
.qe-lane{flex:1 0 250px;min-width:0;border:1px solid #dce6f2;border-radius:9px;background:#eaf1f9;overflow:hidden}
.lane-label{display:flex;align-items:center;gap:8px;padding:8px 12px;color:#234363}
.lane-label:before{content:'';width:8px;height:8px;border-radius:50%;background:var(--accent)}
.lane-label span{margin-left:auto;color:#587292;font-size:12px}
.qe-lane-body{max-height:calc(100vh - 175px);overflow:auto;padding:0 6px;scrollbar-width:thin}
.qe-lane-body.compact{max-height:217px}
.unstaged{width:100%;min-width:0}
.lane-empty{display:block;text-align:center;padding:12px 0;color:#596f86;font-size:13px}
.qe-lane .lane-empty{padding:0 0 10px 12px;text-align:left}
.qdesk .qcards .qe-lane{flex:1 0 165px}
.qe-lane-body section{margin-bottom:7px}
.qe-lane-body h2{font-size:14px}
.qdesk .qstats{grid-template-columns:repeat(6,minmax(0,1fr))}
@container qe (min-width:930px){.qdesk:has(.qe-criteria) .qstats:has(button:nth-child(4):last-child){grid-template-columns:repeat(4,minmax(0,1fr))}}
@container qe (max-width:1120px){.qdesk .qstats{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container qe (max-width:640px){.qdesk .qstats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.qdesk .qcheck b{width:85px;font-size:12px}
.qdesk{min-height:0}
.qdesk h2{margin:0}
.qdesk :deep(.el-table){--el-table-header-bg-color:#f3f7fb;--el-table-text-color:#193851;--el-table-header-text-color:#445e76}
.qdesk .qstats button:disabled .el-icon:last-child{visibility:hidden}
.qdesk section{max-width:none;margin:0;padding:0;min-width:0}
.qdesk .qwork>section:only-child{grid-column:1/-1}
.qdesk .unstaged .qe-lane-body{display:grid;padding:0;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));gap:10px}
.qdesk .qe-lane-body .lane-empty{grid-column:1/-1}
.qdesk .qcards section{margin-bottom:7px;padding:12px 16px 3px;overflow-wrap:anywhere}
.qdesk .qcards .selected{background:#ecf5ff}
.qdesk .qstats button:disabled{cursor:not-allowed;border-color:#dce5ef}
.qdesk .qstats button small{display:block;line-height:34px}
.qdesk .qcards .qe-lane{flex-basis:288px}
.qdesk .qe-lane-body.compact{max-height:226px}
.qdesk .qcards section{padding:10px 12px 8px}
.qdesk .qcards .qfoot{padding-top:9px;margin-top:8px;gap:6px}
.qdesk .qcards .qfoot .el-button{padding:5px 8px}
.qdesk .qcards .qflex{min-height:26px}
.qdesk .qcards .qflex .el-icon{vertical-align:middle;background:none;width:1em;height:1em}
.qdesk .qe-lane-body{display:block}
.qdesk .qlabel{height:auto;min-height:46px;flex-wrap:wrap}
</style>
