<script setup>
import {computed,nextTick,ref,shallowRef} from 'vue'
import {ElButton,ElInput,ElMessage,ElOption,ElRadioGroup,ElRadioButton,ElSelect,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {EditPen,Plus} from '@element-plus/icons-vue'
import {ElDialog,mayDiscard} from '../src/iqcDialog'
import {gaugeReading,gaugeLegend} from '../src/iqcReading'
import {newVisual} from '../src/iqcSampling'
import VisualCheck from '../src/VisualCheck.vue'
import {applyUpgrade,compatible,observed,planUpgrade,readNumber,reportProgress} from '../../backend/src/draftContract'
import {appearanceResult} from '../../backend/src/initialReview'
import {pointIssue,sameStandard} from '../../backend/src/inspectionContract'
import StandardPoints from './StandardPoints.vue'
import InspectionManager from './InspectionManager.vue'
import {title,version,requirement,standard,fromVersion} from './standards'
import {evidencePng} from './draftImage'
import {beijing} from './paperRows'

const props=defineProps(['base','latest','writable','paper','call','actor','history','locked','upgrade','review','hasDisposition'])
const emit=defineEmits(['busy','adopt','refresh','undo'])
const form=defineModel({required:true})
async function changeDecision(value){
  const original=form.value
  if(props.locked||value===original.decision)return
  if(original.decision==='不合格'&&props.hasDisposition&&!await mayDiscard(true,'本次处置意见'))return
  if(!props.locked&&original===form.value)original.decision=value
}
const points=computed(()=>form.value.points.filter(p=>!p.retained))
const archived=computed(()=>form.value.points.filter(p=>p.retained))
const host=ref()
async function locate(issue){
  await nextTick()
  const index=points.value.findIndex(p=>p.row===issue.row)
  if(issue.field==='add'||issue.field==='standard')return selected.value.locate(index)
  const inputs={
    drawing:'[aria-label="本批检验依据"]',revision:'[aria-label="本批依据版本"]',
    sample:'[data-reading="'+index+'-'+issue.sample+'"] input',
    decision:'.decision input[type=radio]',note:'.decision textarea',
    appearance:'[data-task="appearance"] input[type=radio]'
  }
  const selector=inputs[issue.field]||'[data-task="'+issue.field+'"] input,input[data-task="'+issue.field+'"]'
  const el=host.value?.querySelector(selector)
  if(!el)return
  el.scrollIntoView({block:'center',inline:'center'})
  el.focus({preventScroll:true})
  if(issue.field==='sample'){
    const wrap=el.closest('.el-scrollbar__wrap'),rect=el.getBoundingClientRect()
    if(wrap){
      const area=wrap.getBoundingClientRect()
      const left=grid.value.$el.querySelectorAll('th.el-table-fixed-column--left')
      const start=left.length?left[left.length-1].getBoundingClientRect().right:area.left
      const end=grid.value.$el.querySelector('th.el-table-fixed-column--right')?.getBoundingClientRect().left??area.right
      if(rect.left<start||rect.right>end)wrap.scrollLeft+=Math.round((rect.left+rect.right-start-end)/2)
    }
  }
}
defineExpose({locate})
const selected=ref(),grid=ref(),pushing=ref(),plan=shallowRef(),answers=ref({})
const reviewing=ref(false)
const latestAvailable=computed(()=>props.latest&&props.latest.id!==form.value.template)
const progress=computed(()=>reportProgress(form.value))
const samples=computed(()=>Math.max(5,...points.value.map(p=>p.values.length)))
const batch=computed(()=>({code:props.paper.code,name:props.base?.name||props.paper.code,points:points.value}))
function add(p){
  if(props.locked)return
  form.value.points.push({...standard(p),row:crypto.randomUUID(),retained:false,values:Array(5).fill(''),remark:''})
}
function remove(index){
  if(props.locked)return
  const p=points.value[index]
  if(observed(p)){p.retained=true;p.previous=null;p.match='new'}
  else form.value.points.splice(form.value.points.indexOf(p),1)
}
function revise(i,item){
  if(props.locked)return
  if(i<0)return add(item)
  const p=points.value[i]
  if(item.match==='separate')item={...item,match:'new',previous:null}
  if(!item.previous&&p.previous||!compatible(p,item)){
    if(observed(p)){
      remove(i)
      add(item)
      ElMessage.warning('已测项目单列保留，请按新标准填写。')
      return
    }
  }
  Object.assign(p,item)
}
function status(p,v){
  if(!v.trim())return '待录入'
  if(p.kind==='外观')return appearanceResult(v)
  if(p.kind==='螺纹'||p.readingMode==='人工记录')return '人工判定'
  if(p.readingMode==='通止组合')return gaugeReading(v).error?'待核对':'人工判定'
  return readNumber(p,v)
}
const flags=computed(()=>points.value.map(p=>p.values.map(v=>status(p,v))))
const bad=v=>v==='异常'||v==='超差'
const countBad=computed(()=>flags.value.flat().filter(bad).length)
const reviewCount=computed(()=>flags.value.flat().filter(v=>v==='待核对').length)
function result(i){
  const row=flags.value[i]
  const errors=row.filter(bad)
  if(errors.length)return errors[0]+' '+errors.length
  return ['待核对','待录入','人工判读','人工判定'].find(k=>row.includes(k))||'正常'
}
function focus(row,i){
  const input=grid.value?.$el.querySelector('[data-reading="'+row+'-'+i+'"] input')
  input?.focus()
  input?.select()
}
function next(row,i){
  if(i<points.value[row].values.length)focus(row,i+1)
  else focus(row+1,1)
}
async function extra(p,i){
  if(p.values.length>=1000)return ElMessage.warning('本项已达样板数量上限')
  p.values.push('')
  await nextTick()
  focus(i,p.values.length)
}
const visual=computed(()=>Object.assign(form.value.visual,sampleInfo()))
function sampleInfo(){
  const {code,recommended}=newVisual(props.paper.quantity,form.value.visual.special)
  return {code,recommended}
}
function describe(p){
  return p?[...new Set([p.no,p.kind,title(p),p.original,requirement(p),p.tool,p.readingMode].filter(Boolean))].join(' · '):'已移除'
}
function compare(){
  plan.value=planUpgrade(props.base,form.value,props.latest)
  answers.value={}
}
const conflicts=computed(()=>plan.value?.conflicts??[])
const differences=computed(()=>{
  if(!plan.value)return []
  const {next,changes,draft}=plan.value
  return [...changes.filter(c=>c.conflict||!c.local||!c.latest||!sameStandard(c.local,c.base)||!sameStandard(c.latest,c.base)),
    ...next.points.filter(p=>!changes.some(c=>c.key===p.feature)).map(latest=>({latest})),
    ...draft.points.filter(p=>!p.previous&&!p.retained).map(local=>({local}))]
})
function effect(row){
  if(row.conflict&&!answers.value[row.key])return '请选择'
  if(row.local&&row.latest&&!compatible(row.local,row.latest)&&observed(row.local)&&answers.value[row.key]!=='local')return '保留原记录，新值留空'
  if(!row.base)return row.local?'保留本批新增':'新增，读数留空'
  if(row.conflict&&answers.value[row.key]==='local')return row.local?'保留本批修改':'保留本批删除'
  if(!row.latest)return row.local&&observed(row.local)?'已测记录单列':'新版移除'
  if(!row.local)return row.conflict?'按新版恢复，读数留空':'本批已移除'
  return '兼容读数保留'
}
async function adopt(){
  if(props.locked)return
  if(plan.value.basisConflict&&!answers.value.basis||conflicts.value.some(c=>!answers.value[c.key]))return ElMessage.warning('请先逐项确认冲突')
  reviewing.value=true
  try{
    const check=await props.call('templateReadV2',{code:props.paper.code})
    if(check.record?.id!==plan.value?.next.id){
      plan.value=null
      emit('refresh')
      return ElMessage.warning('模板再次更新，请重新比较')
    }
    const value=applyUpgrade(plan.value,answers.value)
    if(value.points.filter(p=>!p.retained).length>2001)throw Error('项目过多，请先核对本批调整')
    if(props.locked)return
    const {basis,drawing,revision,points}=form.value
    emit('adopt',value,check.record,{from:form.value.template,choices:answers.value,before:{basis,drawing,revision,points}})
    plan.value=null
    ElMessage.success('已带入新版，请复核判定并保存草稿')
  }catch(e){ElMessage.warning(e.message||'无法核对最新模板，请稍后重试')}
  finally{reviewing.value=false}
}
function sync(){
  const p=props.base
  pushing.value={...fromVersion(p,p?'sync':'new'),code:p?.code||props.paper.code,
    basis:form.value.basis,drawing:form.value.drawing,revision:form.value.revision,
    points:points.value.map(standard)}
}
</script>
<template>
 <div v-if="upgrade&&!locked" class="line">
   <b>已带入新版</b><span>请保存本次升级，再继续录入并复核判定。</span>
   <ElButton @click="emit('undo')">撤回本次升级</ElButton>
 </div>
 <div ref="host" class="editor" :inert="locked||!!upgrade">
  <div class="basis-input">
    <b>检验依据</b>
    <ElSelect v-model="form.basis" aria-label="依据类型" style="width:100px"><ElOption v-for="s in ['图纸','SIP']" :value="s" :key="s"/></ElSelect>
    <ElInput v-model="form.drawing" aria-label="本批检验依据" placeholder="图纸或 SIP 编号" maxlength="160"/>
    <ElInput v-model="form.revision" aria-label="本批依据版本" placeholder="依据版本" maxlength="64" style="width:142px"/>
    <ElTag v-if="base" type="info">模板 {{version(base.version)}}</ElTag>
    <small v-else>起检时无模板，可手工建点或导入后暂存</small>
    <ElButton v-if="latestAvailable" type="warning" plain @click="compare" :disabled="!!upgrade">查看新版差异 · {{version(latest.version)}}</ElButton>

  </div>
  <slot/>
  <div class="measurements">
   <StandardPoints ref="selected" :form="batch" :base="base" :locked="locked" measure @append="rows=>rows.forEach(add)" @revise="revise" @remove="remove">
     <template #actions>
       <small>本批调整不改共用模板</small>
       <ElButton v-if="writable&&!latestAvailable&&!upgrade" @click="sync">同步更新共用模板</ElButton>
     </template>
   </StandardPoints>
   <ElTable :data="points" ref="grid" row-key="row" max-height="485" empty-text="暂无检验点，可导入、手工新增，或先保存草稿">
     <ElTableColumn prop="no" label="点号" width="66" fixed/>
     <ElTableColumn label="项目 / 标准与限值" min-width="175" fixed>
      <template #default="{row,$index}">
       <ElButton size="small" type="primary" text :icon="EditPen" @click="selected.open($index)">{{title(row)}}</ElButton>
       <div :class="{attention:pointIssue(row)}">{{requirement(row)}}</div>
      </template>
     </ElTableColumn>
     <ElTableColumn prop="tool" label="量具" min-width="90"/>
     <ElTableColumn v-for="n in samples" :key="n" :label="'样板 '+n" min-width="107" align="center">
       <template #default="{row,$index:i}">
        <span v-if="n>row.values.length">—</span>
        <div v-else :data-reading="i+'-'+n" :class="{out:bad(flags[i][n-1]),unclear:flags[i][n-1]==='待核对'}">
          <ElSelect v-if="row.kind==='外观'" v-model="row.values[n-1]" clearable filterable allow-create default-first-option
            :aria-label="title(row)+' 样板 '+n" placeholder="选或填" @clear="row.values[n-1]=''">
            <ElOption value="正常"/><ElOption value="异常"/>
          </ElSelect>
          <ElInput v-else v-model="row.values[n-1]" :aria-label="title(row)+' 样板 '+n" maxlength="300" placeholder="—"
            :title="row.values[n-1]" @keydown.enter.prevent="next(i,n)"/>
        </div>
       </template>
     </ElTableColumn>
     <ElTableColumn label="备注" min-width="136"><template #default="{row}">
       <ElInput v-model="row.remark" :aria-label="title(row)+' 备注'" placeholder="选填" maxlength="500"/>
     </template></ElTableColumn>
     <ElTableColumn label="判别" width="98" align="center"><template #default="{$index:i}">
       <strong :class="flags[i].some(bad)?'danger':result(i)==='正常'?'ok':'attention'">{{result(i)}}</strong>
     </template></ElTableColumn>
     <ElTableColumn label="操作" fixed="right" width="92" align="center"><template #default="{row,$index}">
       <ElButton size="small" :icon="Plus" type="primary" plain @click="extra(row,$index)">加测</ElButton>
     </template></ElTableColumn>
   </ElTable>
   <small>点击项目调整标准，按 Enter 连续输入。螺纹按原文保留，IQC 人工判定。</small>
   <small v-if="points.some(p=>p.readingMode==='通止组合')">{{gaugeLegend}} 请按 8.03Z/8.02T 填写，缺项可暂存。</small>
   <div v-if="archived.length" class="kept"><b>本批保留记录 · 不参与新标准判别</b>
     <p v-for="p in archived" :key="p.row">{{describe(p)}}　{{p.values.map((v,i)=>'样板 '+(i+1)+' '+(v||'—')).join('　')}}　{{p.remark}}</p>
   </div>
  </div>
  <VisualCheck :data="visual" :qty="paper.quantity" round="初检" editing :encode-image="evidencePng" @busy="v=>emit('busy',v)"/>
  <div class="decision">
    <div class="verdict"><b>系统判别</b><strong :class="countBad?'danger':''">超差或异常 {{countBad}} 项次</strong>
      <span>已录入 {{progress.filled}} / {{progress.total}}</span><span v-if="reviewCount" class="attention">{{reviewCount}} 项次待核对</span></div>
    <div class="line"><b>IQC 人工判定</b>
      <ElRadioGroup :model-value="form.decision" @update:model-value="changeDecision" aria-label="IQC 人工判定"><ElRadioButton value="合格">合格</ElRadioButton><ElRadioButton value="不合格">不合格</ElRadioButton></ElRadioGroup>
      <small v-if="!review">仅保存本轮输入，不提交报告</small>
      <small v-else-if="form.decision==='不合格'">可一并处置或送签，也可稍后处理。</small>
      <small v-else-if="form.decision==='合格'">提交后待贴标</small>
    </div>
    <slot name="disposition"/>
    <p v-if="review?.warning" class="attention" role="status">{{review.warning}}</p>
    <div class="line"><b>判定说明</b><ElInput v-model="form.note" type="textarea" maxlength="2000" :rows="2" :placeholder="review?.system.over&&form.decision==='合格'?'尺寸超差判合格，请说明原因':'补充检验情况或异常原因，可稍后填写'"/></div>
  </div>
 </div>
 <details v-if="history?.length" class="log"><summary>本批操作履历（{{history.length}}）</summary>
    <div v-for="r in history" :key="r.version" class="line">{{beijing(r.time)}}　{{r.by}}　{{r.action==='save'?'保存初检草稿':r.action==='take'?'接手工作':'组长转交'}}
      <span v-if="r.action!=='save'">{{r.from}} → {{r.to}}　{{r.reason}}</span><span v-if="r.upgrade">已核对模板版本差异</span>
    </div>
 </details>
 <ElDialog v-if="plan" :model-value="true" width="min(1000px,94vw)" title="核对本批与新版差异" :show-close="!reviewing" :before-close="()=>{if(!reviewing)plan=null}">
   <p>原模板 {{base?version(base.version):'无'}} → {{version(plan.next.version)}}　新版依据 {{plan.next.basis}} {{plan.next.drawing}} · {{plan.next.revision}}</p>
   <div v-if="plan.basisConflict" class="line">
     <b>检验依据冲突</b>
     <span>原模板 {{base?.drawing||'无'}} {{base?.revision}}　→　本批 {{form.basis}} {{form.drawing}} {{form.revision}}</span>
     <ElSelect :disabled="locked" v-model="answers.basis" aria-label="检验依据冲突" placeholder="请核对依据" style="width:164px">
       <ElOption value="local" label="保留本批依据"/><ElOption value="latest" label="采用新版依据"/>
     </ElSelect>
   </div>
   <p>采用后按新限值重判，须复核人工结论。取消不改变本批内容。</p>
   <ElTable :data="differences" max-height="390" empty-text="检验点未变更">
    <ElTableColumn v-for="(label,k) in {base:'原模板',local:'本批',latest:'最新版'}" :key="k" :label="label" min-width="170">
      <template #default="{row}">{{row[k]?describe(row[k]):row.base?'已移除':'—'}}</template>
    </ElTableColumn>
    <ElTableColumn label="处理方式" width="190"><template #default="{row}">
      <ElSelect v-if="row.conflict" :disabled="locked" v-model="answers[row.key]" placeholder="请选择" aria-label="冲突处理">
        <ElOption value="local" label="保留本批"/><ElOption value="latest" label="采用新版"/>
      </ElSelect>
      <span v-if="!row.conflict||answers[row.key]">{{effect(row)}}</span>
    </template></ElTableColumn>
   </ElTable>
   <template #footer><ElButton :disabled="reviewing" @click="plan=null">取消</ElButton><ElButton type="primary" :disabled="locked" :loading="reviewing" @click="adopt">本批采用新版</ElButton></template>
 </ElDialog>
 <InspectionManager v-if="pushing" :batch-form="pushing" :locked="locked" :call="call" :actor="actor" @close="pushing=null" @published="emit('refresh')"/>
</template>
<style scoped>
.editor{--pad:18px;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.measurements,.decision,.basis-input,.log,.editor :deep(.visual-check){padding:15px 18px;border-radius:10px;border:1px solid #dbe5ef;background:white;max-width:none;margin:0;min-width:0}
.editor :deep(h2){margin:0;font-size:16px}.editor :deep(.point-head){margin-top:0}
.basis-input,.line,.verdict{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.basis-input .el-input{width:min(100%,320px)}.line{margin-top:12px}.line .el-textarea{flex:1;min-width:180px}
.line b{min-width:100px;text-align:right}
.measurements :deep(.el-table){--el-table-header-bg-color:#f3f7fc;--el-table-text-color:#193851;--el-table-header-text-color:#385575}
.measurements :deep(.is-text){padding:2px;height:auto;white-space:normal;text-align:left;overflow-wrap:anywhere}
.measurements :deep(.el-input__inner){font-variant-numeric:tabular-nums;text-align:center}
.measurements :deep(.out .el-input__inner),.danger{color:var(--el-color-danger-dark-2)}
.measurements :deep(.out .el-input__wrapper){box-shadow:0 0 0 1px var(--el-color-danger) inset}
.measurements :deep(.unclear .el-input__wrapper){box-shadow:0 0 0 1px var(--el-color-warning) inset}
.ok{color:#087868}.attention{color:#965805}.verdict{background:#f1f6fc;padding:10px;border-radius:6px}
small{color:#536c84}.kept,.log{margin-top:12px}.log summary{cursor:pointer}
</style>
