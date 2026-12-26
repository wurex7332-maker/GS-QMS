<script setup>
import {inject as useContext} from 'vue'
import {loginKey} from '../auth/business'
const auth=useContext(loginKey,null)
import {computed,ref,nextTick,watch} from 'vue'
import {ElTable,ElTableColumn,ElIcon,ElButton,ElImage,ElInput,ElSelect,ElOption,ElTag,ElAutocomplete,ElDatePicker,ElMessage} from 'element-plus'
import {Plus,Check,Picture} from '@element-plus/icons-vue'
import {allowed,closureBlock,ownerOptions,responsibilities,testers} from './model.js'
import {cellText,filterOptions,startEdit,saveInline} from './inline.js'
import {ledgerColumns,measureFields} from './ledger.js'
import {pendingImages} from './imageFile'
import PhotoEditor from './PhotoEditor.vue'
import Pictures from './Pictures.vue'
import VerificationPanel from './VerificationPanel.vue'
import {discardChanges} from './discard'
import {disableFuture,needsReview,singleIndex,activeActions,isComplete} from './trial.js'
import {commit} from './store'
import {report} from './feedback'
import LedgerFilter from './LedgerFilter.vue'

const props=defineProps(['project','user','rows','base','columns','tones','resize','selected','ownerFilter','notes'])
const emit=defineEmits(['inspect','void','sort','pick','saved'])
const filters=defineModel('filters')
const draft=defineModel('draft')
const table=ref(),error=ref('')
const imageFields={cause:'causeImages',plan:'images',note:'noteImages'}
const checking=computed(()=>draft.value?.mode==='verify')
const expanded=computed(()=>draft.value&&!draft.value.draftId?[checking.value?String(draft.value.serial):'edit-'+draft.value.serial]:[])
const review=ref()
let before=''
function hasInput(){
  return !!draft.value&&(checking.value?!!review.value?.dirty:JSON.stringify(draft.value)!==before)
}
defineExpose({hasInput})
async function cancelInline(){
  if(await discardChanges(hasInput()||pendingImages.value))draft.value=null
}
function primary(row){
  if(auth&&!auth.binding.can('close',props.project))return '处理'
  if(!closureBlock(row))return '核对'
  return ['待分析','改善中'].includes(row.state)?'处理':'验证'
}
function verify(r){
  if(draft.value||!editable(r))return
  if(auth&&!auth.binding.can('close',props.project))return emit('inspect',r)
  if(props.notes.has(r.id))return emit('inspect',r)
  emit('pick',r.serial)
  if(singleIndex(r)<0||!isComplete(activeActions(r)[0])){
    emit('inspect',r)
    return
  }
  draft.value={id:r.id,serial:r.serial,mode:'verify'}
}
function saved(){
  const serial=draft.value.serial
  draft.value=null
  emit('saved',serial)
}
watch(draft,async d=>{
  error.value=''
  if(!d||d.draftId)return
  await nextTick()
  requestAnimationFrame(()=>{
    const expandedRow=table.value?.$el.querySelector('.el-table__expanded-cell')
    if(!expandedRow)return
    const wrap=expandedRow.closest('.el-scrollbar__wrap')
    const bottom=expandedRow.getBoundingClientRect().bottom-wrap.getBoundingClientRect().bottom
    if(bottom>0)wrap.scrollTop+=bottom+12
  })
})
const access=computed(()=>auth&&!auth.binding.can('follow',props.project)?{}:allowed(props.project,props.user))
const fields=computed(()=>props.columns.filter(([k,,,hidden])=>{
  if(k==='state')return false
  if(!hidden||draft.value?.draftId&&k==='grade')return true
  if(draft.value?.repeat&&k==='cause')return true
  return false
}))
// 默认列按可用宽度分配，保留用户拖动保存的宽度。
const defaults=Object.fromEntries(ledgerColumns().map(([k,,width])=>[k,width]))
const compact={note:94,grade:59,phase:64,cause:115,plan:115,owner:75,due:100,actual:124,verifier:75}
function columnWidth(k,width){
  const min=width===defaults[k]&&compact[k]?compact[k]:width
  return Math.max(min,draft.value&&!checking.value?(['actual','due'].includes(k)?149:86):0)
}

