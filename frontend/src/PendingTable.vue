<script setup>
import {computed,inject,ref,watch,onUnmounted,onDeactivated} from 'vue'
import {ElDatePicker,ElButton,ElTable,ElTableColumn,ElTag,ElRadioGroup,ElRadioButton,ElInput,ElSelect,ElOption} from 'element-plus'
import {ElDialog} from './iqcDialog'
import {Search,Tickets,Document,Switch} from '@element-plus/icons-vue'
import {actorKey,isIqc,accounts,progress,isException,currentReport} from './disposition'
import {teamKey,canWork,ownerOf,workMatches,statusOf,workTabs,pendingLabel,inspectionAction,last,summary,pointTitle,readingText} from './iqc'
import {timing,byDeadline,inRange} from './iqcMetrics'
import WorkLog from './WorkLog.vue'
const props=defineProps({batches:Array,compact:Boolean})
const emit=defineEmits(['inspect','go'])
const actor=inject(actorKey),team=inject(teamKey)
const status=ref('全部'),query=ref(''),scope=ref('mine'),person=ref('')
const arrivalDates=ref([]),supplier=ref('')
const now=ref(Date.now()),timer=setInterval(()=>now.value=Date.now(),60000)
onUnmounted(()=>clearInterval(timer))
watch(()=>props.batches,()=>now.value=Date.now())
const clockOf=b=>timing(b,now.value)
const table=ref(),picked=ref([]),target=ref(null)
import {loginKey} from './auth/business'
const auth=inject(loginKey,null)
const permitted=b=>isIqc(actor.value)&&(!auth||auth.binding.visibleBatch('inspect',b))
const iqc=computed(()=>permitted(null)||openRows.value.some(permitted))
const openRows=computed(()=>props.batches.filter(b=>workMatches(b,'全部')))
const mine=computed(()=>openRows.value.filter(b=>canWork(b,actor.value)))
const visible=computed(()=>iqc.value&&scope.value==='mine'?mine.value:openRows.value)
const matches=computed(()=>visible.value.filter(b=>(!supplier.value||supplier.value===b.supplier)&&(!arrivalDates.value?.length||inRange(b.date,arrivalDates.value))&&(!person.value||ownerOf(b)===person.value)&&
  [b.id,b.name,b.code,b.supplier,accounts[ownerOf(b)]||''].some(v=>v.toLowerCase().includes(query.value.trim().toLowerCase()))))
