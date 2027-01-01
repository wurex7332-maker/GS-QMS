<script setup>
import {useLabels} from './useLabels'
import LabelNotice from './LabelNotice.vue'
import {actionLabels} from './actionLabels.js'
import {condition as roleCondition} from './roleScope.js'
import {computed,nextTick,reactive,onMounted,onUnmounted,ref,shallowRef} from 'vue'
import {ElAlert,ElButton,ElTag,ElDrawer,ElTable,ElTableColumn,ElEmpty} from 'element-plus'
import 'element-plus/theme-chalk/el-drawer.css'
import 'element-plus/theme-chalk/el-overlay.css'
import 'element-plus/theme-chalk/el-empty.css'
import 'element-plus/theme-chalk/el-icon.css'
import {newFilters,paperRows,attachDrafts} from './paperRows'
import InitialHistory from './InitialHistory.vue'
import {readQueue} from './flow01Client'
import PurchaseWorkspace from './PurchaseWorkspace.vue'
import PurchaseList from './PurchaseList.vue'
import Flow02Workspace from './Flow02Workspace.vue'
import Flow01Tasks from './Flow01Tasks.vue'
import PaperList from './PaperList.vue'
import {homeFor,incomingRows} from './home.js'
import PaperDialog from './PaperDialog.vue'
import IncomingHome from './IncomingHome.vue'
import InspectionManager from './InspectionManager.vue'
const signatures=ref(),purchases=ref()
const templatesOpen=ref(false)
const paperView=shallowRef(),paperPage=ref(false),paperDialog=ref()
const filters=reactive({home:newFilters(),ledger:newFilters()})
const position={home:0,ledger:0,projects:0}
let firstQueue=true
const historySource=ref('home'),initialHistory=reactive({}),historyPage=ref()
const onHistory=computed(()=>view.value==='reports'&&iqc.value)
const onLedger=computed(()=>view.value==='ledger'&&iqc.value)
const assigned=computed(()=>data.value?.tasks.filter(t=>['ledger','reports'].includes(t.area))??[])
const other=computed(()=>incomingRows(assigned.value,lists.value.ledger??[]))
const personal=computed(()=>paperRows(data.value?.paper).filter(r=>r.mine).length)
function openPaper(mode,item){
  if(labeling.locked)return
  position[view.value]=window.scrollY
  paperView.value={mode,item,home:data.value.paper,source:view.value}
}
function closePaper(target){
  const source=view.value
  paperView.value=null
  load(target||source)
  paperPage.value=false
}
function openArea(area){
  if(area==='reports'&&view.value!=='reports')historySource.value=view.value==='ledger'?'ledger':'home'
  if(view.value==='home'&&area==='ledger')Object.assign(filters.ledger,JSON.parse(JSON.stringify(filters.home)),{top:0,left:0})
  load(area)
}
import ProjectHome from './ProjectHome.vue'
import ProjectEditor from './ProjectEditor.vue'
import IssueLedger from './IssueLedger.vue'
import PersonalImprovements from './PersonalImprovements.vue'
import MeasureReceipts from './MeasureReceipts.vue'
import DecisionQueue from './DecisionQueue.vue'
const decisionPage=ref(),verifyState=reactive({tab:'当前待验证'})
const ledgerPage=ref(),personalPage=ref()
function openQueue(tab,issue){
  Object.assign(verifyState,{tab,open:issue,selected:issue,top:0,q:'',id:'',grade:'',owner:'',lead:'',verifier:'',phase:''})
  return load('verify')
}
const issueState=reactive({project:'',source:'home',books:{},locate:null})
async function openIssues(id,issue,grade){
  if(view.value==='projects'||view.value==='home')issueState.source=view.value
  await load('issues',false,0,undefined,{id,issue,grade})
}
async function recheckLedger(){
  await nextTick()
  if(view.value==='issues')await ledgerPage.value?.check()
}
const editor=ref(),projectScroll={home:{},projects:{}}
const projectNotice=ref(''),drafts=new Map()
const checkingScope=ref(false)
let projectCheck=null,projectTimer,scopeGeneration=0
function clearScopeCheck(){
  scopeGeneration++
  projectCheck=null
  checkingScope.value=false
}
function changeNotice(previous,next){
  if(!previous)return ''
  const current=new Map((next?.rows??[]).map(r=>[r.project.id,r]))
  if(previous.rows.some(r=>!current.has(r.project.id)))
    return '项目权限已更新，部分项目已移出你的负责范围。'
  if(previous.rows.some(r=>r.supervised&&!current.get(r.project.id).supervised))
    return '主管查阅范围已更新，部分项目已移出主管统计。'
  if(previous.rows.some(r=>r.edit&&!current.get(r.project.id).edit))
    return '项目权限已更新，部分项目已改为只读。'
  if(previous.rows.some(r=>r.transfer&&!current.get(r.project.id).transfer)||
     previous.assign&&!next?.assign||previous.self&&!next?.self)
    return '项目权限已更新，请按当前权限操作。'
  return ''
}
function refreshScope(fresh=false){
  // Personal task authorization is refreshed by the PE page, independently of project grants.
  if(personalPage.value)return
  if(!data.value?.qe||loading.value||paperView.value||templatesOpen.value||show.value||showDetail.value)return
  // A focus change must not reuse a response captured before a reassignment.
  if(projectCheck&&!fresh)return projectCheck
  const state=data.value,request=serial,generation=++scopeGeneration
  if(fresh)checkingScope.value=true
  projectCheck=(async()=>{
    try{
      const result=await props.call('qeProjects')
      const items=state.issues?(await props.call('issueProjects')).items:undefined
      if(generation!==scopeGeneration||request!==serial||state!==data.value)return
      const notice=changeNotice(state.qe,result)
      editor.value?.reconcile(result)
      if(notice)projectNotice.value=notice
      const queue=state.queue?await props.call('verifyQueue'):undefined
      if(generation!==scopeGeneration||request!==serial||state!==data.value)return
      data.value={...state,qe:result,issues:items,queue}
      if(view.value==='issues')await recheckLedger()
      if(deferredRefresh.value&&!editor.value?.opened)resumeProjects()
      return result
    }catch(e){
      if(generation!==scopeGeneration||request!==serial||state!==data.value)return
      editor.value?.reconcile(null)
      deferredRefresh.value=false
      if(e.status===403){
        projectNotice.value='项目权限已更新，原项目不可继续办理。'
        // A revoked session may no longer display an old project even when
        // navigation would normally wait for an unsaved-change prompt.
        invalidate('项目或问题授权已变化，请核对新的访问范围。')
        await load()
      }else if(ledgerPage.value){
        ledgerPage.value.suspend()
      }else invalidate('暂时无法核验项目权限，请刷新工作台。')
    }finally{
      if(generation===scopeGeneration)clearScopeCheck()
    }
  })()
  return projectCheck
}
async function openProject(record,mode){
  if(mode==='issues')return openIssues(record.project.id)
  if(ledgerPage.value?.editing)return
  const current=await refreshScope()
  if(!current)return
  if(!record){
    if(current.assign||current.self)editor.value?.open(null,mode)
    return
  }
  const row=current.rows.find(r=>r.project.id===record.project.id)
  if(!row)return
  if(mode==='advance'&&(!row.edit||row.project.version!==record.project.version)){
    projectNotice.value='项目资料或权限已更新，请重新核对阶段。'
    return
  }
  editor.value?.open(row,mode)
}
const deferredRefresh=ref(false)
function reloadProjects(id,action){
  deferredRefresh.value=false;selected.value=id;projectNotice.value=''
  // A receipt may belong to a different project. Never retarget a live ledger.
  if(view.value==='issues')return refreshScope(true)
  projectScroll[view.value].created=action==='qeCreate'?id:null
  load(view.value,false,0,id)
}
function resumeProjects(){
  if(deferredRefresh.value){deferredRefresh.value=false;load()}
}
function expireView(result){
  if(purchases.value?.opened){invalidate('授权期限已到，请重新核对。');return}
  if(decisionPage.value?.editing){clearIssueSnapshot();decisionPage.value.check();return}
  if(personalPage.value?.editing){personalPage.value.check();return}
  // Detach the expired query, not the open editor. Writes still use the original
  // revision, and the server always checks the current grant in the transaction.
  if(view.value==='issues'&&ledgerPage.value){
    clearIssueSnapshot()
    void refreshScope(true)
    return
  }
  if(editor.value?.opened){
    deferredRefresh.value=true
    rows.value=[];snapshot.value=undefined
    return
  }
  if(result)invalidate('查询已到期，请整体刷新')
  else load()
}
import {pageMenus} from '../src/quality/iqcMenus.js'
import {House,Checked,Folder,Grid,Document} from '@element-plus/icons-vue'
import {Setting,User,Key,Clock,SwitchButton} from '@element-plus/icons-vue'
import Layout from '../src/AppFrameLayout.vue'
import logo from '../public/gs.svg?inline'
import {areas,operations,profiles} from '../../backend/src/permission'
const props=defineProps(['actor','call','busy','error','locked','canLeave','adminMode','pendingAccount'])
const labeling=useLabels(props,()=>load())
const emit=defineEmits(['logout','adminTab'])
const adminPages=[{id:'accounts',title:'组织人员',icon:User},{id:'roles',title:'角色管理',icon:Key},{id:'history',title:'授权记录',icon:Clock}]
async function navigate(id){
  if(labeling.busy||signatures.value?.opened||purchases.value?.opened)return
  if(paperView.value){
    if(!paperPage.value||!await paperDialog.value?.canLeave())return
    paperView.value=null
    paperPage.value=false
    data.value=undefined
  }
  if(!props.actor.duty||!adminPages.some(p=>p.id===id))return openArea(id)
  // An enabled admin entry can supersede the initial home request.
  // load() discards late responses using its request serial.
  if(props.busy||props.locked||(view.value==='admin'&&loading.value))return
  if(props.pendingAccount)id='accounts'
  if(view.value==='admin')return emit('adminTab',id)
  // Select the destination while the previous tab is still unmounted.
  emit('adminTab',id,true)
  await load('admin')
}
async function exit(){
  if(labeling.locked||signatures.value?.locked||purchases.value?.locked)return
  if(decisionPage.value&&!await decisionPage.value.canLeave())return
  if(personalPage.value&&!await personalPage.value.canLeave())return
  if(ledgerPage.value&&!await ledgerPage.value.canLeave())return
  if(await props.canLeave())emit('logout')
}
const data=shallowRef(),rows=shallowRef([]),view=ref('home'),show=ref(false),loading=ref(false),problem=ref('')
const labels={progress:'检验进度',result:'结论',decision:'处置结果',defect:'不良描述',picture:'图片',measure:'实测数据',opinion:'签核意见',performance:'绩效'}
const columns=computed(()=>Object.keys(labels).filter(k=>rows.value.some(r=>k in r.fields)))
const groups=[
  ['iqc','IQC','来料检验',Checked,['ledger','reports','purchase']],
  ['qe','QE','项目品质',Folder,['projects','issues','verify','improvement']],
  ['board','看板','品质看板',Grid,['iqcBoard','qeBoard']]
]
const menu=computed(()=>{
  const result=[{id:'home',direct:'home',label:'工作台',icon:House,sections:[{pages:[{id:'home'}]}]}]
  if(props.actor.duty)result.push({id:'manage',label:'管理',title:'用户与权限',icon:Setting,sections:[{pages:adminPages}]})
  for(const [id,label,title,icon,items] of groups){
    const pages=items.filter(k=>data.value?.menu.includes(k)).map(k=>{
      const page=pageMenus.find(item=>item.id===k)
      return {id:k,title:page?.title??areas[k],icon:page?.icon??Document}
    })
    if(pages.length)result.push({id,label,title,icon,sections:[{pages}]})
  }
  return result
})
const access=shallowRef(),lists=shallowRef({})
const home=computed(()=>homeFor(data.value?.rights??[]))
const iqc=computed(()=>['iqc','combined'].includes(home.value))
const qe=computed(()=>['qe','combined'].includes(home.value))
const lead=computed(()=>data.value?.rights.some(r=>r.profile==='leader'))
const heading=computed(()=>{
  if(view.value==='improvement')return '我的改善任务'
  if(view.value==='issues'&&data.value?.issues?.length)return '问题点跟进主表'
  if(onLedger.value)return '来料检验台账'
  if(onHistory.value)return '历史报告查询'
  if(view.value!=='home')return areas[view.value]
  if(home.value==='combined')return '我的工作台 · IQC / QE'
  if(iqc.value)return lead.value?'我的工作台 · IQC 组长':'我的工作台 · IQC'
  if(qe.value)return 'QE 工作台'
  if(home.value==='manager')return '我的工作台 · 品质经理'
  if(home.value==='pe')return '我的改善任务'
  return '我的工作台'
})
const directory=shallowRef()
const accounts=computed(()=>directory.value?.rows.filter(r=>r.account)??[])
const selected=ref('')
const personalHome=computed(()=>home.value==='pe'&&data.value?.menu.includes('improvement'))
const sourceAreas=computed(()=>data.value?.menu.filter(k=>
  !(personalHome.value&&k==='improvement')&&
  !(iqc.value&&['reports','ledger','iqcBoard','templates'].includes(k))&&
  !(qe.value&&['projects','issues','verify'].includes(k)))??[])
