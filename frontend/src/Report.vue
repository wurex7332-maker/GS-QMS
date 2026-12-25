<script setup>
import { computed, ref, inject, nextTick, onMounted, onUnmounted } from 'vue'
import {ElMessage,ElButton,ElForm,ElFormItem,ElInput,ElRadioButton,ElRadioGroup,ElTag} from 'element-plus'
import {ElMessageBox} from './iqcDialog'
import { Printer, Plus, Document } from '@element-plus/icons-vue'
import { clone, canRevokeRecheck, inspectionClosed, resumeReport, reportSummary, tone, pendingLabel, submissionIssue, recheckCause, last, canWork, newVisual } from './iqc'
import {batchConclusion,inspector} from './iqcRounds'
import IqcPaper from './IqcPaper.vue'
import TemplateLink from './TemplateLink.vue'
import {leadKey} from './lead'
import {versionText} from './iqcTemplate'
import Measurements from './Measurements.vue'
import DispositionPanel from './DispositionPanel.vue'
import InspectionActor from './InspectionActor.vue'
import WorkLog from './WorkLog.vue'
import SortingResults from './SortingResults.vue'
import VisualCheck from './VisualCheck.vue'
import PartAlerts from './PartAlerts.vue'
import {accounts,actorKey,currentReport,isException,progress,selfResults,isIqc} from './disposition'
const actor=inject(actorKey)
const {versions}=inject(leadKey)
const props=defineProps({ batch:Object,batches:{type:Array,default:()=>[]},target:String,readOnly:Boolean,embedded:Boolean })
const emit=defineEmits(['save','save-draft','act','revoke'])
const closed=computed(()=>inspectionClosed(props.batch))
const mine=computed(()=>!props.batch.reviewUnclear&&!props.readOnly&&!closed.value&&canWork(props.batch,actor.value))
const current=computed(()=>currentReport(props.batch))
const currentIndex=computed(()=>props.batch.records.indexOf(current.value))
const index=ref(props.target&&props.target!=='@recheck'
  ?props.batch.records.findIndex(r=>r.id===props.target)
  :mine.value&&(props.target==='@recheck'||props.batch.draft)?-1:currentIndex.value)
const editing=computed(()=>index.value===-1)
const draft=ref(resumeReport(props.batch))
const record=computed(()=>editing.value ? draft.value : props.batch.records[index.value])
const photosBusy=ref(false)
const attempted=ref(false)
const measureBatch=computed(()=>{
 const t=versions.value.find(v=>v.code===props.batch.code&&v.version===record.value.templateVersion)
 return t?{...props.batch,standardPoints:t.standardPoints,drawing:t.drawing,isNew:false}:props.batch
})
const history=computed(()=>{
  const end=editing.value?props.batch.records.length:index.value
  return props.batch.records.slice(0,end)
})
const comparison=computed(()=>editing.value?current.value:history.value.at(-1))
const locked=computed(()=>props.batch.reviewUnclear||props.readOnly||(isIqc(actor.value)&&!mine.value)||(!isCurrent.value&&!(actor.value==='manager'&&state.value.application)))

