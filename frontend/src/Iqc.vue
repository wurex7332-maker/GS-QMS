<script setup>
import { computed, ref, defineAsyncComponent, onUnmounted, provide } from 'vue'
import { ElButton, ElConfigProvider, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox,
  ElTable, ElTableColumn, ElTabs, ElTabPane, ElTag } from 'element-plus'
import { RefreshLeft, Search, ArrowLeft } from '@element-plus/icons-vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { demoBatches, key, last, finalOf, tone, statusOf, clone, stageInspection, inspectionAction, inspectionTabs, pendingLabel, stageLabels } from './iqc'
import Report from './Report.vue'
import InspectionActor from './InspectionActor.vue'
import {actorKey,applyAction,tasksFor,accounts,progress,isException} from './disposition'
import AppFrame from './AppFrame.vue'
import {hrefFor, isQeView, routeView} from './quality/iqcMenus'

const actor=ref('iqc')
provide(actorKey,actor)
const QualityBoard = defineAsyncComponent(()=>import('./quality/QualityBoard.vue'))
const QeShell = defineAsyncComponent(()=>import('./qe/QeShell.vue'))
function boardRoute() {
  const view=routeView(location.hash)
  // 兼容原看板首页书签，后退时不再经过中间页。
  if(location.hash==='#/boards') history.replaceState(history.state,'',hrefFor(view))
  return view
}
const board=ref(boardRoute())
const qeShell=ref()
const quality=ref()
async function navigate(view){
  if(view==='reset')return qeShell.value?.reset()
  if(view==='issues' && qeShell.value?.openLedger())return
  if(view==='ledger' && active.value){
    if(await report.value.canLeave())clearSelection()
    return
  }
  // 看板内部切换仍由原组件同步筛选条件。
  if(board.value && !isQeView(board.value) && quality.value)quality.value.go(view)
  else go(view)
}
function go(view){
  const href=hrefFor(view)
  if(href) location.hash=href.slice(1)
}
async function syncRoute(){
  const view=boardRoute()
  if (view && report.value) {
    if (!await report.value.canLeave()) {
      history.replaceState(null,'','#/iqc')
      return
    }
    clearSelection()
  }
  board.value=view
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',syncRoute)
onUnmounted(()=>window.removeEventListener('hashchange',syncRoute))

let snapshot
function read() {
  try {
    snapshot = localStorage.getItem(key)
    return snapshot ? JSON.parse(snapshot) : demoBatches()
  } catch {
    ElMessage.error('无法读取演示记录，请检查浏览器存储设置')
    return demoBatches()
  }
}
const batches = ref(read())
const query = ref('')
const filter = ref('全部')
const selected = ref('')
const incoming=ref(null)
const fromDesk=ref(false)
const active = computed(() => incoming.value || batches.value.find(b => b.id === selected.value))
const targetReport=ref('')
function inspect(batch,reportId=''){
  targetReport.value=reportId
  fromDesk.value=true
  selected.value=batch.id
  incoming.value=batches.value.some(b=>b.id===batch.id)?null:batch
  go('ledger')
}
function clearSelection(){
  targetReport.value=''
  selected.value=''
  incoming.value=null
  fromDesk.value=false
}
const report = ref()
const matches = computed(() => batches.value.filter(b =>
  [b.id,b.name,b.code,b.supplier].some(v => v.toLowerCase().includes(query.value.trim().toLowerCase()))))
const byStatus = tab => matches.value.filter(b => tab==='全部' || statusOf(b)===tab)
const rows = computed(() => byStatus(filter.value))
function persist(data) {
  try {
    if (snapshot !== localStorage.getItem(key)) {
      ElMessage.error('其他标签页已更新演示数据，请刷新后重试')
      return false
    }
    const next = JSON.stringify(data)
    localStorage.setItem(key,next)
    snapshot = next
    batches.value = data
    return true
  } catch {
    ElMessage.error('保存失败，请检查本地存储空间和权限')
    return false
  }
}
function saveDraft(record){
  const next=stageInspection(batches.value,active.value,record,true)
  if(!persist(next))return
  incoming.value=null
  filter.value='全部'
  ElMessage.success('草稿已保存，可从工作台或台账继续检验')
}
function save(record){
  if(actor.value!=='iqc')return
  const next=stageInspection(batches.value,active.value,{...record,inspector:accounts.iqc},false)
  if(!persist(next))return
  incoming.value=null
  filter.value='全部'
  report.value.view(active.value.records.length-1)
  ElMessage.success(record.type+'已另存'+(pendingLabel(active.value)?'，已转待贴标':'，可在记录中回查'))
}
function markLabels(targets,note=''){
  try{
    const next=stageLabels(batches.value,targets,actor.value,new Date().toLocaleString('sv-SE'),note)
    if(persist(next))ElMessage.success('已确认 '+targets.length+' 批贴标，可在来料检验台账查询')
  }catch(err){ElMessage.warning(err.message)}
}
function handleAction(reportId,input){
  if(input.type==='label'){
    const target=pendingLabel(active.value)
    if(target?.reportId!==reportId)return ElMessage.warning('请核对最新待贴标报告')
    return markLabels([target],input.note)
  }
  const next=clone(batches.value)
  const batch=next.find(b=>b.id===selected.value)
  const index=batch.records.findIndex(r=>r.id===reportId)
  try{
    batch.records[index]=applyAction(batch.records[index],actor.value,input,new Date().toLocaleString('sv-SE'))
  }catch(err){return ElMessage.warning(err.message)}
  if(!persist(next))return
  if(actor.value==='manager'){
    const task=tasksFor(next,'manager').find(t=>t.ready)
    if(!task)return ElMessage.success('复核已保存，暂无下一张可正常审核的待办')
    selected.value=task.batch.id
    targetReport.value=task.record.id
    ElMessage.success('已保存，已打开下一张待复核报告')
    window.scrollTo(0,0)
  }else ElMessage.success('已保存 · '+progress(batch.records[index]).status)
}
async function back() {
  if(fromDesk.value)go('workbench')
  else if(await report.value.canLeave())clearSelection()
}
async function reset() {
  try {
    await ElMessageBox.confirm('将清除本浏览器中的 IQC 演示修改，恢复初始六批来料。','重置演示', {confirmButtonText:'重置',cancelButtonText:'取消'})
    if (persist(demoBatches())) {
      ElMessage.closeAll()
      clearSelection()
      query.value=''
      filter.value='全部'
    }
  } catch { /* 已取消 */ }
}
</script>

<template>
  <ElConfigProvider :locale="zhCn">
    <AppFrame :view="board" @select="navigate">
      <KeepAlive>
        <QeShell ref="qeShell" v-if="isQeView(board)" :path="board"/>
        <QualityBoard ref="quality" v-else-if="board" :view="board" :batches="batches" @inspect="inspect" @go="go" @mark-labels="markLabels"/>
      </KeepAlive>
      <div v-if="!board" class="iqc-surface">
      <main class="container">
        <template v-if="!active">
          <div class="page-title"><h1>来料检验台账</h1>
            <span>共 {{ batches.length }} 批来料</span>
            <ElTag type="info">本地演示</ElTag>
            <div style="margin-left:auto"><InspectionActor/></div>
          <ElButton :icon="RefreshLeft" text @click="reset">重置演示</ElButton>
          </div>
          <section class="ledger">
            <div class="tools">
              <ElTabs v-model="filter" aria-label="检验状态">
                <ElTabPane v-for="tab in inspectionTabs.filter(t=>['全部','草稿','未检','已贴标',filter].includes(t)||batches.some(b=>statusOf(b)===t))" :key="tab" :name="tab">
                  <template #label>{{ tab }}<span class="count">{{ byStatus(tab).length }}</span></template>
                </ElTabPane>
              </ElTabs>
              <ElForm @submit.prevent>
                <ElFormItem><ElInput v-model="query" :prefix-icon="Search" clearable aria-label="查询来料" placeholder="搜索批次、料号、品名或供应商" /></ElFormItem>
              </ElForm>
            </div>
            <ElTable :data="rows" row-key="id" empty-text="未找到来料，请调整搜索词或状态" class="batches">
              <ElTableColumn label="来料批次" min-width="169">
                <template #default="{row}"><strong class="serial">{{ row.id }}</strong><small>{{ row.date }}</small></template>
              </ElTableColumn>
              <ElTableColumn label="零件 / 料号" min-width="177">
                <template #default="{row}">
                  <div class="part">
                    <svg viewBox="0 0 48 40" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
                      <path v-if="row.shape==='shaft'" d="M4 16h9v-4h5V9h6v4h12v3h8v8h-8v3H24v4h-6v-3h-5v-4H4z M13 16v8m5-12v16m6-15v14m12-11v8"/>
                      <g v-else-if="row.shape==='ring'"><circle cx="24" cy="20" r="15"/><circle cx="24" cy="20" r="8"/><path stroke-dasharray="4 2" d="M24 1v38"/></g>
                      <g v-else><path d="M10 9h27v22H10zM14 9v22m19-22v22"/><path stroke-dasharray="4 2" d="M10 15h27M10 25h27"/></g>
                      <path stroke-width=".9" stroke-dasharray="6 2 1 2" d="M1 20h46"/>
                    </svg>
                    <div><b>{{ row.name }}</b> <ElTag v-if="row.isNew" size="small">新件</ElTag><small>{{ row.code }}</small></div>
                  </div>
                </template>
              </ElTableColumn>
              <ElTableColumn prop="supplier" label="供应商（模拟）" min-width="130"/>
              <ElTableColumn label="数量 / 件" align="right" prop="qty" min-width="91"/>
              <ElTableColumn label="检验状态" align="center" min-width="124">
                <template #default="{row}"><ElTag :type="tone(statusOf(row))">{{row.draft ? row.draft.record.type+'草稿' : statusOf(row)}}</ElTag>
                  <small v-if="row.draft">{{row.draft.savedAt}}</small></template>
              </ElTableColumn>
              <ElTableColumn label="记录数" align="center" min-width="81">
                <template #default="{row}">{{ row.records.length }}</template>
              </ElTableColumn>
              <ElTableColumn label="检验 / 处置" min-width="143" align="center">
                <template #default="{row}"><b :class="tone(finalOf(last(row)))">{{last(row)?.decision || '—'}}</b><small v-if="isException(last(row))">{{progress(last(row)).status}}</small></template>
              </ElTableColumn>
              <ElTableColumn label="操作" align="center" width="130" fixed="right">
                <template #default="{row}">
                  <ElButton :disabled="actor!=='iqc'&&!last(row)" :type="actor==='iqc'&&(row.draft||!last(row)) ? 'primary' : 'default'" @click="selected=row.id">{{ actor==='iqc'?inspectionAction(row):'查看记录' }}</ElButton>
                </template>
              </ElTableColumn>
            </ElTable>
          </section>
          <footer>演示记录仅保存在当前浏览器</footer>
        </template>
        <template v-else>
          <ElButton class="back" text :icon="ArrowLeft" @click="back">{{fromDesk?'返回 IQC 工作台':'返回来料台账'}}</ElButton>
          <Report ref="report" :key="active.id" :batch="active" :target="targetReport" @act="handleAction" @save="save" @save-draft="saveDraft"/>
        </template>
      </main>
      </div>
    </AppFrame>
  </ElConfigProvider>
</template>
