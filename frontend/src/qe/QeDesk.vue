<script setup>
import {computed,ref,watch,onActivated,onDeactivated} from 'vue'
import {ElButton,ElMessage,ElMessageBox,ElIcon,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElDialog,ElForm,ElFormItem,ElSwitch,ElCheckbox,ElTooltip,ElImage,ElRadioGroup,ElRadioButton,ElAutocomplete} from 'element-plus'
import 'element-plus/es/components/autocomplete/style/css'
import {Grid,FolderOpened,Tickets,Finished,DataAnalysis,Plus,Warning,Clock,ArrowRight,Search,Setting,ArrowLeft,Sort,ArrowDown,ArrowUp,Delete} from '@element-plus/icons-vue'
import {ElDatePicker} from 'element-plus'
import 'element-plus/es/components/date-picker/style/css'
import 'element-plus/es/components/checkbox/style/css'
import {atStage,tally,ratio} from '../quality/projects'
import {db,commit} from './store'
import {seed,roleOf,allowed,testers,engineers,copy,register,current,today,voidIssue,categories,issueNumber,matchesIssue} from './model'
import {nextProjectCode,projectName,projectLabel,projectOptions,phasePlan,applyPlan} from './model'
import LedgerFiles from './LedgerFiles.vue'
import {reservedHeader,ledgerColumns,ledgerRow} from './ledger.js'
import IssueSheet from './IssueSheet.vue'
import Pictures from './Pictures.vue'
import './desk.css'

const props=defineProps({path:{type:String,required:true}})
const emit=defineEmits(['go'])
const people=[...testers,'品质主管',...engineers]
const identityKey='gs-qms:qe-demo:identity'
let initialUser
try{initialUser=sessionStorage.getItem(identityKey)}catch{}
const user=ref(people.includes(initialUser)?initialUser:'林悦'),view=ref('工作台'),code=ref('RX'),scope=ref('全部问题')
const pages=[['工作台',Grid],['我的项目',FolderOpened],['问题台账',Tickets],['验证清单',Finished]]
const visible=computed(()=>db.projects.filter(p=>roleOf(p,user.value)))
const p=computed(()=>visible.value.find(x=>x.code===code.value)||visible.value[0])
const access=computed(()=>p.value?allowed(p.value,user.value):{})
const mine=computed(()=>visible.value.map(x=>atStage(x)))
const totals=computed(()=>tally(mine.value.flatMap(s=>s.list)))
const priority=computed(()=>[...totals.value.pending].sort((a,b)=>a.grade.localeCompare(b.grade)||due(a).localeCompare(due(b))))
const projectOf=i=>db.projects.find(x=>x.code===i.project)
const checks=computed(()=>totals.value.list.filter(i=>i.check!=null||i.event.status==='待验证')
  .sort((a,b)=>Number(a.check>projectOf(a).stage)-Number(b.check>projectOf(b).stage)))
