<script setup>
import { computed, ref, inject, onMounted, onUnmounted } from 'vue'
import { ElButton, ElForm, ElFormItem, ElInput, ElMessageBox, ElRadioButton, ElRadioGroup, ElTag } from 'element-plus'
import { Printer, Plus, Document } from '@element-plus/icons-vue'
import { resumeReport, stamp, summary, tone, pendingLabel } from './iqc'
import IqcPaper from './IqcPaper.vue'
import Measurements from './Measurements.vue'
import DispositionPanel from './DispositionPanel.vue'
import InspectionActor from './InspectionActor.vue'
import {actorKey,isException,progress} from './disposition'
const actor=inject(actorKey)
const props=defineProps({ batch:Object,target:String })
const emit=defineEmits(['save','save-draft','act'])
const index=ref(props.target ? props.batch.records.findIndex(r=>r.id===props.target) : props.batch.draft && actor.value==='iqc' ? -1 : props.batch.records.length-1)
const editing=computed(()=>index.value===-1)
const draft=ref(resumeReport(props.batch))
const record=computed(()=>editing.value ? draft.value : props.batch.records[index.value])
const attempted=ref(false)
const state=computed(()=>progress(record.value))
const canLabel=computed(()=>!editing.value&&pendingLabel(props.batch)?.reportId===record.value.id)
const totals=computed(()=>summary(record.value.points))
const needReason=computed(()=>record.value.decision==='合格' && totals.value.over>0)
const reasonError=computed(()=>needReason.value && !record.value.note.trim() ? '尺寸超差判合格，必须填写原因' : '')
const baseline=computed(()=>JSON.stringify(resumeReport(props.batch)))
const dirty=computed(()=>editing.value && JSON.stringify(draft.value)!==baseline.value)
const inspectionType=computed(()=>props.batch.records.length?'复检':'初检')
const incomplete=computed(()=>{
  if (!editing.value) return ''
  if (!record.value.points.length) return '待添加检验点'
  if (totals.value.pendingStandards) return '还有 '+totals.value.pendingStandards+' 项标准待核对，请点击检验项目补充'
  if (totals.value.missing) return '还有 '+totals.value.missing+' 项读数待补全或核对'
  if (!record.value.basis.trim()) return '待填写检验依据'
  if (!record.value.decision) return '待选择 IQC 人工判定结果'
  return reasonError.value
})
function view(i){
  attempted.value=false
  index.value=i
  window.scrollTo(0,0)
}
async function canLeave(){
  if (!dirty.value) return true
  try {
    const message=editing.value && props.batch.draft ? '上次保存的草稿会保留，本次未保存的修改将丢失。' : '当前填写的内容还未保存。'
    await ElMessageBox.confirm(message,'放弃未保存的内容？',{confirmButtonText:'放弃',cancelButtonText:'继续填写'})
    return true
  } catch { return false }
}
async function change(i) {
  if (i===index.value || !await canLeave()) return
  if (i===-1) draft.value=resumeReport(props.batch)
  view(i)
}
function saveDraft(){
  attempted.value=false
  emit('save-draft',draft.value)
}
function save() {
  if (incomplete.value) return saveDraft()
  attempted.value=true
  if (editing.value&&actor.value==='iqc') emit('save',{...record.value,time:stamp()})
}
function beforeUnload(event) {
  if (dirty.value) { event.preventDefault(); event.returnValue=true }
}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
defineExpose({ view,canLeave })
const preview=ref(false)
function showPreview(open){
  preview.value=open
  window.scrollTo(0,0)
}
const printReport=()=>window.print()
</script>

