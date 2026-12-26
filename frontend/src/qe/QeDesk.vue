<script setup>
import {computed,ref,reactive,watch,nextTick,onActivated,onDeactivated,onUnmounted} from 'vue'
import {ElButton,ElMessage,ElMessageBox,ElIcon,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElDialog,ElForm,ElFormItem,ElSwitch,ElCheckbox,ElTooltip,ElImage,ElAutocomplete} from 'element-plus'
import 'element-plus/es/components/autocomplete/style/css'
import {FolderOpened,Tickets,Finished,Plus,Warning,Clock,Check,ArrowRight,Search,Setting,Sort,ArrowDown} from '@element-plus/icons-vue'
import {ElDatePicker} from 'element-plus'
import 'element-plus/es/components/date-picker/style/css'
import 'element-plus/es/components/checkbox/style/css'
import {atStage,tally,ratio} from '../quality/projects'
import {db,commit} from './store'
import {demoUser as user,rememberDemoUser} from './demoIdentity'
import {inject} from 'vue'
import {loginKey} from '../auth/business'
import Identity from '../auth/Identity.vue'
const auth=inject(loginKey,null)
// 独立服务弹窗可能比原工作台存活更久，确认后须重新核对原操作和项目。
let disposed=false
onUnmounted(()=>{disposed=true})
function confirmAccess(key,project){
  if(!auth)return true
  if(!disposed&&project&&p.value?.code===project.code&&auth.recheck(key,project))return true
  ElMessage.warning('授权已变更，请刷新后核对')
  return false
}
import {seed,roleOf,allowed,testers,engineers,copy,follow,fuzzyMatch,current,today,voidIssue,categories,issueNumber,matchesIssue} from './model'
import {nextProjectCode,projectName,projectLabel,projectOptions,phasePlan,applyPlan} from './model'
import LedgerGrid from './LedgerGrid.vue'
import LedgerTrail from './LedgerTrail.vue'
import {filterRows,filterOptions,registerInline} from './inline.js'
import LedgerFiles from './LedgerFiles.vue'
import {reservedHeader,ledgerColumns,occurrenceRows} from './ledger.js'
import IssueSheet from './IssueSheet.vue'
import {discardChanges,confirmRemoval} from './discard'
import {locate,report} from './feedback'
import {projectProblem} from './formChecks'
import {pendingImages} from './imageFile'
import VerificationQueue from './VerificationQueue.vue'
import RepeatDetails from './RepeatDetails.vue'
import {lanes,verificationGroup,nextTrial,queues,activeActions} from './trial.js'
import './desk.css'

const props=defineProps({path:{type:String,required:true}})
const trialLabel=import.meta.env.DEV&&location.port==='5176'?'QE 试改版':''
const titlePrefix=trialLabel?trialLabel+' · ':''
const people=[...testers,'品质主管',...engineers]
if(!auth&&!people.includes(user.value))user.value='林悦'
const view=ref('工作台'),code=ref('RX'),scope=ref(queues[0])
const permit=(key,x)=>!auth||auth.binding.can(key,x)
const scoped=key=>db.projects.filter(x=>auth?permit(key,x):roleOf(x,user.value))
const issueProjects=computed(()=>scoped('issues'))
const verifyProjects=computed(()=>scoped('verify'))
const cards=computed(()=>scoped('projects'))
const visible=computed(()=>view.value==='问题台账'?issueProjects.value:view.value==='验证清单'?verifyProjects.value:
  view.value==='我的项目'?cards.value:[...new Set([...cards.value,...issueProjects.value,...verifyProjects.value])])
