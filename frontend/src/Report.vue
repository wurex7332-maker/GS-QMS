<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { ElButton, ElForm, ElFormItem, ElInput, ElMessageBox, ElRadioButton, ElRadioGroup, ElTag } from 'element-plus'
import { Printer, Plus } from '@element-plus/icons-vue'
import { createReport, pending, stamp, summary, tone, requirements, abnormal } from './iqc'
import Measurements from './Measurements.vue'
const props=defineProps({ batch:Object })
const emit=defineEmits(['save'])
const index=ref(props.batch.records.length-1)
const editing=computed(()=>index.value===-1)
const draft=ref(createReport(props.batch))
const record=computed(()=>editing.value ? draft.value : props.batch.records[index.value])
const attempted=ref(false)
const signed=ref({})
const waiting=computed(()=>!editing.value && record.value.decision===pending && !record.value.engineering)
const totals=computed(()=>summary(record.value.points))
const needReason=computed(()=>record.value.decision==='合格' && totals.value.over>0)
const reasonError=computed(()=>attempted.value && needReason.value && !record.value.note.trim() ? '尺寸超差判合格，必须填写原因' : '')
const dirty=computed(()=>editing.value ? JSON.stringify(draft.value)!==JSON.stringify(createReport(props.batch)) : !!(signed.value.result || signed.value.note))
const error=computed(()=>{
  if (!attempted.value) return ''
  if (waiting.value) return !signed.value.result || !signed.value.note?.trim() ? '请补录工程判定结果和签核意见' : ''
  if (!editing.value) return ''
  if (!record.value.basis.trim()) return '请填写检验依据'
  if (!record.value.points.length) return '请先添加检验点'
  if (totals.value.missing) return '还有 '+totals.value.missing+' 项读数为空或格式错误，请核对标记位置'
  if (!record.value.decision) return '请选择 IQC 人工判定结果'
  return reasonError.value
})
function view(i){
  attempted.value=false
  signed.value={}
  index.value=i
  window.scrollTo(0,0)
}
async function canLeave(){
  if (!dirty.value) return true
  try {
    await ElMessageBox.confirm('当前填写的内容还未保存。','放弃未保存的内容？',{confirmButtonText:'放弃',cancelButtonText:'继续填写'})
    return true
  } catch { return false }
}
async function change(i) {
  if (i===index.value || !await canLeave()) return
  if (i===-1) draft.value=createReport(props.batch)
  view(i)
}
function save() {
  attempted.value=true
  if (error.value) return
  if (editing.value) emit('save',{...record.value,time:stamp()})
  else if (waiting.value) emit('save',{...signed.value,time:stamp()},index.value)
}
function beforeUnload(event) {
  if (dirty.value) { event.preventDefault(); event.returnValue=true }
}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
defineExpose({ view,canLeave })
const printReport=()=>window.print()
</script>

<template>
  <div class="screen">
    <div class="page-title report-title">
      <h1>{{ batch.name }} · IQC 检验报告</h1>
      <ElTag>{{ record.type }}{{ editing?' · 录入中':'' }}</ElTag>
      <div v-if="!editing" class="actions">
        <ElButton :icon="Printer" @click="printReport">打印报告</ElButton>
        <ElButton type="primary" :icon="Plus" @click="change(-1)">新增复检</ElButton>
      </div>
    </div>
    <div class="history" v-if="batch.records.length">
      <span>检验记录</span>
      <ElButton v-for="(r,i) in batch.records" :key="r.id" :type="index===i?'primary':'default'" plain @click="change(i)">
        {{ r.type }}　{{ r.engineering?.result || r.decision }}
      </ElButton>
      <span v-if="editing">{{ record.type }} · 新记录</span>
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
        <strong :class="totals.over || totals.defects?'danger':totals.missing||!totals.count?'':'success'">{{ totals.text }}</strong>
        <span>已录入 {{ totals.count-totals.missing }} / {{ totals.count }}</span>
      </div>
      <ElForm v-if="editing" label-width="108px" @submit.prevent="save">
        <ElFormItem label="IQC 人工判定">
          <ElRadioGroup v-model="record.decision">
            <ElRadioButton v-for="v in ['合格','不合格',pending]" :key="v" :value="v">{{ v }}</ElRadioButton>
          </ElRadioGroup>
          <span v-if="record.decision===pending" class="tip">保存后打印报告，纸签后补录工程意见。</span>
        </ElFormItem>
        <ElFormItem :label="needReason?'合格原因':'判定说明'" :error="reasonError">
          <ElInput v-model="record.note" :placeholder="needReason?'必填，请说明超差仍判合格的原因':'选填，补充检验情况或复检原因'" type="textarea" :rows="2"/>
        </ElFormItem>
      </ElForm>
      <template v-else>
        <div class="verdict">IQC 人工判定　<ElTag :type="tone(record.decision)">{{ record.decision }}</ElTag>　{{ record.note }}</div>
        <div class="verdict" v-if="record.engineering">工程签核　<ElTag :type="tone(record.engineering.result)">{{ record.engineering.result }}</ElTag>　{{ record.engineering.note }}　·　补录于 {{ record.engineering.time }}</div>
        <ElForm v-if="waiting" label-width="108px" @submit.prevent="save">
          <ElFormItem label="工程判定结果">
            <ElRadioGroup v-model="signed.result"><ElRadioButton value="合格">合格</ElRadioButton><ElRadioButton value="不合格">不合格</ElRadioButton></ElRadioGroup>
            <span class="tip">请先打印报告交工程签核，再按纸质意见补录。</span>
          </ElFormItem>
          <ElFormItem label="工程签核意见"><ElInput v-model="signed.note" type="textarea" placeholder="按纸质签核内容填写"/></ElFormItem>
        </ElForm>
      </template>
      <div class="save" v-if="editing||waiting">
        <span v-if="error !== reasonError" role="alert" class="danger">{{ error }}</span>
        <ElButton type="primary" @click="save">{{ editing ? '保存'+(batch.records.length?'复检':'初检') : '保存工程补录' }}</ElButton>
      </div>
    </section>
  </div>
  <article class="paper">
    <h2>GS QMS　IQC 来料检验报告（演示）</h2>
    <p>{{ record.id }}　{{ record.type }}　{{ record.time }}　{{ batch.name }} / {{ batch.code }}　{{ batch.supplier }}　{{ batch.qty }} 件</p>
    <p>来料批次　{{ batch.id }}　来料日期　{{ batch.date }}　检验依据　{{ record.basis }}</p>
    <table>
      <thead><tr><th>检验项目</th><th>要求</th><th>量具</th><th>样品编号及读数（* 为超差或异常）</th></tr></thead>
      <tbody><tr v-for="p in record.points" :key="p.id"><td>{{ p.name }}</td><td>{{ requirements(p) }}</td><td>{{ p.tool }}</td>
        <td><span v-for="(v,i) in p.values" :key="i">#{{ i+1 }}　{{ v }}{{ abnormal(p,v)?'*':'' }}　</span></td></tr></tbody>
    </table>
    <p>系统判别　{{ totals.text }}　IQC 人工判定　{{ record.decision }}　{{ record.note }}</p>
    <p>工程判定　{{ record.engineering?.result || '□ 合格　□ 不合格' }}</p>
    <p>工程意见　{{ record.engineering?.note }}</p>
    <br><p>工程签名 ________________________　　　日期 ________________________</p>
  </article>
</template>
