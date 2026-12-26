<script setup>
import { nextTick, reactive, computed, ref, watch, defineAsyncComponent, onUnmounted, provide, inject } from 'vue'
import {relatedBatch} from './auth/grants'
import {loginKey} from './auth/business'
import {ElButton,ElConfigProvider,ElMessage,ElTag} from 'element-plus'
import {ElDialog,ElMessageBox} from './iqcDialog'
import { RefreshLeft, ArrowLeft } from '@element-plus/icons-vue'
import PendingTable from './PendingTable.vue'
import ComplaintRecords from './ComplaintRecords.vue'
import {complaintKey,readComplaints,storeKey} from './complaints'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { demoBatches, key, last, statusOf, workMatches, stageInspection, stageDisposition, stageRevoke, teamKey, takeOver, canWork, pendingLabel, stageLabels, prepareSubmission, recheckCause } from './iqc'
import Report from './Report.vue'
import {BatchStorageError,readBatchSnapshot,writeBatchSnapshot} from './iqcStorage.js'
import InspectionActor from './InspectionActor.vue'
import {templateStore,readVersions,catalog,startBatch,TemplateConfigError} from './iqcTemplate'
const TemplateManager=defineAsyncComponent(()=>import('./TemplateManager.vue'))
import {calendarKey,readCalendar,startClock,clockText} from './iqcMetrics'
import {leadKey,assign} from './lead'
import {actorKey,currentReport,tasksFor,accounts,progress,isIqc,isException} from './disposition'
import AppFrame from './AppFrame.vue'
import {hrefFor, isIncomingBoard, isQeView, rememberBoardSource, routeView} from './quality/iqcMenus'
import {demoUser} from './qe/demoIdentity'

const auth=inject(loginKey,null)
const actor=ref(auth?auth.binding.actor:'iqc')
provide(actorKey,actor)
const complaints=ref(readComplaints())
const complaintFilter=ref('')
const complaintOpen=ref(false)
const complaintIds=ref(null)
const buyerOpen=ref(false)
function openComplaints(state='',ids=null){
 complaintIds.value=ids
 complaintFilter.value=['跟进中','待确认'].includes(state)?state:''
 complaintOpen.value=true
}
const mayApply=computed(()=>actor.value==='buyer'&&(!auth||auth.binding?.can('apply')))
function showBuyer(){
 if(mayApply.value&&(!auth||auth.recheck('apply')))buyerOpen.value=true
}
provide(complaintKey,{complaints,show:openComplaints,buyer:showBuyer})
const templateMode=ref('')
const historyOpen=ref(false)
const archiveSource=ref('')
const initialFilters=()=>({range:'本月',dates:[],person:'all',taskPerson:'all',lotView:false,state:'',text:'',supplier:'',arrivalDates:[]})
const filters=reactive(initialFilters())
watch(actor,()=>{
  templateMode.value='';complaintOpen.value=false;archive.value=null
  Object.assign(filters,initialFilters())
  if(!active.value&&!isQeView(board.value)&&board.value!=='workbench')go('workbench')
})
const archive=ref(null)
const versions=ref([]),calendar=ref(null),templateFailure=ref('')
// 两项都通过才切换配置。读取失败保留上次有效值，不卸载仍在编辑的表单。
function reloadTemplates(){
 let source='检验模板'
 try{
   const next=readVersions()
   source='工作日历'
   const days=readCalendar()
   if(JSON.stringify(next)!==JSON.stringify(versions.value))versions.value=next
   calendar.value=days
   templateFailure.value=''
   return true
 }catch(error){
   const reason=error instanceof TemplateConfigError?error.message:source+'格式异常或不可读取'
   templateFailure.value=reason+'，请恢复有效配置后重新读取。'
   return false
 }
}
reloadTemplates()
const templates=computed(()=>catalog(versions.value))
provide(leadKey,{reloadTemplates,templateMode,transfer,versions,templates,calendar,templateFailure,filters,archive,addExamples})
function addExamples(rows){
 if(auth&&!auth.recheck('team'))return false
 if(actor.value!=='leader'||!rows.length||rows.some(row=>batches.value.some(b=>b.id.toLowerCase()===row.id.toLowerCase())))return false
 return persist([...rows,...batches.value],null,'team',rows)
}
provide(teamKey,{handoff,markLabels})
import HistoryReports from './HistoryPanel.vue'
const QualityBoard = defineAsyncComponent(()=>import('./quality/QualityBoard.vue'))
const QeShell = defineAsyncComponent(()=>import('./qe/QeShell.vue'))
function boardRoute() {
  if(auth&&!auth.binding.allowed(location.hash)){
    history.replaceState(null,'',auth.binding.hash)
  }
  const view=routeView(location.hash)
  // 已切回普通 QE 时，旧的主管看板历史不能变成 IQC 办理入口。
  if(!auth&&isIncomingBoard(view) && history.state?.qeBoardSource && demoUser.value!=='品质主管'){
    history.replaceState(null,'',hrefFor('desk'))
    return '#/qe'
  }
  // 兼容原看板首页书签，后退时不再经过中间页。
  if(location.hash==='#/boards') history.replaceState(history.state,'',hrefFor(view))
  return view
}
const board=ref(boardRoute())
// 只在从主管菜单进入的来料看板保留 QE 来源。直接打开 IQC 入口仍沿用 IQC 演示账号。
const fromSupervisor=ref(rememberBoardSource(board.value,history))
const supervisor=computed(()=>demoUser.value==='品质主管' && (isQeView(board.value)||fromSupervisor.value))
const navView=computed(()=>isQeView(board.value)||fromSupervisor.value?board.value:
  (actor.value==='leader'?'lead:':isIqc(actor.value)?'staff:':'guest:')+(board.value||'ledger'))
