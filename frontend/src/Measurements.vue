<script setup>
import { computed, nextTick, ref, onMounted, onUnmounted } from 'vue'
import {ElAlert,ElButton,ElForm,ElFormItem,ElInput,ElOption,ElSelect,ElTable,ElTableColumn} from 'element-plus'
import 'element-plus/es/components/alert/style/css'
import {ElDialog,ElMessageBox,mayDiscard} from './iqcDialog'
import { ElAutocomplete } from 'element-plus'
import 'element-plus/es/components/autocomplete/style/css'
import {fullRows,addRetest} from './iqcRounds'
import {limits} from './matchPoints.mjs'
import PointImport from './PointImport.vue'
import UnitPicker from './UnitPicker.vue'
import DimensionReading from './DimensionReading.vue'
import {readingMode,recommendMode,modes} from './iqcReading'
import ThreadReading from './ThreadReading.vue'
import ToolPicker from './ToolPicker.vue'
import { Plus, Upload, EditPen, ArrowDown } from '@element-plus/icons-vue'
import { point, pointTitle, clone, fillExample, requirements, judge, issues, abnormal, validatePoint, rowResult, readingText, pointUnit } from './iqc'
const props = defineProps({ batch:Object, report:Object, editing:Boolean, issue:Object, attempted:Boolean,previous:Object,templateOnly:Boolean })
const points = computed(() => props.report.points)
const history=computed(()=>{
  if(!props.previous)return []
  const i=props.batch.records.findIndex(r=>r.id===props.report.id)
  return i<0?props.batch.records:props.batch.records.slice(0,i)
})
const displayRows=computed(()=>fullRows(history.value,props.report))
const hasThread=computed(()=>displayRows.value.some(p=>p.kind==='螺纹'))
const wideSamples=computed(()=>hasThread.value||displayRows.value.some(p=>p.kind==='尺寸'&&readingMode(p)!=='数值测量'))
const rowKey=row=>(row.prior?row.sourceId:'new')+'-'+row.id
function append(row){
  const p=history.value.flatMap(r=>r.points).findLast(v=>v.id===row.id)
  if(p)addRetest(props.report,p)
}
async function removeRetest(row){
  try{
    await ElMessageBox.confirm('仅移除本轮「'+pointTitle(row)+'」、对应读数和备注，历史记录保持不变。','移除本轮项目',{confirmButtonText:'移除本轮项目',cancelButtonText:'取消'})
    const i=points.value.findIndex(p=>p.id===row.id)
    if(i>=0)points.value.splice(i,1)
  }catch{}
}
const maxPointId=()=>Math.max(0,...props.batch.records.flatMap(r=>r.points.map(p=>p.id)),...points.value.map(p=>p.id))
const label=(p,i)=>pointTitle(p)+' 样板'+i
const sampleCount = computed(() => Math.max(5,...displayRows.value.map(p => p.values.length)))
function appearanceOptions(query,done){
  done([{value:'正常'},{value:'异常'}])
}
const importing = ref(false)
const editor = ref(false)
const draft = ref(point(1))
const error = ref('')
const table = ref()
const surface=ref()
const pinColumns=ref(true)
let sizeObserver
onMounted(()=>{
  sizeObserver=new ResizeObserver(([entry])=>{
    // 固定列之间至少留出两个组合读数格，避免窄窗口误触加测。
    pinColumns.value=entry.contentRect.width>=(props.previous?850:690)
  })
  sizeObserver.observe(surface.value)
})
onUnmounted(()=>sizeObserver?.disconnect())
const addButton=ref()
function locatePoint(id){
  const target=id==null?addButton.value?.$el:table.value?.$el.querySelector('[data-edit-point="'+id+'"]')
  target?.scrollIntoView({block:'center',inline:'nearest'})
  target?.focus({preventScroll:true})
}
defineExpose({locatePoint})
const existing = computed(() => points.value.find(p => p.id===draft.value.id))
let originalPoint=''
async function closeEditor(){
 if(await mayDiscard(JSON.stringify(draft.value)!==originalPoint,'检验点修改'))editor.value=false
}
function open(p) {
  draft.value = p ? clone(p) : point(maxPointId()+1)
  if(draft.value.kind==='尺寸')draft.value.readingMode=readingMode(draft.value)
  if(!p)draft.value.standardKey=crypto.randomUUID()
  error.value=''
  originalPoint=JSON.stringify(draft.value)
  editor.value=true
}
function matchOriginal(){
  const p=draft.value
  if(!p.original?.trim()||p.low!==''||p.high!=='')return
  const [low,high]=limits(p.original,p.name)
  p.low=low
  p.high=high
}
function applyPoint() {
  error.value = validatePoint(draft.value)
  if (error.value) return
  const focusGauge=!props.templateOnly&&readingMode(draft.value)==='通止组合'&&(!existing.value||readingMode(existing.value)!=='通止组合')
  if(draft.value.kind!=='尺寸')delete draft.value.readingMode
  if (existing.value) {
    if(!props.templateOnly&&readingMode(existing.value)!==readingMode(draft.value))props.report.decision=''
    delete existing.value.readingMode
    Object.assign(existing.value,draft.value)
  }
  else points.value.push(draft.value)
  editor.value=false
  if(focusGauge)nextTick(()=>table.value?.$el.querySelector('#sample-'+draft.value.id+'-1')?.focus())
}
async function removePoint(){
  try {
    await ElMessageBox.confirm(props.templateOnly?'从待保存模板中移除此项目，旧版本不变。':'仅移除本批该检验点及当前读数，原模板和历史记录不变。','移除检验点',{confirmButtonText:'移除',cancelButtonText:'取消'})
    points.value.splice(points.value.indexOf(existing.value),1)
    editor.value=false
  } catch { /* 取消移除 */ }
}
function importRows(rows,source) {
  const r=props.report
  let id=maxPointId()
  r.points.push(...rows.map(p=>({...p,id:++id,standardKey:crypto.randomUUID()})))
  r.source=[r.source,source].filter(Boolean).join(' · ')
  if(!r.basis)r.basis=props.batch.drawing
  importing.value=false
}
async function addSample(p) {
  p.values.push('')
  await nextTick()
  const input = document.querySelector('#sample-'+p.id+'-'+p.values.length)
  input?.focus()
  input?.scrollIntoView({block:'nearest',inline:'center'})
}
// 用实际固定列边界检查可视区。加测与键盘换格后，将焦点完整移到中间读数区。
function revealSample(event){
 const input=event.target
 if(!input.matches('input'))return
 nextTick(()=>{
  if(!input.isConnected)return
  const root=table.value?.$el
  const wrap=root?.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')
  const cell=input.closest('td')
  if(!wrap||!cell)return
  const row=cell.parentElement
  const start=row.querySelector('.el-table-fixed-column--left.is-last-column')||[...row.querySelectorAll('.el-table-fixed-column--left')].at(-1)
  const end=row.querySelector('.el-table-fixed-column--right')
  const bounds=wrap.getBoundingClientRect()
  const left=start&&getComputedStyle(start).position==='sticky'?start.getBoundingClientRect().right:bounds.left
  const right=end&&getComputedStyle(end).position==='sticky'?end.getBoundingClientRect().left:bounds.right
  const rect=cell.getBoundingClientRect()
  if(rect.left<left)wrap.scrollLeft+=rect.left-left-2
  else if(rect.right>right)wrap.scrollLeft+=rect.right-right+2
 })
}
function nextInput(event) {
  if(event.isComposing||event.keyCode===229||!event.target.matches('.measure-value input,input.measure-value'))return
  event.preventDefault()
  const inputs = [...table.value.$el.querySelectorAll('input.measure-value, .measure-value input')]
  inputs[inputs.indexOf(event.target)+1]?.focus()
}
const empty = computed(() => points.value.every(p=>p.values.every(v=>!v)))
function cellState(p,v){
  if (abnormal(p,v) || judge(p,v)==='无效') return 'bad'
  if (props.attempted && !String(v).trim()) return 'missing'
}
</script>