const stats=computed(()=>[
 ['我的项目',mine.value.length,FolderOpened,'#246aca'],['未结案',totals.value.pending.length,Tickets,'#43617f'],
 ['A 级未结',totals.value.urgent.length,Warning,'#cf423e'],['待验证',totals.value.verify.length,Finished,'#078677'],['暂时控制',totals.value.temp.length,Clock,'#b66b08']
])
const tones={'已结案':'success','待分析':'info','暂时控制':'warning','改善中':'warning','待验证':'primary','已作废':'info'}
const colors=['#3678dc','#089989','#865dcc','#d98a19']
function due(i){return i.actions.at(-1)?.due||'—'}
function task(i){return i.actions.at(-1)?.plan||'—'}
function photo(i){return i.pictures[0]||(/齿轮/.test(i.title)?'/qe/gear.svg':/轴承/.test(i.title)?'/qe/bearing.svg':/弹簧/.test(i.title)?'/qe/spring.svg':'')}
const lookup=ref({}),query=ref(''),status=ref('全部问题')
function clear(){lookup.value={};query.value='';status.value='全部问题'}
const routes={'工作台':'#/qe','我的项目':'#/qe/projects','验证清单':'#/qe/verify','问题台账':'#/qe/ledger'}
let pendingScope
function navigate(v,c){
  const target=c||p.value?.code
  const path=v==='问题台账'&&target?routes[v]+'/'+target:routes[v]
  if(location.hash!==path)location.hash=path
}
function changePage(path){
  const target=path.split('/')[3]?.toUpperCase()
  const next=Object.keys(routes).find(k=>routes[k]===path.split('/').slice(0,3).join('/'))
  if(!next)return
  if(next==='问题台账'&&(!p.value||(target&&!visible.value.some(x=>x.code===target)))){
    ElMessage.warning('当前模拟身份下查不到这个项目，请从我的项目选择')
    navigate('我的项目')
    return
  }
  if(next!==view.value||(target&&target!==code.value)){
    clear()
    scope.value=pendingScope||'全部问题'
    sortDirection.value=null
  }
  pendingScope=null
  if(target)code.value=target
  issueId.value=''
  view.value=next
  document.title=(next==='工作台'?'QE 工作台':next==='问题台账'?projectLabel(p.value)+' · 问题台账':next)+' · GS-QMS'
}
watch(user,()=>{
  try{sessionStorage.setItem(identityKey,user.value)}catch{}
  code.value=visible.value[0]?.code
  navigate('工作台')
})
watch(()=>props.path,changePage)
onActivated(()=>changePage(props.path))
onDeactivated(()=>{document.title='GS-QMS'})
function openStat(name){
  if(name==='我的项目')navigate(name)
  else {pendingScope=name;navigate('验证清单')}
}
const queue=computed(()=>{
  const byType={'未结案':priority.value,'A 级未结':totals.value.urgent,'暂时控制':totals.value.temp,'待验证':totals.value.verify}
  const items=byType[scope.value]||checks.value
  return items.filter(i=>(!lookup.value.project||lookup.value.project===i.project)&&matches(i))
})
function matches(i){return matchesIssue(i,query.value)}
const issueId=ref(''),editing=ref(false)
const item=computed(()=>p.value?.issues.find(i=>i.id===issueId.value))
function inspect(i,add=false){
  if(i.project)code.value=i.project
  editing.value=add
  issueId.value=i.id
}
function reset(){
  ElMessageBox.confirm('清除本机 QE 原型的全部修改，恢复模拟项目？IQC 数据不受影响。','重置 QE 演示',{type:'warning',confirmButtonText:'重置',cancelButtonText:'取消'}).then(()=>{
    if(commit(d=>Object.assign(d,seed()))){user.value='林悦';navigate('工作台','RX');columns.value=initialColumns()}
  }).catch(()=>{})
}

const showProject=ref(false),project=ref({}),newProject=ref(false)
function suggestions(key){
  return (query,done)=>{
    const options=projectOptions(db.projects,key,db.customGroups)
    const text=query.trim().toLowerCase()
    const matches=options.includes(query)?options:options.filter(v=>v.toLowerCase().includes(text))
    done(matches.map(value=>({value})))
  }
}
const suggestSpec=suggestions('spec'),suggestGroup=suggestions('group')
const tokens=s=>[...new Set(s.split(/[,，、\n]+/).map(x=>x.trim()).filter(Boolean))]
function manage(existing){
  newProject.value=!existing
  const rec=existing||{name:'',spec:'',group:'',engineer:'',lead:testers.includes(user.value)?user.value:testers[0],assist:[],stage:0,phases:['FOT','TR','TR2','SS','量产'],models:[],categories,issues:[],dates:[]}
  project.value={...copy(rec),name:existing?projectName(rec):'',spec:rec.spec||'',modelText:rec.models.join('，'),schedule:phasePlan(rec),catText:rec.categories.join('，')}
  showProject.value=true
}
const firstEditable=computed(()=>newProject.value?0:project.value.stage+1)
function addPhase(){
  project.value.schedule.push({name:'',target:'',origin:crypto.randomUUID()})
}
function movePhase(n,delta){
  const list=project.value.schedule
  list.splice(n+delta,0,list.splice(n,1)[0])
}
function saveProject(){
  const {modelText,schedule,catText,...r}=copy(project.value)
  for(const key of ['name','spec','group','engineer'])r[key]=r[key].trim()
  r.models=tokens(modelText);r.categories=tokens(catText)
  if(!r.name)return ElMessage.warning('请填写项目名称')
  if(!r.spec&&(newProject.value||p.value.spec))return ElMessage.warning('请选择或填写规格')
  if(!r.group)return ElMessage.warning('请选择或填写项目组')
  if(!r.models.length||!r.phases.length||!r.categories.length||!r.lead)return ElMessage.warning('请补全适用型号、阶段、问题类别和主负责 QE')
  if(r.assist.includes(r.lead))return ElMessage.warning('主负责和协助 QE 请分别选择')
  const ok=commit(d=>{
    if(newProject.value){
      applyPlan(r,schedule,true)
      r.code=nextProjectCode(d.projects)
      d.projects.unshift(r)
    }else{
      const old=d.projects.find(x=>x.code===r.code)
      applyPlan(old,schedule)
      Object.assign(old,{name:r.name,spec:r.spec,group:r.group,engineer:r.engineer,categories:r.categories})
    }
  })
  if(ok){
    showProject.value=false
    if(!newProject.value)document.title=projectLabel(r)+' · 问题台账 · GS-QMS'
    navigate('问题台账',r.code)
  }
}
async function advance(){
  const x=p.value
  try{await ElMessageBox.confirm('进入 '+x.phases[x.stage+1]+' 后，保留 '+x.phases[x.stage]+' 的问题记录与结案结果。','进入下一阶段',{confirmButtonText:'确认进入',cancelButtonText:'取消'})}catch{return}
  if(commit(d=>{const y=d.projects.find(a=>a.code===x.code);y.dates[y.stage]=today();y.stage++}))clear()
}