const isCurrent=computed(()=>record.value.id===current.value?.id)
const plan=computed(()=>record.value.plan||{type:'later'})
function choosePlan(type){
  record.value.plan={type,result:'',note:''}
}
const submitTitle=computed(()=>{
  if(record.value.decision==='不合格'){
    if(plan.value.type==='self')return '提交检验及处置'
    if(plan.value.type==='request')return '提交检验并送签'
  }
  return '正式提交'+inspectionType.value
})
const canRecheck=computed(()=>props.batch.draft||!isException(current.value)||recheckCause(props.batch))
const state=computed(()=>progress(record.value))
const latest=computed(()=>last(props.batch))
const whole=computed(()=>batchConclusion(props.batch))
const stage=computed(()=>{
 if(closed.value||props.batch.reviewUnclear)return ''
 if(props.batch.draft)return '复检草稿'
 if(recheckCause(props.batch))return '待复检 · 等待实物返回'
 const s=progress(current.value)
 if(s.waiting.length)return '待'+s.waiting.map(id=>id==='qe'?'QE':'工程').join('、')+'签署'
 if(!s.decision&&isException(current.value))return '待 IQC 处置'
 return ''
})
const canLabel=computed(()=>!editing.value&&pendingLabel(props.batch)?.reportId===record.value.id)
const totals=computed(()=>reportSummary(record.value))
const needReason=computed(()=>record.value.decision==='合格' && totals.value.over>0)
const screen=ref(null),sorting=ref(null),labelHost=ref(null)
const quickLabel=computed(()=>mine.value&&canLabel.value&&isCurrent.value&&record.value.decision==='合格')
const baseline=computed(()=>JSON.stringify(resumeReport(props.batch)))
const disposition=ref(null)
const dirty=computed(()=>editing.value?JSON.stringify(draft.value)!==baseline.value:!!disposition.value?.hasInput)
const inspectionType=computed(()=>props.batch.records.length?'复检':'初检')
const issue=computed(()=>editing.value?submissionIssue(props.batch,record.value):null)
const submitStrip=ref(null)

async function revealReading({target}){
  if(!target.matches('.measure input'))return
  await nextTick()
  const bar=submitStrip.value
  if(!bar||document.activeElement!==target||getComputedStyle(bar).position!=='sticky')return
  // 浏览器可能认为底栏后面的输入框已在视口内。只补足纵向距离，保留表内横向定位。
  const overlap=target.getBoundingClientRect().bottom-bar.getBoundingClientRect().top
  if(overlap>0)window.scrollBy(0,Math.ceil(overlap)+8)
}