const p=computed(()=>visible.value.find(x=>x.code===code.value)||visible.value[0])
const access=computed(()=>{
  const a=p.value?allowed(p.value,user.value):{}
  return !auth?a:{...a,lead:a.lead&&permit('manage',p.value),manager:a.manager&&permit('manage',p.value),qe:a.qe&&permit('follow',p.value)}
})
const mine=computed(()=>cards.value.map(x=>atStage(x)))
const totals=computed(()=>tally(issueProjects.value.flatMap(x=>atStage(x).list)))
const priority=computed(()=>[...totals.value.pending].sort((a,b)=>a.grade.localeCompare(b.grade)||due(a).localeCompare(due(b))))
const projectOf=i=>db.projects.find(x=>x.code===i.project)
const day=ref(today())
function refreshDay(){day.value=today()}
const timer=setInterval(refreshDay,15000)
window.addEventListener('focus',refreshDay)
onUnmounted(()=>{clearInterval(timer);window.removeEventListener('focus',refreshDay)})
const vGroup=i=>verificationGroup(i,projectOf(i),day.value)
const checks=computed(()=>verifyProjects.value.flatMap(x=>atStage(x).list).filter(i=>vGroup(i)))
const ready=computed(()=>checks.value.filter(i=>vGroup(i)===queues[0]))
const closing=computed(()=>checks.value.filter(i=>vGroup(i)===queues[3]))
const focusTasks=ref('')
const tasks=computed(()=>({'未结案':priority.value,'A 级未结':totals.value.urgent,'暂时控制':totals.value.temp}[focusTasks.value]||priority.value.slice(0,5)))
const stats=computed(()=>[
 ['我的项目',mine.value.length,FolderOpened,'#246aca'],['未结案',totals.value.pending.length,Tickets,'#43617f'],
 ['A 级未结',totals.value.urgent.length,Warning,'#cf423e'],['当前待验证',ready.value.length,Finished,'#078677'],['待确认结案',closing.value.length,Check,'#197a58'],['暂时控制',totals.value.temp.length,Clock,'#b66b08']
])
const tones={'待结案':'success','已结案':'success','待分析':'info','暂时控制':'warning','改善中':'warning','待验证':'primary','已作废':'info'}
const colors=['#3678dc','#089989','#865dcc','#d98a19']
function due(i){return activeActions(i).at(-1)?.due||'—'}
function task(i){const a=activeActions(i);return (a.find(x=>!x.result&&x.finished)||a.at(-1))?.plan||'—'}
function photo(i){return i.pictures?.[0]||''}
const lookup=ref({}),query=ref(''),status=ref('全部问题')
const colFilters=ref({}),inlineDraft=ref(null),selected=ref(null),extraFilters=ref(false)
const drill=ref(false)
let originalView=null
function drillIn(){if(!drill.value)originalView=remember();drill.value=true;window.scrollTo(0,0)}
function drillOut(){drill.value=false;if(originalView)restore(originalView);originalView=null}
function clear(){drill.value=false;originalView=null;focusTasks.value='';selected.value=null;extraFilters.value=false;colFilters.value={};inlineDraft.value=null;lookup.value={};query.value='';status.value='全部问题'}
const routes={'工作台':'#/qe','我的项目':'#/qe/projects','验证清单':'#/qe/verify','问题台账':'#/qe/ledger'}
const deskRoot=ref(),trail=ref([])
let lastPath='',backState=null
function pageState(){
  const panes=Array.from(deskRoot.value?.querySelectorAll('.el-table__body-wrapper .el-scrollbar__wrap,.qe-lane-body,.qcards')||[])
  return {panes,top:window.scrollY}
}
function remember(){
  if(drill.value&&originalView)return originalView
  const pos=pageState()
  return copy({path:lastPath,scope:scope.value,focusTasks:focusTasks.value,query:query.value,status:status.value,lookup:lookup.value,filters:colFilters.value,
    selected:selected.value,extra:extraFilters.value,sort:sortDirection.value,top:pos.top,offsets:pos.panes.map(el=>[el.scrollLeft,el.scrollTop])})
}
function restore(state){
  scope.value=state.scope;focusTasks.value=state.focusTasks||'';query.value=state.query;status.value=state.status;lookup.value=state.lookup
  colFilters.value=state.filters;selected.value=state.selected;extraFilters.value=state.extra;sortDirection.value=state.sort
  nextTick(()=>requestAnimationFrame(()=>{
    const {panes}=pageState()
    state.offsets.forEach(([left,top],n)=>panes[n]?.scrollTo(left,top))
    window.scrollTo(0,state.top)
  }))
}
const previousPage=computed(()=>{
  if(drill.value)return '原筛选'
  const path=trail.value.at(-1)?.path
  return Object.keys(routes).find(k=>routes[k]===path?.split('/').slice(0,3).join('/'))
})
function returnHome(){
  const home=trail.value.findLast(s=>s.path===routes['工作台'])
  if(home)backState=home
  navigate('工作台')
}
function goBack(){
  if(drill.value)return drillOut()
  if(!trail.value.length)return
  backState=trail.value.at(-1)
  location.hash=backState.path
}
let pendingScope
function navigate(v,c){
  const target=c||(v==='问题台账'&&!issueProjects.value.includes(p.value)?issueProjects.value[0]?.code:p.value?.code)
  const path=v==='问题台账'&&target?routes[v]+'/'+target:routes[v]
  if(location.hash!==path)location.hash=path
}
function changePage(path){
  const target=path.split('/')[3]?.toUpperCase()
  const next=Object.keys(routes).find(k=>routes[k]===path.split('/').slice(0,3).join('/'))
  if(!next)return
  if(next==='问题台账'&&(!issueProjects.value.length||(target&&!issueProjects.value.some(x=>x.code===target)))){
    ElMessage.warning('当前模拟身份下查不到这个项目，请从我的项目选择')
    navigate(permit('projects')?'我的项目':'工作台')
    return
  }
  if(lastPath&&lastPath!==path&&!backState){
    trail.value.push(remember())
    if(trail.value.length>40)trail.value.shift()
  }
  lastPath=path
  if(next!==view.value||(target&&target!==code.value)){
    clear()
    scope.value=pendingScope||queues[0]
    sortDirection.value=null
  }
  pendingScope=null
  if(target)code.value=target
  issueId.value=''
  view.value=next
  if(backState){
    const index=trail.value.indexOf(backState)
    if(index>=0)trail.value.splice(index)
    restore(backState)
    backState=null
  }
  document.title=titlePrefix+(next==='工作台'?'QE 工作台':next==='问题台账'?projectLabel(p.value)+' · 问题台账':next)+' · GS-QMS'
}
watch(user,()=>{
  trail.value=[];lastPath='';backState=null;clear()
  rememberDemoUser(user.value)
  code.value=visible.value[0]?.code
  navigate('工作台')
})
const gridRef=ref(),trailRef=ref(),sheetRef=ref(),fileRef=ref(),queueRef=ref()
const notes=reactive(new Map())
async function changeUser(name){
  if(name===user.value||!await discardChanges(unsaved()))return
  notes.clear()
  user.value=name
}
function unsaved(){
  return !!(notes.size||projectDirty()||columnsDirty()||fileRef.value?.dirty||queueRef.value?.dirty||
    pendingImages.value||sheetRef.value?.hasInput()||trailRef.value?.hasInput()||
    (inlineDraft.value?.draftId?JSON.stringify(inlineDraft.value)!==newBaseline:gridRef.value?.hasInput()))
}
function warnUnload(e){
  if(unsaved()){e.preventDefault();e.returnValue=true}
}
// 共用路由切换会先停用 KeepAlive 中的台账，必须在切换前完成确认。
let confirming=false,approvedTarget=''
async function guard(event){
  const before=event.type==='navigate'
  if(before&&(!event.hashChange||!event.cancelable))return
  const target=before?event.destination.url:location.href
  if(approvedTarget===target){
    if(!before)approvedTarget=''
    return
  }
  if(!lastPath||new URL(target).hash===lastPath||(!confirming&&!unsaved()))return
  // 优先在写入浏览历史前取消。旧浏览器在 hashchange 前恢复原路径。
  if(before)event.preventDefault()
  else history.replaceState(history.state,'',lastPath)
  if(confirming)return
  confirming=true
  const leave=await discardChanges(true)
  confirming=false
  if(!leave){backState=null;pendingScope=null;return}
  showProject.value=false
  config.value=null
  notes.clear()
  fileRef.value?.dismiss()
  inlineDraft.value=null
  issueId.value=''
  approvedTarget=target
  if(before&&event.navigationType==='traverse')window.navigation.traverseTo(event.destination.key)
  else if(before)location.assign(target)
  else location.replace(target)
}
onActivated(()=>{
  window.navigation?.addEventListener('navigate',guard)
  window.addEventListener('beforeunload',warnUnload)
  window.addEventListener('popstate',guard)
})
function removeGuard(){
  window.navigation?.removeEventListener('navigate',guard)
  window.removeEventListener('beforeunload',warnUnload)
  window.removeEventListener('popstate',guard)
}
onDeactivated(removeGuard)
onUnmounted(removeGuard)
watch(()=>props.path,path=>{
  if(lastPath===path)return
  showProject.value=false
  config.value=null
  notes.clear()
  fileRef.value?.dismiss()
  changePage(path)
})
onActivated(()=>changePage(props.path))
onDeactivated(()=>{document.title='GS-QMS'})
function openStat(name){
  if(name==='我的项目')navigate(name)
  else if(queues.includes(name)){pendingScope=name;navigate('验证清单')}
  else{
    focusTasks.value=focusTasks.value===name?'':name
    nextTick(()=>deskRoot.value?.querySelector('.qwork')?.scrollIntoView({block:'nearest'}))
  }
}
function matches(i){return matchesIssue(i,query.value,(i.project?projectOf(i):p.value)?.phases)}
const issueId=ref('')
const item=computed(()=>p.value?.issues.find(i=>i.id===issueId.value))
const intent=ref('')
function inspect(i,mode=''){
  if(notes.has(i.id)){
    ElMessage.warning('请先记录或放弃该问题的未保存进展')
    return resumeNote(notes.get(i.id).serial)
  }
  intent.value=mode
  if(i.project)code.value=i.project
  issueId.value=i.id
}
function reset(){
  ElMessageBox.confirm('清除本机 QE 原型的全部修改，恢复模拟项目？IQC 数据不受影响。','重置 QE 演示',{customClass:'qe-movable',type:'warning',confirmButtonType:'danger',confirmButtonText:'重置演示',cancelButtonText:'取消'}).then(()=>{
    if(commit(d=>Object.assign(d,seed()))){user.value='林悦';navigate('工作台','RX');columns.value=initialColumns()}
  }).catch(()=>{})
}