const initialColumns=()=>ledgerColumns(db.columns)
const columns=ref(initialColumns()),config=ref(null),label=ref(''),drag=ref(null)
const activeColumns=computed(()=>columns.value.filter(c=>!c[4]))
const sortDirection=ref(null)
function configure(){
  config.value=copy(columns.value)
  drag.value=null
  label.value=''
}
function saveCols(){
  if(commit(d=>{d.columns=copy(config.value)})){columns.value=copy(config.value);config.value=null}
}
function addColumn(){
  const name=label.value.trim()
  if(!name||reservedHeader(name)||config.value.some(c=>c[1]===name))return ElMessage.warning('请使用未重复的栏位名称，已取消的栏位可直接恢复')
  config.value.push(['extra'+Date.now(),name,135,false]);label.value=''
}
function drop(n){
  if(drag.value!=null)config.value.splice(n,0,config.value.splice(drag.value,1)[0])
  drag.value=null
}
function resize(w,old,c){
  const column=columns.value.find(a=>a[0]===c.columnKey)
  if(column){column[2]=Math.max(70,w);commit(d=>{d.columns=copy(columns.value)})}
}
const all=computed(()=>p.value?.issues.map(i=>ledgerRow(i,p.value))||[])
const tabs=['全部问题','未结案','待验证','暂时控制','已结案','已作废']
function accepts(i,t){
  if(t==='已作废')return !!i.voided
  return !i.voided&&(t==='全部问题'||(t==='未结案'?i.state!=='已结案':i.state===t))
}
const filtered=computed(()=>all.value.filter(i=>matches(i)&&accepts(i,status.value)&&Object.entries(lookup.value).every(([k,v])=>!v||(k==='models'?i.models.includes(v):i[k]===v))))
const ordered=computed(()=>sortDirection.value==='descending'?[...filtered.value].reverse():filtered.value)
const filterFields=computed(()=>[['phase','阶段',p.value.phases],['models','型号',p.value.models],['type','类别',p.value.categories],['grade','等级',['A','B','C']],['owner','负责人',[...new Set(all.value.map(i=>i.owner).filter(Boolean))]]])
async function voidRow(i){
  let reason
  try{reason=(await ElMessageBox.prompt('原记录及历史将保留。演示暂从当前阶段起排除该问题。','作废问题 '+issueNumber(i),{inputPlaceholder:'填写作废原因',inputPattern:/\S/,inputErrorMessage:'请填写作废原因',confirmButtonText:'确认作废',cancelButtonText:'取消'})).value}catch{return}
  if(commit(d=>{const x=d.projects.find(a=>a.code===p.value.code);voidIssue(x,x.issues.find(a=>a.id===i.id),user.value,reason)}))ElMessage.success('已作废，可在「已作废」中回查')
}

