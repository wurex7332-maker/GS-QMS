<script setup>
import {computed,ref,shallowRef,inject,onUnmounted,nextTick,watch} from 'vue'
import {ElButton,ElInput,ElMessage,ElSelect,ElOption,ElTag} from 'element-plus'
import {ElDialog,ElMessageBox} from './iqcDialog'
import {Plus,CopyDocument,Clock,ArrowLeft} from '@element-plus/icons-vue'
import {dateRange,inRange,dayText} from './iqcMetrics'
import {leadKey} from './lead'
import {actorKey,accounts} from './disposition'
import {standards,compareStandards,reviewProblem,versionText,publish} from './iqcTemplate'
import Measurements from './Measurements.vue'
import TemplateChanges from './TemplateChanges.vue'
const {templates,versions,templateMode,filters,reloadTemplates,templateFailure}=inject(leadKey)
const actor=inject(actorKey)
const selected=ref(''),form=ref(null),mode=ref('edit'),history=ref(templateMode.value==='history'),review=ref(false)
// 履历始终读取最新版本。编辑及核对使用打开这一笔时的基线，跨页刷新不能推进它。
const current=shallowRef(null)
let editVersions
const recent=computed(()=>versions.value.filter(v=>(!selected.value||v.code===selected.value)&&(templateMode.value!=='history'||inRange(v.time,dateRange(filters.range,dayText(new Date()),filters.dates)))).reverse())
const diffs=computed(()=>compareStandards(mode.value==='new'?null:current.value,form.value))
const manager=ref(),measurements=ref(),codeInput=ref(),nameInput=ref(),drawingInput=ref()
const tried=ref(false)
const problem=computed(()=>reviewProblem(form.value,templates.value,diffs.value))
const footerHint=computed(()=>{
 if(history.value)return '历史版本只读'
 if(review.value)return '已进入核对，尚未保存。确认无误后点击「保存并立即生效」。'
 return problem.value?.message||'核对变更后再保存，图纸版本按实际填写。'
})
function resetScroll(){
 const body=manager.value?.closest('.el-dialog__body')
 if(body)body.scrollTop=0
}
watch([review,history,form],resetScroll,{flush:'post'})
async function checkChanges(){
 const issue=problem.value
 if(!issue){review.value=true;return}
 tried.value=true
 ElMessage.warning({message:issue.message,grouping:true})
 await nextTick()
 const input={code:codeInput,name:nameInput,drawing:drawingInput}[issue.target]?.value
 if(input){
   input.$el.scrollIntoView({block:'center',inline:'nearest'})
   input.focus()
 }else if(issue.target)measurements.value?.locatePoint(issue.pointId)
 else resetScroll()
}
const saved=ref('')
const dirty=computed(()=>saved.value!==JSON.stringify(form.value))
function begin(kind,code){
 const t=kind==='new'?null:templates.value.find(v=>v.code===code)
 if(kind==='copy'&&(!t||t.version!==current.value?.version)){
   ElMessage.warning('原模板已变更，请重新选择后再复制')
   return
 }
 selected.value=code
 mode.value=kind
 current.value=t
 editVersions=versions.value
 const copy=kind==='copy'
 form.value={code:copy?'':t?.code||'',original:copy?'':t?.code,from:copy?t.code:'',baseVersion:t?.version||0,
   name:t?.name||'',drawing:t?.drawing||'',reason:'',shape:t?.shape||'shaft',diameter:t?.diameter||10,
   records:[],points:standards(t),isNew:!t||!!t.isNew}
 tried.value=false
 saved.value=JSON.stringify(form.value)
 review.value=false
}
begin('edit',history.value?'':templates.value[0].code)
async function leave(){
 if(!dirty.value)return true
 try{
   await ElMessageBox.confirm('尚未保存的模板调整将丢失。','放弃本次调整？',{confirmButtonText:'放弃调整',cancelButtonText:'继续编辑'})
   return true
 }catch{return false}
}
async function change(kind,code){if(await leave())begin(kind,code)}
async function close(){if(await leave())templateMode.value=''}
function returnToEditor(){
 history.value=false
 if(!dirty.value)begin('edit',templates.value.find(v=>v.code===selected.value)?.code||templates.value[0].code)
}
function save(){
 try{
  if(!reloadTemplates())return
  const next=publish(editVersions,form.value,actor.value)
  versions.value=next
  begin('edit',next.at(-1).code)
  ElMessage.success('已生效 · '+form.value.code+' '+versionText(next.at(-1).version)+'，已有草稿及报告保持原样')
 }catch(e){ElMessage.warning(e.message)}
}
onUnmounted(reloadTemplates)
</script>
<template>
 <ElDialog :model-value="true" :title="history?'模板变更履历':review?'核对共用模板变更':'检验模板管理'" width="min(1120px,95vw)" top="4vh" append-to-body class="iqc-lookup template-editor" :close-on-click-modal="false" :before-close="close">
  <div class="manager" ref="manager">
   <div v-if="templateFailure" role="alert">{{templateFailure}}<ElButton size="small" @click="reloadTemplates">重新读取</ElButton></div>
   <div class="tools" v-if="!review">
    <template v-if="mode==='edit'||history">
     <ElSelect :model-value="selected" filterable aria-label="选择模板" style="width:275px" placeholder="输入料号或品名" @change="code=>change('edit',code)">
      <ElOption v-if="history" value="" label="全部料号"/>
      <ElOption v-for="t in templates" :key="t.code" :label="t.code+' · '+t.name" :value="t.code"/>
     </ElSelect>
    </template>
    <b v-else>{{mode==='copy'?'复制自 '+selected:'新建模板'}}</b>
    <template v-if="!history&&current">
     <ElTag>{{versionText(current.version)}}</ElTag>
     <small>{{current.actor?accounts[current.actor]+' · '+current.time:'初始演示模板'}}</small>
    </template>
    <div class="spacer"/>
    <template v-if="!history&&mode==='edit'">
     <ElButton :icon="Clock" @click="history=true">变更履历</ElButton>
     <ElButton :icon="CopyDocument" @click="change('copy',selected)">复制模板</ElButton>
     <ElButton :icon="Plus" type="primary" plain @click="change('new','')">新建模板</ElButton>
    </template>
    <ElButton v-else-if="!history" :icon="ArrowLeft" @click="change('edit',selected||templates[0].code)">返回模板列表</ElButton>
   </div>
   <div v-if="history" class="versions">
    <small v-if="templateMode==='history'">{{filters.range}} · 共 {{recent.length}} 项</small>
    <p v-if="!recent.length">暂无保存履历。</p>
    <details v-for="(v,i) in recent" :key="v.code+':'+v.version" :open="i===0">
     <summary><b>{{v.code}} · {{v.name}}　{{versionText(v.version)}}</b>　{{v.drawing}}　{{v.standardPoints.length}} 项　{{accounts[v.actor]}}　{{v.time}}</summary>
     <p>{{v.from?'复制自 '+v.from+' '+versionText(v.sourceVersion):v.source||'历史保存'}}　{{v.reason}}</p>
     <TemplateChanges v-if="v.changes" :items="v.changes"/>
     <p v-else>早期版本未记录逐项差异。</p>
     <details><summary>查看此版检验点</summary><Measurements :batch="{...v,records:[]}" :report="{points:v.standardPoints}" template-only/></details>
    </details>
   </div>
   <template v-else>
    <div v-if="review" class="review">
     <b>{{form.code}} · {{form.name}}　{{form.drawing}}</b>
     <p>{{mode==='copy'?'从 '+selected+' 复制为新料号，原模板保留。':'保存后立即用于后续检验。'}}已保存草稿由经办人选择是否更新，正式报告不变。</p>
    </div>
    <template v-else>
     <div class="fields">
      <label>{{mode==='copy'?'新料号':'料号'}}<ElInput ref="codeInput" :aria-invalid="tried&&problem?.target==='code'" v-model.trim="form.code" :disabled="!!form.original" aria-label="模板料号" placeholder="填写新料号"/></label>
      <label>品名<ElInput ref="nameInput" :aria-invalid="tried&&problem?.target==='name'" v-model.trim="form.name" aria-label="模板品名"/></label>
      <label>检验依据与版本<ElInput ref="drawingInput" :aria-invalid="tried&&problem?.target==='drawing'" v-model.trim="form.drawing" aria-label="模板检验依据" placeholder="图纸或 SIP 编号及版本"/></label>
     </div>
     <Measurements ref="measurements" :key="mode+selected" :batch="form" :report="form" editing template-only/>
    </template>
    <TemplateChanges :items="diffs"/>
    <ElInput v-if="!review" v-model.trim="form.reason" aria-label="变更说明" placeholder="变更说明（选填）"/>
   </template>
  </div>
  <template #footer>
   <div class="tools">
    <small role="status" class="feedback" :class="{blocked:!review&&!history&&tried&&problem}">{{accounts[actor]}}　{{footerHint}}</small>
    <ElButton v-if="history" @click="returnToEditor">返回模板管理</ElButton>
    <ElButton v-if="review" @click="review=false">返回编辑</ElButton>
    <ElButton v-else @click="close">关闭</ElButton>
    <ElButton v-if="!history&&!review" type="primary" @click="checkChanges">核对变更</ElButton>
    <ElButton v-if="review" type="primary" @click="save">保存并立即生效</ElButton>
   </div>
  </template>
 </ElDialog>
</template>
<style scoped>
.manager{padding:0 6px}
:global(.el-dialog.iqc-lookup.template-editor){display:flex;flex-direction:column;max-height:92vh}
:global(.el-dialog.iqc-lookup.template-editor .el-dialog__body){min-height:0;max-height:none;overflow:auto}
:global(.el-dialog.template-editor .el-dialog__footer){border-top:1px solid #dae6ef;padding-top:10px}
.fields :deep(.el-input:has([aria-invalid="true"]) .el-input__wrapper){box-shadow:0 0 0 1px #cc5636 inset}
.tools .feedback{flex:1 1 220px;text-align:left;line-height:1.5;overflow-wrap:anywhere}
.tools .feedback.blocked{color:#a74216;font-weight:600}
.tools,.fields{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.spacer{flex:1}.fields,.review{margin:14px 0;background:#eff6fc;padding:12px 16px;border-radius:8px}.fields label{flex:1;line-height:2;color:#254464}.fields label:last-child{flex:1.8}.tools .el-button{margin:0}.versions details{padding:14px 10px;border:1px solid #dbe6f1;border-radius:7px;margin-top:10px}.versions summary{cursor:pointer;color:#204a73}.tools small{color:#566e87}.measure{margin-top:12px}
</style>
