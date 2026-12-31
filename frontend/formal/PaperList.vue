<script setup>
import {labelKey} from './labelClient'
import {computed,ref,inject,watch,onMounted,onUnmounted,nextTick} from 'vue'
import {ElConfigProvider,ElButton,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElRadioGroup,ElRadioButton,ElDatePicker} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import {Search,Document,Tickets} from '@element-plus/icons-vue'
import {receiving,restoreSite,paperRows,filterRows,urgency,newFilters,beijing} from './paperRows'
import {areas,operations} from '../../backend/src/permission'
const props=defineProps({data:Object,filters:Object,other:Array,compact:Boolean,selected:String})
const emit=defineEmits(['open','go','inspect'])
const f=props.filters
const home=computed(()=>props.data.paper)
const sites=computed(()=>home.value?.sites??[])
const showSite=computed(()=>receiving(home.value).showSite)
restoreSite(f,home.value,showSite.value)
const hasSites=computed(()=>!!sites.value.length)
const all=computed(()=>paperRows(home.value))
const mine=computed(()=>all.value.filter(r=>r.mine))
const due=computed(()=>mine.value.filter(r=>r.initial?.flow?.labelDue&&r.status==='待贴标'))
const shared=computed(()=>all.value.filter(r=>r.shared))
const scope=computed(()=>f.scope==='mine'?mine.value:f.scope==='shared'?shared.value:all.value)
const options=values=>Array.from(new Set(values.filter(Boolean)))
const matches=computed(()=>filterRows(all.value,f))
const statuses=computed(()=>['全部','未检','检验中','草稿','来源待核实','已建批',
  ...['待贴标','待复检','待人工核对','待处置','待签核'].filter(s=>s===f.status||all.value.some(r=>r.status===s))])
const rowsFor=s=>s==='全部'?matches.value:matches.value.filter(r=>r.status===s)
const rows=computed(()=>rowsFor(f.status))
const extra=computed(()=>props.other.filter(r=>(f.scope!=='mine'||r.op)&&
  [r.progress,r.result,areas[r.area],operations[r.op]].some(v=>v?.toLowerCase().includes(f.otherSearch?.trim().toLowerCase()||''))))
