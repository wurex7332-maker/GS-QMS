<script setup>
import {computed,ref,onDeactivated,inject,watch} from 'vue'
import {ElAutocomplete,ElButton,ElIcon,ElDialog,ElForm,ElFormItem,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElRadioGroup,ElRadioButton} from 'element-plus'
import {Plus,Search,ArrowDown,ArrowRight,Document,TrendCharts,DataAnalysis,Histogram,Operation} from '@element-plus/icons-vue'
import {demoBatches,excelRows,last,statusOf,tone,point,receiptBatch,supplierOptions,inspectionAction,workTabs,workMatches,pendingLabel} from '../iqc'
import {lots,categories,colors,batchSummary,parts,mm,vendors} from './samples'
import {score,points,coverageText} from './performance'

import {actorKey,tasksFor,progress,isException} from '../disposition'
const actor=inject(actorKey)
const tasks=computed(()=>actor.value==='iqc'?[]:tasksFor(props.batches,actor.value))
const props=defineProps({batches:Array,weights:Array,scope:Object})
const emit=defineEmits(['inspect','go','mark-labels'])
const query=ref(''),status=ref('全部')
const matched=computed(()=>props.batches.filter(b=>[b.id,b.code,b.name,b.supplier].some(v=>v.toLowerCase().includes(query.value.trim().toLowerCase()))))
const rowsFor=s=>matched.value.filter(b=>workMatches(b,s))
const rows=computed(()=>rowsFor(status.value))
const tabs=computed(()=>workTabs.filter(s=>['全部','待贴标',status.value].includes(s)||props.batches.some(b=>workMatches(b,s))))
const picking=computed(()=>actor.value==='iqc'&&status.value==='待贴标')
const table=ref(),picked=ref([])
function clearPicked(){
  table.value?.clearSelection()
  picked.value=[]
}
watch([query,status,actor,()=>props.batches],clearPicked)
onDeactivated(clearPicked)
function mark(selection){
  if(actor.value!=='iqc'||!selection.length||selection.some(b=>!rows.value.includes(b)||!pendingLabel(b)))return
  emit('mark-labels',selection.map(pendingLabel))
}
const stats=computed(()=>{
  const {dates,item,ids}=props.scope
  return batchSummary(lots.filter(l=>l.date>=dates[0]&&l.date<=dates[1]&&ids.includes(l.vendor)&&(item===-1||item===l.part)))
})
const links=[
  ['A','供应商趋势','月度对比、评分与单家报告',TrendCharts],
  ['B','同料号对比','比较不同供应商的同一检验点',DataAnalysis],
  ['C','尺寸分析','查看分布、超差读数与样品',Histogram],
  ['D','配合分析','查看两件配合的间隙与过盈',Operation]
]
const templates=demoBatches()
const dialog=ref(false),code=ref(''),lot=ref(''),qty=ref(''),attempted=ref(false)
const template=computed(()=>templates.find(b=>b.code===code.value))
const supplier=ref('')
const directory=vendors.map(v=>v.name)
function suggestSuppliers(text,show){
  show(supplierOptions(props.batches,code.value,directory,text))
}
watch(code,()=>{supplier.value=''})
const duplicate=computed(()=>props.batches.find(b=>b.id.toLowerCase()===lot.value.trim().toLowerCase()))
const validQty=computed(()=>/^\d+$/.test(qty.value.trim())&&Number.isSafeInteger(+qty.value)&&+qty.value>0)
function start(){
  code.value=supplier.value=lot.value=qty.value=''
  attempted.value=false
  dialog.value=true
}
function inspect(batch){
  dialog.value=false
  emit('inspect',batch)
}
function enter(){
  attempted.value=true
  if(!template.value||!supplier.value.trim()||duplicate.value||!lot.value.trim()||!validQty.value)return
  const batch=receiptBatch(template.value,{lot:lot.value,qty:qty.value,supplier:supplier.value})
  if(!batch.isNew){
    const match=parts.find(p=>p.code===batch.code&&batch.drawing.endsWith(p.version+'版'))
    batch.seed=match?match.points.map((p,i)=>({...point(i+1,p.position+' · '+p.name,mm(p,2),mm(p,10),p.tool),no:p.number})):excelRows(batch)
  }
  status.value='全部'
  query.value=''
  inspect(batch)
}
onDeactivated(()=>dialog.value=false)
</script>
<template>
  <div class="iqc-work">
    <div class="desk-main">
      <div v-if="tasks.length||actor!=='iqc'" class="panel iqc-queue">
        <div class="between"><h2>我的待办 · {{tasks.length}}</h2><small>按当前演示账号显示</small></div>
        <small v-if="!tasks.length">{{actor==='buyer'?'可从异常报告发起特别申请，已完成批次请查来料检验台账。':'暂无待处理事项，可在来料检验台账查阅原报告。'}}</small>
        <div class="task-row" v-for="t in tasks" :key="t.record.id">
          <b>{{t.batch.id}} · {{t.batch.name}}</b>
          <span>{{t.batch.code}}　{{progress(t.record).result}}</span>
          <ElTag>{{t.task}}</ElTag>
          <ElButton type="primary" link @click="emit('inspect',t.batch,t.record.id)">打开报告 →</ElButton>
        </div>
      </div>
      <div v-if="actor==='iqc'" class="panel start-panel">
        <div>
          <span class="start-label">工作待办　/　纸质收货单</span>
          <h2>来料检验</h2>
          <p>按料号调出模板，按收货单确认本批供应商。</p>
          <ElButton type="primary" :icon="Plus" size="large" @click="start">开始来料检验</ElButton>
        </div>
        <svg viewBox="0 0 356 146" aria-label="主轴尺寸示意" role="img">
          <defs>
            <linearGradient id="shaft" x2="0" y2="1"><stop stop-color="#aecfeb"/><stop offset=".4" stop-color="white"/><stop offset="1" stop-color="#aacde9"/></linearGradient>
          </defs>
          <g fill="none" stroke="#4186ba" stroke-width="1.2">
            <path d="M24 62h56V53h28V39h30v10h124v9h52l6 5v18l-6 6h-52v9H138v10h-30V92H80V83H24l-5-5V67z" fill="url(#shaft)"/>
            <path d="M24 62v21m16-21v21m8-21v21m32-30v39m22-39v39m6-53v67m7-67v67m17-67v67m6-57v47m8-47v47m108-47v47m8-38v29m52-29v29"/>
            <path stroke-dasharray="10 4 2 4" d="M5 72h338"/>
            <path stroke-width=".9" d="M19 86v48m301-44v44m-301-7h105m92 0h104M108 34V10m30 32V10m-30 9h57M15 62H4m11 21H4m5-21v21"/>
            <path d="M19 127l7-2v4zM320 127l-7-2v4z" fill="#4186ba"/>
            <path d="M228 49l30-30h86" stroke="#087e74"/><circle cx="228" cy="49" r="3" fill="#087e74"/>
          </g>
          <g font-size="12" fill="#245d8e" font-family="Consolas"><text x="135" y="131">50 ± 0.10</text><text x="170" y="23">3 ± 0.03</text><text x="266" y="14" fill="#087e74">Φ10 ± 0.02</text></g>
        </svg>
      </div>
      <div class="panel recent">
        <div class="between">
          <h2>来料待办</h2>
          <ElButton type="primary" link :icon="Document" @click="emit('go','ledger')">来料检验台账 →</ElButton>
        </div>
        <div class="between desk-tools">
          <ElRadioGroup v-model="status" aria-label="待办状态">
            <ElRadioButton v-for="s in tabs" :key="s" :value="s">{{s}} {{rowsFor(s).length}}</ElRadioButton>
          </ElRadioGroup>
          <ElInput v-model="query" :prefix-icon="Search" clearable aria-label="工作台批次查询" placeholder="查批次、料号、品名或供应商"/>
        </div>
        <div v-if="picking" class="between label-tools">
          <span>已选 <b>{{picked.length}}</b> 批　请在实际贴标后确认</span>
          <ElButton type="primary" :disabled="!picked.length" @click="mark(picked)">批量确认已贴标</ElButton>
        </div>
        <ElTable ref="table" :data="rows" row-key="id" max-height="391" empty-text="暂无匹配的待办，已完成批次请查来料检验台账。" @selection-change="picked=$event">
          <ElTableColumn v-if="picking" type="selection" width="45" align="center"/>
          <ElTableColumn label="来料批次" min-width="150" show-overflow-tooltip>
            <template #default="{row}">
              <ElButton v-if="pendingLabel(row)" link type="primary" @click="inspect(row)">{{row.id}}</ElButton>
              <b v-else>{{row.id}}</b><small>{{row.date}}</small>
            </template>
          </ElTableColumn>
          <ElTableColumn label="零件 / 料号" min-width="102">
            <template #default="{row}"><b>{{row.name}}</b><small>{{row.code}}</small></template>
          </ElTableColumn>
          <ElTableColumn label="供应商" prop="supplier" min-width="85"/>
          <ElTableColumn label="数量 / 件" prop="qty" width="84" align="right"/>
          <ElTableColumn v-if="status==='待贴标'" label="应贴标签" width="105" align="center">
            <template #default="{row}"><ElTag :type="progress(last(row)).label==='合格标'?'success':'warning'">{{progress(last(row)).label}}</ElTag></template>
          </ElTableColumn>
          <ElTableColumn v-else label="检验状态" width="123" align="center">
            <template #default="{row}"><ElTag :type="tone(statusOf(row))">{{row.draft ? row.draft.record.type+'草稿' : statusOf(row)}}</ElTag>
              <small v-if="row.draft">{{row.draft.savedAt.slice(5)}}</small>
              <small v-else-if="pendingLabel(row)">{{pendingLabel(row).label}}</small></template>
          </ElTableColumn>
          <ElTableColumn label="检验 / 处置" width="112" align="center">
            <template #default="{row}">{{last(row)?.decision||'—'}}<small v-if="isException(last(row))">{{progress(last(row)).status}}</small></template>
          </ElTableColumn>
          <ElTableColumn label="操作" width="110" fixed="right" align="center">
            <template #default="{row}">
              <ElButton v-if="actor==='iqc'&&pendingLabel(row)" link type="primary" @click="mark([row])">确认已贴标</ElButton>
              <ElButton v-else :disabled="actor!=='iqc'&&!last(row)" link type="primary" @click="inspect(row)">{{actor==='iqc'?inspectionAction(row):'查看记录'}}</ElButton>
            </template>
          </ElTableColumn>
        </ElTable>
        <small class="desk-note">{{picking?'点击批次查看报告。确认后移出待办，可在台账回查，未自动放行。':'仅显示未完成批次。已贴标记录请查来料检验台账。'}}</small>
      </div>
    </div>
    <div class="panel desk-board">
      <div class="between"><h2>供应商品质</h2><ElButton link type="primary" @click="emit('go','A')">查看趋势 →</ElButton></div>
      <div class="desk-summary">
        <div class="between"><div><b>综合得分 · {{scope.ids.length}} 家</b><small>{{scope.item===-1?scope.types.join(' / ')||'全部品类':parts[scope.item].code}}　{{coverageText(scope.dates)}}</small></div>
          <div class="score">{{points(score(stats,weights))}}<span> 分</span></div></div>
        <div class="between"><span>已定案　{{stats.n}} 批</span><span>未定案　{{stats.pending}} 批</span></div>
      </div>
      <div v-for="(c,i) in categories" :key="c" class="desk-rate">
        <span>{{c}}率</span>
        <div><i :style="{width:stats.n?stats.rates[i]:'0%',background:colors[i]}"/></div>
        <small>{{stats.counts[i]}} 批</small><b>{{stats.rates[i]}}</b>
      </div>
      <small class="scope-hint">与供应商趋势共用筛选和评分，独立模拟样本。</small>
      <h2 class="desk-title">IQC 品质看板</h2>
      <ElButton v-for="[id,name,hint,icon] in links" :key="id" text class="board-link" @click="emit('go',id)">
        <ElIcon><component :is="icon"/></ElIcon>
        <span><b>{{name}}</b><small>{{hint}}</small></span>
        <ElIcon><ArrowRight/></ElIcon>
      </ElButton>
    </div>
    <ElDialog v-model="dialog" title="开始来料检验" width="540px" destroy-on-close>
      <ElForm label-width="108px" @submit.prevent="enter">
        <ElFormItem label="料号" :error="attempted&&!template?'请选择演示料号':''">
          <ElSelect v-model="code" filterable aria-label="纸单料号" placeholder="输入或选择料号，如 GS-1001" no-match-text="没有匹配的模拟料号">
            <ElOption v-for="t in templates" :key="t.code" :label="t.code+' · '+t.name" :value="t.code"/>
          </ElSelect>
        </ElFormItem>
        <div v-if="template" class="paper-info">
          <b>{{template.name}}</b>
          <small>{{template.drawing}}　{{template.isNew?'新件，按图纸新增检验点':'带入模拟模板，实测值留空'}}</small>
        </div>
        <ElFormItem label="本批供应商" :error="attempted&&template&&!supplier.trim()?'请选择或填写本批供应商':''">
          <ElAutocomplete :key="code" v-model="supplier" :disabled="!template" clearable
            :fetch-suggestions="suggestSuppliers" :debounce="0" :suffix-icon="ArrowDown"
            aria-label="本批供应商" :placeholder="template?'下拉选择、搜索全部供应商或直接手填':'请先选择料号'">
            <template #default="{item}">
              <span :key="item.value" class="supplier-option"><span>{{item.value}}</span>
                <ElTag v-if="item.history" disable-transitions size="small" type="success">该料号历史</ElTag>
              </span>
            </template>
          </ElAutocomplete>
        </ElFormItem>
        <ElFormItem label="来料批次" :error="attempted&&!lot.trim()?'请填写来料批次':''">
          <ElInput v-model="lot" aria-label="纸单批次" placeholder="按收货单填写批次号"/>
        </ElFormItem>
        <ElFormItem label="来料数量" :error="attempted&&!validQty?'请填写正整数件数':''">
          <ElInput v-model="qty" inputmode="numeric" aria-label="纸单数量" placeholder="按收货单填写数量"><template #append>件</template></ElInput>
        </ElFormItem>
        <div v-if="duplicate" class="paper-info">批次已存在 · {{duplicate.code}} {{duplicate.name}} · {{duplicate.supplier}}　<ElButton link type="primary" @click="inspect(duplicate)">打开原批次 →</ElButton></div>
        <small>保存草稿或正式提交后，新供应商会列入该料号的历史选项。</small>
      </ElForm>
      <template #footer><ElButton @click="dialog=false">取消</ElButton><ElButton type="primary" :disabled="!!duplicate" @click="enter">进入检验</ElButton></template>
    </ElDialog>
  </div>