const rowsFor=t=>matches.value.filter(b=>workMatches(b,t))
const rows=computed(()=>rowsFor(status.value).sort((a,b)=>byDeadline(a,b,now.value)))
const tabs=computed(()=>workTabs.filter(s=>['全部','待贴标',status.value].includes(s)||visible.value.some(b=>workMatches(b,s))))
const picking=computed(()=>iqc.value&&status.value==='待贴标')
function clear(){table.value?.clearSelection();picked.value=[];target.value=null}
function reset(){supplier.value='';arrivalDates.value=[];scope.value='mine';status.value='全部';person.value='';query.value='';clear()}
defineExpose({reset})
watch(actor,reset)
watch(scope,()=>{status.value='全部';person.value='';clear()})
watch([supplier,arrivalDates,query,person,status,()=>props.batches],clear)
onDeactivated(clear)
function mark(list){
 if(list.length&&list.every(b=>rows.value.includes(b)&&permitted(b)&&canWork(b,actor.value)&&pendingLabel(b)))team.markLabels(list.map(pendingLabel))
}
const colleague=b=>permitted(b)&&!canWork(b,actor.value)
function operation(b){
 if(colleague(b))return ['接手工作','primary']
 if(!permitted(b))return ['查看记录','default']
 if(pendingLabel(b))return ['确认已贴标','success']
 const state=statusOf(b)
 if(state==='采购复核中')return ['查看进度','default']
 return [inspectionAction(b),state==='待复检'?'warning':['未检','草稿'].includes(state)?'primary':'default']
}
function open(b,byNumber=false){
 if(colleague(b)){target.value=b;return}
 if(!permitted(b)&&!last(b))return
 if(!byNumber&&permitted(b)&&pendingLabel(b))return mark([b])
 const id=permitted(b)&&!byNumber&&statusOf(b)==='待复检'?'@recheck':byNumber&&last(b)?currentReport(b).id:''
 emit('inspect',b,id)
}
async function accept(){
 const updated=await team.handoff(target.value)
 if(!updated)return
 target.value=null
 emit('inspect',updated,statusOf(updated)==='待复检'?'@recheck':'')
}
function count(b){
 const x=summary(b.draft.record.points)
 return '已录 '+(x.count-x.missing)+' / '+x.count
}
const responsible=b=>accounts[ownerOf(b)]?.split(' · ')[1]||'共同待检'
</script>
<template>
<section class="pending-list" :class="{compact}">
  <div class="rowx">
    <h2>{{compact?'来料待办':'未完成来料'}}</h2>
    <ElRadioGroup v-if="iqc" v-model="scope" size="small" aria-label="工作范围">
      <ElRadioButton value="mine">我的工作 {{mine.length}}</ElRadioButton>
      <ElRadioButton value="team">团队工作 {{openRows.length}}</ElRadioButton>
    </ElRadioGroup>
    <span class="flex"></span>
    <ElButton v-if="compact" size="small" :icon="Document" @click="emit('go','ledger')">来料检验台账</ElButton>
    <ElButton v-if="!auth||auth.binding.keys.has('reports')" size="small" :icon="Tickets" @click="emit('go','reports')">历史报告查询</ElButton>
  </div>
  <div class="rowx filterbar">
    <ElRadioGroup v-model="status" aria-label="待办状态" size="small">
      <ElRadioButton v-for="s in tabs" :key="s" :value="s">{{s}} {{rowsFor(s).length}}</ElRadioButton>
    </ElRadioGroup>
    <ElSelect v-if="scope==='team'" v-model="person" aria-label="经办人" placeholder="全部经办人" clearable style="width:145px">
      <ElOption v-for="id in ['iqc','iqc2','leader']" :key="id" :value="id" :label="accounts[id]"/>
    </ElSelect>
    <ElInput v-model="query" :prefix-icon="Search" clearable :aria-label="compact?'工作台批次查询':'查询来料'" placeholder="批次、料号、品名或供应商"/>
  </div>
  <div class="rowx range-tools">
    <ElDatePicker v-model="arrivalDates" type="daterange" size="small" value-format="YYYY-MM-DD" range-separator="至" start-placeholder="来料起日" end-placeholder="来料止日" style="max-width:249px"/>
    <ElSelect v-model="supplier" aria-label="筛选供应商" size="small" clearable filterable placeholder="全部供应商" style="width:148px"><ElOption v-for="s in [...new Set(visible.map(b=>b.supplier))]" :key="s" :value="s"/></ElSelect>
    <small>跨期保留 · 超期优先</small><ElButton size="small" @click="reset">重置筛选</ElButton>
  </div>
  <div v-if="picking" class="rowx label-tools">
   <span>{{picked.length?'已选 '+picked.length+' 批，实际贴标后确认。':'请先勾选实际已贴标的批次，其他经办人的批次须先接手。'}}</span>
   <ElButton type="success" size="small" :disabled="!picked.length" @click="mark(picked)">批量确认已贴标</ElButton>
  </div>
  <ElTable :data="rows" ref="table" row-key="id" :max-height="compact?414:620" @selection-change="picked=$event" empty-text="当前没有匹配的待办，已完成批次请查历史报告。">
    <ElTableColumn v-if="picking" type="selection" width="43" :selectable="b=>permitted(b)&&canWork(b,actor)"/>
    <ElTableColumn label="来料批次" prop="id" min-width="144" sortable fixed show-overflow-tooltip>
      <template #default="{row}"><ElButton size="small" class="batch-link" plain type="primary" :disabled="!permitted(row)&&!last(row)" @click="open(row,true)">{{row.id}}</ElButton></template>
    </ElTableColumn>
    <ElTableColumn label="料号" prop="code" sortable min-width="122"/>
    <ElTableColumn label="品名" prop="name" sortable min-width="86"/>
    <ElTableColumn label="供应商" prop="supplier" sortable min-width="115"/>
    <ElTableColumn label="数量" prop="qty" sortable width="81" align="right"/>
    <ElTableColumn label="经办人" width="96" align="center"><template #default="{row}">{{responsible(row)}}</template></ElTableColumn>
    <ElTableColumn label="初检时效" min-width="175" sortable :sort-method="(a,b)=>byDeadline(a,b,now)">
      <template #default="{row}"><b :class="clockOf(row).kind">{{clockOf(row).label}}</b><small v-if="row.dueAt">截止 {{row.dueAt.slice(5,16)}}</small></template>
    </ElTableColumn>
    <ElTableColumn label="检验状态" :width="compact?101:112" align="center">
      <template #default="{row}"><ElTag size="small" :type="({'待人工核对':'warning','待贴标':'success','未检':'info','待处置':'warning','待复检':'warning','草稿':'warning'})[statusOf(row)]||'primary'">{{row.draft&&!row.reviewUnclear?row.draft.record.type+'草稿':statusOf(row)}}</ElTag>
        <small v-if="statusOf(row)==='待复检'">等待实物返回</small></template>
    </ElTableColumn>
    <ElTableColumn :label="picking?'应贴标签':'检验 / 处置'" align="center" :min-width="compact?94:113">
     <template #default="{row}"><span v-if="row.reviewUnclear">暂停贴标</span>
       <span v-else-if="row.draft">{{count(row)}}</span>
       <b v-else-if="pendingLabel(row)" class="success">{{pendingLabel(row).label}}</b>
       <template v-else>{{currentReport(row)?.decision||'—'}}<small v-if="isException(currentReport(row))">{{progress(currentReport(row)).status}}</small></template>
     </template>
    </ElTableColumn>
    <ElTableColumn label="来料日期" prop="date" width="120" sortable/>
    <ElTableColumn label="建立时间" prop="createdAt" width="154" sortable><template #default="{row}">{{row.createdAt||'未记录'}}</template></ElTableColumn>
    <ElTableColumn label="操作" :width="compact?103:122" fixed="right" align="center">
     <template #default="{row}"><small v-if="!permitted(row)&&!last(row)">尚无正式报告</small><ElButton v-else size="small" :type="operation(row)[1]" class="task-button" @click="open(row)">{{operation(row)[0]}}</ElButton></template>
    </ElTableColumn>
  </ElTable>
  <small class="note">未开始的批次可共同处理。已完成的报告请到历史报告查询查看。挑选、加工贴标后转待复检。</small>
  <ElDialog v-if="target" :model-value="!!target" title="接手工作" class="iqc-lookup" width="min(690px,92vw)" append-to-body @close="target=null">
    <template v-if="target">
      <h3>{{target.id}}　{{target.name}} · {{target.code}}　{{target.supplier}}</h3>
      <div class="handoff">{{accounts[ownerOf(target)]}}　→　{{accounts[actor]}}　<ElTag>{{statusOf(target)}}</ElTag></div>
      <WorkLog :batch="target" expanded/>
      <details v-if="target.draft"><summary>查看草稿 · {{count(target)}}</summary>
       <p>{{target.draft.record.basis}}</p><p v-for="p in target.draft.record.points" :key="p.id">{{pointTitle(p)}}　{{p.values.map(v=>readingText(p,v)).join('　')}}</p>
      </details>
      <p>接手后保留原始记录和草稿，后续操作记在本人名下。原经办人需重新接手才可继续编辑。</p>
    </template>
    <template #footer><ElButton @click="target=null">取消</ElButton><ElButton type="primary" :icon="Switch" @click="accept">确认接手并继续</ElButton></template>
  </ElDialog>
