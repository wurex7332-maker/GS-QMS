<script setup>
import { computed, nextTick, ref } from 'vue'
import { ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessageBox, ElOption, ElSelect, ElTable, ElTableColumn } from 'element-plus'
import { ElAutocomplete } from 'element-plus'
import 'element-plus/es/components/autocomplete/style/css'
import PointImport from './PointImport.vue'
import UnitPicker from './UnitPicker.vue'
import ThreadReading from './ThreadReading.vue'
import ToolPicker from './ToolPicker.vue'
import { Plus, Upload, EditPen, ArrowDown } from '@element-plus/icons-vue'
import { point, clone, fillExample, requirements, judge, issues, abnormal, validatePoint, rowResult, readingText, pointUnit } from './iqc'
const props = defineProps({ batch:Object, report:Object, editing:Boolean, attempted:Boolean })
const points = computed(() => props.report.points)
const sampleCount = computed(() => Math.max(5,...points.value.map(p => p.values.length)))
function appearanceOptions(query,done){
  done([{value:'正常'},{value:'异常'}])
}
const importing = ref(false)
const editor = ref(false)
const draft = ref(point(1))
const error = ref('')
const table = ref()
const existing = computed(() => points.value.find(p => p.id===draft.value.id))
function open(p) {
  draft.value = p ? clone(p) : point(Math.max(0,...points.value.map(p=>p.id))+1)
  error.value=''
  editor.value=true
}
function applyPoint() {
  error.value = validatePoint(draft.value)
  if (error.value) return
  if (existing.value) Object.assign(existing.value,draft.value)
  else points.value.push(draft.value)
  editor.value=false
}
async function removePoint(){
  try {
    await ElMessageBox.confirm('此检验点和当前填写的读数将一起移除。','移除检验点',{confirmButtonText:'移除',cancelButtonText:'取消'})
    points.value.splice(points.value.indexOf(existing.value),1)
    editor.value=false
  } catch { /* 取消移除 */ }
}
function importRows(rows,source) {
  const r=props.report
  let id=Math.max(0,...r.points.map(p=>p.id))
  r.points.push(...rows.map(p=>({...p,id:++id})))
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
function nextInput(event) {
  if(event.isComposing||event.keyCode===229)return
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
  <section class="measure">
    <div class="bar">
      <h2>检验点与实测数据</h2>
      <span>{{ points.length }} 个检验点</span>
      <div class="actions" v-if="editing">
        <ElButton v-if="points.length && empty" @click="fillExample(points,!batch.records.length)">填入演示读数</ElButton>
        <ElButton :type="points.length?'default':'primary'" :icon="Upload" @click="importing=true">导入检验点</ElButton>
        <ElButton :icon="Plus" :type="!points.length && batch.isNew?'primary':'default'" @click="open()">新增检验点</ElButton>
      </div>
    </div>
    <div v-if="!points.length" class="drawing">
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
    <ElTable v-else ref="table" class="readings" :data="points" row-key="id">
      <ElTableColumn label="点号" width="66" fixed><template #default="{row}">{{row.no||'—'}}</template></ElTableColumn>
      <ElTableColumn label="检验项目 / 要求" min-width="184" fixed>
        <template #default="{row}">
          <ElButton v-if="editing" link type="primary" :icon="EditPen" @click="open(row)">{{ row.name }}</ElButton>
          <b v-else>{{ row.name }}</b><small>{{ requirements(row) }}</small>
        </template>
      </ElTableColumn>
      <ElTableColumn label="量具" min-width="90" prop="tool"/>
      <ElTableColumn v-for="i in sampleCount" :key="i" :label="'样板 '+i" min-width="102" align="center">
        <template #default="{row}">
          <span v-if="editing && validatePoint(row)" class="warning">—</span>
          <ThreadReading v-else-if="editing&&row.kind==='螺纹'&&i<=row.values.length" v-model:value="row.values[i-1]"
            :id="'sample-'+row.id+'-'+i" :label="row.name+' 样板'+i" @keydown.enter="nextInput"/>
          <ElAutocomplete v-else-if="editing && row.kind==='外观'" :id="'sample-'+row.id+'-'+i"
            :model-value="row.values[i-1]||''" @update:model-value="v=>row.values[i-1]=v"
            :class="cellState(row,row.values[i-1]??'')" :fetch-suggestions="appearanceOptions"
            :debounce="0" :suffix-icon="ArrowDown" placeholder="选或填" :aria-label="row.name+' 样板'+i" clearable/>
          <span v-else-if="i>row.values.length">—</span>
          <span v-else-if="!editing" :class="{danger:abnormal(row,row.values[i-1])}">{{ readingText(row,row.values[i-1]) }}</span>
          <ElInput v-else v-model="row.values[i-1]" :id="'sample-'+row.id+'-'+i" :aria-label="row.name+' 样板'+i"
            class="measure-value" :class="cellState(row,row.values[i-1])" inputmode="decimal" placeholder="—" @keydown.enter="nextInput"/>
        </template>
      </ElTableColumn>
      <ElTableColumn label="判别" align="center" min-width="94">
        <template #default="{row}">
          <b :class="{danger:issues(row),success:rowResult(row)==='正常',warning:rowResult(row)==='人工判读'||validatePoint(row)}">{{rowResult(row)}}</b>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="editing" width="85" align="center" fixed="right" label="样板">
        <template #default="{row}">
          <ElButton v-if="validatePoint(row)" type="primary" link @click="open(row)">核对标准</ElButton>
          <ElButton v-else type="primary" link :icon="Plus" @click="addSample(row)">加测</ElButton>
        </template>
      </ElTableColumn>
    </ElTable>
    <div class="hint" v-if="points.length">
      {{ report.source || '按图纸手工建立' }}<span v-if="editing">　·　点击项目修改要求，按 Enter 连续录入，可单项加测。外观可逐格选择或填写，描述由 IQC 人工判读。</span>
      <div v-if="editing&&points.some(p=>p.kind==='螺纹')">通止规可输入数字或文字，由 IQC 人工判定。</div>
    </div>
  </section>

  <PointImport v-if="importing" :batch="batch" :points="points" @cancel="importing=false" @confirm="importRows"/>
  <ElDialog v-model="editor" class="point-editor" :title="existing?'编辑检验点':'新增检验点'" width="min(450px, 94vw)">
    <p>{{ batch.drawing }}<template v-if="draft.original"> · 原要求 {{draft.original}}</template></p>
    <ElForm label-width="88px" @submit.prevent="applyPoint">
      <ElFormItem label="项目类型">
        <ElSelect v-model="draft.kind" :disabled="!!existing && existing.values.some(Boolean)" @change="draft.values=Array(5).fill('')">
          <ElOption value="尺寸"/><ElOption value="螺纹"/><ElOption value="外观"/>
        </ElSelect>
      </ElFormItem>
      <ElFormItem label="点号"><ElInput v-model="draft.no" placeholder="图纸或报告编号（选填）"/></ElFormItem>
      <ElFormItem label="检验项目"><ElInput v-model="draft.name" placeholder="如外径"/></ElFormItem>
      <template v-if="draft.kind==='尺寸'">
        <ElFormItem label="下限"><ElInput v-model="draft.low" inputmode="decimal" placeholder="仅有上限时留空" clearable/></ElFormItem>
        <ElFormItem label="上限"><ElInput v-model="draft.high" inputmode="decimal" placeholder="仅有下限时留空" clearable/></ElFormItem>
        <ElFormItem label="单位"><UnitPicker :model-value="pointUnit(draft)" aria-label="检验点单位" @update:model-value="v=>draft.unit=v" placeholder="按图纸填写，如 mm、HRB、μm"/></ElFormItem>
        <ElFormItem label="判定要求">
          <b>{{validatePoint(draft)||requirements(draft)}}</b>
        </ElFormItem>
      </template>
      <ElFormItem v-else-if="draft.kind==='螺纹'" label="判定要求">逐件填写数字或文字，无需上下限，由 IQC 人工判定。</ElFormItem>
      <ElFormItem v-else label="外观要求"><ElInput v-model="draft.spec" placeholder="选填"/></ElFormItem>
      <ElFormItem label="量具"><ToolPicker v-model="draft.tool" aria-label="检验点量具" placeholder="下拉选择或自定义输入（选填）"/></ElFormItem>
      <span class="danger" role="alert">{{ error }}</span>
    </ElForm>
    <template #footer><ElButton v-if="existing" type="danger" link style="float:left" @click="removePoint">移除检验点</ElButton>
      <ElButton @click="editor=false">取消</ElButton><ElButton type="primary" @click="applyPoint">确定</ElButton></template>
  </ElDialog>
</template>