const choices=computed(()=>({grade:['A','B','C'],phase:props.project.phases.slice(0,props.project.stage+1),
  type:props.project.categories,models:props.project.models,resp:responsibilities}))
const options=computed(()=>Object.fromEntries(['serial','title',...fields.value.map(c=>c[0]),'state'].map(k=>
  [k,filterOptions(props.base,filters.value,k,props.ownerFilter)])))
function apply(k,value){
  if(value)filters.value[k]=value
  else delete filters.value[k]
}
const mainRows=computed(()=>{
  if(!draft.value||checking.value)return props.rows
  if(draft.value.draftId)return [...props.rows,draft.value]
  return props.rows.flatMap(r=>r.historical||r.id!==draft.value.id?[r]:draft.value.repeat?[r,draft.value]:[draft.value])
})
// 补充行只读，保留原发生的编辑、验证、再次发生及作废入口。
const visible=computed(()=>mainRows.value.flatMap(r=>[r,...(r.otherMeasures||[]).map(a=>({
  ...a,serial:r.serial,parent:r,historical:r.historical,voided:r.voided
}))]))
const source=computed(()=>props.rows.find(r=>!r.historical&&r.id===draft.value?.id))
const recheck=computed(()=>{
  if(!source.value||draft.value?.repeat||checking.value)return false
  const old=activeActions(source.value).at(-1)
  return old?.result&&needsReview(old,{...draft.value,kind:old.kind,finished:draft.value.actual})
})
const actionCount=computed(()=>source.value?.measureNo||'')
const editable=row=>access.value.qe&&!row.historical&&!row.voided&&row.state!=='已结案'
const suggestions=key=>(text,done)=>{
  const names=key==='owner'?ownerOptions(props.project):testers
  const list=[...new Set([...names,...props.project.issues.flatMap(i=>i.actions.flatMap(a=>
    key==='owner'?[a.owner]:[a.verifier,a.recordedVerifier,a.reportedVerifier]))].filter(Boolean))]
  done(list.filter(v=>list.includes(text)||v.includes(text)).map(value=>({value})))
}
const rowKey=row=>row.parent?row.serial+'-measure-'+row.measureNo:row===draft.value?'edit-'+row.serial:String(row.serial)
function rowClass({row}){
  if(row===draft.value)return 'qe-writing'
  if(row.voided)return 'qe-voided'
  return [row.parent?'qe-measure-line':'',row.historical?'qe-old':'',props.selected===row.serial?'qe-selected':''].join(' ')
}
watch(()=>draft.value?.draftId,async key=>{
  if(!key)return
  await nextTick()
  table.value?.setScrollLeft(0)
  table.value?.$el.querySelector('.qe-writing textarea')?.focus()
})
function reveal(field){
  const cell=field?.closest('td')
  if(!cell||cell.className.includes('fixed-column'))return
  const tr=cell.parentElement
  const left=tr.querySelector('.is-last-column')?.getBoundingClientRect().right
  const right=tr.querySelector('.is-first-column')?.getBoundingClientRect().left
  const box=cell.getBoundingClientRect()
  const wrap=cell.closest('.el-scrollbar__wrap')
  if(wrap && left && right)wrap.scrollLeft+=Math.max(0,box.right-right)+Math.min(0,box.left-left)
}
async function edit(r,key,repeat=false){
  if(draft.value||(!repeat&&!editable(r)))return
  if(repeat&&props.notes.has(r.id))return emit('inspect',r)
  emit('pick',r.serial)
  const next=startEdit(props.project,r,repeat)
  before=JSON.stringify(next)
  draft.value=next
  await nextTick()
  const root=table.value.$el
  const field=root.querySelector('.qe-writing .edit-'+key+' input,.qe-writing .edit-'+key+' textarea')
  const row=root.querySelector('.qe-writing')
  ;(field||row)?.scrollIntoView({block:'nearest',inline:'nearest'})
  field?.focus()
  reveal(field)
  if(['due','actual'].includes(key))field?.click()
}
function save(){
  const d=draft.value
  const problem=(text,key)=>report(error,text,'.qe-writing .edit-'+key,table.value.$el)
  if(!d.title.trim())return problem('请填写问题点说明','title')
  if(!d.models.length)return problem('请选择适用型号','models')
  if(d.repeat&&!d.cause.trim())return problem('请填写本次情况或原因，尚未查明可填「待分析」','cause')
  const ok=commit(db=>{
    const p=db.projects.find(x=>x.code===props.project.code)
    saveInline(p,p.issues.find(i=>i.id===d.id),props.user,d)
  },msg=>error.value=msg)
  if(ok){draft.value=null;emit('saved',d.serial);ElMessage.success(d.serial+' 已保存')}
}
</script>