async function locateIssue(problem){
  if(problem.field==='sorting')sorting.value?.expand()
  await nextTick()
  if(problem.field==='sorting'){
    // ElTable 在挂载后的首帧计算表头高度，下一帧再按实际滚动区域定位。
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    if(issue.value?.control!==problem.control)return
  }
  const root=screen.value
  if(!root||!editing.value)return
  const find=selector=>root.querySelector(selector)
  let target
  switch(problem.field){
    case 'sample':
      target=find('#sample-'+problem.id+'-'+problem.sample)
      break
    case 'standard':
      target=find('[data-edit-point="'+problem.id+'"]')
      break
    case 'selection':
      target=find('[data-task="selection"]')||find('[data-task="appendVisual"]')
      break
    case 'sorting':
      target=find('.sort-result input[aria-label="'+problem.control+'"]')
      break
    default:
      target=find('[data-task="'+problem.field+'"]')
  }
  const control=target?.matches('input,textarea,button')?target:target?.querySelector('input,textarea,button')
  const el=control||target
  el?.scrollIntoView({block:'center',inline:'center'})
  el?.focus({preventScroll:true})
  if(el&&el.matches('input[type=radio]'))el.closest('.el-radio-group')?.scrollIntoView({block:'center',inline:'nearest'})
}
const revocable=computed(()=>mine.value&&(editing.value||isCurrent.value)&&canRevokeRecheck(props.batch,actor.value))
async function revoke(){
 if(!revocable.value||photosBusy.value||downloading.value)return
 const expected=clone(props.batch.draft)
 const warning=dirty.value?'本次未保存的输入将丢失。':''
 try{
   await ElMessageBox.confirm('批次 '+props.batch.id+'，草稿保存于 '+expected.savedAt+'。'+warning+
    '确认后撤销此草稿并恢复原报告待贴合格标，已保存内容保留撤销记录。','撤销本次复检？',
    {confirmButtonText:'确认撤销并恢复待贴标',cancelButtonText:'保留复检草稿',type:'warning',confirmButtonClass:'el-button--danger'})
 }catch{return}
 if(revocable.value)emit('revoke',expected)
}
async function cancelRecheck(){
  if(!editing.value||!latest.value||!mine.value)return
  if(!await canLeave())return
  draft.value=resumeReport(props.batch)
  view(currentIndex.value)
  ElMessage.info(props.batch.draft?'已返回原报告，复检草稿仍可继续。':recheckCause(props.batch)?'已退出录入，待复检任务保留。':'已取消本次复检，原报告保持不变。')
}
function view(i){
  attempted.value=false
  index.value=i
  window.scrollTo(0,0)
}
async function canLeave(){
  if(photosBusy.value||downloading.value){ElMessage.warning('正在处理图片或下载报告，请稍后再离开');return false}
  if (!dirty.value) return true
  try {
    const message=editing.value && props.batch.draft ? '上次保存的草稿会保留，本次未保存的修改将丢失。' : '当前填写的内容还未保存。'
    await ElMessageBox.confirm(message,'放弃未保存的内容？',{confirmButtonText:'放弃',cancelButtonText:'继续填写'})
    return true
  } catch { return false }
}
async function change(i) {
  if(i<0&&!mine.value)return
  if (i===index.value || !await canLeave()) return
  if(i===-1&&!mine.value)return
  if (i===-1) draft.value=resumeReport(props.batch)
  view(i)
}
function saveDraft(onSaved){
  if(photosBusy.value)return
  attempted.value=false
  emit('save-draft',draft.value,onSaved)
}
function save() {
  if(photosBusy.value||downloading.value||!editing.value||!mine.value)return
  attempted.value=true
  const problem=issue.value
  if(problem){
    ElMessage.warning({message:problem.message,grouping:true})
    return locateIssue(problem)
  }
  emit('save',record.value)
}
function beforeUnload(event) {
  if (dirty.value||photosBusy.value) { event.preventDefault(); event.returnValue=true }
}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
defineExpose({ view,canLeave })
let reportY=0
const preview=ref(false)
function showPreview(open){
  if(open)reportY=window.scrollY
  preview.value=open
  nextTick(()=>window.scrollTo(0,open?0:reportY))
}
const paper=ref(),downloading=ref(false)
async function download(){
 if(downloading.value||photosBusy.value)return
 downloading.value=true
 try{
   await nextTick()
   await paper.value.download()
 }catch(error){
   console.error(error)
   ElMessage.error('PDF 生成失败，内容已保留，请重试或通过打印另存 PDF')
 }finally{downloading.value=false}
}
const printReport=()=>window.print()
</script>

