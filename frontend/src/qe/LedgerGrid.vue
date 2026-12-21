<script setup>
import {computed,ref,nextTick,watch} from 'vue'
import {ElTable,ElTableColumn,ElButton,ElImage,ElInput,ElSelect,ElOption,ElTag,ElAutocomplete,ElDatePicker,ElMessage} from 'element-plus'
import {Plus} from '@element-plus/icons-vue'
import {allowed,actionStart,ownerOptions,responsibilities,testers} from './model.js'
import {cellText,filterRows,startEdit,saveInline} from './inline.js'
import {ledgerColumns} from './ledger.js'
import {commit} from './store'
import LedgerFilter from './LedgerFilter.vue'

const props=defineProps(['project','user','rows','base','columns','photo','tones','resize','selected'])
const emit=defineEmits(['inspect','void','sort','pick','saved'])
const filters=defineModel('filters')
const draft=defineModel('draft')
const table=ref()
const access=computed(()=>allowed(props.project,props.user))
const fields=computed(()=>props.columns.filter(([k,,,hidden])=>{
  if(k==='state')return false
  if(!hidden||draft.value?.draftId&&k==='grade')return true
  if(draft.value?.repeat&&k==='cause')return true
  return draft.value?.state==='已结案'&&['actual','verifier','owner','cause','plan'].includes(k)
}))
// 默认列按可用宽度分配，保留用户拖动保存的宽度。
const defaults=Object.fromEntries(ledgerColumns().map(([k,,width])=>[k,width]))
const compact={note:94,grade:59,phase:64,cause:115,plan:115,owner:75,due:100,actual:124,verifier:75}
function columnWidth(k,width){
  const min=width===defaults[k]&&compact[k]?compact[k]:width
  return Math.max(min,draft.value?(['actual','due'].includes(k)?149:86):0)
}
const states=['待分析','改善中','待验证','暂时控制','已结案']
const choices=computed(()=>({grade:['A','B','C'],phase:props.project.phases.slice(0,props.project.stage+1),
  type:props.project.categories,models:props.project.models,resp:responsibilities}))
const options=computed(()=>Object.fromEntries(['serial','title',...fields.value.map(c=>c[0]),'state'].map(k=>
  [k,filterRows(props.base,filters.value,k).map(r=>cellText(r,k))])))