const otherTasks=computed(()=>data.value?.tasks.filter(t=>sourceAreas.value.includes(t.area))??[])
function emptyReason(area){
  const items=access.value?.items.filter(r=>r.area===area)??[]
  return items.some(r=>r.reasons.includes('暂无接入记录'))?'暂无接入记录':'当前范围内暂无可查看的记录'
}
async function readHome(d,ledgerOnly){
  const kind=homeFor(d.rights)
  const needed=[]
  if(['iqc','combined'].includes(kind))needed.push('ledger')
  if(!ledgerOnly&&['qe','combined'].includes(kind))needed.push('projects','issues','verify')
  const entries=await Promise.all(needed.filter(area=>d.menu.includes(area)).map(async area=>{
    const {rows}=await props.call('records',{area})
    return [area,rows.map(({id,fields})=>({id,area,progress:fields.progress,defect:fields.defect,result:fields.result}))]
  }))
  return Object.fromEntries(entries)
}
async function inspect(row){
  if(loading.value)return
  const n=++serial
  loading.value=true
  try{
    const result=await props.call('record',{id:row.id,op:'view'})
    if(n!==serial)return
    selected.value=row.id
    detail.value=result
    showDetail.value=true
  }catch(e){if(n===serial)invalidate(e.message)}
  finally{if(n===serial)loading.value=false}
}
function operationsText(r){
  return actionLabels(r.ops,r.area,r.profile).join('、')||(r.ops.includes('view')?'仅查看':'暂无')
}
function condition(r){
  if(r.area==='ledger'&&r.ops.includes('inspect'))return [roleCondition(r.profile),'贴标限当前经办且结果有效的批次',...r.reasons].filter(Boolean).join(' · ')
  if(r.area==='templates')return r.reasons.join(' · ')||[
    r.ops.includes('maintain')?'复制须在同一角色内覆盖源料号和目标料号':'',
    r.ops.includes('raise')?'来源有歧义时可提交':'',
    r.ops.includes('resolve')?'仅核实待处理的来源歧义':''
  ].filter(Boolean).join(' · ')||'限授权料号，只读查阅'
  return [roleCondition(r.profile),...r.reasons.filter(reason=>reason!=='暂无接入记录')].join(' · ')
}
const snapshot=shallowRef(),detail=shallowRef(),showDetail=ref(false)
let serial=0,timer
function invalidate(message){
  purchases.value?.invalidate()
  serial++;clearTimeout(timer)
  problem.value=message;view.value='home';loading.value=false
  lists.value={};access.value=directory.value=undefined
  data.value=snapshot.value=detail.value=undefined;rows.value=[];show.value=showDetail.value=false
}
function clearIssueSnapshot(){
  rows.value=[];snapshot.value=undefined
  showDetail.value=false;detail.value=undefined
}
async function drill(id){
  if(ledgerPage.value?.editing||!snapshot.value)return
  const n=++serial
  loading.value=true
  try{
    const result=await props.call('snapshotRead',{snapshotId:snapshot.value.snapshotId,mode:'detail',id})
    if(n!==serial)return
    detail.value=result.rows[0]
    showDetail.value=true
  }catch(e){
    if(n===serial){
      if(ledgerPage.value){clearIssueSnapshot();problem.value='旧查询已失效，请刷新工作台。'}
      else invalidate(e.message)
    }
  }finally{if(n===serial)loading.value=false}
}
async function load(next=view.value,open=false,keepPage=0,locate,requested){
  if(labeling.busy||signatures.value?.opened||purchases.value?.opened)return
  if(decisionPage.value&&!await decisionPage.value.canLeave())return
  if(personalPage.value&&!await personalPage.value.canLeave())return
  if(editor.value?.opened)return
  if(ledgerPage.value&&!await ledgerPage.value.canLeave())return
  if((props.locked||props.pendingAccount&&view.value==='admin') && next!=='admin')return
  if(view.value==='admin'&&next!=='admin'&&!await props.canLeave())return
  clearScopeCheck()
  const n=++serial
  loading.value=true;problem.value='';clearTimeout(timer)
  if(!paperPage.value&&data.value&&view.value in position)position[view.value]=window.scrollY
  const priorProjects=data.value?.qe
  const previous=snapshot.value
  lists.value={};access.value=directory.value=undefined
  rows.value=[];data.value=detail.value=snapshot.value=undefined;show.value=showDetail.value=false
  try{
    const d=await props.call('workbenchV2')
    if(n!==serial)return
    if(!(next==='admin'&&props.actor.duty)&&next!=='home'&&!d.menu.includes(next)) next='home'
    const roster=next==='home'&&props.actor.duty?await props.call('accounts'):undefined
    if(n!==serial)return
    const rights=(open||(next!=='admin'&&d.menu.length))?await props.call('myAccessV5'):null
    if(n!==serial)return
    if(next==='home'&&d.menu.includes('templates')){
      d.templates=await props.call('templateAccess')
      if(n!==serial)return
    }
    if(!d.templates?.read)templatesOpen.value=false
    if(next==='home'&&d.rights.some(r=>r.area==='reports'&&r.ops.includes('sign'))){
      const due=await props.call('flowTasksV2',{})
      d.signing=due.items
      d.signRuleConflict=due.ruleConflict
      if(n!==serial)return
    }
    if((next==='home'||next==='purchase')&&d.menu.includes('purchase')){
      d.purchaseRows=(await props.call('purchaseQueue',{})).items
      if(n!==serial)return
    }
    const ledger=next==='ledger'&&['iqc','combined'].includes(homeFor(d.rights))
    if((next==='home'||ledger)&&d.rights.some(r=>r.area==='ledger'&&['iqc','leader'].includes(r.profile))){
      const queue=await props.call('paperQueue')
      if(n!==serial)return
      const drafts=await props.call('draftDesk',{})
      if(n!==serial)return
      const submitted=queue.batches.length?await readQueue(props.call):[]
      d.paper=attachDrafts(queue,drafts.items,submitted)
      if(n!==serial)return
      if(firstQueue){
        firstQueue=false
        if(d.rights.some(r=>r.profile==='leader')||!d.paper.mine.length||!d.paper.sites.some(s=>s.start))
          filters.home.scope=filters.ledger.scope='team'
      }
    }
    if(paperView.value){
      if(d.paper?.revision!==paperView.value.home.revision){
        if(!paperDialog.value?.protect()){paperView.value=null;paperPage.value=false}
        problem.value='纸单授权已变化，请按最新范围重新打开。已开始的检验计时保留。'
      }else paperView.value={...paperView.value,home:d.paper}
    }
    if(['projects','home','issues'].includes(next)&&d.menu.includes('issues')){
      d.issues=(await props.call('issueProjects')).items
      if(n!==serial)return
    }
    if(requested?.id){
      if(!d.issues?.some(r=>r.id===requested.id)){
        const source=issueState.source
        await load(source)
        if(n+1===serial)problem.value='原项目已不在可查看范围，请重新选择项目。'
        return
      }
      issueState.project=requested.id
      issueState.locate=requested.issue?{issue:requested.issue}:null
    }
    if((next==='issues'||next==='projects'||next==='home'&&['qe','combined'].includes(homeFor(d.rights)))&&d.menu.includes('projects')){
      d.qe=await props.call('qeProjects')
      d.locate=locate
      if(n!==serial)return
    }
    if(next==='home'&&d.menu.includes('verify')&&d.qe)d.queue=await props.call('verifyQueue')
    const homeRows=next==='home'||ledger?await readHome(d,ledger):{}
    if(n!==serial)return
    const result=next==='home'||next==='admin'||next==='improvement'||ledger?null:
      previous && next===previous.filter.area && (open||keepPage)
        ?await props.call('snapshotRead',{snapshotId:previous.snapshotId,mode:'page',page:keepPage||previous.page})
        :await props.call('snapshotOpen',{area:next,order:'progress',size:20})
    if(n!==serial)return
    if(priorProjects&&(next==='home'||next==='projects'))projectNotice.value=changeNotice(priorProjects,d.qe)
    else if(!d.qe)projectNotice.value=''
    directory.value=roster;access.value=rights;lists.value=homeRows
    if(next!=='reports')initialHistory.detail=null
    labeling.clear()
    data.value=d;view.value=next;snapshot.value=result;rows.value=result?.rows??[];show.value=open
    if(!paperPage.value&&next in position)nextTick(()=>{if(n===serial)window.scrollTo(0,position[next])})
    const expires=Math.min(result?Date.parse(result.expires):Infinity,...d.rights.filter(r=>r.until).map(r=>Date.parse(r.until)))
    if(next!=='admin'&&Number.isFinite(expires))timer=setTimeout(()=>expireView(result),Math.min(2147483647,Math.max(1000,expires-Date.now())))
  }catch(e){
    if(n===serial){
      if((paperPage.value||[401,403].includes(e.status))&&(e.status===401||!paperDialog.value?.protect())){paperView.value=null;paperPage.value=false}
      problem.value=e.status?e.message:'工作台读取失败，请刷新工作台后重试。'
      if(view.value!=='admin')view.value='home'
    }
  }finally{if(n===serial)loading.value=false}
}
function visibleProjects(){
  if(!document.hidden&&data.value?.qe)void refreshScope(true)
}
function focused(){
  if(labeling.busy||signatures.value?.opened||purchases.value?.opened)return
  if(decisionPage.value)return
  if(personalPage.value)return
  if(ledgerPage.value||editor.value?.opened||editor.value?.busy)return visibleProjects()
  if(view.value==='projects'&&!show.value&&!showDetail.value&&!loading.value)return load('projects')
  if(view.value!=='admin'&&!loading.value)load(view.value,show.value,snapshot.value?.page)
}
onMounted(()=>{
  load()
  window.addEventListener('focus',focused)
  document.addEventListener('visibilitychange',visibleProjects)
  // Some window managers raise an already visible browser without delivering focus.
  projectTimer=setInterval(()=>{
    if(!document.hidden&&data.value?.qe)void refreshScope()
  },15000)
})
onUnmounted(()=>{
  clearScopeCheck()
  serial++;clearTimeout(timer);clearInterval(projectTimer)
  window.removeEventListener('focus',focused)
  document.removeEventListener('visibilitychange',visibleProjects)
  drafts.clear()
})
</script>
<template>
  <Layout :qe="qe" label="工作台导航" :logo="logo" :view="view==='admin'?adminMode:view" :menus="menu" @select="navigate">
    <div v-if="view==='admin' && actor.duty" class="auth-shell permission-host">
      <div class="auth-head">
        <h1>用户与权限</h1>
        <span class="auth-avatar">{{actor.name[0]}}</span><b>{{actor.name}}</b>
        <span>{{actor.duty==='primary'?'主管理员':'备用管理员'}}</span>
        <ElButton :disabled="locked||busy||pendingAccount" @click="load('home')">返回工作台</ElButton>
        <ElButton :disabled="busy||labeling.locked||signatures?.locked||purchases?.locked" text :icon="SwitchButton" @click="exit">退出登录</ElButton>
      </div>
    </div>
    <header v-else-if="!paperPage" class="desk-bar" :class="qe&&!iqc?'qdesk-heading qhead':'desk-titlebar'">
      <ElButton v-if="view==='issues'" size="small" @click="load('home')">‹ 返回工作台</ElButton>
      <ElButton v-if="view==='issues'&&issueState.source==='projects'" size="small" @click="load('projects')">‹ 返回我的项目</ElButton>
      <div>
        <small>GS QMS　/　{{(qe&&!iqc)||personalHome||view==='improvement'?'新产品质量':iqc&&!qe?'来料检验':'品质管理'}}</small>
        <h1 :aria-label="view==='home'&&!heading.includes('我的工作台')?'我的工作台 · '+heading:heading">{{heading}}</h1>
      </div>
      <small v-if="view==='home'&&data&&(qe||iqc)">我的待办 {{data.tasks.length+personal+(data.signing?.length||0)+(data.purchaseRows?.filter(i=>i.purpose==='review').length||0)}} 项</small>
      <div v-if="view==='issues'" id="qe-issue-head"></div>
      <span class="identity">{{actor.name}}　{{actor.duty==='primary'?'主管理员':actor.duty?'备用管理员':''}}</span>
      <ElButton size="small" v-if="view!=='home'&&view!=='issues'" @click="load('home')">{{onLedger?'返回 IQC 工作台':'返回工作台'}}</ElButton>
      <ElButton size="small" v-if="onHistory&&historySource==='ledger'&&data?.menu.includes('ledger')" @click="load('ledger')">返回来料台账</ElButton>
      <ElButton size="small" v-if="view==='reports'&&initialHistory.detail" :disabled="!historyPage" @click="historyPage.back()">返回查询结果</ElButton>
      <ElButton size="small" v-if="actor.duty" :disabled="locked||busy" @click="navigate('accounts')">账号管理</ElButton>
      <ElButton v-if="view!=='issues'||!ledgerPage" size="small" :loading="loading" @click="load()">刷新工作台</ElButton>
      <ElButton size="small" :disabled="loading" @click="load(view,true)">我的权限</ElButton>
      <ElButton size="small" :disabled="busy||labeling.locked||signatures?.locked||purchases?.locked" @click="exit">退出登录</ElButton>
    </header>
    <LabelNotice v-if="!paperPage"/>
    <PurchaseWorkspace ref="purchases" :actor="actor" :call="call" @refresh="load()"/>
    <Flow02Workspace ref="signatures" :actor="actor" :call="call" @refresh="load('home')"/>
    <MeasureReceipts :actor="actor" :call="call" :editing="personalPage?.editing||ledgerPage?.editing||decisionPage?.editing"/>
    <p v-if="problem" class="error" role="alert">{{problem}}</p>
    <div v-if="view==='admin' && actor.duty" :inert="loading"><slot/></div>
    <div v-else-if="!paperPage" v-show="!deferredRefresh" class="formal-desk" :style="{visibility:checkingScope?'hidden':undefined}">
      <ElAlert v-if="projectNotice&&['home','projects'].includes(view)" type="info" show-icon :title="projectNotice" @close="projectNotice=''"/>
      <ProjectEditor v-if="data?.qe" ref="editor" :rechecking="checkingScope" :actor="actor" :drafts="drafts" :call="call" :info="data.qe"
        @refresh="reloadProjects" @closed="resumeProjects" @recheck="refreshScope(true)"/>
      <p v-if="error" role="alert">{{error}}</p>
      <DecisionQueue v-if="data&&view==='verify'&&data.menu.includes('verify')" ref="decisionPage" :actor="actor" :call="call" :state="verifyState"/>
      <PersonalImprovements v-if="data&&(view==='improvement'||view==='home'&&personalHome)"
        ref="personalPage" :actor="actor" :call="call"/>
      <PurchaseList v-if="!purchases?.opened&&data?.purchaseRows&&(view==='purchase'||view==='home'&&data.purchaseRows.some(i=>i.purpose==='review'))"
        :items="view==='home'?data.purchaseRows.filter(i=>i.purpose==='review'):data.purchaseRows" :locked="purchases?.locked"
        @open="purchases.open"/>
      <template v-if="data && view==='home'">
        <div class="auth-shell permission-host" v-if="actor.duty&&directory">
          <div class="auth-body"><div class="auth-box">
            <div class="toolbar"><h2>账号概览</h2>共 {{new Set(directory.rows.map(r=>r.person)).size}} 人 · {{accounts.length}} 个账号</div>
            <div class="toolbar"><ElTag>已启用　{{accounts.filter(r=>r.enabled).length}}</ElTag>
              <ElTag type="info">已停用　{{accounts.filter(r=>!r.enabled).length}}</ElTag></div>
          </div></div>
        </div>
        <ElAlert v-if="data.signRuleConflict" type="warning" :closable="false" title="有待签核单据的适用规则已变化，原意见已保留，请先核对规则。"/>
        <Flow01Tasks v-if="data.signing?.length" :items="data.signing" :locked="signatures?.locked" @inspect="signatures.inspect"/>
        <IncomingHome v-if="iqc" :data="data" :lead="lead" :mine="personal+assigned.length"
          @open="openArea" @templates="templatesOpen=true" @paper="openPaper" @mine="Object.assign(filters.home,newFilters(),{otherSearch:''})">
          <PaperList compact :data="data" :filters="filters.home" :other="other" :selected="selected"
            @open="openPaper" @go="openArea" @inspect="inspect"/>
        </IncomingHome>
        <ProjectHome v-if="qe" @queue="openQueue" :scroll="projectScroll.home" :actor="actor" @project="openProject" :data="data" :lists="lists" :empty-reason="emptyReason" :selected="selected" @open="load" @inspect="inspect" @issues="openIssues"/>
        <section v-if="sourceAreas.length||!data.menu.length" class="desk">
          <div class="links">
            <ElButton v-for="a in sourceAreas" :key="a" @click="load(a)">{{areas[a]}}</ElButton>
            <span v-if="!data.menu.length">当前没有生效的业务权限</span>
            <span v-if="!actor.duty&&!data.menu.length">当前账号没有账号管理权限。</span>
          </div>
          <template v-if="otherTasks.length||(!iqc&&!qe&&data.menu.length)">
            <h2>{{iqc||qe||data.purchaseRows?.length?'其他待办':'我的待办'}} · {{otherTasks.length}}</h2>
            <ElTable v-if="otherTasks.length" :data="otherTasks" max-height="45vh">
              <ElTableColumn label="业务" width="180"><template #default="{row}">{{areas[row.area]}}</template></ElTableColumn>
              <ElTableColumn prop="progress" label="进度"/>
              <ElTableColumn label="待办事项"><template #default="{row}">{{operations[row.op]}}</template></ElTableColumn>
              <ElTableColumn label="入口" width="130"><template #default="{row}"><ElButton size="small" @click="inspect(row)">查看明细</ElButton></template></ElTableColumn>
            </ElTable>
            <ElEmpty v-else-if="data.menu.length&&!data.signing?.length&&!data.purchaseRows?.some(i=>i.purpose==='review')" description="暂无已指派事项" :image-size="76"/>
          </template>
        </section>
      </template>
      <PaperList v-else-if="data&&onLedger" :data="data" :filters="filters.ledger" :other="other" :selected="selected"
        @open="openPaper" @go="openArea" @inspect="inspect"/>
      <template v-else-if="data&&(snapshot||view==='issues')">
      <IssueLedger v-if="view==='issues'&&data.issues?.length" :key="actor.account" ref="ledgerPage" :actor="actor" :call="call" :rows="data.qe?.rows??[]"
        :items="data.issues" :state="issueState" @project="openProject" @reload="refreshScope()" @recheck="refreshScope(true)"/>
      <ProjectHome v-if="view==='projects'" full :data="data" :lists="{}" :actor="actor" :scroll="projectScroll.projects"
        :empty-reason="emptyReason" :selected="selected" @project="openProject"/>
      <InitialHistory ref="historyPage" v-if="view==='reports'" :call="call" :state="initialHistory"/>
      <section v-if="snapshot&&(view!=='purchase'||snapshot.total)&&(view!=='verify'||snapshot.total)&&!(view==='reports'&&(initialHistory.detail||!snapshot.total))&&(!['projects','issues'].includes(view)||snapshot.total||view==='issues'&&!data.issues?.length)" :inert="ledgerPage?.editing||decisionPage?.editing" class="desk">
      <div class="summary">
        <ElTag v-if="view==='reports'" type="info">其他授权记录 · 只读</ElTag>
        <span>数据截至 {{new Date(snapshot.cutoff).toLocaleString()}} · 共 {{snapshot.total}} 条</span>
        <span v-for="g in snapshot.groups" :key="g.value">{{g.value??'无结论'}} {{g.count}}</span>
      </div>
      <ElTable :data="rows" :empty-text="onHistory?'当前授权范围内暂无历史报告，已建批但未正式提交的来料请查台账。':emptyReason(view)" max-height="65vh">
        <ElTableColumn type="index" :index="(snapshot.page-1)*snapshot.filter.size+1" label="序号" width="68"/>
        <ElTableColumn v-for="k in columns" :key="k" :label="labels[k]" :prop="'fields.'+k" min-width="138"/>
        <ElTableColumn width="90" label="详情"><template #default="{row}"><ElButton size="small" :disabled="loading||ledgerPage?.editing" @click="drill(row.id)">{{onHistory?'查看详情':'下钻'}}</ElButton></template></ElTableColumn>
      </ElTable>
      <div class="summary" v-if="snapshot.total>snapshot.filter.size">
        <ElButton :disabled="snapshot.page===1||loading" @click="load(view,false,snapshot.page-1)">上一页</ElButton>
        第 {{snapshot.page}} 页
        <ElButton :disabled="snapshot.page*snapshot.filter.size>=snapshot.total||loading" @click="load(view,false,snapshot.page+1)">下一页</ElButton>
      </div>
      </section>
      </template>
    </div>

    <ElDrawer v-model="showDetail" :title="onHistory?'历史报告详情':snapshot?'快照明细':'记录明细'" destroy-on-close>
      <template v-if="detail">
        <p>第 {{detail.version}} 版<span v-if="snapshot"> · {{new Date(snapshot.cutoff).toLocaleString()}}</span></p>
        <p v-for="(v,k) in detail.fields" :key="k"><b>{{labels[k]}}</b>　{{v}}</p>
      </template>
    </ElDrawer>
    <div class="auth-shell permission-host">
      <ElDrawer v-model="show" size="min(900px, 94vw)" title="我的权限" destroy-on-close>
        <template v-if="access">
          <div class="auth-identity">
            <span class="auth-avatar">{{actor.name[0]}}</span>
            <div><b>{{actor.name}}　{{access.paths.join('、')||'部门待核对'}}</b><small>本地账号　{{access.masked}}</small></div>
            <ElTag>仅查看</ElTag>
          </div>
          <ElTable :data="access.items" border empty-text="当前没有生效的业务权限">
            <ElTableColumn label="业务 / 项目" min-width="136" class-name="auth-target"><template #default="{row}">{{areas[row.area]}}</template></ElTableColumn>
            <ElTableColumn label="可查看" min-width="136"><template #default="{row}">{{row.range}}<small>{{row.area==='templates'?(row.ops.includes('view')?'可查 '+row.count+' 个料号':'未生效'):row.reasons.includes('暂无接入记录')?'暂无接入记录':'可查 '+row.count+' 条'}}</small></template></ElTableColumn>
            <ElTableColumn label="可操作" min-width="118"><template #default="{row}"><b :style="{color:row.ops.some(k=>k!=='view')?'#087868':'#506780'}">{{operationsText(row)}}</b></template></ElTableColumn>
            <ElTableColumn label="操作条件" min-width="182"><template #default="{row}">{{condition(row)}}</template></ElTableColumn>
            <ElTableColumn label="权限来源" min-width="137"><template #default="{row}"><span class="auth-source">{{row.name}}</span><small v-if="row.name!==profiles[row.profile]">{{profiles[row.profile]}}</small><small>{{row.until?'截至 '+new Date(row.until).toLocaleString():'长期有效'}}</small></template></ElTableColumn>
          </ElTable>
        </template>
        <template #footer><div class="auth-bottom">查阅权限不包含修改、签核、结案或放行资格。<ElButton @click="show=false">关闭</ElButton></div></template>
      </ElDrawer>
    </div>
    <PaperDialog v-if="paperView" ref="paperDialog" :view="paperView" :actor="actor" :call="call" @close="closePaper" @page="paperPage=$event"/>
  </Layout>
  <InspectionManager v-if="templatesOpen" :actor="actor" :call="call" @close="templatesOpen=false"/>
</template>
<style scoped>
.desk{max-width:none;margin:20px;padding:22px}
.summary{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:16px 0;overflow-wrap:anywhere}
.desk-bar,.links{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.formal-desk{min-height:calc(100vh - 67px);background:#f1f5fa;color:#132e4a;display:flow-root}
.formal-desk,.formal-desk :deep(*),header.desk-bar{box-sizing:border-box}
header.desk-bar{padding:8px 20px;min-height:67px;gap:7px;color:#132e4a;border-color:#dce6ef;font:14px/1.5 "Segoe UI","Microsoft YaHei UI",sans-serif}
.desk-bar h1{font-size:23px;line-height:30px}
.desk-bar small{display:block;color:#506981;font-size:12px}
.qhead h1{font-size:22px;line-height:28px}
.qhead small{font-size:13px}
.identity{margin-left:auto;font-weight:600}
.auth-shell .auth-source{overflow-wrap:anywhere}
.desk-bar .el-button,.links .el-button{margin-left:0}
.desk h2{font-size:16px;margin:24px 0 12px}
.error{color:var(--el-color-danger);margin:20px}
</style>