<template>
  <section ref="surface" class="measure" @keydown.enter.capture="nextInput">
    <div class="bar">
      <h2>{{templateOnly?'模板检验点':previous?'原始检验与复检记录':'检验点与实测数据'}}</h2>
      <span v-if="previous">初检 {{batch.records[0].points.length}} 项　{{report.type}} 选中 {{points.length}} 项</span>
      <span v-else>{{ points.length }} 个检验点</span>
      <span v-if="editing&&!templateOnly" class="scope-tip">默认仅调整本批</span>
      <div class="actions" v-if="editing">
        <slot name="sync"/>
        <ElButton v-if="!templateOnly && points.length && empty" @click="fillExample(points,!batch.records.length)">{{points.some(p=>readingMode(p)==='通止组合')?'填入其他演示读数':'填入演示读数'}}</ElButton>
        <ElButton :type="points.length?'default':'primary'" :icon="Upload" @click="importing=true">导入检验点</ElButton>
        <ElButton ref="addButton" data-task="add" :icon="Plus" :type="!points.length && batch.isNew?'primary':'default'" @click="open()">新增检验点</ElButton>
      </div>
    </div>
    <ElAlert v-if="previous&&editing&&!points.length&&!report.visual" class="empty-recheck" :closable="false"
      :type="attempted?'warning':'info'" show-icon title="尚未选择复检项目"
      description="请在需要的项目右侧点「＋复检」，或在下方追加外观复检。只有本轮记录参与判定。"/>
    <small v-else-if="previous&&editing" class="hint">仅本轮所选项目参与判定，历次记录只读。</small>
    <div v-if="!displayRows.length&&!previous&&!templateOnly" class="drawing">
      <svg viewBox="0 0 245 106" role="img" aria-label="演示图纸示意">
        <g stroke="currentColor" fill="none">
          <path stroke-width="2" d="M41 40h160v52H41z"/>
          <path stroke-dasharray="5 3" d="M41 55h160M41 77h160M21 66h200"/>
          <path d="M41 36V12m160 24V12M41 20h160M36 40H11m25 52H11m7-52v52M207 55h27m-27 22h27m-6-22v22"/>
          <path fill="currentColor" d="M41 20l7-2v4zM201 20l-7-2v4zM18 40l2 7h-4zM18 92l-2-7h4z"/>
        </g>
        <g fill="currentColor" text-anchor="middle" font-size="12"><text x="120" y="15">50 ±0.10</text>
          <text x="120" y="51">外径 Φ{{ batch.diameter }} ±0.02</text><text x="120" y="89">内孔 Φ5 ±0.02</text></g>
      </svg>
      <div><b>{{ batch.drawing }}　·　演示示意图（mm）</b>
        <p>{{ batch.isNew ? '新件首次检验，请对照图纸新增检验点。' : '可从历史 Excel 报告导入检验点，或对照图纸手动新增。' }}</p>
      </div>
    </div>
    <div v-else-if="templateOnly&&!displayRows.length" class="hint">按图纸逐项新增，或导入检验点后核对限值和单位。</div>
    <ElTable v-else-if="displayRows.length" ref="table" :max-height="templateOnly?'48vh':'clamp(288px,55vh,640px)'" @focusin="revealSample" class="readings"  :data="displayRows" :row-key="rowKey" :row-class-name="({row})=>previous&&!row.prior?'current-cycle':''">
      <ElTableColumn v-if="previous" label="检验轮次" width="108" :fixed="pinColumns">
        <template #default="{row}"><span v-if="row.prior">{{row.round}} · 只读</span><b v-else>{{report.type}} · 本次</b></template>
      </ElTableColumn>
      <ElTableColumn label="点号" width="66" :fixed="pinColumns"><template #default="{row}">{{row.no||'—'}}</template></ElTableColumn>
      <ElTableColumn label="项目 / 标准与限值" min-width="194" :fixed="pinColumns">
        <template #default="{row}">
          <ElButton v-if="editing&&!row.prior" :data-edit-point="row.id" class="edit-point" plain size="small" type="primary" :icon="EditPen" @click="open(row)">{{ pointTitle(row) }}</ElButton>
          <b v-else>{{ pointTitle(row) }}</b>
          <small v-if="row.original&&row.original!==pointTitle(row)">原文 {{row.original}}</small>
          <small v-if="!templateOnly">{{ requirements(row) }}</small>
          <small v-else-if="row.kind!=='尺寸'||validatePoint(row)">{{requirements(row)}}</small>
          <small v-if="!templateOnly&&row.kind==='尺寸'&&readingMode(row)!=='数值测量'" class="read-method">{{readingMode(row)}} · 人工判定</small>
          <small v-else-if="editing&&!templateOnly&&!row.prior&&row.kind==='尺寸'&&recommendMode(row.tool)==='通止组合'&&!row.readingMode">点项目可选通止组合</small>
          <small v-if="row.retained" class="warning">本批保留 · 不同步</small>

        </template>
      </ElTableColumn>
      <template v-if="templateOnly">
       <ElTableColumn label="类型" width="110"><template #default="{row}">{{row.kind}}<small v-if="row.kind==='尺寸'">{{readingMode(row)}}</small></template></ElTableColumn>
       <ElTableColumn v-for="(label,key) in {low:'下限',high:'上限',unit:'单位'}" :key="key" :label="label" min-width="86">
        <template #default="{row}">{{row.kind!=='尺寸'?'—':key==='unit'?pointUnit(row):row[key]===''?'—':row[key]??'—'}}</template>
       </ElTableColumn>
      </template>
      <ElTableColumn label="量具" min-width="90" prop="tool"/>
      <ElTableColumn v-for="i in (templateOnly?0:sampleCount)" :key="i" :label="'样板 '+i" :min-width="wideSamples?155:102" align="center">
        <template #default="{row}">
          <ThreadReading v-if="row.kind==='螺纹'&&i<=row.values.length" :readonly="row.prior||!editing" :class="{missing:editing&&!row.prior&&attempted&&judge(row,row.values[i-1])==='空白'}"
            :value="row.values[i-1]" @update:value="v=>{if(editing&&!row.prior)row.values[i-1]=v}"
            :id="row.prior?'prior-'+row.sourceId+'-'+row.id+'-'+i:'sample-'+row.id+'-'+i"
            :label="label(row,i)"/>
          <span v-else-if="row.prior" :class="{danger:abnormal(row,row.values[i-1])}">{{readingText(row,row.values[i-1])}}</span>
          <span v-else-if="editing && validatePoint(row)" class="warning">—</span>
          <ElAutocomplete v-else-if="editing && row.kind==='外观'&&i<=row.values.length" :id="'sample-'+row.id+'-'+i"
            :model-value="row.values[i-1]||''" @update:model-value="v=>row.values[i-1]=v"
            :class="cellState(row,row.values[i-1]??'')" :fetch-suggestions="appearanceOptions"
            :debounce="0" :suffix-icon="ArrowDown" placeholder="选或填" :aria-label="label(row,i)" clearable/>
          <span v-else-if="i>row.values.length">—</span>
          <span v-else-if="!editing" :class="{danger:abnormal(row,row.values[i-1])}">{{ readingText(row,row.values[i-1]) }}</span>
          <DimensionReading v-else v-model="row.values[i-1]" :point="row" :id="'sample-'+row.id+'-'+i"
            :label="label(row,i)" :state="cellState(row,row.values[i-1])"/>
          <small v-if="attempted&&!row.prior&&issue?.field==='sample'&&issue.id===row.id&&issue.sample===i&&judge(row,row.values[i-1])==='空白'" class="danger">请填写样板 {{i}}</small>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="!templateOnly" label="备注" min-width="132">
        <template #default="{row}">
          <ElInput v-if="editing&&!row.prior" v-model="row.remark" :aria-label="pointTitle(row)+'备注'" maxlength="100" placeholder="如试装 OK"/>
          <span v-else>{{row.remark||'—'}}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="!templateOnly" label="判别" align="center" min-width="94">
        <template #default="{row}">
          <b :class="{danger:issues(row),success:rowResult(row)==='正常',warning:['人工判读','人工判定'].includes(rowResult(row))||validatePoint(row)}">{{rowResult(row)}}</b>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="editing" :width="previous?150:103" align="center" :fixed="pinColumns?'right':false" label="操作">
        <template #default="{row}">
          <ElButton v-if="templateOnly" :data-edit-point="row.id" size="small" @click="open(row)">编辑</ElButton>
          <template v-else-if="row.prior">
            <span v-if="!row.latest">—</span>
            <small v-else-if="row.included">已追加</small>
            <ElButton v-else data-task="selection" type="primary" size="small" plain :icon="Plus" @click="append(row)">复检</ElButton>
          </template>
          <ElButton v-else-if="validatePoint(row)" type="primary" plain size="small" @click="open(row)">核对标准</ElButton>
          <ElButton v-else type="primary" size="small" plain :icon="Plus" @click="addSample(row)">加测</ElButton>
          <ElButton v-if="previous&&!row.prior" size="small" type="danger" plain @click="removeRetest(row)">移除</ElButton>
        </template>
      </ElTableColumn>
    </ElTable>
    <div class="hint" v-if="points.length&&!templateOnly">
      {{ report.source || '按图纸手工建立' }}<span v-if="editing">　·　点击项目修改要求，按 Enter 连续录入，可单项加测。外观可逐格选择或填写，描述由 IQC 人工判读。</span>
      <div v-if="points.some(p=>readingMode(p)==='通止组合')">T 表示通，Z 表示止。每格一通一止，顺序不限，如 8.03Z/8.02T。由 IQC 人工判定。</div>
      <div v-if="hasThread">螺纹检验按实际情况填写，由 IQC 人工判定。</div>
    </div>
  </section>

  <PointImport v-if="importing" :batch="batch" :points="points" @cancel="importing=false" @confirm="importRows"/>
  <ElDialog v-model="editor" :close-on-click-modal="true" :before-close="closeEditor" append-to-body class="point-editor" :title="existing?'编辑检验点':'新增检验点'" width="min(450px, 94vw)">
    <p>{{ batch.drawing }}<template v-if="draft.original"> · 原要求 {{draft.original}}</template></p>
    <ElForm label-width="88px" @submit.prevent="applyPoint">
      <ElFormItem label="项目类型">
        <ElSelect v-model="draft.kind" :disabled="!!existing && existing.values.some(Boolean)" @change="draft.values=Array(5).fill('')">
          <ElOption value="尺寸"/><ElOption value="螺纹"/><ElOption value="外观"/>
        </ElSelect>
      </ElFormItem>
      <ElFormItem label="点号"><ElInput v-model="draft.no" placeholder="图纸或报告编号（选填）"/></ElFormItem>
      <ElFormItem label="项目名称"><ElInput v-model="draft.name" :placeholder="draft.kind==='螺纹'?'螺纹规格，如 M3.5×0.6':'选填，如左轴承位外径'"/></ElFormItem>
      <template v-if="draft.kind==='尺寸'">
        <ElFormItem label="尺寸标准"><ElInput v-model="draft.original" @change="matchOriginal" placeholder="选填，保留原始标注，以限值判别"/></ElFormItem>
        <ElFormItem label="下限"><ElInput v-model="draft.low" inputmode="decimal" placeholder="仅有上限时留空" clearable/></ElFormItem>
        <ElFormItem label="上限"><ElInput v-model="draft.high" inputmode="decimal" placeholder="仅有下限时留空" clearable/></ElFormItem>
        <ElFormItem label="单位"><UnitPicker :model-value="pointUnit(draft)" aria-label="检验点单位" @update:model-value="v=>draft.unit=v" placeholder="按图纸填写，如 mm、HRB、μm"/></ElFormItem>
        <ElFormItem label="判定要求">
          <b>{{validatePoint(draft)||requirements(draft)}}</b>
        </ElFormItem>
      </template>
      <ElFormItem v-else-if="draft.kind==='螺纹'" label="判定要求"><small>每个样板自由填写实际结果，无需上下限，由 IQC 人工判定。</small></ElFormItem>
      <ElFormItem v-else label="外观要求"><ElInput v-model="draft.spec" placeholder="选填"/></ElFormItem>
      <ElFormItem label="量具"><ToolPicker v-model="draft.tool" aria-label="检验点量具" placeholder="下拉选择或自定义输入（选填）"/></ElFormItem>
      <ElFormItem v-if="draft.kind==='尺寸'" label="读数方式">
        <ElSelect :model-value="readingMode(draft)" aria-label="读数方式" @change="v=>draft.readingMode=v">
          <ElOption v-for="mode in modes" :key="mode" :value="mode"/>
        </ElSelect>
        <small v-if="readingMode(draft)==='通止组合'">每格一通一止，如 8.03Z/8.02T 或 8.02通/8.03止。由 IQC 人工判定。</small>
        <small v-else-if="readingMode(draft)==='人工记录'">可填数字或文字，由 IQC 人工判定。</small>
        <small v-else-if="recommendMode(draft.tool)==='通止组合'">当前按数值判别。若记录通、止两端，请选择「通止组合」。</small>
        <small v-if="!templateOnly&&existing&&readingMode(existing)!==readingMode(draft)" class="warning">保留原读数，按新方式核对，须重新确认检验结论。</small>
      </ElFormItem>
      <span class="danger" role="alert">{{ error }}</span>
    </ElForm>
    <template #footer><ElButton v-if="existing" type="danger" plain style="margin-right:auto" @click="removePoint">移除检验点</ElButton>
      <ElButton @click="closeEditor">取消</ElButton><ElButton type="primary" @click="applyPoint">{{existing?'保存检验点':'添加检验点'}}</ElButton></template>
  </ElDialog>