<template>
  <div class="ledger-wrap" @input="error=''">
  <ElTable ref="table" :expand-row-keys="expanded" :data="visible" :row-key="rowKey" :row-class-name="rowClass" @focusin="draft&&reveal($event.target)"
    :max-height="draft?.draftId?'clamp(165px, calc(100vh - 510px), 440px)':draft?'clamp(280px, calc(100vh - 332px), 560px)':'clamp(220px, calc(100vh - 435px), 570px)'"
    scrollbar-always-on border @header-dragend="resize" @sort-change="emit('sort',$event.order)" empty-text="暂无匹配问题">
    <ElTableColumn type="expand" width="1" class-name="hidden-toggle" label-class-name="hidden-toggle">
      <template #default="{row}">
        <div v-if="draft&&!draft.draftId" class="qe-expanded">
          <VerificationPanel ref="review" v-if="checking&&row.id===draft.id" :key="row.id" :project="project" :issue="row" :user="user" :index="singleIndex(row)" @cancel="cancelInline" @done="saved"/>
          <div v-else-if="row===draft" class="qe-save qflex">
            <b>{{draft.serial}} · {{draft.repeat?'再次发生':'编辑'}}</b>
            <small v-if="error" class="err" role="alert">{{error}}</small>
            <small v-else-if="pendingImages">正在处理图片，请稍候</small>
            <small v-else-if="recheck" class="err">原因、措施或实际完成日期已变更，保存后须重新验证</small>
            <small v-else-if="draft.repeat">{{source.state==='已结案'?'保存后重开，原结案依据保留':'记录本次情况或原因，保留上次处理记录'}}</small>
            <template v-else>
              <small>{{actionCount?'当前措施 '+actionCount:'当前问题'}}</small>
              <small><ElIcon><Picture/></ElIcon> 点击框内 ＋ 上传图片，也可拖入或按 Ctrl + V 粘贴</small>
            </template>
            <ElButton class="qright" @click="cancelInline">取消</ElButton>
            <ElButton :icon="Check" type="primary" :disabled="!!pendingImages" @click="save">{{draft.repeat?'保存本次发生':'保存本行'}}</ElButton>
          </div>
        </div>
      </template>
    </ElTableColumn>
    <ElTableColumn prop="serial" width="77" sortable="custom" fixed>
      <template #header><span @click.stop><LedgerFilter label="NO" :values="options.serial" :filter="filters.serial" :disabled="!!draft" @apply="apply('serial',$event)"/></span></template>
      <template #default="{row}">
        <span v-if="row.parent" class="child-no">↳</span>
        <button v-else class="qtitle qe-no" :disabled="!!draft" :aria-label="'查看 '+row.serial+' 操作履历'" @click="emit('pick',row.serial)">{{String(row.serial).includes('.')?'↳ ':''}}{{row.serial}}</button>
      </template>
    </ElTableColumn>
    <ElTableColumn min-width="158" fixed>
      <template #header><LedgerFilter label="问题点说明" :values="options.title" :filter="filters.title" :disabled="!!draft" @apply="apply('title',$event)"/></template>
      <template #default="{row}">
        <PhotoEditor v-if="row===draft" class="edit-title" label="问题点说明" v-model="draft.title" v-model:images="draft.pictures"/>
        <div v-else-if="!row.parent" class="qflex qe-description">
          <Pictures readonly label="问题点说明" :model-value="row.pictures||[]"/>
          <button class="qtitle" :disabled="!!draft" :title="editable(row)?'点击编辑问题点说明':'查看操作履历'" @click="editable(row)?edit(row,'title'):emit('pick',row.serial)">{{row.title}}</button>
        </div>
        <div v-if="row.parent||row.showMeasures||row.measureState?.includes('待核对')" class="measure-caption">
          <ElButton link type="primary" size="small" :disabled="!!draft" :aria-label="row.serial+' 查看措施 '+row.measureNo"
            @click="emit('pick',row.serial);emit('inspect',row.parent||row)">措施 {{row.measureNo}}</ElButton>
          <span>{{row.measureKind}} · {{row.measureState}}</span>
        </div>
      </template>
    </ElTableColumn>
    <ElTableColumn v-for="[k,name,width] in fields" :key="k" :column-key="k" :min-width="columnWidth(k,width)"
      :width="width===defaults[k]&&compact[k]?undefined:columnWidth(k,width)">
      <template #header><LedgerFilter :label="name" :values="options[k]" :filter="filters[k]" :disabled="!!draft" @apply="apply(k,$event)"/></template>
      <template #default="{row}">
        <div v-if="row===draft" :class="'edit-'+k">
          <PhotoEditor v-if="imageFields[k]" :label="name" v-model="draft[k]" v-model:images="draft[imageFields[k]]"/>
          <ElDatePicker :disabled-date="k==='actual'?disableFuture:undefined" v-else-if="['due','actual'].includes(k)" v-model="draft[k]" type="date" value-format="YYYY-MM-DD" size="small" :aria-label="name" placeholder="选择日期" style="width:100%"/>
          <ElAutocomplete v-else-if="['owner','verifier'].includes(k)" v-model="draft[k]" :aria-label="name" :fetch-suggestions="suggestions(k)" :debounce="0" size="small" :placeholder="name"/>
          <ElSelect v-else-if="choices[k]" v-model="draft[k]" :aria-label="name" size="small" :multiple="k==='models'">
            <ElOption v-for="(v,n) in choices[k]" :key="v" :value="v" :disabled="k==='phase'&&n<project.phases.indexOf(source?.phase??project.phases[project.stage])"/>
          </ElSelect>
          <ElInput v-else-if="k.startsWith('extra')" v-model="draft.extra[k]" :aria-label="name" size="small"/>
          <ElInput v-else v-model="draft[k]" :aria-label="name" size="small" type="textarea" :autosize="{minRows:2,maxRows:6}" :placeholder="name"/>
        </div>
        <div v-else-if="row.parent" class="measure-data">
          <template v-if="measureFields.includes(k)">
            {{cellText(row,k)||'—'}}
            <Pictures v-if="imageFields[k]" readonly :label="name" :model-value="row[imageFields[k]]||[]"/>
          </template>
        </div>
        <div v-else class="cell-view">
          <button class="qfield qe-cell" :aria-label="row.serial+' '+name+' '+cellText(row,k)" :disabled="!!draft||!editable(row)" @click="edit(row,k)">
          <ElTag v-if="k==='grade'" size="small" :type="row.grade==='A'?'danger':row.grade==='B'?'warning':'info'">{{row.grade}}</ElTag>
          <template v-else>{{cellText(row,k)||'—'}}</template>
          </button>
          <Pictures v-if="imageFields[k]" readonly :label="name" :model-value="row[imageFields[k]]||[]"/>
        </div>
      </template>
    </ElTableColumn>
    <ElTableColumn width="148" fixed="right">
      <template #header><LedgerFilter label="结案状态" :values="options.state" :filter="filters.state" :disabled="!!draft" @apply="apply('state',$event)"/></template>
      <template #default="{row}">
        <template v-if="!row.parent">
          <span v-if="checking&&row.id===draft.id&&!row.historical" class="verifying">验证中</span>
          <div v-else-if="row===draft||editable(row)" class="state-cell">
            <small v-if="row===draft">保存后自动判断</small>
            <template v-else>
              <ElTag :type="tones[row.state]" size="small">{{row.state}}</ElTag>
              <ElButton :disabled="!!draft" size="small" :type="primary(row)==='处理'?'warning':'primary'" :plain="primary(row)==='处理'" :aria-label="row.serial+' '+primary(row)" @click="verify(row)">{{primary(row)}}</ElButton>
            </template>
          </div>
          <ElTag v-else :type="tones[row.state]">{{row.state}}</ElTag>
        </template>
      </template>
    </ElTableColumn>
    <ElTableColumn width="148" fixed="right" label="操作">
      <template #default="{row}">
        <template v-if="!row.parent">
          <small v-if="row===draft">编辑中</small>
          <small v-else-if="row.historical">历史</small>
          <template v-else-if="!row.voided&&access.qe">
            <ElButton :icon="Plus" type="primary" plain size="small" :disabled="!!draft" :aria-label="row.serial+' 再次发生'" title="同一问题再次发生" @click="edit(row,'cause',true)">再次发生</ElButton>
            <ElButton v-if="access.lead" plain size="small" type="danger" :disabled="!!draft" @click="emit('void',row)">作废</ElButton>
          </template>
          <ElButton v-else size="small" @click="emit('inspect',row)">查阅</ElButton>
        </template>
      </template>
    </ElTableColumn>
  </ElTable>
  </div>
