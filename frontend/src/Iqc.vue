<script setup>
import { computed, ref, defineAsyncComponent, onUnmounted } from 'vue'
import { ElButton, ElConfigProvider, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox,
  ElTable, ElTableColumn, ElTabs, ElTabPane, ElTag } from 'element-plus'
import { RefreshLeft, Search, ArrowLeft, DataAnalysis, Document, TrendCharts } from '@element-plus/icons-vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { demoBatches, key, last, finalOf, tone, statusOf, pending, clone } from './iqc'
import Report from './Report.vue'

const QualityBoard = defineAsyncComponent(()=>import('./quality/QualityBoard.vue'))
const QeShell = defineAsyncComponent(()=>import('./qe/QeShell.vue'))
function boardRoute() {
  if(location.hash==='#/iqc/workbench') return 'workbench'
  if(/^#\/qe(?:\/(?:projects|verify|ledger(?:\/[A-Za-z0-9_-]+)?))?$/.test(location.hash)) return location.hash
  if(location.hash==='#/boards') return 'home'
  if(location.hash==='#/qe/board') return 'qe'
  const match=location.hash.match(/^#\/iqc\/board(?:\/([ABCD]))?$/)
  return match ? match[1] || 'B' : ''
}
const board=ref(boardRoute())
function go(view){
  const routes={workbench:'/iqc/workbench',ledger:'/iqc',home:'/boards',qe:'/qe/board',desk:'/qe'}
  location.hash=routes[view]||'/iqc/board/'+view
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
function inspect(batch){
  fromDesk.value=true
  selected.value=batch.id
  incoming.value=batches.value.some(b=>b.id===batch.id)?null:batch
  go('ledger')
}
function clearSelection(){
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
function save(record, index) {
  const next = clone(batches.value)
  if(incoming.value){
    // 纸单与初检同时保存，退出未保存的报告不会产生待检批次。
    const {seed,...batch}=clone(incoming.value)
    next.unshift(batch)
  }
  const records = next.find(b => b.id===selected.value).records
  if (index===undefined) records.push(clone(record))
  else records[index].engineering = clone(record)
  if (!persist(next)) return
  incoming.value=null
  filter.value='全部'
  report.value.view(index ?? records.length-1)
  ElMessage.success(index===undefined ? record.type + '已另存，可在记录中回查' : '工程签核结果已补录')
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
    <KeepAlive>
      <QeShell v-if="board.startsWith('#/qe')||board==='qe'" :path="board" @go="go"/>
      <QualityBoard v-else-if="board && board!=='home'" :view="board" :batches="batches" @inspect="inspect" @go="go"/>
    </KeepAlive>
    <template v-if="board==='home'">
      <header class="top"><div class="container brand">
        <img src="/gs.svg" width="34" alt=""><strong>GS QMS</strong>
        <span class="company">品质工作台</span><span class="local">本地演示</span>
        <ElButton text @click="go('workbench')">IQC 工作台</ElButton>
        <ElButton text @click="go('desk')">QE 工作台</ElButton>
        <ElButton text :icon="Document" @click="go('ledger')">来料检验台账</ElButton>
      </div></header>
      <main class="container">
        <div class="page-title"><h1>品质看板</h1><span>按业务选择，分别统计和追溯</span></div>
        <div class="board-links">
          <section><h2>IQC 来料品质</h2><p>供应商趋势、同料号对比、尺寸分布与配合分析</p>
            <ElButton type="primary" :icon="DataAnalysis" @click="go('B')">IQC 来料品质</ElButton>
            <ElButton @click="go('D')">配合分析</ElButton>
          </section>
          <section><h2>QE 项目问题</h2><p>项目进度、阶段结案率、A 级未结问题和验证记录</p>
            <ElButton type="primary" :icon="TrendCharts" @click="go('qe')">QE 项目问题</ElButton>
          </section>
        </div>
      </main>
    </template>
    <template v-if="!board">
    <header class="top"><div class="container brand">
      <img src="/gs.svg" alt="" width="34"><strong>GS QMS</strong>
      <span class="company">IQC　来料检验</span>
      <ElButton text @click="go('workbench')">IQC 工作台</ElButton>
      <ElButton text @click="go('desk')">QE 工作台</ElButton>
      <ElButton text :icon="DataAnalysis" @click="go('home')">品质看板</ElButton>
      <span class="local">本地演示</span>
      <ElButton :icon="RefreshLeft" text @click="reset">重置演示</ElButton>
    </div></header>
    <main class="container">
      <template v-if="!active">
        <div class="page-title"><h1>来料检验台账</h1>
          <span>共 {{ batches.length }} 批来料</span>
          <ElButton type="primary" plain :icon="DataAnalysis" style="margin-left:auto" @click="go('B')">IQC 品质看板</ElButton>
        </div>
        <section class="ledger">
          <div class="tools">
            <ElTabs v-model="filter" aria-label="检验状态">
              <ElTabPane v-for="tab in ['全部','未检',pending,'已检']" :key="tab" :name="tab">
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
              <template #default="{row}"><ElTag :type="tone(statusOf(row))">{{ statusOf(row) }}</ElTag></template>
            </ElTableColumn>
            <ElTableColumn label="记录数" align="center" min-width="81">
              <template #default="{row}">{{ row.records.length }}</template>
            </ElTableColumn>
            <ElTableColumn label="最近结论" min-width="110" align="center">
              <template #default="{row}"><b :class="tone(finalOf(last(row)))">{{ finalOf(last(row))===pending ? '待签核' : finalOf(last(row)) || '—' }}</b></template>
            </ElTableColumn>
            <ElTableColumn label="操作" align="center" width="130" fixed="right">
              <template #default="{row}">
                <ElButton :type="!last(row) ? 'primary' : 'default'" @click="selected=row.id">{{ !last(row) ? '开始检验' : statusOf(row)===pending ? '补录签核' : '查看记录' }}</ElButton>
              </template>
            </ElTableColumn>
          </ElTable>
        </section>
        <footer>演示记录仅保存在当前浏览器</footer>
      </template>
      <template v-else>
        <ElButton class="back" text :icon="ArrowLeft" @click="back">{{fromDesk?'返回 IQC 工作台':'返回来料台账'}}</ElButton>
        <Report ref="report" :batch="active" @save="save" />
      </template>
    </main>
    </template>
  </ElConfigProvider>
</template>

<style scoped>
.board-links {display:grid;grid-template-columns:repeat(2,1fr);gap:20px}
.board-links section {padding:30px}
.board-links h2 {margin-bottom:10px;font-size:21px}
</style>