</template>

<style scoped>
.empty-recheck{border-radius:0;padding:9px var(--pad)}
.readings :deep(.current-cycle td.el-table__cell){background:#eef6ff}
.readings :deep(.current-cycle td:first-child){box-shadow:inset 3px 0 #409eff}
.readings :deep(td.el-table__cell){height:49px}
.readings :deep(.cell){padding-inline:6px}
.readings :deep(.el-button.edit-point){max-width:100%;height:auto;min-height:26px;padding:4px 7px;white-space:normal;text-align:left;font-size:14px;line-height:1.45;overflow-wrap:anywhere}
.readings :deep(.el-table__body-wrapper .el-scrollbar__wrap){scroll-padding-block:4px}
.readings :deep(.el-table__header-wrapper){background:#f4f8fb}
.measure .bar,.measure .actions{flex-wrap:wrap;gap:8px;min-width:0}
.measure .actions :deep(.el-button){margin-left:0}
.scope-tip{color:#637991;font-size:13px}
.read-method{color:var(--el-color-primary)}
.readings :deep(.cell){overflow-wrap:anywhere;white-space:normal}
:global(.el-dialog.point-editor .el-dialog__body){max-height:calc(82vh - 124px);overflow:auto;padding-right:6px}
:global(.el-dialog.point-editor .el-form-item){margin-bottom:12px}
:global(.el-dialog.point-editor small){line-height:1.5}
</style>
