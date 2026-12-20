<script setup>
import { computed, nextTick, ref } from 'vue'
import { ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessageBox, ElOption, ElSelect, ElTable, ElTableColumn } from 'element-plus'
import { Plus, Upload, EditPen } from '@element-plus/icons-vue'
import { point, clone, excelRows, fileName, fillExample, requirements, judge, issues, abnormal, validatePoint } from './iqc'
const props = defineProps({ batch:Object, report:Object, editing:Boolean, attempted:Boolean })
const points = computed(() => props.report.points)
const sampleCount = computed(() => Math.max(5,...points.value.map(p => p.values.length)))
const imported = computed(() => excelRows(props.batch))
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
function importRows() {
  const r=props.report
  r.points=clone(imported.value)
  r.source=fileName(props.batch)
  if (!r.basis) r.basis=props.batch.drawing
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
        <ElButton v-if="!batch.isNew && !points.length" type="primary" :icon="Upload" @click="importing=true">从 Excel 导入检验点</ElButton>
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
      <ElTableColumn label="检验项目 / 要求" min-width="184" fixed>
        <template #default="{row}">
          <ElButton v-if="editing" link type="primary" :icon="EditPen" @click="open(row)">{{ row.name }}</ElButton>
          <b v-else>{{ row.name }}</b><small>{{ requirements(row) }}</small>
        </template>
      </ElTableColumn>
      <ElTableColumn label="量具" min-width="90" prop="tool"/>
      <ElTableColumn v-for="i in sampleCount" :key="i" :label="'样品 '+i" min-width="102" align="center">
        <template #default="{row}">
          <span v-if="i>row.values.length">—</span>
          <span v-else-if="!editing" :class="{danger:abnormal(row,row.values[i-1])}">{{ row.values[i-1] }}</span>
          <ElSelect v-else-if="row.kind==='外观'" v-model="row.values[i-1]" :class="cellState(row,row.values[i-1])" placeholder="选择" :aria-label="row.name+' 样品'+i">
            <ElOption v-for="item in ['正常','异常']" :key="item" :value="item"/>
          </ElSelect>
          <ElInput v-else v-model="row.values[i-1]" :id="'sample-'+row.id+'-'+i" :aria-label="row.name+' 样品'+i"
            class="measure-value" :class="cellState(row,row.values[i-1])" inputmode="decimal" placeholder="—" @keydown.enter.prevent="nextInput"/>
        </template>
      </ElTableColumn>
      <ElTableColumn label="判别" align="center" min-width="94">
        <template #default="{row}">
          <b v-if="row.values.some(v=>judge(row,v)==='无效')" class="danger">格式错误</b>
          <b v-else-if="issues(row)" class="danger">{{ row.kind==='尺寸'?'超差':'异常' }} {{ issues(row) }}</b>
          <span v-else-if="row.values.some(v=>!String(v).trim())">待录入</span>
          <b v-else class="success">正常</b>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="editing" width="85" align="center" fixed="right" label="样品">
        <template #default="{row}">
          <ElButton v-if="row.kind==='尺寸'" type="primary" link :icon="Plus" @click="addSample(row)">加测</ElButton>
        </template>
      </ElTableColumn>
    </ElTable>
    <div class="hint" v-if="points.length">
      {{ report.source || '按图纸手工建立' }}<span v-if="editing">　·　点击项目修改要求，按 Enter 连续录入，每个尺寸可单独加测。</span>
    </div>
  </section>

  <ElDialog v-model="importing" title="从历史 Excel 导入检验点" width="min(660px, 94vw)">
    <b>{{ fileName(batch) }}</b>
    <p>内置模拟报告 · {{ batch.drawing }}。请核对图纸版本。仅导入项目、要求和量具，实测值及结论留空。</p>
    <ElTable :data="imported" row-key="id">
      <ElTableColumn label="项目" prop="name"/>
      <ElTableColumn label="检验要求" min-width="160"><template #default="{row}">{{ requirements(row) }}</template></ElTableColumn>
      <ElTableColumn label="量具" prop="tool"/>
    </ElTable>
    <template #footer><ElButton @click="importing=false">取消</ElButton><ElButton type="primary" @click="importRows">导入 4 个检验点</ElButton></template>
  </ElDialog>
  <ElDialog v-model="editor" :title="existing?'编辑检验点':'新增检验点'" width="min(450px, 94vw)">
    <p>{{ batch.drawing }} · 外径 {{ batch.diameter }}±0.02，总长 50±0.10，内孔 5±0.02 mm</p>
    <ElForm label-width="88px" @submit.prevent="applyPoint">
      <ElFormItem label="项目类型">
        <ElSelect v-model="draft.kind" :disabled="!!existing" @change="draft.values=Array(draft.kind==='尺寸'?5:1).fill('')">
          <ElOption value="尺寸"/><ElOption value="外观"/>
        </ElSelect>
      </ElFormItem>
      <ElFormItem label="检验项目"><ElInput v-model="draft.name" placeholder="如外径"/></ElFormItem>
      <template v-if="draft.kind==='尺寸'">
        <ElFormItem label="下限 (mm)"><ElInput v-model="draft.low" inputmode="decimal"/></ElFormItem>
        <ElFormItem label="上限 (mm)"><ElInput v-model="draft.high" inputmode="decimal"/></ElFormItem>
      </template>
      <ElFormItem v-else label="外观要求"><ElInput v-model="draft.spec"/></ElFormItem>
      <ElFormItem label="量具"><ElInput v-model="draft.tool" placeholder="选填"/></ElFormItem>
      <span class="danger" role="alert">{{ error }}</span>
    </ElForm>
    <template #footer><ElButton v-if="existing" type="danger" link style="float:left" @click="removePoint">移除检验点</ElButton>
      <ElButton @click="editor=false">取消</ElButton><ElButton type="primary" @click="applyPoint">确定</ElButton></template>
  </ElDialog>
</template>