</section>
</template>
<style scoped>
.pending-list :deep(.el-table td .cell){white-space:normal;overflow-wrap:anywhere}
.range-tools{padding-block:5px;flex-wrap:wrap}.soon{color:#a75500}.overdue,.late{color:#bf392f}.onTime{color:#087b6b}
.pending-list{padding-top:14px;overflow:hidden;min-width:0}
.rowx{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:0 16px 12px}
.rowx .el-button+.el-button{margin:0}.flex{flex:1}
.filterbar .el-input{flex:1;min-width:213px;max-width:300px;margin-left:auto}
.label-tools,.handoff{padding:11px 16px;justify-content:space-between;background:#edf6ff;color:#23588b}
.handoff{margin:14px 0;border-radius:6px}.note{padding:12px 17px;border-top:1px solid #e5edf4}
.pending-list :deep(.el-table .task-button){min-width:85px;height:26px;font-size:13px;text-decoration:none;color:white}
.pending-list :deep(.el-table .task-button.el-button--default){background:#f3f5f8;border-color:#d5dfe9;color:#465d74}
.pending-list :deep(.el-table .task-button:not(.el-button--primary,.el-button--success,.el-button--warning)){background:#f3f5f8;border-color:#d5dfe9;color:#465d74}
.pending-list :deep(.el-table .el-table-column--selection .cell){padding:0}
.pending-list :deep(.el-table .cell){line-height:20px}
.pending-list :deep(.el-table .el-button.batch-link){max-width:100%;height:auto;min-height:26px;padding:3px 6px;white-space:normal;overflow-wrap:anywhere}
.pending-list.compact :deep(.el-table .cell){padding-inline:6px}
.pending-list.compact :deep(.el-table td:first-child .cell),.pending-list.compact :deep(.el-table th:first-child .cell){padding-left:12px}
.pending-list.compact :deep(.el-table .el-button.batch-link){font-size:13px}
.pending-list.compact :deep(.el-table small){font-size:12px}
details{margin-top:14px}summary{cursor:pointer}
</style>