<template>
  <div :class="{'print-preview':preview}">
  <div v-if="preview" class="preview-tools actions">
    <b>A4 {{editing?'草稿 · 未正式提交':'整批报告'}} · {{batch.id}}</b>
    <ElButton :disabled="downloading" @click="showPreview(false)">返回报告</ElButton>
    <ElButton :loading="downloading" @click="download">下载 PDF</ElButton>
    <ElButton type="primary" :icon="Printer" @click="printReport">打印{{editing?'草稿':'完整报告'}}</ElButton>
  </div>
  <div ref="screen" class="screen" @focus.capture="revealReading">
    <div class="page-title report-title">
      <h1>{{batch.name}} · {{editing&&record.recheck?'追加复检记录':'IQC 检验报告'}}</h1>
      <ElTag v-if="readOnly" type="info">只读报告</ElTag>
      <ElTag>{{ record.type }}{{editing ? (batch.draft?' · 草稿':' · 录入中') : ''}}</ElTag>
      <div v-if="editing" class="actions">
        <small v-if="photosBusy">正在处理图片，请稍候</small>
        <small v-if="batch.draft">{{dirty?'有未保存的修改 · ':''}}草稿保存于 {{batch.draft.savedAt}}</small>
        <ElButton :icon="Printer" :disabled="photosBusy" @click="showPreview(true)">打印草稿</ElButton>
        <ElButton :disabled="photosBusy" :loading="downloading" @click="download">下载草稿 PDF</ElButton>
      </div>
      <div v-else class="actions">
        <InspectionActor v-if="!readOnly" in-report :before-change="canLeave"/>
        <ElButton v-if="!embedded" :icon="Printer" @click="showPreview(true)">打印完整报告</ElButton>
        <ElButton :type="batch.draft||recheckCause(batch)?'primary':'default'" v-if="mine&&canRecheck" :icon="batch.draft?Document:Plus" @click="change(-1)">{{batch.draft?'继续复检草稿':recheckCause(batch)?'开始复检':'新增复检'}}</ElButton>
      </div>
    </div>
    <div v-if="latest" class="report-state batch-summary">
      <span>初检结论 <b :class="{danger:whole.first==='不合格'}">{{whole.first}}</b></span>
      <span>最新结论 <b>{{latest.type}} · {{whole.latest}}</b></span>
      <span>最近异常处置 <b>{{whole.result}}</b></span>
      <b v-if="stage">{{stage}}</b><b v-if="whole.pending">采购复核中</b>
      <ElTag v-if="batch.reviewUnclear" type="warning">待人工核对 · 改判顺序不明，已暂停贴标</ElTag>
      <b v-else>{{whole.label}}</b><b v-if="closed" class="success">本批检验已完成</b>
    </div>
    <div v-if="revocable" class="revoke-option">
      <span>取消录入会保留草稿。如需恢复原待贴标任务，请撤销本次复检。</span>
      <ElButton type="danger" plain :disabled="photosBusy||downloading" @click="revoke">撤销本次复检</ElButton>
    </div>
    <div v-if="quickLabel" ref="labelHost" class="label-priority"></div>
    <div class="history" v-if="batch.records.length">
      <span>检验记录</span>
      <ElButton v-for="(r,i) in batch.records" :key="r.id" :type="index===i?'primary':'default'" plain @click="change(i)">
        {{ r.type }}　{{ r.decision }}
      </ElButton>
      <span v-if="editing">{{ record.type }} · {{batch.draft?'草稿':'新记录'}}</span>
      <span v-else>查看 {{record.type}} · {{record.id}}　检验员 {{inspector(record)}}　{{record.time}}</span>
    </div>
    <section class="meta">
      <div class="facts">
        <span>主报告号 / 批次 <b>{{batch.id}}</b></span><span>料号 <b>{{ batch.code }}</b></span>
        <span>供应商 <b>{{ batch.supplier }}</b></span><span>数量 <b>{{ batch.qty }} 件</b></span>
        <span>来料日期 <b>{{ batch.date }}</b></span>
        <span v-if="batch.createdAt">建立时间 <b>{{batch.createdAt}}</b></span>
        <span v-if="batch.dueAt">初检截止 <b>{{batch.dueAt}}</b></span>
      </div>
      <ElForm v-if="editing" @submit.prevent>
        <ElFormItem label="检验依据" :error="attempted && !record.basis.trim()?'请填写检验依据':''">
          <ElInput data-task="basis" v-model="record.basis" placeholder="图纸编号、版本或检验标准" clearable/>
          <ElButton size="small" @click="record.basis=measureBatch.drawing">填入演示图号</ElButton>
        </ElFormItem>
      </ElForm>
      <div v-else>检验依据　<b>{{ record.basis }}</b>　<ElTag v-if="record.templateVersion!=null" size="small" type="info">模板 {{versionText(record.templateVersion)}}</ElTag></div>
    </section>
    <PartAlerts v-if="!embedded" :batch="batch" :batches="batches"/>
    <div v-if="editing&&comparison" class="report-state tools-recheck">
      <b>{{record.recheck?.cause?record.recheck.cause+'后复检':'追加复检'}} · {{record.id}}</b>
      <span>复检员　{{accounts[actor]}}　·　历次记录只读</span>
    </div>
    <Measurements :issue="issue" :key="record.id" :batch="measureBatch" :report="record" :previous="comparison" :editing="editing" :attempted="attempted">
      <template #sync><TemplateLink v-if="editing&&mine" :batch="batch" :record="record" @update="r=>draft=r"/></template>
    </Measurements>
    <VisualCheck :key="record.id" :data="record.visual" @busy="v=>photosBusy=v" @remove="record.visual=null" :qty="batch.qty" :history="history" :round="record.type" :editing="editing" @append="record.visual=newVisual(batch.qty,!!comparison?.visual?.special)"/>
    <SortingResults ref="sorting" v-if="record.sorting" :key="record.id" :record="record" :history="history" :qty="batch.qty" :editing="editing" :busy="photosBusy" @save="saveDraft"/>
    <section v-if="editing" class="decision">
      <div class="bar"><h2>{{record.recheck?'本轮判定':'系统判别'}}</h2>
        <strong :class="totals.visualFailed||totals.over || totals.defects?'danger':totals.manualThread||totals.manualDimensions||totals.missing||!totals.count?'':'success'">{{totals.text}}</strong>
        <span v-if="totals.count">已录入 {{ totals.count-totals.missing }} / {{ totals.count }}</span>
      </div>
      <ElForm label-width="108px" @submit.prevent="save">
        <ElFormItem label="IQC 人工判定">
          <ElRadioGroup data-task="decision" v-model="record.decision">
            <ElRadioButton v-for="v in ['合格','不合格']" :key="v" :value="v">{{ v }}</ElRadioButton>
          </ElRadioGroup>
          <span v-if="record.decision==='不合格'" class="tip">可一并处置或送签，也可稍后处理。</span>
        </ElFormItem>
        <ElFormItem v-if="record.decision==='不合格'" label="处置方式">
          <ElRadioGroup :model-value="plan.type" @change="choosePlan">
            <ElRadioButton value="later">稍后处置</ElRadioButton>
            <ElRadioButton value="self">IQC 自主处置</ElRadioButton>
            <ElRadioButton value="request">提交工程和 QE</ElRadioButton>
          </ElRadioGroup>
          <span v-if="plan.type==='request'" class="tip">工程、QE 分别签署，意见齐全后生效。</span>
        </ElFormItem>
        <template v-if="record.decision==='不合格'&&plan.type!=='later'">
          <ElFormItem v-if="plan.type==='self'" label="本次处置">
            <ElRadioGroup data-task="result" v-model="plan.result">
              <ElRadioButton v-for="choice in selfResults" :key="choice" :value="choice">{{choice}}</ElRadioButton>
            </ElRadioGroup>
          </ElFormItem>
          <ElFormItem v-if="plan.type==='request'" label="异常原因">
            <ElInput v-model="plan.note" placeholder="选填，补充工程和 QE 需要关注的情况"/>
          </ElFormItem>
        </template>
        <ElFormItem class="decision-note" :label="needReason?'合格原因':'判定说明'">
          <ElInput data-task="note" v-model="record.note" :placeholder="needReason?'必填，请说明超差仍判合格的原因':'选填，补充检验情况或复检原因'" type="textarea" :rows="2"/>
        </ElFormItem>
      </ElForm>
    </section>
    <div ref="submitStrip" class="save submit-strip" v-if="editing">
        <small role="status" style="margin-right:auto">
          <b v-if="batch.draft&&!dirty" class="success">草稿已保存，可离开后继续检验。 </b>
          <b v-if="record.visual?.decision==='不合格'&&record.decision==='合格'" class="danger">外观不合格，请复核本批结论。 </b>
          <span v-if="issue" :class="{danger:attempted}">{{issue.message}}</span>
          <template v-else>已填写完整，请核对后正式提交。</template>
        </small>
        <ElButton v-if="latest" :disabled="photosBusy||downloading" @click="cancelRecheck">取消本次复检</ElButton>
        <ElButton :disabled="photosBusy||downloading" @click="saveDraft">保存{{inspectionType}}草稿</ElButton>
        <ElButton :disabled="photosBusy||downloading" type="primary" @click="save">{{submitTitle}}</ElButton>
    </div>
    <DispositionPanel ref="disposition" v-else :label-host="quickLabel?labelHost:null" :historical="!isCurrent||batch.reviewUnclear" :key="record.id" :record="record" :can-label="canLabel" :read-only="locked" @act="input=>emit('act',record.id,input)"/>
    <WorkLog v-if="!editing" :batch="batch"/>
  </div>
  <IqcPaper v-if="!embedded&&(!editing||preview||downloading)" ref="paper" :batch="batch" :draft="editing?record:null" :dirty="dirty"/>
  </div>