</template>
<style scoped>
.iqc-queue{padding:16px 20px;max-height:275px;overflow:auto!important}
.task-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-top:1px solid #e1ebf2;margin-top:10px;padding-top:10px}
.task-row .el-button{margin-left:auto}
.iqc-queue>small{margin-top:10px}
.iqc-work{display:grid;grid-template-columns:minmax(0,1fr) minmax(397px,32%);padding:16px;gap:16px;max-width:1710px;margin:auto}
.desk-main{display:grid;gap:16px;min-width:0;align-content:start}
.start-panel{display:flex;justify-content:space-between;align-items:center;padding:22px 30px;background:linear-gradient(108deg,#f8fcff,#e4f2ff);border-color:#bfdaf2}
.start-panel svg{width:45%;max-height:150px}
.start-label{color:#32628b;font-size:13px}
.start-panel h2{font-size:25px;line-height:38px;margin-top:4px}
.start-panel p{margin:0 0 16px;color:#476481}
.start-panel .el-button{font-size:15px}
.recent>.between{padding:16px 20px 0}
.recent .desk-tools{padding:14px 20px;flex-wrap:wrap}
.recent .label-tools{padding:9px 18px;background:#eef6ff;color:#315575;font-size:14px}
.label-tools b{color:#1466b8}
.recent :deep(.el-table .el-table-column--selection .cell){padding:0}
.desk-tools .el-input{width:258px}
.desk-tools :deep(.el-radio-button__inner){padding-inline:10px}
.recent :deep(td.el-table__cell){height:56px!important}
.recent :deep(.el-table .el-button){color:#196aca}
.desk-note{padding:12px 20px;border-top:1px solid var(--line)}
.desk-board{padding:18px 20px;align-self:start}
.desk-summary{margin:16px 0 12px;padding:16px 18px;background:#153852;border-radius:8px;color:white}
.desk-summary small{color:#cae2f4;margin:4px 0;font-size:12px}
.desk-summary .between+.between{border-top:1px solid #ffffff30;margin-top:8px;padding-top:10px;font-size:13px}
.score{font:600 32px 'Segoe UI';color:#72ebcf;white-space:nowrap}
.score span{font-size:14px}
.desk-rate{display:grid;grid-template-columns:80px 1fr 59px 58px;align-items:center;gap:9px;height:32px}
.desk-rate div,.desk-rate i{height:7px;border-radius:5px;background:#ecf1f7;display:block}
.desk-rate small,.desk-rate b{text-align:right}
.scope-hint{margin:9px 0 16px}
.desk-title{padding:15px 0 7px;border-top:1px solid var(--line)}
.board-link.el-button{display:flex;justify-content:flex-start;width:100%;margin:0;height:63px;padding:0 6px;color:#163752}
.board-link :deep(>span){width:100%;text-align:left;gap:13px}
.board-link .el-icon:first-child{font-size:20px;width:38px;height:38px;border-radius:8px;background:#e8f3ff;color:#2877c4}
.board-link .el-icon:last-child{margin-left:auto;color:#6692bb}
.board-link small{margin-top:6px}
.paper-info{background:#f0f6fc;padding:11px 16px;margin-bottom:18px;border-radius:5px}
.paper-info small{margin-top:4px}
.iqc-work :deep(.el-autocomplete){width:100%}
.supplier-option{display:flex;gap:8px;align-items:center;justify-content:space-between}
.supplier-option>span:first-child{overflow:hidden;text-overflow:ellipsis}
.iqc-work :deep(.el-dialog__body){padding:10px 14px}
@media(max-height:810px){
  .iqc-work{padding-block:10px}
  .start-panel{padding-block:13px}
  .desk-main{gap:12px}
  .recent :deep(td.el-table__cell){height:51px!important}
  .desk-board{padding-block:15px}
  .board-link.el-button{height:55px}
  .desk-rate{height:30px}
}
@container iqc (max-width:1194px){
  .desk-tools .el-input{width:230px}
  .iqc-work{grid-template-columns:minmax(0,1fr) 340px;gap:12px;padding:12px}
  .start-panel{padding-inline:20px}
  .desk-board{padding-inline:14px}
  .desk-summary{padding:12px}
  .score{font-size:27px}
}
@container iqc (max-width:1105px){
  .iqc-work{grid-template-columns:minmax(0,1fr);min-width:760px}
}
</style>