</template>
<style scoped>
.measure-caption{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:#50677e;font-size:12px;line-height:1.5}
.measure-caption .el-button{font-size:13px;padding:3px 0}
.measure-data{white-space:pre-wrap;overflow-wrap:anywhere;padding:5px 0}
.child-no{color:#60768e}
:deep(.el-table__body tr.qe-measure-line:not(.qe-selected)){--el-table-tr-bg-color:#f7faff}
.qe-cell{font:inherit;text-align:left;color:inherit;background:transparent;border:none;width:100%;min-height:37px;padding:0}
.qe-cell:enabled{cursor:text}
.qe-cell:enabled:hover{background:#edf6ff;box-shadow:inset 0 -1px #60a9f8}
:deep(.qe-writing){--el-table-tr-bg-color:#e9f4ff}
.qe-no{min-height:32px}
.qe-description{gap:6px}
:deep(.el-table__body tr.qe-voided td),:deep(.qe-voided button){background:#f1f3f6;color:#798594}
:deep(.el-table__body tr.qe-old){color:#60768e;--el-table-tr-bg-color:#fafcff}
:deep(.el-table__body tr.qe-selected){--el-table-tr-bg-color:#edf6ff}
:deep(.el-table__body tr.qe-selected td:first-child){box-shadow:inset 3px 0 #2684eb}
:deep(.el-table__body tr.qe-writing){--el-table-tr-bg-color:#e6f2ff}
:deep(.qtitle){overflow-wrap:anywhere}
.ledger-wrap{container-type:inline-size}
.ledger-wrap :deep(.hidden-toggle){visibility:hidden;padding:0!important}
.ledger-wrap :deep(.el-table__expanded-cell){padding:0!important;background:#f4f9ff}
.qe-expanded{position:sticky;left:0;width:calc(100cqw - 14px);max-width:100%;white-space:normal}
.qe-save{padding:8px 15px;background:#f4f9ff;font-size:13px;gap:12px;flex-wrap:wrap}
.qe-save b,.verifying{color:#1564ac}
.qe-save .err{color:#bd3228}
.qe-save .el-icon{vertical-align:middle}
.state-cell{display:flex;align-items:center;justify-content:space-between;gap:4px}
.ledger-wrap :deep(.el-button--small:not(.is-link)){padding-inline:6px;height:26px}
.ledger-wrap :deep(.el-button+.el-button){margin-left:4px}
.state-cell .el-select{min-width:0;flex:1}
.state-cell .el-select :deep(.el-select__wrapper){padding-inline:5px}
.state-cell .el-button{font-size:13px}
.cell-view{display:flex;align-items:flex-start;flex-wrap:wrap}
.cell-view .qe-cell{min-width:0}
</style>