const showProject=ref(false),project=ref({}),newProject=ref(false)
function suggestions(key){
  return (query,done)=>{
    const options=projectOptions(auth?visible.value:db.projects,key,auth?[]:db.customGroups)
    const text=query.trim().toLowerCase()
    const matches=options.includes(query)?options:options.filter(v=>v.toLowerCase().includes(text))
    done(matches.map(value=>({value})))
  }
}
const suggestSpec=suggestions('spec'),suggestGroup=suggestions('group')
const tokens=s=>[...new Set(s.split(/[,，、\n]+/).map(x=>x.trim()).filter(Boolean))]
const projectError=ref(''),colError=ref('')
let projectBaseline=''
function projectSnapshot(){
  const {name,spec,group,engineer,lead,assist,modelText,schedule,catText}=project.value
  return JSON.stringify({name,spec,group,engineer,lead,assist,modelText,schedule,catText})
}
const projectDirty=()=>showProject.value&&projectSnapshot()!==projectBaseline
const columnsDirty=()=>config.value&&(label.value.trim()||JSON.stringify(config.value)!==JSON.stringify(columns.value))
async function cancelProject(){
  if(await discardChanges(projectDirty()))showProject.value=false
}
async function cancelColumns(){
  if(await discardChanges(columnsDirty()))config.value=null
}
function manage(existing){
  newProject.value=!existing
  const rec=existing||{name:'',spec:'',group:'',engineer:'',lead:testers.includes(user.value)?user.value:testers[0],assist:[],stage:0,phases:['FOT','TR','SS','量产'],models:[],categories,issues:[],dates:[]}
  project.value={...copy(rec),name:existing?projectName(rec):'',spec:rec.spec||'',modelText:rec.models.join('，'),schedule:phasePlan(rec),catText:rec.categories.join('，')}
  projectError.value=''
  projectBaseline=projectSnapshot()
  showProject.value=true
}
const firstEditable=computed(()=>newProject.value?0:project.value.stage+1)
const extraTrial=computed(()=>nextTrial(project.value.schedule||[],firstEditable.value))
function addTrial(){
  if(!extraTrial.value)return
  const {name,index}=extraTrial.value
  project.value.schedule.splice(index,0,{name,target:'',origin:crypto.randomUUID()})
}
function addPhase(){
  project.value.schedule.push({name:'',target:'',origin:crypto.randomUUID()})
}
async function removePhase(n){
  const step=project.value.schedule[n]
  if((!step.name&&!step.target)||await confirmRemoval('移除阶段「'+(step.name||'未命名')+'」及其时间目标，保存项目后生效。','移除阶段？','移除阶段')){
    project.value.schedule.splice(n,1)
  }
}
function movePhase(n,delta){
  const list=project.value.schedule
  list.splice(n+delta,0,list.splice(n,1)[0])
}
function saveProject(){
  const {modelText,schedule,catText,...r}=copy(project.value)
  for(const key of ['name','spec','group','engineer'])r[key]=r[key].trim()
  r.models=tokens(modelText);r.categories=tokens(catText)
  const problem=projectProblem({...r,schedule},newProject.value||p.value?.spec)
  if(problem)return report(projectError,problem[1],'.qe-project [data-field="'+problem[0]+'"]')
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
  },msg=>report(projectError,msg,msg.includes('阶段')||msg.includes('验证计划')?'.qe-project .qplan':null))
  if(ok){
    ElMessage.success(newProject.value?'项目已建立，已进入问题台账':'项目设置已保存')
    showProject.value=false
    if(!newProject.value)document.title=titlePrefix+projectLabel(r)+' · 问题台账 · GS-QMS'
    navigate('问题台账',r.code)
  }
}
async function advance(){
  const x=p.value
  try{await ElMessageBox.confirm('当前还有 '+atStage(x).pending.length+' 个未结问题，可继续跟进。进入 '+x.phases[x.stage+1]+' 后，保留 '+x.phases[x.stage]+' 的问题记录与结案结果。','进入下一阶段',{customClass:'qe-movable',confirmButtonText:'确认进入下一阶段',cancelButtonText:'取消'})}catch{return}
  if(!confirmAccess('manage',x))return
  if(commit(d=>{const y=d.projects.find(a=>a.code===x.code);y.dates[y.stage]=today();y.stage++})){clear();ElMessage.success('已进入 '+x.phases[x.stage+1]+' 阶段')}
}