<template>
  <div :class="{'print-preview':preview}">
  <div v-if="preview" class="preview-tools actions">
    <b>A4 打印预览 · {{record.id}}</b>
    <ElButton @click="showPreview(false)">返回报告</ElButton>
    <ElButton type="primary" :icon="Printer" @click="printReport">打印 / 另存 PDF</ElButton>
  </div>
  <div class="screen">
    <div class="page-title report-title">
      <h1>{{ batch.name }} · IQC 检验报告</h1>
      <ElTag>{{ record.type }}{{editing ? (batch.draft?' · 草稿':' · 录入中') : ''}}</ElTag>
      <div v-if="editing" class="actions">
        <small v-if="batch.draft">{{dirty?'有未保存的修改 · ':''}}草稿保存于 {{batch.draft.savedAt}}</small>
        <ElButton :icon="Document" @click="saveDraft">保存草稿</ElButton>
      </div>
      <div v-else class="actions">
        <InspectionActor/>
        <ElButton :icon="Printer" @click="showPreview(true)">打印报告</ElButton>
        <ElButton type="primary" v-if="actor==='iqc'" :icon="batch.draft?Document:Plus" @click="change(-1)">{{batch.draft?'继续复检草稿':'新增复检'}}</ElButton>
      </div>
    </div>
    <div v-if="!editing" class="report-state">
      <b>初检结论　{{batch.records[0].decision}}</b>
      <span v-if="isException(record)">当前处置　{{state.status}}{{state.application?' · 采购复核中':''}}</span>
      <span>未放行</span><span>检验员　{{record.inspector||'历史未记录'}}</span>
    </div>
    <div class="history" v-if="batch.records.length">
      <span>检验记录</span>
      <ElButton v-for="(r,i) in batch.records" :key="r.id" :type="index===i?'primary':'default'" plain @click="change(i)">
        {{ r.type }}　{{ r.decision }}
      </ElButton>
      <span v-if="editing">{{ record.type }} · {{batch.draft?'草稿':'新记录'}}</span>
      <span v-else>{{ record.id }}　{{ record.time }}</span>
    </div>
    <section class="meta">
      <div class="facts">
        <span>来料批次 <b>{{ batch.id }}</b></span><span>料号 <b>{{ batch.code }}</b></span>
        <span>供应商 <b>{{ batch.supplier }}</b></span><span>数量 <b>{{ batch.qty }} 件</b></span>
        <span>来料日期 <b>{{ batch.date }}</b></span>
      </div>
      <ElForm v-if="editing" @submit.prevent>
        <ElFormItem label="检验依据" :error="attempted && !record.basis.trim()?'请填写检验依据':''">
          <ElInput v-model="record.basis" placeholder="图纸编号、版本或检验标准" clearable/>
          <ElButton link type="primary" @click="record.basis=batch.drawing">填入演示图号</ElButton>
        </ElFormItem>
      </ElForm>
      <div v-else>检验依据　<b>{{ record.basis }}</b></div>
    </section>
    <Measurements :key="record.id" :batch="batch" :report="record" :editing="editing" :attempted="attempted"/>
    <section class="decision">
      <div class="bar"><h2>系统判别</h2>
        <strong :class="totals.over || totals.defects?'danger':totals.manualThread||totals.missing||!totals.count?'':'success'">{{ totals.text }}</strong>
        <span>已录入 {{ totals.count-totals.missing }} / {{ totals.count }}</span>
      </div>
      <ElForm v-if="editing" label-width="108px" @submit.prevent="save">
        <ElFormItem label="IQC 人工判定">
          <ElRadioGroup v-model="record.decision">
            <ElRadioButton v-for="v in ['合格','不合格']" :key="v" :value="v">{{ v }}</ElRadioButton>
          </ElRadioGroup>
          <span v-if="record.decision==='不合格'" class="tip">提交后在本页自行处置，或提请工程和 QE 签核。</span>
        </ElFormItem>
        <ElFormItem :label="needReason?'合格原因':'判定说明'">
          <ElInput v-model="record.note" :placeholder="needReason?'必填，请说明超差仍判合格的原因':'选填，补充检验情况或复检原因'" type="textarea" :rows="2"/>
        </ElFormItem>
      </ElForm>
      <template v-else>
        <div class="verdict">IQC 人工判定　<ElTag :type="tone(record.decision)">{{ record.decision }}</ElTag>　{{ record.note }}</div>
        <div class="verdict" v-if="record.engineering">历史工程补录　<ElTag :type="tone(record.engineering.result)">{{ record.engineering.result }}</ElTag>　{{ record.engineering.note }}　·　补录于 {{ record.engineering.time }}</div>

      </template>
      <div class="save" v-if="editing">
        <small role="status" style="margin-right:auto">
          <b v-if="batch.draft&&!dirty" class="success">草稿已保存，可离开后继续检验。 </b>
          <template v-if="incomplete">{{incomplete}}，补齐后可正式提交。</template>
          <template v-else>已填写完整，请核对后正式提交。</template>
        </small>
        <ElButton :type="incomplete?'primary':'default'" @click="saveDraft">保存{{inspectionType}}草稿</ElButton>
        <ElButton v-if="!incomplete" type="primary" @click="save">正式提交{{inspectionType}}</ElButton>
      </div>

    </section>
    <DispositionPanel v-if="!editing&&(isException(record)||canLabel||state.marked)" :key="record.id" :record="record" :can-label="canLabel" @act="input=>emit('act',record.id,input)"/>
  </div>
  <IqcPaper v-if="!editing" :batch="batch" :record="record"/>
  </div>
</template>

<style scoped>
.report-state{display:flex;flex-wrap:wrap;gap:12px 30px;background:#eaf2fc;padding:12px 16px;margin-bottom:14px;color:#193d5c}
</style>