const qeShell=ref()
const quality=ref()
async function navigate(view){
  if(auth&&!auth.binding.keys.has(view))return ElMessage.warning('当前账号未获此项授权')
  if(templateFailure.value&&['standards','complaints'].includes(view))return ElMessage.warning('请先恢复本机 IQC 数据')
  if(view==='complaints'&&actor.value==='leader'){openComplaints();return}
  if(view==='standards'&&isIqc(actor.value)){templateMode.value='standards';return}
  if(view==='reset')return qeShell.value?.reset()
  if(view==='issues' && qeShell.value?.openLedger())return
  if(board.value==='reports'){go(view);return}
  if(view==='ledger' && active.value){
    if(await report.value.canLeave())clearSelection()
    return
  }
  // 看板内部切换仍由原组件同步筛选条件。
  if(board.value && !isQeView(board.value) && quality.value)quality.value.go(view)
  else go(view)
}
function go(view){
  if(auth&&view==='workbench')view=auth.binding.home
  if(view==='workbench'&&inlineReview.value){
    if(report.value)syncRoute()
    return
  }
  if(auth&&!auth.binding.keys.has(view))return ElMessage.warning('当前账号未获此项授权')
  const href=hrefFor(fromSupervisor.value && supervisor.value && view==='workbench'?'desk':view)
  if(href) location.hash=href.slice(1)
}
let deskScroll=null
async function syncRoute(){
  const view=boardRoute()
  if (view && report.value) {
    if (!await report.value.canLeave()) {
      history.replaceState(null,'','#/iqc')
      return
    }
    clearSelection()
  }
  if(board.value==='workbench'&&view!=='workbench'){
    deskScroll={y:window.scrollY,actor:actor.value,rows:[...document.querySelectorAll('.iqc-board-shell .el-table__body-wrapper .el-scrollbar__wrap')].map(el=>[el.scrollLeft,el.scrollTop])}
  }
  if(view==='reports')archiveSource.value=board.value
  if(view!=='reports'){historyOpen.value=false;archive.value=null}
  templateMode.value=''
  complaintOpen.value=false
  buyerOpen.value=false
  fromSupervisor.value=rememberBoardSource(view,history,supervisor.value)
  board.value=view
  window.scrollTo(0,0)
  if(view==='workbench'&&deskScroll?.actor===actor.value){
    const saved=deskScroll
    deskScroll=null
    await nextTick()
    requestAnimationFrame(()=>{
      if(board.value!=='workbench')return
      document.querySelectorAll('.iqc-board-shell .el-table__body-wrapper .el-scrollbar__wrap').forEach((el,i)=>{
        if(saved.rows[i])el.scrollTo(...saved.rows[i])
      })
      window.scrollTo(0,saved.y)
    })
  }
}
// 通过历史列表跨步回到同址看板时，地址不变，只有 popstate 能通知来源变化。
// 其余跳转仍交给 hashchange，避免重复执行离开确认。
function syncSameBoard(event){
  const source=event.state?.qeBoardSource
  if(typeof source!=='boolean'||source===fromSupervisor.value)return
  if(isIncomingBoard(board.value)&&routeView(location.hash)===board.value)syncRoute()
}
window.addEventListener('popstate',syncSameBoard)
window.addEventListener('hashchange',syncRoute)
onUnmounted(()=>{
  window.removeEventListener('popstate',syncSameBoard)
  window.removeEventListener('hashchange',syncRoute)
})