const initialColumns=()=>ledgerColumns(db.columns)
const columns=ref(initialColumns()),config=ref(null),label=ref(''),drag=ref(null)
const activeColumns=computed(()=>columns.value.filter(c=>!c[4]))
const sortDirection=ref(null)
function configure(){
  colError.value=''
  config.value=copy(columns.value)
  drag.value=null
  label.value=''
}
function saveCols(){
  if(label.value.trim())return report(colError,'请先添加该栏位，或清空名称后再应用','.qe-column-name')
  if(commit(d=>{d.columns=copy(config.value)})){columns.value=copy(config.value);config.value=null;colFilters.value={};ElMessage.success('栏位设置已应用')}
}
function addColumn(){
  const name=label.value.trim()
  if(!name||reservedHeader(name)||config.value.some(c=>c[1]===name))return report(colError,name?'栏位名称重复或已保留，请更名或恢复已移除栏位':'请填写栏位名称','.qe-column-name')
  colError.value=''
  config.value.push(['extra'+Date.now(),name,135,false]);label.value=''
}
function drop(n){
  if(drag.value!=null)config.value.splice(n,0,config.value.splice(drag.value,1)[0])
  drag.value=null
}
function resize(w,old,c){
  const column=columns.value.find(a=>a[0]===c.columnKey)
  if(!column)return
  column[2]=Math.max(70,w)
  if(auth&&!auth.recheck('follow',p.value)&&!auth.recheck('manage',p.value))return
  commit(d=>{d.columns=copy(columns.value)})
}
const groups=computed(()=>p.value?.issues.map(i=>occurrenceRows(i,p.value))||[])
const all=computed(()=>groups.value.map(g=>g.at(-1)))
const repeats=computed(()=>groups.value.reduce((sum,g)=>sum+(g.at(-1).voided?0:g.length-1),0))
const tabs=['全部问题','未结案','待结案','已结案','待验证','暂时控制','已作废','全部记录（含作废）']
function accepts(i,t){
  if(t==='全部记录（含作废）')return true
  if(t==='已作废')return !!i.voided
  return !i.voided&&(t==='全部问题'||(t==='未结案'?i.state!=='已结案':i.state===t))
}
const counts=computed(()=>Object.fromEntries(tabs.map(t=>[t,all.value.filter(i=>accepts(i,t)).length])))
const baseRows=computed(()=>{
  const text=query.value.trim().normalize('NFKC')
  const orderedGroups=sortDirection.value==='descending'?[...groups.value].reverse():groups.value
  return orderedGroups.flatMap(group=>{
    const last=group.at(-1)
    if(!accepts(last,status.value))return []
    // 发生编号精确定位，旧履历号只用于找到原问题。
    if(/^\d+\.\d+$/.test(text)&&group.some(r=>r.serial===text))return group.filter(r=>r.serial===text)
    if(!text||String(issueNumber(last))===text)return group
    if(/^\d+(?:\.\d+)?$/.test(text))return matches(last)?[last]:[]
    const rows=group.filter(r=>matches({...r,events:r.records,actions:r.records.map(e=>e.action).filter(Boolean)})||
      fuzzyMatch([r.title,r.cause,r.plan,r.owner,r.actual,r.due,r.verifier,r.note,...(r.otherMeasures||[]).flatMap(a=>[a.cause,a.plan,a.owner,a.actual,a.due,a.verifier,a.note]),r.phase,...r.models,...Object.values(r.extra||{})],text))
    return rows.length?rows:matches(last)?[last]:[]
  }).filter(i=>Object.entries(lookup.value).every(([k,v])=>!v||(k==='models'?i.models.includes(v):k==='owner'||i[k]===v)))
})
const ordered=computed(()=>filterRows(baseRows.value,colFilters.value,undefined,lookup.value.owner))
const focusRow=computed(()=>ordered.value.find(r=>r.serial===selected.value)||ordered.value[0])
const focusGroup=computed(()=>groups.value.find(g=>g[0].id===focusRow.value?.id))
const filteredCount=computed(()=>new Set(ordered.value.map(r=>r.id)).size)
const filterFields=computed(()=>[['phase','阶段',p.value.phases],['models','型号',p.value.models],['type','类别',p.value.categories],['grade','等级',['A','B','C']],['owner','负责人',[...new Set(filterOptions(groups.value.flat(),{},'owner').filter(Boolean))]]])
const chips=computed(()=>{
  const names=Object.fromEntries([['serial','NO'],['title','问题点说明'],...activeColumns.value,['state','结案状态']])
  return Object.entries(colFilters.value).map(([k,f])=>[k,names[k],f.term||f.values.map(v=>v||'（空白）').join('、')])
})
function resumeNote(serial){
  if(drill.value||!ordered.value.some(r=>r.serial===serial))clear()
  selected.value=serial
  locate('.qe-trail .progress-entry textarea',deskRoot.value,false)
}
function saved(serial){
  if(!ordered.value.some(r=>r.serial===serial))clear()
  selected.value=serial
}
async function voidRow(i){
  if(notes.has(i.id)){
    ElMessage.warning('请先记录或放弃该问题的未保存进展')
    return resumeNote(notes.get(i.id).serial)
  }
  const original=p.value
  let reason
  try{reason=(await ElMessageBox.prompt('原记录及历史将保留。演示暂从当前阶段起排除该问题。','作废问题 '+issueNumber(i),{customClass:'qe-movable',confirmButtonType:'danger',inputPlaceholder:'填写作废原因',inputPattern:/\S/,inputErrorMessage:'请填写作废原因',confirmButtonText:'确认作废',cancelButtonText:'取消'})).value}catch{return}
  if(!confirmAccess('follow',original))return
  if(commit(d=>{const x=d.projects.find(a=>a.code===p.value.code);voidIssue(x,x.issues.find(a=>a.id===i.id),user.value,reason)}))ElMessage.success('已作废，可在「已作废」中回查')
}