const table=ref()
const labels=inject(labelKey)
const checked=ref([])
const picking=computed(()=>f.status==='待贴标')
const canMark=r=>!!r.initial?.labeling?.target&&r.status==='待贴标'
const showLabels=computed(()=>rows.value.some(canMark))
watch([()=>f.scope,()=>f.status,()=>f.site,()=>f.dates,()=>f.person,()=>f.search,()=>f.supplier,
  ()=>f.legacy,()=>props.data],()=>{
  checked.value=[]
  table.value?.clearSelection()
},{deep:true,flush:'sync'})
const tick=ref(Date.parse(home.value?.now))
let timer,frame
const {top,left}=f
onMounted(async()=>{
  const start=performance.now(),now=tick.value
  timer=setInterval(()=>tick.value=now+performance.now()-start,30000)
  await nextTick()
  // Element Plus computes the scroll range only after the sorted rows lay out.
  frame=requestAnimationFrame(()=>{
    table.value?.doLayout()
    frame=requestAnimationFrame(()=>{
      table.value?.setScrollTop(top)
      table.value?.setScrollLeft(left)
    })
  })
})
onUnmounted(()=>{clearInterval(timer);cancelAnimationFrame(frame)})
function reset(scope=f.scope){
  Object.assign(f,newFilters(scope),{legacy:f.legacy&&scope!=='shared'})
  table.value?.clearSort()
  table.value?.setScrollTop(0)
  table.value?.setScrollLeft(0)
}
function open(row){
  const wrap=table.value?.$el.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')
  if(wrap){f.left=wrap.scrollLeft;f.top=wrap.scrollTop}
  f.selected=row.key
  emit('open',row.draft?.canTake?'take':row.mode,row.issue?{...row.issue,start:row.start}:row)
}
const stamp=v=>beijing(v).slice(0,16)
const color=row=>row.status==='来源待核实'?'warning':row.mode==='known'?'info':'primary'
</script>
<template>
<ElConfigProvider :locale="zhCn">
 <section class="panel recent receipts" :class="{ledger:!compact}" aria-label="来料清单">
  <div v-if="compact&&due.length" class="label-notice" role="status">
    {{due.some(r=>r.initial.flow.reviewed)?'处置结果已生效':'工程和 QE 已签齐'}}，您有 {{due.length}} 批待贴标。
  </div>
  <div class="tools">
    <h2>{{compact?'来料待办':'未完成来料'}}</h2>
    <ElRadioGroup size="small" :model-value="f.scope" @change="reset" aria-label="工作范围">
      <ElRadioButton value="mine">我的工作 {{hasSites?mine.length:''}}</ElRadioButton>
      <ElRadioButton v-if="hasSites" value="shared">共同待检 {{shared.length}}</ElRadioButton>
      <ElRadioButton value="team">团队工作 {{hasSites?all.length:''}}</ElRadioButton>
    </ElRadioGroup>
    <span class="grow"/>
    <ElButton v-if="hasSites&&other.length&&f.scope!=='shared'" size="small" @click="f.legacy=!f.legacy">{{f.legacy?'返回纸单清单':'其他授权记录（'+extra.length+'）'}}</ElButton>
    <ElButton v-if="compact&&data.menu.includes('ledger')" :icon="Document" size="small" @click="emit('go','ledger')">来料检验台账</ElButton>
    <ElButton v-if="data.menu.includes('reports')" :icon="Tickets" size="small" @click="emit('go','reports')">{{hasSites?'历史报告查询':'历史报告'}}</ElButton>
  </div>
  <template v-if="hasSites&&!(f.legacy&&other.length)">
   <div class="tools">
    <ElRadioGroup size="small" v-model="f.status" aria-label="检验状态">
      <ElRadioButton v-for="s in statuses" :key="s" :value="s">{{s}} {{rowsFor(s).length}}</ElRadioButton>
    </ElRadioGroup>
    <ElInput v-model="f.search" :prefix-icon="Search" placeholder="单号、批次、料号、品名或供应商" clearable/>
   </div>
   <div class="tools">
    <ElDatePicker v-model="f.dates" type="daterange" value-format="YYYY-MM-DD" size="small" start-placeholder="来料起日" end-placeholder="来料止日" range-separator="至"/>
    <ElSelect v-if="showSite" v-model="f.site" clearable size="small" aria-label="收货厂区" placeholder="全部厂区">
      <ElOption v-for="s in sites" :key="s.code" :value="s.code" :label="s.name"/>
    </ElSelect>
    <ElSelect v-model="f.supplier" clearable filterable size="small" aria-label="筛选供应商" placeholder="全部供应商">
      <ElOption v-for="s in options(scope.map(r=>r.paper.supplier))" :key="s" :value="s"/>
    </ElSelect>
    <ElSelect v-if="f.scope==='team'" v-model="f.person" clearable filterable size="small" aria-label="经办人" placeholder="全部经办人">
      <ElOption v-for="s in options(scope.map(r=>r.by))" :key="s" :value="s"/>
    </ElSelect>
    <ElButton size="small" @click="reset()">重置筛选</ElButton>
   </div>
   <div class="tools" v-if="picking">
     <small>{{checked.length?'已选 '+checked.length+' 批，按各批应贴标签确认。':'仅勾选本人已实际贴标的批次。'}}</small>
     <ElButton type="success" size="small" :disabled="!checked.length||labels.locked||labels.stale"
       @click="labels.mark(rows,checked)">批量确认已贴标</ElButton>
   </div>
   <ElTable :data="rows" ref="table" @selection-change="items=>checked=items" row-key="key" :max-height="compact?414:620" :default-sort="f.sort.prop?f.sort:undefined"
     @sort-change="({prop,order})=>f.sort=order?{prop,order}:{}" @scroll="({scrollLeft,scrollTop})=>{f.top=scrollTop;f.left=scrollLeft}"
     :row-class-name="({row})=>row.key===f.selected?'current-row':''"
     :empty-text="f.search.trim()?'当前范围没有匹配记录，请核对筛选条件或在开始来料检验中核对收货单号':'当前范围无匹配纸单，可切换工作范围或重置筛选'">
    <ElTableColumn v-if="picking" type="selection" width="46" fixed :selectable="canMark"/>
    <ElTableColumn prop="paper.number" label="收货单号" min-width="134" sortable fixed/>
    <ElTableColumn v-if="showSite" prop="site.name" label="收货厂区" min-width="122" sortable/>
    <ElTableColumn prop="paper.lot" label="来料批次" min-width="118" sortable/>
    <ElTableColumn prop="paper.code" label="料号" min-width="116" sortable/>
    <ElTableColumn prop="name" label="品名" sortable min-width="105"><template #default="{row}">{{row.name||'—'}}</template></ElTableColumn>
    <ElTableColumn prop="paper.supplier" label="供应商" min-width="128" sortable/>
    <ElTableColumn prop="paper.quantity" label="数量" width="86" align="right" sortable/>
    <ElTableColumn prop="status" label="检验状态" min-width="119" sortable><template #default="{row}">
      <ElTag size="small" :type="color(row)">{{row.status}}</ElTag>
      <b v-if="row.status==='待贴标'&&row.initial?.labeling?.label"> {{row.initial.labeling.label}}</b>
      <small v-if="row.initial">{{row.initial.decision}}{{row.initial.flow?.effective?' · '+row.initial.flow.effective:''}}</small>
      <small v-else-if="row.draft?.saved">{{row.draft.filled}} / {{row.draft.total}} 格</small>
    </template></ElTableColumn>
    <ElTableColumn prop="by" label="经办人" min-width="106" sortable><template #default="{row}">{{row.by||'共同待检'}}</template></ElTableColumn>
    <ElTableColumn prop="due" label="初检截止" min-width="158" sortable><template #default="{row}">
      <template v-if="row.due">{{stamp(row.due)}}
        <ElTag v-if="!row.initial&&urgency(row.due,tick)" size="small" :type="Date.parse(row.due)<tick?'danger':'warning'">{{urgency(row.due,tick)}}</ElTag>
      </template><span v-else>—</span>
    </template></ElTableColumn>
    <ElTableColumn prop="paper.received" label="来料日期" min-width="120" sortable/>
    <ElTableColumn v-if="!compact" prop="started" label="进入初检" min-width="158" sortable><template #default="{row}">{{row.started?stamp(row.started):'—'}}</template></ElTableColumn>
    <ElTableColumn v-if="!compact" prop="saved" label="首次保存" min-width="158" sortable><template #default="{row}">{{row.saved?stamp(row.saved):'—'}}</template></ElTableColumn>
    <ElTableColumn v-if="!compact" label="草稿保存时间" min-width="158"><template #default="{row}">{{row.draft?.saved?stamp(row.draft.saved):'—'}}</template></ElTableColumn>
    <ElTableColumn label="操作" :width="showLabels?204:all.some(r=>r.draft?.canTransfer)?180:112" fixed="right" align="center"><template #default="{row}">
      <div class="buttons">
      <ElButton v-if="canMark(row)" type="success" size="small" :disabled="labels.locked||labels.stale"
        @click="labels.mark(rows,[row])">确认已贴标</ElButton>
      <small v-if="!row.action&&!canMark(row)">无查阅权限</small>
      <ElButton v-if="row.action" :disabled="labels.locked" size="small" :type="row.action.startsWith('查看')?'default':'primary'" @click="open(row)">{{row.action}}</ElButton>
      <ElButton v-if="row.draft?.canTransfer" size="small" @click="f.selected=row.key;emit('open','transfer',row)">转交</ElButton>
      </div>
    </template></ElTableColumn>
   </ElTable>
   <small>共 {{rows.length}} 单 · 北京时间 · 已建批仍待检验完成。</small>
  </template>
  <small v-else-if="!hasSites">当前范围暂无可查收货厂区。</small>
  <template v-if="other.length&&(!hasSites||f.legacy)">
    <div class="tools extra">
      <b>其他授权记录</b><small>独立查阅，不计入纸单数量</small>
      <ElInput v-model="f.otherSearch" clearable :prefix-icon="Search" placeholder="搜索进度、结论或待办事项"/>
    </div>
    <ElTable :data="extra" max-height="260" empty-text="当前范围没有匹配记录" :row-class-name="({row})=>row.id===selected?'current-row':''">
      <ElTableColumn label="业务" min-width="108"><template #default="{row}">{{areas[row.area]}}</template></ElTableColumn>
      <ElTableColumn label="进度" prop="progress" min-width="156"/>
      <ElTableColumn label="结论" prop="result" min-width="96"/>
      <ElTableColumn label="待办事项" min-width="110"><template #default="{row}">{{operations[row.op]||'—'}}</template></ElTableColumn>
      <ElTableColumn label="操作" width="112" fixed="right" align="center"><template #default="{row}"><ElButton size="small" @click="emit('inspect',row)">查看明细</ElButton></template></ElTableColumn>
    </ElTable>
  </template>
 </section>