const snapshot=ref(null)
const batches=computed(()=>snapshot.value?.rows??[])
const batchProblem=ref('')
const saving=ref(false)
const selected=ref('')
const incoming=ref(null)
const fromDesk=ref(false)
const scopedBatches=computed(()=>{
  if(!auth)return batches.value
  const key=board.value==='reports'?'reports':'ledger'
  return batches.value.filter(b=>auth.binding.visibleBatch(key,b)||
    auth.binding.guest&&relatedBatch(b,actor.value))
})
const applicationBatches=computed(()=>mayApply.value?scopedBatches.value.filter(b=>!b.reviewUnclear&&isException(currentReport(b))):[])
function openApplication(id){
  buyerOpen.value=false
  const batch=applicationBatches.value.find(b=>b.id===id)
  if(!batch||auth&&!auth.recheck('apply'))return ElMessage.warning('当前没有该批次的申请权限')
  if(board.value)inspect(batch,currentReport(batch).id)
  else openFromLedger(batch,currentReport(batch).id)
}
const active=computed(()=>incoming.value || batches.value.find(b=>b.id===selected.value))
// 仅授予复核时，从待办原位打开关联报告，不开放来料台账路由。
const inlineReview=computed(()=>board.value==='workbench'&&active.value&&auth?.binding.can('review')&&!auth.binding.keys.has('ledger'))