const form=computed(()=>inlineDraft.value?.draftId?inlineDraft.value:null),continuous=ref(false),newError=ref('')
const drafts=computed(()=>db.drafts.filter(d=>d.project===p.value?.code&&d.author===user.value))
let newBaseline=''
async function cancelNew(){
  if(await discardChanges(pendingImages.value||JSON.stringify(form.value)!==newBaseline))inlineDraft.value=null
}
function create(type,draft){
  newError.value=''
  const x=p.value
  inlineDraft.value={draftId:crypto.randomUUID(),project:x.code,author:user.value,title:'',grade:'B',part:'',number:'',
    type:type||x.categories[0],models:[...x.models],owner:'',resp:'待判定',extra:{},pictures:[],
    cause:'',plan:'',due:'',actual:'',note:'',verifier:'',noteImages:[],causeImages:[],images:[],proofImages:[],state:'待分析',...copy(draft||{}),phase:x.phases[x.stage],serial:x.issues.length+1}
  newBaseline=JSON.stringify(inlineDraft.value)
}
function save(draft=false){
  const entry=form.value
  if(!draft&&!entry.title.trim())return report(newError,'请填写问题点说明','.qe-writing .edit-title')
  if(!draft&&!entry.models.length)return report(newError,'请选择适用型号','.qe-meta [aria-label="适用型号"]')
  const ok=commit(d=>{
    d.drafts=d.drafts.filter(a=>a.draftId!==entry.draftId)
    if(draft)d.drafts.push(copy(entry))
    else registerInline(d.projects.find(x=>x.code===p.value.code),entry,user.value)
  },msg=>newError.value=msg)
  if(!ok)return
  ElMessage.success(draft?'已保留草稿':'已登记问题')
  clear()
  if(!draft&&continuous.value)create(entry.type)
  else if(!draft)selected.value=entry.serial
}
const similar=computed(()=>{
  const t=form.value?.title.trim().toLowerCase()
  if(!t||t.length<2)return []
  const parts=[...new Set(Array.from({length:t.length-1},(_,i)=>t.slice(i,i+2)))]
  return (auth?issueProjects.value:db.projects).flatMap(x=>x.issues.filter(i=>!i.voided).map(i=>({i,code:x.code,n:parts.filter(a=>i.title.toLowerCase().includes(a)).length})))
    .filter(x=>x.n>=Math.max(1,parts.length*.35)).sort((a,b)=>Number(b.code===p.value.code)-Number(a.code===p.value.code)||b.n-a.n).slice(0,4)
})
function instead(i){
  if(commit(d=>{d.drafts=d.drafts.filter(a=>a.draftId!==form.value.draftId);d.drafts.push(copy(form.value))})){
    clear();selected.value=groups.value.find(g=>g[0].id===i.id)?.at(-1).serial
  }
}
async function deleteDraft(id){
  const original=p.value
  const title=drafts.value.find(a=>a.draftId===id)?.title||'未命名问题'
  if(!await confirmRemoval('删除「'+title+'」后无法恢复，已登记的问题不受影响。','删除草稿？','删除草稿'))return
  if(!confirmAccess('register',original))return
  if(commit(d=>{d.drafts=d.drafts.filter(a=>a.draftId!==id)}))ElMessage.success('草稿已删除')
}
defineExpose({navigate,reset})
</script>
<template>
<div class="qdesk" ref="deskRoot">
  <div class="qhead qflex">
    <div v-if="view!=='工作台'||previousPage" class="qe-back">
      <ElButton v-if="view!=='工作台'&&previousPage!=='工作台'" size="small" @click="returnHome">‹ 返回工作台</ElButton>
      <ElButton v-if="previousPage&&!drill" size="small" @click="goBack">‹ 返回{{previousPage}}</ElButton>
    </div>
    <div><small>GS QMS　/　新产品质量</small><h1>{{view==='工作台'?'QE 工作台':view==='问题台账'?'问题点跟进主表':view}}</h1></div>
    <ElTag v-if="trialLabel" type="warning" effect="dark">{{trialLabel}} · QE-R9</ElTag>
    <template v-if="view==='问题台账'&&p">
      <ElSelect :disabled="!!inlineDraft" aria-label="当前项目" :model-value="p.code" filterable style="width:200px" :title="projectLabel(p)" @change="navigate('问题台账',$event)"><ElOption v-for="x in visible" :key="x.code" :value="x.code" :label="projectLabel(x)"/></ElSelect>
      <ElTag>{{p.phases[p.stage]}}</ElTag>
      <small>{{p.group}}　主负责 {{p.lead}}<span v-if="p.targets?.[p.stage]" class="qtarget">本阶段目标 {{p.targets[p.stage]}}</span></small>
      <ElButton v-if="access.lead||access.manager" :disabled="!!inlineDraft" @click="manage(p)">项目设置</ElButton>
      <ElButton v-if="(access.lead||access.manager)&&p.stage+1<p.phases.length" :disabled="!!inlineDraft" type="primary" plain @click="advance">进入 {{p.phases[p.stage+1]}} →</ElButton>
    </template>
    <span v-else class="qsub">{{visible.length}} 个项目　·　{{today()}}</span>
    <div class="qright qflex">
      <Identity v-if="auth"/>
      <small v-else>模拟身份</small>
      <ElSelect v-if="!auth" :disabled="!!inlineDraft" :model-value="user" @change="changeUser" aria-label="切换演示身份" style="width:153px" filterable>
        <ElOption v-for="name in people" :key="name" :value="name" :label="testers.includes(name)?'QE · '+name:engineers.includes(name)?'工程 · '+name:name"/>
      </ElSelect>
    </div>
  </div>
  <main>
  <template v-if="['工作台','我的项目'].includes(view)">
    <div v-if="view==='工作台'" class="qstats">
      <button v-for="[name,n,ic,color] in stats.filter(([n])=>permit(n==='我的项目'?'projects':queues.includes(n)?'verify':'issues'))" :key="name" :style="{'--accent':color}" @click="openStat(name)">
        <ElIcon><component :is="ic"/></ElIcon><span>{{name}}<b>{{n}}</b></span><ElIcon><ArrowRight/></ElIcon>
      </button>
    </div>
    <div v-if="permit('projects')" class="qlabel qflex"><h2>我的项目</h2><small>{{cards.filter(x=>x.lead===user).length}} 个主负责　·　{{cards.filter(x=>x.assist.includes(user)).length}} 个协助</small>
      <div class="qright qflex">
        <ElButton v-if="view==='工作台'&&(!auth||auth.binding.keys.has('projects'))" link type="primary" @click="navigate('我的项目')">全部项目 {{cards.length}} ›</ElButton>
        <ElButton v-if="!engineers.includes(user)&&permit('create')" type="primary" :icon="Plus" @click="manage()">建立项目</ElButton>
      </div>
    </div>
    <div v-if="permit('projects')" class="qcards">
      <div v-for="(lane,n) in lanes(mine)" :key="lane.name" class="qe-lane" :style="{'--accent':colors[n%4]}">
        <div class="lane-label"><b>{{lane.name}}</b><span>{{lane.items.length}} 个项目</span></div>
        <div class="qe-lane-body" :class="{compact:view==='工作台'}">
        <small v-if="!lane.items.length" class="lane-empty">暂无项目</small>
      <section v-for="s in lane.items" :key="s.key" :style="{'--accent':colors[n%4]}">
        <div class="qflex"><h2 :title="projectLabel(s.project)"><i></i>{{projectLabel(s.project)}}</h2><ElTag size="small">{{s.project.phases[s.stage]}}</ElTag><small class="qright">{{roleOf(s.project,user)||'授权查阅'}}</small></div>
        <div class="qflex"><small>{{s.project.group}}　{{s.project.engineer}}<span v-if="s.project.targets?.[s.stage]" class="qtarget">本阶段目标 {{s.project.targets[s.stage]}}</span></small><span class="qright">待验证　<b>{{s.verify.length}}</b></span></div>
        <div class="qflex"><span>已结案　{{s.closed.length}} / {{s.list.length}}</span><strong class="qright">{{ratio(s.closed.length,s.list.length)}}</strong></div>
        <div class="qtrack"><div :style="{width:s.list.length?ratio(s.closed.length,s.list.length):'0'}"></div></div>
        <div class="qflex qfoot">未结案 {{s.pending.length}}　<span :class="{bad:s.urgent.length}">A 级未结 {{s.urgent.length}}</span>
        <ElButton v-if="permit('issues',s.project)" class="qright" type="primary" size="small" @click="navigate('问题台账',s.project.code)">进入台账 ›</ElButton></div>
      </section>
        </div>
      </div>
    </div>
  </template>
  <VerificationQueue ref="queueRef" v-if="view==='验证清单'" :projects="visible" :items="checks" :user="user" :day="day"
    v-model:tab="scope" v-model:query="query" v-model:filters="lookup" v-model:extra="extraFilters" @inspect="inspect"/>
  <div v-if="view==='工作台'" class="qwork">
    <section v-if="!auth||auth.binding.keys.has('issues')">
      <div v-if="view==='工作台'" class="qflex qstrip"><h2>{{focusTasks||'优先跟进'}}</h2><small>按等级、预计完成日期排序</small>
        <ElButton class="qright" type="primary" link @click="openStat(focusTasks||'未结案')">{{focusTasks?'收起列表':'全部未结问题（'+totals.pending.length+'） ›'}}</ElButton>
      </div>
      <ElTable :data="tasks" :max-height="340" scrollbar-always-on row-key="id" empty-text="暂无匹配问题">
        <ElTableColumn label="问题编号" width="113"><template #default="{row}"><ElButton size="small" link @click="inspect(row)">{{row.id}}</ElButton><small v-if="projectOf(row).name" class="qprojectname" :title="projectLabel(projectOf(row))">{{projectName(projectOf(row))}}</small></template></ElTableColumn>
        <ElTableColumn label="问题描述" min-width="200"><template #default="{row}"><div class="qflex"><img v-if="photo(row)" :src="photo(row)" class="qthumb" alt=""><b>{{row.title}}</b></div></template></ElTableColumn>
        <ElTableColumn label="验证阶段" width="94"><template #default="{row}">{{projectOf(row).phases[row.check??projectOf(row).stage]}}<small v-if="row.check>projectOf(row).stage">后续阶段</small><small v-else-if="row.closed">结案复查</small></template></ElTableColumn>
        <ElTableColumn label="等级" width="63"><template #default="{row}"><ElTag size="small" :type="row.grade==='A'?'danger':row.grade==='B'?'warning':'info'">{{row.grade}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="当前状态" width="97"><template #default="{row}"><ElTag :type="tones[row.event.status]">{{row.event.status}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="负责人" prop="owner" width="83"/>
        <ElTableColumn label="预计完成" width="86"><template #default="{row}">{{due(row).slice(-5)}}</template></ElTableColumn>
        <ElTableColumn label="操作" width="112" fixed="right"><template #default="{row}">
          <ElButton class="qe-row-action" size="small" :type="allowed(projectOf(row),user).qe?'primary':'default'" @click="inspect(row)">{{!allowed(projectOf(row),user).qe||!permit('follow',projectOf(row))&&!permit('close',projectOf(row))?'查看详情':row.event.status==='待结案'&&permit('close',projectOf(row))?'核对结案':'处理问题'}}</ElButton>
        </template></ElTableColumn>
      </ElTable>
    </section>
    <section v-if="view==='工作台'&&(!auth||auth.binding.keys.has('verify'))">
      <div class="qflex qstrip"><h2>验证安排</h2><ElButton link type="primary" class="qright" @click="navigate('验证清单')">验证清单 ›</ElButton></div>
      <button class="qcheck" v-for="i in [...ready,...closing,...checks.filter(x=>![queues[0],queues[3]].includes(vGroup(x)))].slice(0,4)" :key="i.id" @click="inspect(i)">
        <b>{{vGroup(i)}}</b><span>{{i.id}}　{{i.title}}<small>{{task(i)}}</small></span><ElIcon><ArrowRight/></ElIcon>
      </button>
      <p v-if="!checks.length">暂无验证安排</p>
    </section>
  </div>

  <template v-if="view==='问题台账'&&p">
  <section class="qe-summary qflex" :inert="!!inlineDraft">
    <h2>项目汇总</h2>
    <button class="qtab" :class="{active:!drill&&status==='全部问题'}" @click="drill=false;status='全部问题'">独立问题 <b>{{counts['全部问题']}}</b></button>
    <button class="qtab" :class="{active:drill}" @click="drillIn">再次发生 <b>{{repeats}} 次</b></button>
    <button v-for="t in tabs.slice(1)" :key="t" class="qtab" :class="{active:!drill&&status===t}" @click="drill=false;status=t">{{t}} <b>{{counts[t]}}</b></button>
    <small class="qright">{{inlineDraft?'保存或取消当前行后可筛选':'点击统计项查看明细'}}</small>
  </section>
  <RepeatDetails v-if="drill" :groups="groups" :project="p" :user="user" :columns="activeColumns" :tones="tones" @back="drillOut" @inspect="inspect"/>
  <section v-show="!drill" class="qledger">
    <div class="qflex qstrip qfilters" :inert="!!inlineDraft">
      <ElTooltip content="可用空格组合关键词，如 线轮 干涉。输入 1 或 1.1 精确查编号。" placement="top">
        <ElInput :prefix-icon="Search" v-model="query" placeholder="模糊查找，例如 线轮 干涉" clearable/>
      </ElTooltip>
      <ElButton link type="primary" @click="extraFilters=!extraFilters">{{extraFilters?'收起筛选':'更多筛选'}}</ElButton>
      <ElButton v-if="query||status!=='全部问题'||chips.length||Object.values(lookup).some(Boolean)" link type="primary" @click="clear">清空筛选</ElButton>
      <small v-else>点击列名，勾选已有值或输入关键词</small>
      <div class="qright qflex qfiletools">
        <LedgerFiles ref="fileRef" :project="p" :rows="ordered" :columns="activeColumns" :user="user" :editable="permit('register',p)&&allowed(p,user).qe" :can-export="permit('exportLedger',p)" @imported="clear"/>
        <ElButton v-if="!auth||access.qe||access.manager" :icon="Setting" @click="configure">栏位设置</ElButton>
      </div>
    </div>
    <div v-if="extraFilters" class="qflex qstrip qfilters" :inert="!!inlineDraft">
      <ElSelect v-for="[key,name,options] in filterFields" :key="key" v-model="lookup[key]" :placeholder="name+' · 全部'" clearable filterable>
        <ElOption v-for="o in options" :key="o" :value="o"/>
      </ElSelect>
    </div>
    <div v-if="chips.length||Object.values(lookup).some(Boolean)" class="qstrip qflex qe-chips" :inert="!!inlineDraft">
      <ElTag v-for="[k,label,value] in chips" :key="k" :title="value" closable @close="delete colFilters[k]">{{label}} · {{value}}</ElTag>
      <template v-for="[k,label] in filterFields" :key="k"><ElTag v-if="lookup[k]" closable @close="delete lookup[k]">{{label}} · {{lookup[k]}}</ElTag></template>
    </div>
    <LedgerGrid :notes="notes" ref="gridRef" :project="p" :user="user" :rows="ordered" :base="baseRows" :owner-filter="lookup.owner" :columns="activeColumns"
      :tones="tones" :resize="resize" v-model:filters="colFilters" v-model:draft="inlineDraft" :selected="focusRow?.serial"
      @pick="selected=$event" @saved="saved" @sort="sortDirection=$event" @inspect="inspect" @void="voidRow"/>

    <div v-if="form" class="qe-new">
      <div class="qflex">
        <b>{{form.serial}} · 新增问题</b>
        <small v-if="newError" role="alert" class="bad">{{newError}}</small>
        <small v-else-if="pendingImages">正在处理图片，请稍候</small>
        <small v-else>{{form.phase}}　{{user}}　保存后自动编号 · 框内 ＋、拖入或 Ctrl + V 配图</small>
        <ElSwitch v-model="continuous" active-text="连续新增"/>
        <ElButton class="qright" @click="cancelNew">取消</ElButton>
        <ElButton :disabled="!!pendingImages" @click="save(true)">保存草稿</ElButton>
        <ElButton type="primary" :disabled="!!pendingImages" @click="save()">{{continuous?'保存并继续':'保存问题'}}</ElButton>
      </div>
      <div class="qflex qe-meta">
        <ElSelect aria-label="问题类别" v-model="form.type"><ElOption v-for="v in p.categories" :key="v" :value="v"/></ElSelect>
        <ElSelect aria-label="适用型号" v-model="form.models" multiple placeholder="适用型号" collapse-tags collapse-tags-tooltip><ElOption v-for="v in p.models" :key="v" :value="v"/></ElSelect>
        <ElInput v-model="form.part" aria-label="零件名称" placeholder="零件名称"/>
        <ElInput v-model="form.number" aria-label="料号" placeholder="料号"/>
      </div>
      <div v-for="r in similar" :key="r.i.id" class="qflex qe-similar">
        <small>相似问题 · {{r.i.id}}　{{current(r.i).status}}</small><b>{{r.i.title}}</b><span>{{task(r.i)}}</span>
        <ElButton v-if="p.code===r.code" link type="primary" @click="instead(r.i)">暂存草稿，转入原问题</ElButton>
      </div>
    </div>
    <div v-if="!inlineDraft" class="qstrip qflex">
      <template v-if="permit('register',p)&&allowed(p,user).qe"><ElButton type="primary" :icon="Plus" @click="create()">新增一行</ElButton><ElSwitch v-model="continuous" active-text="连续新增"/></template>
      <small>{{filteredCount}} 个问题 · {{ordered.length}} 条发生记录</small>
      <small v-if="auth&&!access.qe" class="qright">授权查阅 · 问题记录仅查看</small>
      <small v-else class="qright">{{roleOf(p,user)}}　·　点击描述编辑，右侧 ＋ 记录再次发生，左右滚动查看更多字段</small>
    </div>
    <div class="qstrip qflex" v-for="d in inlineDraft||!permit('register',p)?[]:drafts" :key="d.draftId"><ElTag type="info">草稿</ElTag>{{d.title||'未命名问题'}}<ElButton link type="primary" @click="create('',d)">继续填写</ElButton><ElButton plain size="small" type="danger" @click="deleteDraft(d.draftId)">删除草稿</ElButton></div>
  </section>
  <div class="qflex qstrip qe-notes" v-if="notes.size&&!inlineDraft&&!drill">
    <small>以下进展尚未记录，点击编号可继续填写</small>
    <ElButton v-for="[id,note] in notes" :key="id" size="small" type="warning" plain @click="resumeNote(note.serial)">问题 {{note.serial}}</ElButton>
  </div>
  <LedgerTrail :notes="notes" ref="trailRef" v-if="!drill&&focusGroup&&!form" :key="focusGroup[0].id" :user="user" :group="focusGroup" :project="p" :selected="focusRow.serial" :tones="tones" :disabled="!!inlineDraft" @inspect="inspect"/>
  </template>
  <div class="qnote">本机模拟数据　·　仅保存在当前浏览器，请勿录入真实资料。{{view==='问题台账'?'演示暂限主负责 QE 作废，作废阶段起排除统计。':'各状态可与 A 级未结重叠。'}}</div>
  </main>

  <ElDialog :model-value="!!config" class="qe-movable" :before-close="cancelColumns" title="自定义栏位" width="440px" @close="config=null" destroy-on-close>
    <template v-if="config">
      <p>拖动调整顺序。移除自定义栏位后保留原值，可恢复。</p>
      <div class="qcolumnlist">
      <div v-for="(c,n) in config" v-show="!c[4]" :key="c[0]" class="qflex qcol" draggable="true" @dragstart="drag=n" @dragover.prevent @drop="drop(n)" @dragend="drag=null">
        <ElIcon><Sort/></ElIcon>{{c[0]==='state'?'结案状态（主表固定）':c[1]}}<ElCheckbox :model-value="!c[3]" class="qright" @change="c[3]=!$event">{{c[0]==='state'?'下载及打印':'显示'}}</ElCheckbox>
        <ElButton v-if="c[0].startsWith('extra')" link type="danger" @click="c[4]=true">移除</ElButton>
      </div>
      <div v-for="c in config.filter(x=>x[4])" :key="c[0]" class="qflex qcol"><small>已移除　{{c[1]}}</small><ElButton class="qright" link type="primary" @click="c[4]=false;c[3]=false">恢复</ElButton></div>
      </div>
      <div class="qflex"><ElInput class="qe-column-name" @input="colError=''" v-model="label" placeholder="自定义文本栏位" @keyup.enter="addColumn"/><ElButton :icon="Plus" @click="addColumn">添加</ElButton></div>
    </template>
    <template #footer><div class="qe-footer">
      <span class="qe-message qe-alert" role="alert">{{colError}}</span>
      <ElButton @click="cancelColumns">取消</ElButton><ElButton type="primary" @click="saveCols">应用栏位</ElButton>
    </div></template>
  </ElDialog>

  <ElDialog v-model="showProject" :before-close="cancelProject" :title="newProject?'建立项目':'项目设置'" width="740px" top="4vh" class="qe-project qe-movable" destroy-on-close>
    <ElForm label-position="top" class="qgrid" @input="projectError=''" @change="projectError=''">
      <ElFormItem data-field="name" label="项目名称"><ElInput v-model="project.name" placeholder="例如 RX 水滴轮" clearable/></ElFormItem>
      <ElFormItem data-field="spec" label="规格"><ElAutocomplete v-model="project.spec" :fetch-suggestions="suggestSpec" :debounce="0" clearable placeholder="选择或输入规格" :suffix-icon="ArrowDown"/></ElFormItem>
      <ElFormItem data-field="group" label="项目组"><ElAutocomplete v-model="project.group" :fetch-suggestions="suggestGroup" :debounce="0" clearable placeholder="选择或输入项目组" :suffix-icon="ArrowDown"/></ElFormItem>
      <ElFormItem data-field="engineer" label="项目工程师"><ElInput v-model="project.engineer" placeholder="输入工程师姓名" clearable/></ElFormItem>
      <ElFormItem data-field="lead" label="主负责 QE"><ElSelect v-model="project.lead" :disabled="!newProject||user!=='品质主管'"><ElOption v-for="e in testers" :key="e" :value="e"/></ElSelect></ElFormItem>
      <ElFormItem data-field="assist" label="协助 QE"><ElSelect v-model="project.assist" multiple :disabled="!newProject"><ElOption v-for="e in testers" :key="e" :value="e" :disabled="e===project.lead"/></ElSelect></ElFormItem>
      <ElFormItem data-field="modelText" class="qwide" label="适用型号（多个用逗号分隔）"><ElInput v-model="project.modelText" :disabled="!newProject" placeholder="例如 RX-100，RX-200"/></ElFormItem>
      <div class="qwide qplan">
        <div class="qflex"><b>项目阶段与时间目标</b><small>已开始阶段保留名称和顺序</small>
          <ElButton v-if="extraTrial" class="qright" type="primary" link :icon="Plus" @click="addTrial">增加试产 {{extraTrial.name}}</ElButton>
          <ElButton :class="{'qright':!extraTrial}" type="primary" link :icon="Plus" @click="addPhase">增加阶段</ElButton>
        </div>
        <div class="qphase qphase-label"><span>顺序</span><span>阶段名称</span><span>目标完成日期</span><span>实际结束日期</span><span>操作</span></div>
        <div v-for="(step,n) in project.schedule" :key="step.origin" :data-field="'phase-'+n" class="qphase" :class="{current:!newProject&&n===project.stage}">
          <span>{{n+1}}</span>
          <ElInput v-model="step.name" :disabled="n<firstEditable" :aria-label="'阶段名称 '+(n+1)" size="small" placeholder="输入阶段名称"/>
          <ElDatePicker v-model="step.target" type="date" size="small" value-format="YYYY-MM-DD" format="YYYY-MM-DD" :aria-label="(step.name||n+1)+' 目标完成日期'" placeholder="选择目标日期"/>
          <span>{{project.dates[n]||'—'}}</span>
          <div v-if="n>=firstEditable" class="qphase-tools">
            <ElButton size="small" :disabled="n===firstEditable" aria-label="上移阶段" @click="movePhase(n,-1)">上移</ElButton>
            <ElButton size="small" :disabled="n===project.schedule.length-1" aria-label="下移阶段" @click="movePhase(n,1)">下移</ElButton>
            <ElButton size="small" plain type="danger" :disabled="project.schedule.length===1" aria-label="移除阶段" @click="removePhase(n)">移除</ElButton>
          </div>
          <ElTag v-else size="small" :type="n===project.stage?'primary':'info'">{{n===project.stage?'当前阶段':'已结束'}}</ElTag>
        </div>
      </div>
      <ElFormItem data-field="catText" class="qwide" label="问题类别（逗号分隔）"><ElInput v-model="project.catText"/></ElFormItem>
    </ElForm>
    <template #footer><div class="qe-footer">
      <span class="qe-message qe-alert" role="alert">{{projectError}}</span>
      <ElButton @click="cancelProject">取消</ElButton><ElButton type="primary" @click="saveProject">{{newProject?'建立并进入台账':'保存设置'}}</ElButton>
    </div></template>
  </ElDialog>
  <IssueSheet :source="drill?'再次发生明细':view" ref="sheetRef" v-if="item" :intent="intent" :key="issueId" :issue="item" :project="p" :user="user" @close="issueId=''" @home="returnHome"/>