</template>

<style scoped>
.revoke-option{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 14px;gap:8px;margin-bottom:8px;border:1px solid #e4e8ef;background:white;color:#54667b;border-radius:6px}
.tools-recheck{justify-content:space-between}
.label-priority{background:#f1faf5;border:1px solid #bbdfcb;border-radius:7px;margin-bottom:8px}
.screen .save{gap:8px;align-items:center;background:white;border:1px solid var(--line);border-radius:8px;padding:12px 16px}
.screen :deep([data-task]),.screen :deep(.measure input){scroll-margin-block:16px}
/* 1280 × 720 内容区在 125% 缩放时可用高度为 576 CSS px。 */
@media screen and (min-height:576px) and (min-width:900px){
 .screen .submit-strip{position:sticky;bottom:5px;z-index:8;box-shadow:0 -3px 12px #193d5c10}
 .iqc-nav.expanded:not(.is-pinned) + .app-content .submit-strip small{
   padding-inline-start:calc(var(--iqc-menu-width) - var(--iqc-rail-width))
 }
 .screen :deep(input),.screen :deep(textarea),.screen :deep(.measure input){scroll-margin-bottom:96px}
}
.screen .save small{flex:1 1 240px;line-height:1.6}
.screen .save .el-button{margin:0}
.screen .report-title{margin:5px 0 8px!important;gap:6px 12px}
.screen .report-title .actions{flex-wrap:wrap}
.screen .report-state{padding:8px 14px;margin:0 0 7px;gap:6px 22px;overflow-wrap:anywhere}
.screen .history{margin-bottom:7px;gap:6px 10px}
.screen section{margin-bottom:8px}
.screen .meta{display:flex;align-items:center;gap:6px 22px;flex-wrap:wrap;padding:10px 14px;overflow-wrap:anywhere}
.screen .facts{margin-bottom:0;gap:5px 20px;justify-content:flex-start}
.screen .meta :deep(.el-form-item__content){flex-wrap:wrap;gap:5px}
.screen .meta :deep(.el-input){width:min(330px,100%);margin:0}
.screen .meta .el-form{flex:1 1 480px;min-width:0}
.screen :deep(.measure .bar){padding:9px 14px}
.screen .batch-summary{border-left:3px solid #377acf}
.decision :deep(.el-form){display:flex;gap:0 8px;flex-wrap:wrap;padding:14px 18px}
.decision :deep(.el-form-item){margin:4px 0;flex:1 1 450px}
.decision :deep(.decision-note){flex-basis:100%}
.decision :deep(.el-form-item__content){gap:6px;min-width:0}
.decision :deep(.el-form-item__label){white-space:nowrap;min-width:124px!important;width:auto!important;flex-shrink:0;padding:0 16px 0 0;height:auto}
.decision :deep(.el-form-item){min-width:0;align-items:flex-start}
@media(max-width:1050px){.decision :deep(.el-form-item){display:block}.decision :deep(.el-form-item__label){justify-content:flex-start}}
.report-title{row-gap:8px}
.decision :deep(.el-form-item .tip){font-size:12px;margin:0}
.report-state{display:flex;flex-wrap:wrap;gap:12px 30px;background:#eaf2fc;padding:12px 16px;margin-bottom:14px;color:#193d5c}
</style>