function reloadBatches(){
  try {
    snapshot.value=readBatchSnapshot(localStorage,snapshot.value,active.value?.id)
    batchProblem.value=''
  } catch (error) {
    batchProblem.value=error instanceof BatchStorageError?error.message:'无法读取本机批次，请检查浏览器存储权限。'
  }
}
reloadBatches()
function retryLocal(){
  reloadTemplates()
  reloadBatches()
}
function onStorage(event){
  if(event.key===key||event.key===null)reloadBatches()
  if(event.key===templateStore||event.key===calendarKey||event.key===null)reloadTemplates()
  if(event.key===storeKey&&!complaintOpen.value)complaints.value=readComplaints()
}
window.addEventListener('storage',onStorage)
onUnmounted(()=>window.removeEventListener('storage',onStorage))
const targetReport=ref('')
const readCompleted=ref(false)
function beginInspection(batch){
  if(auth&&!auth.binding.visibleBatch('inspect',batch)){
    if(!last(batch)||!scopedBatches.value.some(b=>b.id===batch.id))return false
  }
  if(auth&&!auth.binding.keys.has('ledger')&&!(auth.binding.can('review')&&relatedBatch(batch,'manager')))return false
  if(!reloadTemplates())return false
  const opened=startClock(startBatch(batch,templates.value.find(t=>t.code===batch.code)),actor.value,clockText(),calendar.value)
  selected.value=batch.id
  incoming.value=opened===batch&&batches.value.some(b=>b.id===batch.id)?null:opened
  return true
}
function inspect(batch,reportId=''){
  if(isIqc(actor.value)&&!canWork(batch,actor.value)&&!last(batch)){
    ElMessage.warning('该草稿由其他经办人处理，请在团队工作中接手')
    return
  }
  if(!beginInspection(batch))return
  targetReport.value=reportId
  readCompleted.value=actor.value==='leader'&&!!last(batch)&&!workMatches(batch,'全部')
  fromDesk.value=true
  if(!auth||auth.binding.keys.has('ledger'))go('ledger')
}
function openFromLedger(batch,id=''){
  if(!beginInspection(batch))return
  readCompleted.value=false
  fromDesk.value=false
  targetReport.value=id
}
async function transfer(batch,to,reason){
  if(auth&&!auth.recheck('team'))return false
  try{
    const current=batches.value.find(b=>b.id===batch.id)
    if(current!==batch)throw Error('当前记录已变化，请重新核对')
    const updated=assign(current,to,reason,actor.value,new Date().toLocaleString('sv-SE'))
    if(!await persist(batches.value.map(b=>b.id===updated.id?updated:b),null,'team',[current]))return
    ElMessage.success(batch.id+' 已转交给 '+accounts[to])
    return true
  }catch(error){ElMessage.warning(error.message)}
}
async function handoff(batch){
  if(auth&&!auth.recheckBatches('inspect',[batch]))return false
  try{
    const current=batches.value.find(b=>b.id===batch.id)
    if(current!==batch)throw Error('任务已更新，请重新选择')
    const updated=takeOver(current,actor.value,new Date().toLocaleString('sv-SE'))
    if(!await persist(batches.value.map(b=>b.id===updated.id?updated:b),null,'inspect',[current]))return
    ElMessage.success('已由 '+accounts[actor.value]+' 接手，原记录已保留')
    return updated
  }catch(error){ElMessage.warning(error.message)}
}
function clearSelection(){
  targetReport.value=''
  selected.value=''
  incoming.value=null
  fromDesk.value=false
  reloadBatches()
}
const report = ref()
async function persist(data,editingId,action='inspect',targets=[active.value]){
  // 对变更前的每一批重新检查办理权，取锁后再次确认。不能借另一角色的查看范围办理。
  const permitted=()=>!auth||(
    auth.binding?.actor===actor.value&&(
      action==='inspect'||action==='team'
        ? targets.every(Boolean)&&auth.recheckBatches(action,targets)
        : auth.binding.guest&&auth.recheck(action)&&targets.every(b=>b&&relatedBatch(b,actor.value))
    ))
  if(!permitted()){ElMessage.warning('当前账号没有办理权限');return false}
  if(saving.value)return false
  if(templateFailure.value){ElMessage.error('本机 IQC 配置读取失败，请先恢复后再保存');return false}
  if(batchProblem.value||!snapshot.value){ElMessage.warning(batchProblem.value||'请先读取本机批次');return false}
  if(!navigator.locks){
    batchProblem.value='浏览器不支持同源写入保护，请使用本机地址及支持 Web Locks 的浏览器。'
    return false
  }
  const base=snapshot.value, operator=actor.value
  saving.value=true
  try {
    // 在获得锁后重新核对快照，避免两页同时通过检查后相互覆盖。
    return await navigator.locks.request(key,()=>{
      if(!permitted()||actor.value!==operator||batchProblem.value||!reloadTemplates()||
        (editingId&&active.value?.id!==editingId))return false
      snapshot.value=writeBatchSnapshot(localStorage,base,data,editingId)
      return true
    })
  } catch (error) {
    batchProblem.value=error instanceof BatchStorageError?error.message:'保存失败，请检查本机存储空间和权限。'
    ElMessage.error(batchProblem.value)
    return false
  } finally {
    saving.value=false
  }
}
async function revokeRecheck(expected){
  if(!active.value||readCompleted.value||board.value)return
  try{
    const index=active.value.records.length-1
    const next=stageRevoke(batches.value,active.value.id,expected,actor.value,new Date().toLocaleString('sv-SE'))
    if(!await persist(next,active.value.id))return
    report.value.view(index)
    ElMessage.success('已撤销自选复检，原报告恢复待贴合格标')
  }catch(error){ElMessage.warning(error.message)}
}
async function saveDraft(record,onSaved){
  try{
    const next=stageInspection(batches.value,active.value,record,true,actor.value)
    if(!await persist(next,active.value.id))return
    incoming.value=null
    if(typeof onSaved==='function')onSaved()
    ElMessage.success('草稿已保存，可从工作台或台账继续检验')
  }catch(error){ElMessage.warning(error.message)}
}
async function save(record){
  try{
    const submitted=prepareSubmission(active.value,record,new Date().toLocaleString('sv-SE'),actor.value)
    const next=stageInspection(batches.value,active.value,{...submitted,inspector:accounts[actor.value],inspectorId:actor.value},false,actor.value)
    if(!await persist(next,active.value.id))return
    incoming.value=null
    report.value.view(active.value.records.length-1)
    ElMessage.success(record.type+'已保存 · '+statusOf(active.value))
  }catch(error){ElMessage.warning(error.message)}
}
async function markLabels(targets,note=''){
  try{
    const next=stageLabels(batches.value,targets,actor.value,new Date().toLocaleString('sv-SE'),note)
    const waiting=next.filter(b=>targets.some(t=>t.id===b.id)&&recheckCause(b)).length
    const originals=targets.map(t=>batches.value.find(b=>b.id===t.id))
    if(await persist(next,null,'inspect',originals))ElMessage.success('已确认 '+targets.length+' 批贴标'+(waiting?'，其中 '+waiting+' 批待复检，等实物返回后开始':'，可在台账回查'))
  }catch(err){ElMessage.warning(err.message)}
}
async function handleAction(reportId,input){
  if(auth&&actor.value==='buyer'&&(!auth.recheck('apply')||!applicationBatches.value.some(b=>b.id===active.value?.id)))
    return ElMessage.warning('当前没有该批次的申请权限')
  if(auth&&actor.value==='manager'&&(!auth.binding.can('review')||!active.value?.records.some(r=>r.id===reportId&&progress(r).application)))
    return ElMessage.warning('仅可复核当前有效的采购特别申请')
  if(isIqc(actor.value)&&!canWork(active.value,actor.value))return ElMessage.warning('请先从团队工作接手')
  if(input.type==='label'){
    const target=pendingLabel(active.value)
    if(target?.reportId!==reportId)return ElMessage.warning('请核对最新待贴标报告')
    return markLabels([target],input.note)
  }
  let batch
  try{
    batch=stageDisposition(active.value,reportId,actor.value,input,new Date().toLocaleString('sv-SE'))
  }catch(err){return ElMessage.warning(err.message)}
  const next=batches.value.map(b=>b.id===batch.id?batch:b)
  const permission=isIqc(actor.value)?'inspect':actor.value==='manager'?'review':actor.value==='buyer'?'apply':'sign'
  if(!await persist(next,active.value.id,permission))return
  if(actor.value==='manager'){
    const task=tasksFor(batches.value,'manager').find(t=>t.ready)
    if(!task)return ElMessage.success('复核已保存，暂无下一张可正常审核的待办')
    if(!report.value)return ElMessage.success('复核已保存')
    // 同批复用报告组件，手动换轮后入口参数也可能未变，须显式选中下一单。
    targetReport.value=task.record.id
    if(selected.value===task.batch.id)report.value.view(task.index)
    else{
      selected.value=task.batch.id
      window.scrollTo(0,0)
    }
    await nextTick()
    ElMessage.success('已保存，已打开下一张待复核报告')
  }else ElMessage.success('已保存 · '+progress(currentReport(batch)).status)
}
async function back() {
  if(fromDesk.value)go('workbench')
  else if(await report.value.canLeave())clearSelection()
}
async function reset() {
  try {
    await ElMessageBox.confirm('将清除本浏览器中的 IQC 演示修改，恢复初始六批来料。','重置演示', {confirmButtonText:'重置',cancelButtonText:'取消'})
    if (await persist(demoBatches())) {
      ElMessage.closeAll()
      clearSelection()
    }
  } catch { /* 已取消 */ }
}
</script>