</ElConfigProvider>
</template>
<style scoped>
.label-notice{padding:8px 12px;margin-bottom:10px;border-radius:6px;background:#e7f7f2;color:#076a56}
.buttons{display:flex;align-items:center;gap:6px}
.receipts :deep(.el-table .buttons .el-button+.el-button){min-width:54px;margin-left:0}
.receipts{box-sizing:border-box;width:100%;max-width:none;margin:0;min-width:0;padding:16px;background:white;border:1px solid #dce6f0;border-radius:10px}
.ledger{margin:18px auto;max-width:1660px;width:calc(100% - 32px)}
.receipts :deep(.el-table .el-button.el-button--small){height:24px;min-width:83px;padding:5px 8px;color:var(--el-button-text-color);text-decoration:none}
.receipts :deep(.el-table .el-button.el-button--small:hover){color:var(--el-button-hover-text-color)}
.receipts :deep(.el-table .cell){line-height:21px;overflow-wrap:anywhere}
.tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
.tools .el-button{margin:0}.tools .el-input{flex:1;min-width:min(100%,270px);max-width:400px;margin-left:auto}
.tools .el-select{width:142px}.tools :deep(.el-date-editor){max-width:248px;min-width:230px;flex:0 1 248px}
.extra{margin-top:18px;padding-top:14px;border-top:1px solid #dce6ef}
.grow{flex:1}
h2{margin:0;font-size:16px}
small{display:block;color:#57718a;font-weight:400;font-size:13px;margin-top:6px}
.receipts :deep(.el-table){--el-table-header-bg-color:#f3f7fc;--el-table-header-text-color:#385575;font-size:14px}
</style>