</div>
</template>
<style scoped>
.qe-summary{padding:0 16px;gap:0;margin-bottom:12px;flex-wrap:wrap}
.qe-summary h2{margin-right:18px}
.qe-summary .qtab,.qe-summary>span{font-size:14px;padding:0 14px;line-height:46px;white-space:nowrap}
.qe-summary b{font-size:17px;padding:0;margin-left:6px;background:none;font-weight:650}
.qe-summary button:nth-child(4) b{color:#b85d00}
.qe-summary button:nth-child(6) b{color:#00867c}
.qe-summary .qtab:hover{color:#126ecf}
.qe-summary{flex-wrap:nowrap;overflow:auto}
.qe-summary h2{flex:none}
.qe-summary>span{color:#4b6580}
.qe-summary>span b{color:#193759}
.qe-summary .qright{font-size:12px}
.qdesk .qledger .qfilters:first-child{padding-block:5px;border-top:0;gap:12px}
.qledger .qe-chips{min-height:36px;padding-top:0;gap:6px}
.qe-chips :deep(.el-tag__content){max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qe-new{padding:10px 14px;background:#f3f8fe;border-top:1px solid #cce1fa}
.qdesk .qledger :deep(.el-table .cell){padding-inline:6px}
.qdesk .qledger :deep(.el-table th .cell){white-space:nowrap}
.qdesk .qledger :deep(.el-table td .cell){font-size:13px}
.qe-meta,.qe-similar{margin:10px 0}
.qe-meta>*{flex:1;min-width:130px}
.qe-similar{flex-wrap:wrap}
@container qe (max-width:1230px){
  .qe-summary .qtab,.qe-summary>span{padding:0 7px}
  .qe-summary .qright,.qfilters>small{display:none}
}
.qdesk .qcards{display:flex;align-items:stretch;overflow-x:auto;padding-bottom:5px}
.qe-lane{flex:1 0 250px;min-width:0;border:1px solid #dce6f2;border-radius:9px;background:#eaf1f9;overflow:hidden}
.lane-label{display:flex;align-items:center;gap:8px;padding:8px 12px;color:#234363}
.lane-label:before{content:'';width:8px;height:8px;border-radius:50%;background:var(--accent)}
.lane-label span{margin-left:auto;color:#587292;font-size:12px}
.qe-lane-body{max-height:calc(100vh - 175px);overflow:auto;padding:0 6px;scrollbar-width:thin}
.qe-lane-body.compact{max-height:183px}
.lane-empty{display:block;text-align:center;padding:35px 0}
.qe-lane-body section{margin-bottom:7px}
.qe-lane-body h2{font-size:14px}
.qe-summary button{font-size:13px}
.qdesk .qstats{grid-template-columns:repeat(6,minmax(0,1fr))}
@container qe (max-width:1120px){.qdesk .qstats{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container qe (max-width:640px){.qdesk .qstats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.qdesk .qcheck b{width:85px;font-size:12px}
.qe-summary .qtab{white-space:nowrap}
@container qe (max-width:1350px){.qe-summary .qright{display:none}}
.qdesk .qledger .qe-voided .qtitle{color:#77889a}
</style>