<template>
  <ElConfigProvider :locale="zhCn">
    <AppFrame :view="navView" :supervisor="supervisor" :inert="saving" @select="navigate">
      <div v-if="batchProblem&&!isQeView(board)" class="batch-alert" role="alert">
        <span>{{batchProblem}} 已暂停批次写入。</span>
        <ElButton size="small" @click="reloadBatches">重新读取批次</ElButton>
      </div>
      <div v-if="templateFailure&&!isQeView(board)" class="batch-alert" role="alert">
        <span>IQC 已暂停写入。{{templateFailure}}原有记录已保留。</span>
        <ElButton size="small" @click="retryLocal">重新读取</ElButton>
      </div>
      <KeepAlive>
        <QeShell ref="qeShell" v-if="isQeView(board)" :path="board"/>
        <QualityBoard ref="quality" :supervisor="supervisor" v-else-if="snapshot&&calendar&&board&&board!=='reports'&&!inlineReview" :view="board" :batches="scopedBatches" @inspect="inspect" @go="go"/>
      </KeepAlive>
      <div v-if="snapshot&&(!templateFailure||active)&&(!board||board==='reports'||inlineReview)" class="iqc-surface">
        <main class="container">
          <div v-if="(board==='reports'&&!historyOpen)||(!board&&!active)" class="screen-heading">
            <div class="back-line"><ElButton size="small" :icon="ArrowLeft" @click="go('workbench')">返回 IQC 工作台</ElButton>
            <ElButton v-if="board==='reports'&&!archiveSource&&(!auth||auth.binding.keys.has('ledger'))" size="small" :icon="ArrowLeft" @click="go('ledger')">返回来料台账</ElButton></div>
            <div class="page-title"><h1>{{board==='reports'?'历史报告查询':'来料检验台账'}}</h1>
              <ElTag type="info">{{board==='reports'?'只读查询':'未完成业务'}}</ElTag>
              <div class="actions">
                <ElButton v-if="board==='reports'&&archiveSource&&(!auth||auth.binding.keys.has('ledger'))" @click="go('ledger')">来料检验台账</ElButton>
                <InspectionActor/>
                <ElButton v-if="!auth&&!board&&isIqc(actor)" :icon="RefreshLeft" type="danger" plain @click="reset">重置演示</ElButton>
              </div>
            </div>
          </div>
          <div v-if="archive&&!historyOpen" class="back-line">组长工作台筛选 · 已完成 {{archive.length}} 批 <ElButton size="small" @click="archive=null">查看全部报告</ElButton></div>
          <HistoryReports v-if="board==='reports'" :batches="archive?scopedBatches.filter(b=>archive.includes(b.id)):scopedBatches" @detail="v=>historyOpen=v" @desk="go('workbench')"/>
          <PendingTable v-show="!board&&!active" class="ledger" :batches="scopedBatches" @go="go" @inspect="openFromLedger"/>
          <template v-if="(!board&&active)||inlineReview">
            <div class="back-line">
              <ElButton size="small" :icon="ArrowLeft" @click="go('workbench')">返回 IQC 工作台</ElButton>
              <ElButton v-if="!fromDesk" size="small" :icon="ArrowLeft" @click="back">返回来料台账</ElButton>
            </div>
            <Report :read-only="readCompleted||!!(auth&&!auth.binding.visibleBatch('inspect',active)&&(!auth.binding.guest||!relatedBatch(active,actor)))" ref="report" :key="active.id" :batch="active" :batches="scopedBatches" :target="targetReport" @act="handleAction" @save="save" @save-draft="saveDraft" @revoke="revokeRecheck"/>
          </template>
        </main>
      </div>
      <TemplateManager v-if="isIqc(actor)&&templateMode" />
      <ComplaintRecords v-if="complaintOpen" :initial-state="complaintFilter" :only-ids="complaintIds" :batches="scopedBatches" @close="complaintOpen=false"/>
      <ElDialog v-if="buyerOpen&&mayApply" :model-value="true" title="采购特别申请 · 选择异常批次" @close="buyerOpen=false">
        <div v-for="batch in applicationBatches" :key="batch.id">
          <ElButton text @click="openApplication(batch.id)">{{batch.id}}　{{batch.name}}　{{progress(currentReport(batch)).status}}</ElButton>
        </div>
      </ElDialog>
    </AppFrame>
  </ElConfigProvider>
</template>

<style scoped>
.batch-alert{position:sticky;top:0;z-index:9;display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 16px;background:var(--el-color-warning-light-9);color:var(--el-text-color-primary)}
.back-line{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding-top:15px}
.back-line .el-button+.el-button{margin-left:0}
@media print{.screen-heading,.back-line,.batch-alert{display:none}}
</style>
