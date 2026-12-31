<script setup>
import {toRef,ref,shallowRef,computed,nextTick,watch,onMounted,onUnmounted} from 'vue'
import {ElTable,ElTableColumn,ElButton,ElInput,ElSelect,ElOption,ElDatePicker,ElPagination,ElTag} from 'element-plus'
import {Search} from '@element-plus/icons-vue'
import {beijing} from './paperRows'
import {readWithFlow} from './flow01Client'
import InitialReport from './InitialReport.vue'

const props=defineProps(['call','state'])
const state=props.state
const rows=shallowRef([]),report=shallowRef(),table=ref(),problem=ref(''),busy=ref(false)
const query=toRef(state,'query',''),supplier=toRef(state,'supplier',''),inspector=toRef(state,'inspector','')
const dates=toRef(state,'dates',[]),status=toRef(state,'status',''),page=toRef(state,'page',1)
const unique=values=>Array.from(new Set(values))
const filtered=computed(()=>rows.value.filter(r=>{
  const date=beijing(r.submitted).slice(0,10),p=r.paper
  return (!supplier.value||supplier.value===p.supplier)&&(!inspector.value||inspector.value===r.inspector)&&
    (!status.value||status.value===r.status)&&(!dates.value?.length||date>=dates.value[0]&&date<=dates.value[1])&&
    [r.number,p.number,p.lot,p.code,r.name].some(s=>s.toLowerCase().includes(query.value.trim().toLowerCase()))
}))
watch([query,supplier,inspector,dates,status],()=>{page.value=1})
const selected=toRef(state,'selected','')
let seq=0
async function refresh(){
  const n=++seq
  busy.value=true;problem.value=''
  const id=state.detail
  report.value=undefined
  rows.value=[]
  try{
    const list=await readWithFlow(props.call,'initialList')
    if(n!==seq)return
    rows.value=list.items
    page.value=Math.min(page.value,Math.ceil(filtered.value.length/10)||1)
    if(id)await open(id,true)
  }catch(e){if(n===seq)problem.value=e.message||'报告读取失败，请重新读取'}
  finally{if(n===seq)busy.value=false}
}
async function open(id,refreshing=false){
  const n=++seq
  if(!refreshing){
    state.scroll=window.scrollY
    state.left=table.value?.$el.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')?.scrollLeft??0
  }
  busy.value=true;problem.value=''
  try{
    const data=await readWithFlow(props.call,'initialRead',{id})
    if(n!==seq)return
    state.detail=selected.value=id
    report.value=data
    if(!refreshing)window.scrollTo(0,0)
  }catch(e){
    if(n===seq){
      state.detail=null
      rows.value=[]
      problem.value=e.status===403?'授权已变化，请重新查询':e.message||'详情读取失败，请重新查询'
    }
  }finally{if(n===seq)busy.value=false}
}
async function back(){
  state.detail=null
  report.value=undefined
  // A remounted detail may not yet have a valid result set to return to.
  if(busy.value||problem.value)await refresh()
  if(problem.value)return
  await nextTick()
  table.value?.setScrollLeft(state.left??0)
  window.scrollTo(0,state.scroll??0)
}
defineExpose({back})
onMounted(refresh)
onUnmounted(()=>{seq++})
</script>
<template>
 <section class="initial-history">
  <h2 v-if="report">{{report.name}} · IQC 检验报告 <ElTag type="info">只读查询</ElTag></h2>
  <div v-if="problem" role="alert">{{problem}} <ElButton @click="refresh">重新查询</ElButton></div>
  <div v-if="!report&&!problem" class="results">
   <div class="filters">
    <ElDatePicker v-model="dates" type="daterange" value-format="YYYY-MM-DD" start-placeholder="检验起日" end-placeholder="检验止日" style="max-width:270px"/>
    <ElInput v-model="query" :prefix-icon="Search" aria-label="搜索历史报告" placeholder="单号、批次、报告号、料号或品名" clearable/>
    <ElSelect v-model="supplier" filterable clearable placeholder="全部供应商"><ElOption v-for="s in unique(rows.map(r=>r.paper.supplier))" :key="s" :value="s"/></ElSelect>
    <ElSelect v-model="inspector" clearable placeholder="全部检验员"><ElOption v-for="s in unique(rows.map(r=>r.inspector))" :key="s" :value="s"/></ElSelect>
    <ElSelect v-model="status" :persistent="false" clearable placeholder="全部进度"><ElOption v-for="s in ['待贴标','待处置','待签核','待复检','已完成','待人工核对']" :key="s" :value="s"/></ElSelect>
    <small>{{busy?'读取中…':'共 '+filtered.length+' 份初检报告'}}</small>
   </div>
   <ElTable v-if="!busy||rows.length" ref="table" row-key="id" :row-class-name="({row})=>row.id===selected?'selected':''"
      :data="filtered.slice((page-1)*10,page*10)" :empty-text="busy?'正在读取报告':'没有匹配的正式检验报告'">
    <ElTableColumn label="检验时间" min-width="158"><template #default="{row}">{{beijing(row.submitted)}}</template></ElTableColumn>
    <ElTableColumn label="初检报告号" prop="number" min-width="145"/>
    <ElTableColumn label="收货单号" prop="paper.number" min-width="136"/>
    <ElTableColumn label="收货厂区" prop="siteName" min-width="125"/>
    <ElTableColumn label="料号" prop="paper.code" min-width="108"/>
    <ElTableColumn label="品名" prop="name" min-width="120"/>
    <ElTableColumn label="供应商" prop="paper.supplier" min-width="126"/>
    <ElTableColumn label="检验员" prop="inspector" min-width="98"/>
    <ElTableColumn label="初检结论" prop="decision" width="88"/>
    <ElTableColumn label="有效处置" width="105"><template #default="{row}">{{row.effective||'—'}}</template></ElTableColumn>
    <ElTableColumn label="进度" prop="status" width="92"/>
    <ElTableColumn label="操作" width="112" fixed="right" align="center"><template #default="{row}">
      <ElButton size="small" :disabled="busy" @click="open(row.id)">查看报告</ElButton>
    </template></ElTableColumn>
   </ElTable>
   <ElPagination v-if="filtered.length>10" v-model:current-page="page" :page-size="10" :total="filtered.length" layout="prev,pager,next"/>
  </div>
  <InitialReport v-if="report" :report="report"/>
 </section>
</template>
<style scoped>
.initial-history{box-sizing:border-box;padding:0 18px;background:transparent;max-width:1680px;margin:16px auto;min-width:0;color:#173553}
.initial-history h2{font-size:24px;margin:14px 0}.results{background:white;border:1px solid #dce6f0;border-radius:10px;overflow:hidden}
.filters{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.filters,.el-pagination{padding:14px 18px}.filters .el-select{width:142px}.filters .el-input{width:262px}
.initial-history :deep(.selected td){background:#edf6ff}
.initial-history :deep(.el-table){--el-table-header-bg-color:#f3f7fc;--el-table-text-color:#193851;--el-table-header-text-color:#385575}
</style>