function apply(k,value){
  if(value)filters.value[k]=value
  else delete filters.value[k]
}
const visible=computed(()=>{
  if(!draft.value)return props.rows
  if(draft.value.draftId)return [...props.rows,draft.value]
  return props.rows.flatMap(r=>r.historical||r.id!==draft.value.id?[r]:draft.value.repeat?[r,draft.value]:[draft.value])
})
const source=computed(()=>props.rows.find(r=>!r.historical&&r.id===draft.value?.id))
const actionCount=computed(()=>source.value?source.value.actions.length-actionStart(source.value):0)
const editable=row=>access.value.qe&&!row.historical&&!row.voided&&row.state!=='已结案'
const suggestions=key=>(text,done)=>{
  const names=key==='owner'?ownerOptions(props.project):testers
  const list=[...new Set([...names,...props.project.issues.flatMap(i=>i.actions.flatMap(a=>
    key==='owner'?[a.owner]:[a.verifier,a.recordedVerifier,a.reportedVerifier]))].filter(Boolean))]
  done(list.filter(v=>list.includes(text)||v.includes(text)).map(value=>({value})))
}
const rowKey=row=>row===draft.value?'edit-'+row.serial:String(row.serial)
function rowClass({row}){
  if(row===draft.value)return 'qe-writing'
  if(row.voided)return 'qe-voided'
  return [row.historical?'qe-old':'',props.selected===row.serial?'qe-selected':''].join(' ')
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
async function edit(r,key,repeat=false,state){
  if(draft.value||(!repeat&&!editable(r)))return
  emit('pick',r.serial)
  const next=startEdit(props.project,r,repeat)
  if(state)next.state=state
  if(state==='已结案'&&!next.verifier)next.verifier=props.user
  draft.value=next
  await nextTick()
  const root=table.value.$el
  if(state==='已结案')key='verifier'
  const field=root.querySelector('.qe-writing .edit-'+key+' input,.qe-writing .edit-'+key+' textarea')
  const row=root.querySelector('.qe-writing')
  ;(field||row)?.scrollIntoView({block:'nearest',inline:'nearest'})
  field?.focus()
  reveal(field)
  if(['due','actual'].includes(key))field?.click()
}
function setState(row,state){
  if(row===draft.value){
    draft.value.state=state
    if(state==='已结案'&&!row.verifier)row.verifier=props.user
    if(state==='已结案')nextTick(()=>reveal(table.value.$el.querySelector('.edit-verifier input')))
  }
  else edit(row,'state',false,state)
}
function save(){
  const d=draft.value
  const ok=commit(db=>{
    const p=db.projects.find(x=>x.code===props.project.code)
    saveInline(p,p.issues.find(i=>i.id===d.id),props.user,d)
  })
  if(ok){draft.value=null;emit('saved',d.serial);ElMessage.success(d.serial+' 已保存')}
}
</script>

<template>
  <ElTable ref="table" :data="visible" :row-key="rowKey" :row-class-name="rowClass" @focusin="draft&&reveal($event.target)"
    :max-height="draft?.draftId?'clamp(165px, calc(100vh - 510px), 440px)':draft?'clamp(180px, calc(100vh - 400px), 470px)':'clamp(220px, calc(100vh - 435px), 570px)'"
    scrollbar-always-on border @header-dragend="resize" @sort-change="emit('sort',$event.order)" empty-text="暂无匹配问题">
    <ElTableColumn prop="serial" width="77" sortable="custom" fixed>
      <template #header><span @click.stop><LedgerFilter label="NO" :values="options.serial" :filter="filters.serial" :disabled="!!draft" @apply="apply('serial',$event)"/></span></template>
      <template #default="{row}">
        <button class="qtitle qe-no" :disabled="!!draft" :aria-label="'查看 '+row.serial+' 操作履历'" @click="emit('pick',row.serial)">{{String(row.serial).includes('.')?'↳ ':''}}{{row.serial}}</button>
      </template>
    </ElTableColumn>
    <ElTableColumn min-width="158" fixed>
      <template #header><LedgerFilter label="问题点说明" :values="options.title" :filter="filters.title" :disabled="!!draft" @apply="apply('title',$event)"/></template>
      <template #default="{row}">
        <div v-if="row===draft" class="qflex">
          <ElImage v-if="draft.pictures?.length" class="qthumb" :src="draft.pictures[0]" :preview-src-list="draft.pictures" preview-teleported fit="cover"/>
          <ElInput v-model="draft.title" aria-label="问题点说明" class="edit-title" type="textarea" placeholder="填写问题点说明" :autosize="{minRows:2,maxRows:6}"/>
        </div>
        <div v-else class="qflex qe-description">
          <ElImage v-if="photo(row)" class="qthumb" :src="photo(row)" fit="cover" :preview-src-list="row.pictures.length?row.pictures:[photo(row)]" preview-teleported/>
          <button class="qtitle" :disabled="!!draft" :title="editable(row)?'点击编辑问题点说明':'查看操作履历'" @click="editable(row)?edit(row,'title'):emit('pick',row.serial)">{{row.title}}</button>
        </div>
      </template>
    </ElTableColumn>
    <ElTableColumn v-for="[k,name,width] in fields" :key="k" :column-key="k" :min-width="columnWidth(k,width)"
      :width="width===defaults[k]&&compact[k]?undefined:columnWidth(k,width)">
      <template #header><LedgerFilter :label="name" :values="options[k]" :filter="filters[k]" :disabled="!!draft" @apply="apply(k,$event)"/></template>
      <template #default="{row}">
        <div v-if="row===draft" :class="'edit-'+k">
          <ElDatePicker v-if="['due','actual'].includes(k)" v-model="draft[k]" type="date" value-format="YYYY-MM-DD" size="small" :aria-label="name" placeholder="选择日期" style="width:100%"/>
          <ElAutocomplete v-else-if="['owner','verifier'].includes(k)" v-model="draft[k]" :aria-label="name" :fetch-suggestions="suggestions(k)" :debounce="0" size="small" :placeholder="name"/>
          <ElSelect v-else-if="choices[k]" v-model="draft[k]" :aria-label="name" size="small" :multiple="k==='models'">
            <ElOption v-for="(v,n) in choices[k]" :key="v" :value="v" :disabled="k==='phase'&&n<project.phases.indexOf(source?.phase??project.phases[project.stage])"/>
          </ElSelect>
          <ElInput v-else-if="k.startsWith('extra')" v-model="draft.extra[k]" :aria-label="name" size="small"/>
          <ElInput v-else v-model="draft[k]" :aria-label="name" size="small" type="textarea" :autosize="{minRows:2,maxRows:6}" :placeholder="name"/>
        </div>
        <button v-else class="qfield qe-cell" :aria-label="row.serial+' '+name+' '+cellText(row,k)" :disabled="!!draft||!editable(row)" @click="edit(row,k)">
          <small v-if="k==='cause'&&row.causeImages?.length">图 {{row.causeImages.length}}　</small>
          <small v-if="k==='plan'&&row.images?.length">图 {{row.images.length}}　</small>
          <ElTag v-if="k==='grade'" size="small" :type="row.grade==='A'?'danger':row.grade==='B'?'warning':'info'">{{row.grade}}</ElTag>
          <template v-else>{{cellText(row,k)||'—'}}</template>
        </button>
      </template>
    </ElTableColumn>
    <ElTableColumn width="110" fixed="right">
      <template #header><LedgerFilter label="结案状态" :values="options.state" :filter="filters.state" :disabled="!!draft" @apply="apply('state',$event)"/></template>
      <template #default="{row}">
        <ElSelect v-if="row===draft||editable(row)" size="small" :aria-label="row.serial+' 结案状态'" :model-value="row.state" :disabled="!!draft&&row!==draft" @change="setState(row,$event)">
          <ElOption v-for="s in states" :key="s" :value="s" :disabled="s==='已结案'&&(!access.qe||row.repeat||!!row.draftId)"/>
        </ElSelect>
        <ElTag v-else :type="tones[row.state]">{{row.state}}</ElTag>
      </template>
    </ElTableColumn>
    <ElTableColumn width="103" fixed="right" label="再次发生">
      <template #default="{row}">
        <small v-if="row===draft">编辑中</small>
        <small v-else-if="row.historical">历史</small>
        <template v-else-if="!row.voided&&access.qe">
          <ElButton :icon="Plus" type="primary" plain size="small" :disabled="!!draft" :aria-label="row.serial+' 再次发生'" title="同一问题再次发生" @click="edit(row,'cause',true)"/>
          <ElButton v-if="access.lead" link type="danger" :disabled="!!draft" @click="emit('void',row)">作废</ElButton>
        </template>
        <ElButton v-else link @click="emit('inspect',row)">查阅</ElButton>
      </template>
    </ElTableColumn>
  </ElTable>
  <div v-if="draft&&!draft.draftId" class="qe-save">
    <div class="qflex">
      <b>{{draft.serial}} · {{draft.repeat?'再次发生':'编辑'}}</b>
      <small v-if="draft.repeat">{{source.state==='已结案'?'保存后重开，原结案依据保留':'同一问题，保留上次原因与对策'}}</small>
      <small v-else>{{actionCount?'当前发生的第 '+actionCount+' 条措施':'当前问题'}} · 不增加发生次数</small>
      <ElInput v-model="draft.progress" aria-label="补充进展" placeholder="补充进展（选填）" clearable/>
      <ElButton @click="draft=null">取消</ElButton>
      <ElButton type="primary" @click="save">{{draft.repeat?'保存本次发生':draft.state==='已结案'?'确认结案':'保存本行'}}</ElButton>
    </div>
    <div class="qflex">
      <span>验证结果</span>
      <ElSelect v-model="draft.result" @change="draft.verifier ||= user" aria-label="验证结果" style="width:136px">
        <ElOption v-for="v in ['待验证','暂时控制','无效','有效控制']" :key="v" :value="v"/>
      </ElSelect>
      <span>验证依据</span>
      <ElInput v-model="draft.proof" aria-label="验证依据" placeholder="填写验证条件、数量和实际结果，结案时必填"/>
      <small>签核身份 · {{user}}</small>
    </div>
    <small v-if="draft.state==='已结案'">补齐实际完成日期与验证人，选择「有效控制」并填写依据。已有有效验证可直接填写结案依据。</small>
    <small v-else-if="draft.repeat">请先填本次情况或原因并保存。完成措施后点击最新行填写验证结果。</small>
  </div>
</template>
<style scoped>
.qe-cell{font:inherit;text-align:left;color:inherit;background:transparent;border:none;width:100%;min-height:37px;padding:0}
.qe-cell:enabled{cursor:text}
.qe-cell:enabled:hover{background:#edf6ff;box-shadow:inset 0 -1px #60a9f8}
:deep(.qe-writing){--el-table-tr-bg-color:#e9f4ff}
.qe-no{min-height:32px}
.qe-description{gap:6px}
.qe-description .qthumb{width:43px;flex:none}
:deep(.el-table__body tr.qe-voided td),:deep(.qe-voided button){background:#f1f3f6;color:#798594}
:deep(.el-table__body tr.qe-old){color:#60768e;--el-table-tr-bg-color:#fafcff}
:deep(.el-table__body tr.qe-selected){--el-table-tr-bg-color:#edf6ff}
:deep(.el-table__body tr.qe-selected td:first-child){box-shadow:inset 3px 0 #2684eb}
:deep(.el-table__body tr.qe-writing){--el-table-tr-bg-color:#e6f2ff}
:deep(.qtitle){overflow-wrap:anywhere}
.qe-save{background:#f3f8fe;border-block:1px solid #d5e6fb;padding:4px 14px;white-space:nowrap}
.qe-save .qflex{padding:5px 0}
.qe-save .el-input{flex:1;min-width:90px}

</style>