const form=ref(null),continuous=ref(false),pics=ref()
const drafts=computed(()=>db.drafts.filter(d=>d.project===p.value?.code&&d.author===user.value))
function create(type,draft){
  form.value=draft?copy(draft):{draftId:crypto.randomUUID(),project:p.value.code,author:user.value,title:'',grade:'B',part:'',number:'',type:type||p.value.categories[0],models:[...p.value.models],owner:'',resp:'待判定',extra:{},pictures:[]}
}
function save(draft=false){
  const entry=form.value
  const ok=commit(d=>{
    d.drafts=d.drafts.filter(a=>a.draftId!==entry.draftId)
    if(draft)d.drafts.push(copy(entry))
    else register(d.projects.find(x=>x.code===p.value.code),entry,user.value)
  })
  if(!ok)return
  ElMessage.success(draft?'已保留草稿':'已登记问题')
  clear()
  if(!draft&&continuous.value)create(entry.type)
  else form.value=null
}
const similar=computed(()=>{
  const t=form.value?.title.trim().toLowerCase()
  if(!t||t.length<2)return []
  const parts=[...new Set(Array.from({length:t.length-1},(_,i)=>t.slice(i,i+2)))]
  return db.projects.flatMap(x=>x.issues.filter(i=>!i.voided).map(i=>({i,code:x.code,n:parts.filter(a=>i.title.toLowerCase().includes(a)).length})))
    .filter(x=>x.n>=Math.max(1,parts.length*.35)).sort((a,b)=>Number(b.code===p.value.code)-Number(a.code===p.value.code)||b.n-a.n).slice(0,4)
})
function instead(i){
  if(commit(d=>{d.drafts=d.drafts.filter(a=>a.draftId!==form.value.draftId);d.drafts.push(copy(form.value))})){
    form.value=null;inspect(i,true)
  }
}
function deleteDraft(id){
  commit(d=>{d.drafts=d.drafts.filter(a=>a.draftId!==id)})
}
defineExpose({navigate,reset})
</script>
<template>
<div class="qdesk">
  <div class="qhead qflex">
    <ElButton v-if="view!=='工作台'" :icon="ArrowLeft" @click="navigate('工作台')">工作台</ElButton>
    <div><small>GS QMS　/　新产品质量</small><h1>{{view==='工作台'?'QE 工作台':view==='问题台账'?'问题点跟进台账':view}}</h1></div>
    <template v-if="view==='问题台账'&&p">
      <ElSelect aria-label="当前项目" :model-value="p.code" filterable style="width:200px" :title="projectLabel(p)" @change="navigate('问题台账',$event)"><ElOption v-for="x in visible" :key="x.code" :value="x.code" :label="projectLabel(x)"/></ElSelect>
      <ElTag>{{p.phases[p.stage]}}</ElTag>
      <small>{{p.group}}　主负责 {{p.lead}}<span v-if="p.targets?.[p.stage]" class="qtarget">本阶段目标 {{p.targets[p.stage]}}</span></small>
      <ElButton v-if="access.lead||access.manager" link type="primary" @click="manage(p)">项目设置</ElButton>
      <ElButton v-if="(access.lead||access.manager)&&p.stage+1<p.phases.length" link type="primary" @click="advance">进入 {{p.phases[p.stage+1]}} →</ElButton>
    </template>
    <span v-else class="qsub">{{visible.length}} 个项目　·　{{today()}}</span>
    <div v-if="view==='工作台'" class="qflex quick-pages">
      <ElButton v-for="[v,ic] in pages.slice(1)" :key="v" :icon="ic" text @click="navigate(v)">{{v}}</ElButton>
    </div>
    <div class="qright qflex">
      <ElButton :icon="DataAnalysis" @click="emit('go','qe')">项目看板</ElButton>
      <small>模拟身份</small>
      <ElSelect v-model="user" aria-label="切换演示身份" style="width:153px" filterable>
        <ElOption v-for="name in people" :key="name" :value="name" :label="testers.includes(name)?'QE · '+name:engineers.includes(name)?'工程 · '+name:name"/>
      </ElSelect>
    </div>
  </div>
  <main>
  <template v-if="['工作台','我的项目'].includes(view)">
    <div v-if="view==='工作台'" class="qstats">
      <button v-for="[name,n,ic,color] in stats" :key="name" :style="{'--accent':color}" @click="openStat(name)">
        <ElIcon><component :is="ic"/></ElIcon><span>{{name}}<b>{{n}}</b></span><ElIcon><ArrowRight/></ElIcon>
      </button>
    </div>
    <div class="qlabel qflex"><h2>我的项目</h2><small>{{visible.filter(x=>x.lead===user).length}} 个主负责　·　{{visible.filter(x=>x.assist.includes(user)).length}} 个协助</small>
      <div class="qright qflex">
        <ElButton v-if="view==='工作台'" link type="primary" @click="navigate('我的项目')">全部项目 {{visible.length}} ›</ElButton>
        <ElButton v-if="!engineers.includes(user)" type="primary" :icon="Plus" @click="manage()">建立项目</ElButton>
      </div>
    </div>
    <div class="qcards">
      <section v-for="(s,n) in mine.slice(0,view==='工作台'?4:mine.length)" :key="s.key" :style="{'--accent':colors[n%4]}">
        <div class="qflex"><h2 :title="projectLabel(s.project)"><i></i>{{projectLabel(s.project)}}</h2><ElTag size="small">{{s.project.phases[s.stage]}}</ElTag><small class="qright">{{roleOf(s.project,user)}}</small></div>
        <div class="qflex"><small>{{s.project.group}}　{{s.project.engineer}}<span v-if="s.project.targets?.[s.stage]" class="qtarget">本阶段目标 {{s.project.targets[s.stage]}}</span></small><span class="qright">待验证　<b>{{s.verify.length}}</b></span></div>
        <div class="qflex"><span>已结案　{{s.closed.length}} / {{s.list.length}}</span><strong class="qright">{{ratio(s.closed.length,s.list.length)}}</strong></div>
        <div class="qtrack"><div :style="{width:s.list.length?ratio(s.closed.length,s.list.length):'0'}"></div></div>
        <div class="qflex qfoot">未结案 {{s.pending.length}}　<span :class="{bad:s.urgent.length}">A 级未结 {{s.urgent.length}}</span>
        <ElButton class="qright" link type="primary" @click="navigate('问题台账',s.project.code)">进入台账 ›</ElButton></div>
      </section>
    </div>
  </template>
  <div v-if="view==='工作台'||view==='验证清单'" :class="{qwork:view==='工作台'}">
    <section>
      <div v-if="view==='工作台'" class="qflex qstrip"><h2>优先跟进</h2><small>按等级、预计完成日期排序</small>
        <ElButton class="qright" type="primary" link @click="openStat('未结案')">全部未结问题（{{totals.pending.length}}） ›</ElButton>
      </div>
      <div v-else class="qflex qstrip">
        <ElRadioGroup v-model="scope"><ElRadioButton v-for="s in ['全部问题','待验证','暂时控制','A 级未结','未结案']" :key="s" :value="s">{{s==='全部问题'?'验证安排':s}}</ElRadioButton></ElRadioGroup>
        <ElSelect clearable filterable placeholder="所有项目" v-model="lookup.project" style="width:180px"><ElOption v-for="x in visible" :key="x.code" :value="x.code" :label="projectLabel(x)"/></ElSelect>
        <ElInput v-model="query" clearable placeholder="搜索问题或负责人" :prefix-icon="Search" style="width:220px"/><small>{{queue.length}} 条</small>
      </div>
      <ElTable :data="view==='工作台'?priority.slice(0,5):queue" :max-height="view==='工作台'?340:'clamp(290px, calc(100vh - 190px), 780px)'" scrollbar-always-on row-key="id" empty-text="暂无匹配问题">
        <ElTableColumn label="问题编号" width="127"><template #default="{row}"><ElButton link type="primary" @click="inspect(row)">{{row.id}}</ElButton><small v-if="projectOf(row).name" class="qprojectname" :title="projectLabel(projectOf(row))">{{projectName(projectOf(row))}}</small></template></ElTableColumn>
        <ElTableColumn label="问题描述" min-width="200"><template #default="{row}"><div class="qflex"><img v-if="photo(row)" :src="photo(row)" class="qthumb" alt=""><b>{{row.title}}</b></div></template></ElTableColumn>
        <ElTableColumn label="验证阶段" width="94"><template #default="{row}">{{projectOf(row).phases[row.check]||'—'}}<small v-if="row.check>projectOf(row).stage">后续阶段</small><small v-else-if="row.closed">结案复查</small></template></ElTableColumn>
        <ElTableColumn label="等级" width="63"><template #default="{row}"><ElTag size="small" :type="row.grade==='A'?'danger':row.grade==='B'?'warning':'info'">{{row.grade}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="当前状态" width="97"><template #default="{row}"><ElTag :type="tones[row.event.status]">{{row.event.status}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="负责人" prop="owner" width="83"/>
        <ElTableColumn label="预计完成" width="110"><template #default="{row}">{{due(row).slice(-5)}}</template></ElTableColumn>
        <ElTableColumn label="操作" width="96"><template #default="{row}"><ElButton link type="primary" @click="inspect(row)">{{row.event.status==='待验证'?'查看验证':'查看跟进'}}</ElButton></template></ElTableColumn>
      </ElTable>
    </section>
    <section v-if="view==='工作台'">
      <div class="qflex qstrip"><h2>验证安排</h2><ElButton link type="primary" class="qright" @click="navigate('验证清单')">验证清单 ›</ElButton></div>
      <button class="qcheck" v-for="i in checks.slice(0,4)" :key="i.id" @click="inspect(i)">
        <b>{{projectOf(i).phases[i.check]||'待定'}}</b><span>{{i.id}}　{{i.title}}<small>{{task(i)}}</small></span><ElIcon><ArrowRight/></ElIcon>
      </button>
      <p v-if="!checks.length">暂无验证安排</p>
    </section>
  </div>

  <section v-if="view==='问题台账'&&p" class="qledger">
    <div class="qstrip qflex">
      <button v-for="t in tabs" :key="t" :class="['qtab',{active:status===t}]" @click="status=t">{{t}} <b>{{all.filter(i=>accepts(i,t)).length}}</b></button>
      <div class="qright qflex qfiletools">
        <LedgerFiles :project="p" :rows="ordered" :columns="activeColumns" :user="user" :editable="access.qe" @imported="clear"/>
        <ElButton :icon="Setting" @click="configure">栏位设置</ElButton>
      </div>
    </div>
    <div class="qflex qstrip qfilters">
      <ElInput :prefix-icon="Search" v-model="query" placeholder="编号、问题描述、零件或料号" clearable/>
      <ElSelect v-for="[key,name,options] in filterFields" :key="key" v-model="lookup[key]" :placeholder="name+' · 全部'" clearable filterable>
        <ElOption v-for="o in options" :key="o" :value="o"/>
      </ElSelect>
      <ElButton link type="primary" @click="clear">重置</ElButton>
    </div>
    <ElTable :data="ordered" row-key="id" :height="'clamp(290px, calc(100vh - 268px), 780px)'" scrollbar-always-on border @header-dragend="resize" @sort-change="sortDirection=$event.order" empty-text="暂无匹配问题">
      <ElTableColumn type="expand" width="40" fixed>
        <template #default="{row}">
          <div class="qhistory">
            <div class="qflex" v-for="(e,k) in row.events" :key="k">
              <b>{{issueNumber(row,k)}}</b><span>{{e.date}}</span><strong>{{p.phases[e.stage]}}</strong>
              <span>{{e.detail}}<small v-if="e.imported">{{e.source}}　原表 NO {{e.imported.no||'—'}}　验证人 {{e.imported.verifier||'—'}}</small></span><small>{{e.author||e.verified||row.createdBy}}</small><ElTag :type="tones[e.status]">{{e.status}}</ElTag>
            </div>
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn prop="serial" label="NO" width="72" sortable="custom" fixed/>
      <ElTableColumn label="问题点说明" min-width="196" fixed>
        <template #default="{row}"><div class="qflex">
          <ElImage v-if="photo(row)" class="qthumb" :src="photo(row)" fit="cover" :preview-src-list="row.pictures.length?row.pictures:[photo(row)]" preview-teleported/>
          <div><button class="qtitle" @click="inspect(row)">{{row.title}}</button><small>{{row.state}}</small></div>
        </div></template>
      </ElTableColumn>
      <ElTableColumn v-for="[key,name,width] in activeColumns.filter(c=>!c[3])" :key="key" :column-key="key" :label="name" :width="width">
        <template #default="{row}">
          <ElTag v-if="key==='grade'" size="small" :type="row.grade==='A'?'danger':row.grade==='B'?'warning':'info'">{{row.grade}}</ElTag>
          <ElTag v-else-if="key==='state'" :type="tones[row.state]">{{row.state}}</ElTag>
          <span v-else-if="key.startsWith('extra')">{{row.extra[key]||'—'}}</span>
          <span v-else-if="key==='models'">{{row.models.join(' / ')}}</span>
          <span v-else class="qfield">{{row[key]||'—'}}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn width="123" fixed="right">
        <template #header><ElButton link type="primary" :icon="Plus" @click="configure">栏位</ElButton></template>
        <template #default="{row}">
          <ElTooltip v-if="!row.voided&&access.qe" content="在原问题下增加跟进记录"><ElButton :icon="Plus" type="primary" plain size="small" aria-label="增加跟进记录" @click="inspect(row,true)"/></ElTooltip>
          <ElButton v-if="!row.voided&&access.lead" link type="danger" @click="voidRow(row)">作废</ElButton>
          <ElButton v-if="row.voided||!access.qe" link @click="inspect(row)">查阅</ElButton>
        </template>
      </ElTableColumn>
    </ElTable>
    <div class="qstrip qflex">
      <small>共 {{filtered.length}} 条问题</small>
      <template v-if="access.qe"><ElButton type="primary" :icon="Plus" @click="create()">新增一行</ElButton><ElSwitch v-model="continuous" active-text="连续新增"/></template>
      <small class="qright">{{roleOf(p,user)}}　·　行内 ＋ 仅增加跟进记录</small>
    </div>
    <div class="qstrip qflex" v-for="d in drafts" :key="d.draftId"><ElTag type="info">草稿</ElTag>{{d.title||'未命名问题'}}<ElButton link type="primary" @click="create('',d)">继续填写</ElButton><ElButton link type="danger" @click="deleteDraft(d.draftId)">删除草稿</ElButton></div>
  </section>
  <div class="qnote">本机模拟数据　·　仅保存在当前浏览器，请勿录入真实资料。{{view==='问题台账'?'演示暂限主负责 QE 作废，作废阶段起排除统计。':'各状态可与 A 级未结重叠。'}}</div>
  </main>

  <ElDialog :model-value="!!config" title="自定义栏位" width="440px" @close="config=null" destroy-on-close>
    <template v-if="config">
      <p>拖动调整顺序。移除自定义栏位后保留原值，可恢复。</p>
      <div class="qcolumnlist">
      <div v-for="(c,n) in config" v-show="!c[4]" :key="c[0]" class="qflex qcol" draggable="true" @dragstart="drag=n" @dragover.prevent @drop="drop(n)" @dragend="drag=null">
        <ElIcon><Sort/></ElIcon>{{c[1]}}<ElCheckbox :model-value="!c[3]" class="qright" @change="c[3]=!$event">显示</ElCheckbox>
        <ElButton v-if="c[0].startsWith('extra')" link type="danger" @click="c[4]=true">移除</ElButton>
      </div>
      <div v-for="c in config.filter(x=>x[4])" :key="c[0]" class="qflex qcol"><small>已移除　{{c[1]}}</small><ElButton class="qright" link type="primary" @click="c[4]=false;c[3]=false">恢复</ElButton></div>
      </div>
      <div class="qflex"><ElInput v-model="label" placeholder="自定义文本栏位" @keyup.enter="addColumn"/><ElButton :icon="Plus" @click="addColumn">添加</ElButton></div>
    </template>
    <template #footer><ElButton @click="config=null">取消</ElButton><ElButton type="primary" @click="saveCols">应用</ElButton></template>
  </ElDialog>

  <ElDialog v-model="showProject" :title="newProject?'建立项目':'项目设置'" width="740px" top="4vh" class="qe-project" destroy-on-close>
    <ElForm label-position="top" class="qgrid">
      <ElFormItem label="项目名称"><ElInput v-model="project.name" placeholder="例如 RX 水滴轮" clearable/></ElFormItem>
      <ElFormItem label="规格"><ElAutocomplete v-model="project.spec" :fetch-suggestions="suggestSpec" :debounce="0" clearable placeholder="选择或输入规格" :suffix-icon="ArrowDown"/></ElFormItem>
      <ElFormItem label="项目组"><ElAutocomplete v-model="project.group" :fetch-suggestions="suggestGroup" :debounce="0" clearable placeholder="选择或输入项目组" :suffix-icon="ArrowDown"/></ElFormItem>
      <ElFormItem label="项目工程师"><ElInput v-model="project.engineer" placeholder="输入工程师姓名" clearable/></ElFormItem>
      <ElFormItem label="主负责 QE"><ElSelect v-model="project.lead" :disabled="!newProject||user!=='品质主管'"><ElOption v-for="e in testers" :key="e" :value="e"/></ElSelect></ElFormItem>
      <ElFormItem label="协助 QE"><ElSelect v-model="project.assist" multiple :disabled="!newProject"><ElOption v-for="e in testers" :key="e" :value="e" :disabled="e===project.lead"/></ElSelect></ElFormItem>
      <ElFormItem class="qwide" label="适用型号（多个用逗号分隔）"><ElInput v-model="project.modelText" :disabled="!newProject" placeholder="例如 RX-100，RX-200"/></ElFormItem>
      <div class="qwide qplan">
        <div class="qflex"><b>项目阶段与时间目标</b><small>已开始阶段保留名称和顺序</small>
          <ElButton class="qright" type="primary" link :icon="Plus" @click="addPhase">增加阶段</ElButton>
        </div>
        <div class="qphase qphase-label"><span>顺序</span><span>阶段名称</span><span>目标完成日期</span><span>实际结束日期</span><span>操作</span></div>
        <div v-for="(step,n) in project.schedule" :key="step.origin" class="qphase" :class="{current:!newProject&&n===project.stage}">
          <span>{{n+1}}</span>
          <ElInput v-model="step.name" :disabled="n<firstEditable" :aria-label="'阶段名称 '+(n+1)" size="small" placeholder="输入阶段名称"/>
          <ElDatePicker v-model="step.target" type="date" size="small" value-format="YYYY-MM-DD" format="YYYY-MM-DD" :aria-label="(step.name||n+1)+' 目标完成日期'" placeholder="选择目标日期"/>
          <span>{{project.dates[n]||'—'}}</span>
          <div v-if="n>=firstEditable" class="qphase-tools">
            <ElButton link :icon="ArrowUp" :disabled="n===firstEditable" aria-label="上移阶段" @click="movePhase(n,-1)"/>
            <ElButton link :icon="ArrowDown" :disabled="n===project.schedule.length-1" aria-label="下移阶段" @click="movePhase(n,1)"/>
            <ElButton link type="danger" :icon="Delete" :disabled="project.schedule.length===1" aria-label="移除阶段" @click="project.schedule.splice(n,1)"/>
          </div>
          <ElTag v-else size="small" :type="n===project.stage?'primary':'info'">{{n===project.stage?'当前阶段':'已结束'}}</ElTag>
        </div>
      </div>
      <ElFormItem class="qwide" label="问题类别（逗号分隔）"><ElInput v-model="project.catText"/></ElFormItem>
    </ElForm>
    <template #footer><ElButton @click="showProject=false">取消</ElButton><ElButton type="primary" @click="saveProject">{{newProject?'建立并进入台账':'保存设置'}}</ElButton></template>
  </ElDialog>
  <ElDialog :model-value="!!form" title="现场快速登记" width="960px" @close="form=null" :close-on-click-modal="false" destroy-on-close>
    <div v-if="form" class="qentry" @paste="pics.add($event.clipboardData.files)">
      <div>
        <p>{{projectLabel(p)}}　 /　 {{p.phases[p.stage]}}　 /　 {{user}}　·　保存后自动编号</p>
        <ElForm label-position="top" class="qgrid">
          <ElFormItem label="问题类别"><ElSelect v-model="form.type"><ElOption v-for="v in p.categories" :key="v" :value="v"/></ElSelect></ElFormItem>
          <ElFormItem label="严重等级"><ElRadioGroup v-model="form.grade"><ElRadioButton v-for="v in ['A','B','C']" :key="v" :value="v">{{v}} 级</ElRadioButton></ElRadioGroup></ElFormItem>
          <ElFormItem class="qwide" label="适用型号"><ElSelect v-model="form.models" multiple><ElOption v-for="v in p.models" :key="v" :value="v"/></ElSelect></ElFormItem>
          <ElFormItem label="零件名称"><ElInput v-model="form.part"/></ElFormItem><ElFormItem label="料号"><ElInput v-model="form.number"/></ElFormItem>
          <ElFormItem label="问题点说明" required class="qwide"><ElInput v-model="form.title" type="textarea" :rows="3" placeholder="记录发现条件、位置和问题现象"/></ElFormItem>
          <ElFormItem v-for="c in activeColumns.filter(x=>x[0].startsWith('extra')&&!x[3])" :key="c[0]" :label="c[1]"><ElInput v-model="form.extra[c[0]]"/></ElFormItem>
        </ElForm>
        <Pictures ref="pics" v-model="form.pictures"/>
      </div>
      <div class="qsimilar"><h2>相似问题提醒</h2><p v-if="!similar.length">输入描述后匹配演示项目的历史问题，可稍后补充原因与对策。</p>
        <div v-for="r in similar" :key="r.i.id"><small>{{r.i.id}}　·　{{current(r.i).status}}</small><b>{{r.i.title}}</b><p>{{task(r.i)}}</p>
          <ElButton v-if="p.code===r.code" link type="primary" @click="instead(r.i)">暂存草稿，转入原问题</ElButton>
        </div>
      </div>
    </div>
    <template #footer><div class="qflex"><ElSwitch v-model="continuous" active-text="连续新增"/><ElButton class="qright" @click="form=null">取消</ElButton><ElButton @click="save(true)">保存草稿</ElButton><ElButton type="primary" @click="save()">{{continuous?'保存并继续':'保存问题'}}</ElButton></div></template>
  </ElDialog>
  <IssueSheet v-if="item" :key="issueId" :issue="item" :project="p" :user="user" :editing="editing" :columns="activeColumns" @close="issueId=''"/>
</div>
</template>
