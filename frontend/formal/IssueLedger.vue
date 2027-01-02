<script setup>
import {computed,ref,shallowRef,reactive,watch,onMounted,onUnmounted,nextTick} from 'vue'
import {ElButton,ElIcon,ElTag,ElMessage,ElInput,ElSelect,ElOption,ElSwitch,ElTable,ElTableColumn,ElPopover,ElCheckbox,ElCheckboxGroup,ElAlert} from 'element-plus'
import {Plus,Search,Setting,ArrowDown,Refresh,Check,Download,Printer} from '@element-plus/icons-vue'
import {mayDiscard,ElMessageBox} from '../src/iqcDialog'
import {issueApi} from '../../backend/src/qeIssueContract'
import {columns,rowsOf,display,timestamp,criteria,filterRows,repeatedRows,newEntry} from './issueRows'
import {pendingAction} from './pending'
import {useOutput} from './qeOutput'
import QeImportPreview from './qeImport/QeImportPreview.vue'
import OriginalLine from './qeImport/OriginalLine.vue'
import {categories as responsibilities} from '../../backend/src/qeIssueContract'
import IssueVoid from './IssueVoid.vue'
import DecisionPanel from './DecisionPanel.vue'
import {decisionContext,historyEntries,resultTone} from './decisionEditor'
import {useMeasures} from './measureEditor'
import {linesOf,isMeasure,live,stageOf} from './measureRows'
import MeasureCell from './MeasureCell.vue'
import MeasureDetail from './MeasureDetail.vue'
import MeasureButtons from './MeasureButtons.vue'
import IssueColumns from './IssueColumns.vue'
import Pictures from './IssuePictures.vue'
const props=defineProps(['actor','items','state','call','rows'])
const emit=defineEmits(['reload','project','recheck'])
const {state,actor}=props
const prefix='issue.'+actor.person+'.'+actor.account+'.'+actor.epoch+'.'
const storage={
  getItem:k=>history.state?.[k]??null,
  setItem:(k,v)=>history.replaceState({...history.state,[k]:v},''),
  removeItem:k=>{const s={...history.state};delete s[k];history.replaceState(s,'')}
}
const initialId=props.items.find(i=>i.id===state.project)?.id??
  props.items.find(i=>storage.getItem('qms.pending.'+prefix+i.id))?.id??props.items[0].id
state.project=initialId
const project=computed(()=>props.items.find(i=>i.id===state.project))
const current=computed(()=>props.rows.find(r=>r.project.id===state.project))
const next=computed(()=>current.value?.project.phases[current.value.project.current+1])
const stage=computed(()=>current.value?.project.phases[current.value.project.current])
const book=shallowRef(),grid=ref(),tab=ref(),historyBox=ref()
const conflict=ref(false)
const held=ref('')
const recovering=computed(()=>!!held.value&&!!project.value?.[held.value])
const busy=ref(false),processing=ref(false),error=ref(''),waiting=ref(false),unavailable=ref(false)
const config=ref(false),configBox=ref(),draft=ref(),note=ref({description:'',images:[]})
const hasNote=computed(()=>!!(note.value.description||note.value.images.length))
const measures=useMeasures(props,'qe',async(_,reopened)=>{if(reopened)state.locate={issue:reopened};await read();emit('reload')},()=>emit('recheck'))
const voiding=ref(null),voidBox=ref()
const expandedHistory=ref(false)
const importing=shallowRef(),importBox=ref(),originals=shallowRef([])
const budget={entries:2048,sheets:24,cells:160000,images:120,expandedBytes:100*1024*1024,timeMs:10000}
function startImport(){
  if(editing.value||!project.value?.add||!current.value)return
  const b=book.value
  importing.value={...current.value.project,version:b.version,fieldsVersion:b.fieldsVersion,fields:b.fields,
    descriptions:effective.value.map(r=>r.entry.description),responsibilities,day:b.day}
}
async function imported(){
  importing.value=null;reset();await read();emit('reload')
}
const typing=computed(()=>!!output.working.value||!!importing.value||!!voiding.value||measures.editing||!!(draft.value||hasNote.value||config.value))
const editing=computed(()=>held.value!==''||typing.value||busy.value||waiting.value||processing.value)
const entry=computed(()=>draft.value?.entry)
const adding=computed(()=>draft.value?.action==='create')
const repeat=computed(()=>draft.value?.action==='repeat')
const selected=ref(''),continuous=ref(false),matches=ref([]),matchError=ref('')
const pictures=shallowRef({}),rechecking=ref(false)
const snapshot=computed(()=>state.books[state.project]??={...criteria(),serial:'',top:0,left:0})
const rows=computed(()=>{
  const b=book.value
  const records=new Map(b?.voids.map(v=>[v.issue,v]))
  return rowsOf(b?.events??[],b?.measures,b?.decisions).map(row=>{
    const record=records.get(row.issue)
    return record?{...row,voidRecord:record,old:true}:row
  })
})
const effective=computed(()=>rows.value.filter(r=>!r.voidRecord))
const repeatCount=computed(()=>effective.value.filter(r=>r.ordinal>0).length)
function startVoid(r){
  if(editing.value||r.old||r.child||!book.value.canVoid)return
  select(r)
  voiding.value={id:book.value.id,issue:r.issue,ordinal:r.ordinal,expected:r.version,projectVersion:book.value.version,
    number:r.number,description:r.entry.description}
}
async function endVoid(done){
  voiding.value=null
  if(done){reset();snapshot.value.mode='voided'}
  await read()
  emit('reload')
}
const labels=computed(()=>new Map(book.value?.models.map(m=>[m.id,m.name])))
const modelOptions=computed(()=>{
  const choices=new Map(labels.value)
  for(const r of rows.value)for(const m of r.entry.models)if(!choices.has(m.id))choices.set(m.id,m.name)
  return [...choices]
})
const filtered=computed(()=>{
  const mode=snapshot.value.mode
  const list=mode==='records'?rows.value:mode==='voided'?rows.value.filter(r=>r.voidRecord):
    mode==='all'?effective.value:effective.value.filter(r=>!r.old&&(
    mode==='open'?!r.decision?.closed:mode==='closed'?r.decision?.closed:
    mode==='current'?r.decision?.group==='当前待验证':r.decision?.status==='暂时控制'))
  return filterRows(list,snapshot.value,labels.value)
})
const totals=computed(()=>{
  const list=effective.value.filter(r=>!r.old)
  const count=fn=>list.filter(fn).length
  return [['all','独立问题',list.length],['repeat','再次发生',repeatCount.value+' 次'],
    ['open','未结案',count(r=>!r.decision?.closed)],['closed','已结案',count(r=>r.decision?.closed)],
    ...list.some(r=>r.decision?.read)?[['current','待验证',count(r=>r.decision?.group==='当前待验证')],
      ['temp','暂时控制',count(r=>r.decision?.status==='暂时控制')]]:[],
    ['voided','已作废',book.value?.voids.length??0],['records','全部记录（含作废）',list.length+(book.value?.voids.length??0)]]
})
const group=computed(()=>rows.value.filter(r=>r.issue===focus.value?.issue))
const drill=ref(null)
const repeated=computed(()=>repeatedRows(effective.value))
const focus=computed(()=>drill.value?
  repeated.value.find(r=>r.serial===drill.value.serial)??repeated.value[0]:
  rows.value.find(r=>r.serial===selected.value))
const trail=computed(()=>{
  const events=book.value?.events.filter(e=>e.issue===focus.value?.issue)??[]
  const updates=book.value?.measures.filter(e=>e.issue===focus.value?.issue).map(e=>{
    const m=e.after.items.find(a=>a.id===e.target)
    const description=m?[m.cause,m.plan,m.owner?.name,m.due,m.actual,e.reason,e.delay].filter(Boolean).join(' · '):
      e.label==='补充原因'?e.after.reasons.at(-1)?.cause:e.after.assigned?.name
    return {...e,number:focus.value.number,action:'measure',entry:{description,images:[]}}
  })??[]
  return [...events,...updates,...group.value.flatMap(historyEntries)].sort((a,b)=>b.version-a.version)
})
const progress=computed(()=>trail.value.find(e=>e.action==='progress'))
const layout=computed(()=>book.value?columns(book.value):[])
const output=useOutput(props.call,book,snapshot,layout,filtered,labels)
const {rights,working,lines}=output
const shown=computed(()=>layout.value.filter(c=>c.visible||draft.value&&(['description','grade','models','category','part','code'].includes(c.name)||c.name.includes('-'))))
function context(row){
  const r=decisionContext(book.value,row,!!project.value?.edit&&!drill.value)
  if(drill.value)r.decision={...r.decision,canVerify:false,canClose:false}
  r.signer=actor.name
  return r
}
function openMeasures(row,field=''){
  if(editing.value)return
  if(!drill.value)select(row)
  const r=context(row),item=row.measure
  if(!r.edit||!field||!item&&measures.hasPending(r))return measures.open(r)
  if(!item&&field==='owner')return measures.open(r,'assign')
  if(!item&&['cause','responsibility'].includes(field))return measures.open(r,'cause')
  const inline=!!item&&!row.child&&shown.value.some(c=>c.name==='plan')
  return measures.open(r,'save',item,inline)
}
const visibleRows=computed(()=>{
  const list=[...filtered.value],d=draft.value
  if(!d)return list.flatMap(linesOf)
  const row={serial:d.serial,writing:true,entry:d.entry}
  if(d.action==='create')list.push(row)
  else{
    const i=list.findIndex(r=>r.issue===d.issue&&!r.old)
    if(i>=0)list.splice(i+Number(repeat.value),Number(!repeat.value),row)
  }
  return list.flatMap(linesOf)
})
const filters=computed(()=>snapshot.value.filters)
const phaseOptions=computed(()=>[...new Set(rows.value.map(r=>r.phase))])
const categories=computed(()=>[...new Set([...book.value.categories,...rows.value.map(r=>r.entry.category)])])
const distinct=k=>[...new Set(rows.value.flatMap(linesOf).map(r=>display(r,k)))]
const structuredClonePlain=v=>JSON.parse(JSON.stringify(v))
const choice=ref({search:'',values:[]}),popup=ref('')
const filterPopovers=new Map()
function bindFilter(key,instance){
  if(instance)filterPopovers.set(key,instance)
  else filterPopovers.delete(key)
}
function applyFilter(k,clear=false){
  if(clear||!choice.value.search&&!choice.value.values.length)delete filters.value[k]
  else filters.value[k]=structuredClonePlain(choice.value)
  // Close this column's popover directly, including when Enter applies the filter.
  filterPopovers.get(k)?.hide()
}
function reset(){Object.assign(snapshot.value,criteria())}
function summary(mode){
  if(editing.value)return
  if(mode!=='repeat'){drill.value=null;reset();snapshot.value.mode=mode;return}
  if(drill.value)return
  const scroll=grid.value.$el.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')
  drill.value={serial:repeated.value.find(r=>!r.old)?.serial,page:window.scrollY,
    top:scroll.scrollTop,left:scroll.scrollLeft,expanded:historyBox.value?.querySelector('details')?.open}
  window.scrollTo(0,0)
}
async function openCheck(row){
  if(editing.value||row.old)return
  select(row)
  const r=context(row)
  const single=row.decision.steps.length===1&&row.decision.status!=='待结案'
  if(single){
    await measures.open(r,'',null,true)
    if(!measures.row||measures.waiting)return
    measures.start(row.decision.steps[0].target)
    await nextTick()
    grid.value?.$el.querySelector('.decision')?.scrollIntoView({block:'nearest'})
    return
  }
  await measures.open(r)
  if(!measures.row||measures.waiting)return
  if(row.decision.status==='待结案')return measures.beginClose()
  const step=row.decision.steps.find(s=>s.status==='待验证')??row.decision.steps.find(s=>s.check)
  if(step)measures.start(step.target)
}
async function back(){
  const previous=drill.value
  drill.value=null
  await nextTick()
  const details=historyBox.value?.querySelector('details')
  if(details)details.open=!!previous.expanded
  grid.value?.setScrollTop(previous.top)
  grid.value?.setScrollLeft(previous.left)
  window.scrollTo(0,previous.page)
}
watch(filtered,list=>{
  if(!typing.value&&!snapshot.value.target&&!list.some(r=>r.serial===selected.value))selected.value=list[0]?.serial??''
})
function select(r){
  if(editing.value)return
  delete snapshot.value.target
  selected.value=snapshot.value.serial=r.serial
}
function scrollToRow(serial){
  nextTick(()=>{
    const el=tab.value?.querySelector(serial?'.qi-active':'.qi-writing')
    if(el)el.scrollIntoView({block:'nearest'})
  })
}
function start(action,row,source,category){
  if(editing.value||!book.value||row?.decision?.closed)return
  conflict.value=false;error.value=''
  const value=source?structuredClone(source.entry):newEntry(book.value,category)
  if(row){
    select(row)
    const e=row.entry
    Object.assign(value,{grade:e.grade,category:e.category,part:e.part,code:e.code,models:e.models.map(m=>m.id)})
    if(action==='edit')Object.assign(value,{description:e.description,values:{...e.values},images:[...e.images]})
  }
  draft.value={action,entry:value,issue:row?.issue,expected:row?.version,
    draft:source?{id:source.id,version:source.version}:undefined,
    serial:row?action==='repeat'?row.number+'.'+(row.ordinal+1):row.serial:'待编号',initial:JSON.stringify(value)}
  nextTick(()=>{
    const el=tab.value?.querySelector('.qi-writing textarea')
    el?.focus()
    scrollToRow()
  })
}
// The review strip only reflects this editor's delta. A saved image ID,
// persisted draft, existing issue and similarity results never enter it.
const localChanges=computed(()=>{
  const d=draft.value
  if(!d)return {lines:[note.value.description],images:note.value.images.filter(f=>f.startsWith('data:'))}
  const before=JSON.parse(d.initial),value=d.entry
  const lines=[]
  for(const [k,label] of Object.entries({description:'说明',grade:'等级',category:'类别',part:'零件',code:'料号'})){
    if(value[k]!==before[k])lines.push(label+'　'+(value[k]||'已清空'))
  }
  if(JSON.stringify(value.models)!==JSON.stringify(before.models))lines.push('已调整适用型号，共 '+value.models.length+' 个')
  for(const [k,v] of Object.entries(value.values)){
    if(v!==before.values[k])lines.push('自定义栏位　'+(v||'已清空'))
  }
  if(before.images.some(f=>!value.images.includes(f)))lines.push('已调整原配图')
  return {lines,images:value.images.filter(f=>f.startsWith('data:'))}
})
const dirty=()=>measures.dirty||hasNote.value||configBox.value?.dirty||draft.value&&draft.value.initial!==JSON.stringify(entry.value)
async function canLeave(){
  if(working.value)return false
  if(importing.value)return importBox.value?.canLeave()??false
  if(voiding.value)return voidBox.value?.canLeave()??false
  if(busy.value||processing.value||rechecking.value||measures.busy||measures.processing)return false
  return mayDiscard(dirty(),'问题记录')
}
async function releaseInput(){
  const refresh=!!held.value
  clearEditor();error.value=''
  if(refresh)await read()
}
async function abandon(){
  if(await canLeave())await releaseInput()
}
function guard(e){if(importBox.value?.dirty||importBox.value?.writing||voidBox.value?.dirty()||voidBox.value?.busy||dirty()||busy.value||processing.value||measures.busy||measures.processing)e.preventDefault()}
let generation=0,alive=true,pictureSerial=0
const request=computed(()=>pendingAction(storage,prefix+state.project))
async function loadImage(file){
  const id=state.project
  const result=await props.call('issueImage',{id,file})
  if(!alive||id!==state.project||unavailable.value||held.value||!project.value)throw Error('无法查看图片')
  return result.data
}
async function thumbnail(data){
  const image=new Image()
  image.src=data
  await image.decode()
  const canvas=document.createElement('canvas')
  const scale=Math.min(1,130/Math.max(image.width,image.height))
  canvas.width=Math.max(1,Math.round(image.width*scale))
  canvas.height=Math.max(1,Math.round(image.height*scale))
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/png')
}
async function preview(files){
  const n=++pictureSerial
  const pending=[...new Set(files)].filter(k=>!k.startsWith('data:')&&!pictures.value[k])
  async function worker(){
    while(n===pictureSerial&&pending.length){
      const file=pending.shift()
      try{
        const small=await thumbnail(await loadImage(file))
        if(n===pictureSerial)pictures.value={...pictures.value,[file]:small}
      }catch(e){
        if(n!==pictureSerial)return
        pictures.value={...pictures.value,[file]:null}
        if(e.status===403){pictures.value={};return}
      }
    }
  }
  await Promise.all([worker(),worker()])
}
function purge(){
  output.clear()
  importing.value=null;originals.value=[]
  voiding.value=null
  measures.reset()
  held.value='';suggestion++
  drill.value=null
  conflict.value=false;processing.value=false
  pictureSerial++;pictures.value={};matches.value=[];book.value=undefined
  config.value=false;draft.value=null;note.value={description:'',images:[]}
}
function pictureFiles(result){
  return [...result.events,...result.drafts].flatMap(e=>e.entry.images)
}
async function read(target='',quiet=false){
  const id=state.project,n=++generation
  if(target)snapshot.value.target=target
  if(!quiet){output.reset();busy.value=true}
  try{
    const result=await props.call('issueReadV5',{id})
    if(n!==generation||!alive)return
    if(quiet&&editing.value)return
    if(book.value?.id!==id)originals.value=[]
    const history=await props.call('issueImportHistory',{id})
    const access=await props.call('issueOutputOptions',{id})
    if(quiet)await output.recheck()
    if(!alive||n!==generation||quiet&&editing.value)return
    rights.value=access
    originals.value=history.items
    book.value=result
    unavailable.value=false
    const q=snapshot.value
    for(const k of Object.keys(q.filters))if(!layout.value.some(c=>c.visible&&c.name===k))delete q.filters[k]
    const locate=state.locate
    target=q.target||locate?.issue
    if(target)q.target=target
    if(target||locate){
      reset()
      if(locate?.grade==='A')snapshot.value.grade='A'
      state.locate=null
    }
    const targetId=target||locate?.issue
    const hit=targetId?filtered.value.find(r=>r.issue===targetId&&!r.old):
      filtered.value.find(r=>r.serial===q.serial)??filtered.value[0]
    if(targetId&&!hit)error.value='未能定位原问题，请按编号重新核对。'
    else if(targetId){delete q.target;error.value=''}
    selected.value=q.serial=hit?.serial??''
    void preview(pictureFiles(result))
    const {left,top}=q
    await nextTick()
    if(q.resume&&project.value?.add){
      const category=q.resume
      delete q.resume
      if(book.value.categories.includes(category)){
        busy.value=false
        start('create',null,null,category)
      }else error.value='原类别已调整，请重新选择。'
    }else if(target||locate)scrollToRow(true)
    else if(!quiet){grid.value?.setScrollTop(top);grid.value?.setScrollLeft(left)}
  }catch(e){
    if(n!==generation||!alive)return
    if(e.status===403)purge()
    unavailable.value=true
    error.value=e.status===403?'项目或问题权限已变化，请重新选择项目。':'台账读取失败，请刷新后核对。'
  }finally{if(n===generation)busy.value=false}
}
let accessReview=0
async function check(){
  const cycle=++accessReview
  if(!alive)return
  if(!project.value){purge();error.value='项目权限已变化，请选择其他项目。';return}
  if(busy.value||measures.busy)return
  if(importing.value&&(!project.value.add||importing.value.version!==current.value?.project.version)){
    importBox.value?.invalidate()
    error.value='项目或登记资格已变化，请关闭导入并重新核对。'
  }
  if(editing.value&&book.value?.decisions.length){
    const original=book.value,retiring=voiding.value
    try{
      const current=await props.call('issueReadV5',{id:original.id})
      if(!alive||cycle!==accessReview||book.value!==original||measures.busy||busy.value||retiring!==voiding.value)return
      const opened=measures.row
      const voided=new Set(current.voids.map(v=>v.issue))
      const read=current.decisions.some(d=>d.read)
      if(!read&&original.decisions.some(d=>d.read)){
        // Discard protected evidence, including previous filter choices.
        // Preserve the writer's revision: never silently rebase an editor.
        book.value={...original,testers:[],decisions:original.decisions.map(d=>({...d,
          read:false,canVerify:false,canClose:false,plannedBy:'',steps:[],events:[],group:'',schedule:null,plannedName:'',block:''}))}
        originals.value=originals.value.map(r=>({...r,phase:'',proof:[],verifier:'',verification:''}))
        delete snapshot.value.filters.verifier
        popup.value='';choice.value={search:'',values:[]}
        if(opened){
          if(measures.review)measures.reset()
          else{
            opened.decision=book.value.decisions.find(d=>d.issue===opened.issue&&d.ordinal===opened.ordinal)
            opened.progress=opened.progress.filter(e=>!e.decision)
            opened.testers=[]
            opened.state={...opened.state,items:opened.state.items.map(a=>({...a,step:undefined}))}
          }
        }
        error.value='验证查阅权限已变化，原验证记录已隐藏。'
      }else if(opened){
        const d=current.decisions.find(x=>x.issue===opened.issue&&x.ordinal===opened.ordinal)
        if(!d||d.version!==opened.version||opened.projectVersion!==current.version||
          (measures.review&&(!d.canVerify||!d.canClose))){
          measures.locked=true;measures.error='记录或验证权限已变化，请核对后重新打开。'
        }
        if(d&&!drill.value)opened.decision={...opened.decision,canVerify:d.canVerify,canClose:d.canClose}
      }
      // A second confirmation still exposes the ledger behind the dialog.
      // Recheck visibility first, without replacing the reviewed revision or input.
      if(retiring){
        const found=current.decisions.find(d=>d.issue===retiring.issue&&d.ordinal===retiring.ordinal)
        if(!current.canVoid||found?.version!==retiring.expected||current.version!==retiring.projectVersion||
          voided.has(retiring.issue))voidBox.value?.invalidate()
        return
      }
      const subject=draft.value?.issue||((hasNote.value||processing.value)&&focus.value?.issue)
      const notice='整项问题已作废，已停止办理。请核对本次输入后取消。'
      if(measures.row&&!measures.row.voidRecord&&voided.has(measures.row.issue)){
        measures.locked=true;measures.owners=[];measures.error=notice;error.value=notice
      }
      if(subject&&voided.has(subject)){
        held.value='voided';conflict.value=false;error.value=notice;unavailable.value=false
        pictureSerial++;pictures.value={};return
      }
    }catch(e){
      if(cycle!==accessReview||book.value!==original||retiring!==voiding.value)return
      if(e.status===403)purge()
      else if(retiring)voidBox.value?.invalidate()
      suspend();return
    }
  }
  if(measures.editing){
    unavailable.value=false
    if(!project.value.edit&&measures.row?.edit&&!measures.review){
      measures.locked=true;measures.owners=[]
      measures.error='操作权限已变化，已停止保存。请核对未保存的输入。'
    }
    return
  }
  if(!editing.value){await read('',true);return}
  const op=adding.value?'add':(draft.value||hasNote.value||processing.value)?'edit':
    configBox.value?.sharedDirty?'manage':null
  if(held.value||op&&!project.value[op]){
    held.value ||= op
    suggestion++;pictureSerial++;pictures.value={};matches.value=[];matchError.value=''
    conflict.value=false;unavailable.value=false
    error.value=held.value==='voided'?'整项问题已作废，请核对后放弃本次输入。':recovering.value?'权限已恢复。请核对输入后继续编辑，不会自动提交。':
      '操作权限已变化，已停止保存。仅保留本账号本次未保存的输入供核对。'
    return
  }
  if(unavailable.value)error.value=''
  unavailable.value=false
  if(adding.value)void suggest()
}
function suspend(){
  output.clear()
  pictures.value={};pictureSerial++;suggestion++;unavailable.value=true;matches.value=[]
  error.value='暂时无法核对权限，请重新核对后继续。'
}
async function resumeEditor(){
  if(!recovering.value||busy.value||!book.value||processing.value)return
  const previous=book.value,id=previous.id
  busy.value=true
  try{
    // Read a fresh, authorized snapshot but never rebase unsaved data on a
    // different project, occurrence, private draft or layout without review.
    const fresh=await props.call('issueReadV5',{id})
    const {items}=await props.call('issueProjects')
    if(!alive||book.value!==previous||!recovering.value)return
    const item=items.find(i=>i.id===id)
    if(!item){purge();emit('recheck');return}
    if(!item[held.value]){suspend();emit('recheck');return}
    const d=draft.value,source=d?.draft
    const issue=d?.issue||hasNote.value&&focus.value?.issue
    const latest=issue&&!fresh.voids.some(v=>v.issue===issue)&&rowsOf(fresh.events,fresh.measures,fresh.decisions).find(r=>r.issue===issue&&!r.old)
    if(fresh.version!==previous.version||fresh.fieldsVersion!==previous.fieldsVersion||
       (config.value&&fresh.layoutVersion!==previous.layoutVersion)||
       (source&&!fresh.drafts.some(r=>r.id===source.id&&r.version===source.version))||
       (issue&&latest?.version!==(d?.expected??focus.value.version))){
      error.value='原记录已变更，不能直接恢复编辑。请先复制要保留的输入，再核对最新记录。'
      return
    }
    book.value=fresh;held.value='';error.value='';unavailable.value=false
    void preview(pictureFiles(fresh))
    if(adding.value)void suggest()
  }catch(e){
    if(e.status===403)purge()
    suspend();emit('recheck')
  }finally{busy.value=false}
}
defineExpose({editing,canLeave,check,suspend})
async function enter(id){
  if(busy.value||!await canLeave())return
  purge();error.value='';state.project=id
  waiting.value=!!request.value.read()
  if(waiting.value)await verify()
  else await read()
}
let suggestion=0
async function suggest(){
  const n=++suggestion,id=state.project,d=draft.value
  matches.value=[];matchError.value=''
  if(held.value||unavailable.value||!adding.value||!project.value?.add||d.entry.description.trim().length<2)return
  try{
    const {items}=await props.call('issueSimilar',{id,description:d.entry.description})
    if(n===suggestion&&d===draft.value&&alive)matches.value=items
  }catch(e){if(n===suggestion&&d===draft.value)matchError.value='暂时无法查询相似问题，请重试'}
}
watch(()=>entry.value?.description,value=>{
  if(value?.trim()&&['请填写问题点说明','请填写本次发生情况'].includes(error.value))error.value=''
  if(draft.value)nextTick(()=>requestAnimationFrame(()=>{if(draft.value)scrollToRow()}))
})
watch(()=>adding.value&&entry.value.description,(_,old,cleanup)=>{
  suggestion++;matches.value=[];matchError.value=''
  const timer=setTimeout(suggest,240)
  cleanup(()=>clearTimeout(timer))
})
function clearEditor(){
  held.value='';conflict.value=false
  draft.value=null;note.value={description:'',images:[]};config.value=false;matches.value=[]
}
async function verify(){
  if(busy.value||!request.value.read())return
  busy.value=true
  try{
    const id=state.project,target=request.value
    const destination=target.read()?.operation.split(':')[1]
    const lookup=cancel=>target.lookup(({key})=>props.call('issueReceipt',{key,id,cancel}))
    let result=await lookup(false)
    if(result.state==='unknown')result=await lookup(true)
    if(!alive||id!==state.project)return
    waiting.value=false;busy.value=false
    if(result.state==='done')await saved(result,destination)
    else{
      error.value='原请求未保存，核对后可重新提交。'
      if(!book.value)await read()
    }
  }catch(e){
    waiting.value=!!request.value.read()
    error.value=e.status===403?'原权限已变化，请联系主管核对保存结果。':'尚未确认保存结果，请重新查询。'
    busy.value=false
  }
}
async function saved(result,destination){
  const nextCategory=result.action==='create'&&continuous.value&&adding.value?entry.value.category:null
  clearEditor()
  error.value='';waiting.value=false;busy.value=false
  const message={progress:'已记录进展',repeat:'已登记再次发生',create:'已登记问题',edit:'已保存本行',draft:'已保存草稿',discard:'已删除草稿',settings:'已应用栏位设置'}
  ElMessage.closeAll('success')
  ElMessage.success({message:message[result.action]+(result.number?' '+result.number+(result.ordinal?'.'+result.ordinal:''):''),duration:1600})
  if(nextCategory)snapshot.value.resume=nextCategory
  await read(destination||(result.number?result.id:''))
  emit('reload')
}
async function submit(change,destination){
  if(!alive||!book.value||busy.value||waiting.value||processing.value||held.value||unavailable.value||rechecking.value)return
  const {id,version,membersVersion,stageVersion,fieldsVersion}=book.value
  if(id!==state.project||id!==project.value?.id){error.value='项目已变化，请核对原问题。';return}
  const body=JSON.parse(JSON.stringify({id,version,membersVersion,stageVersion,fieldsVersion,change}))
  if(!issueApi.issueSave.input.safeParse({...body,key:actor.epoch+'.'+crypto.randomUUID()}).success){
    error.value='请检查文字长度、型号和栏位内容。';return
  }
  busy.value=true;error.value=''
  const target=request.value
  try{
    const intent=destination?'draft:'+destination:change.action
    const result=await target.send(intent,actor.epoch,body,async({operation,...cmd})=>{
      try{return await props.call('issueSave',cmd)}
      catch(e){
        if([400,401,403,409,422].includes(e.status))target.rejected({key:cmd.key,operation})
        throw e
      }
    })
    if(!alive)return
    await saved(result,destination)
  }catch(e){
    if(!alive)return
    busy.value=false
    if(target.read()){
      waiting.value=true
      await verify()
    }else if(e.status===403){
      // The write was denied. Check read rights separately before exposing
      // any old content or deciding whether the local editor may survive.
      suspend();emit('recheck')
    }else if(e.status===409){
      conflict.value=!!(draft.value||hasNote.value)
      error.value=conflict.value?'记录已更新。已保留输入，请先核对新版。':'记录已更新，本次未覆盖。请关闭后重新读取最新设置。'
    }else error.value=e.message
  }finally{busy.value=false}
}
// Never retarget an edit to a newer occurrence or merge someone's edits.
async function compareLatest(){
  if(editing.value&&(!conflict.value||busy.value||processing.value))return
  const prior=book.value,d=draft.value,original=focus.value
  busy.value=true
  try{
    const fresh=await props.call('issueReadV5',{id:prior.id})
    const latest=!fresh.voids.some(v=>v.issue===original?.issue)&&rowsOf(fresh.events,fresh.measures,fresh.decisions).find(r=>r.issue===original?.issue&&!r.old)
    if(!alive||book.value!==prior||draft.value!==d)return
    if(d?.action!=='create'&&(!latest||latest.serial!==original?.serial||
      (d?.action==='edit'&&latest.version!==original.version))){
      error.value='原问题已被修改或再次发生，请复制需要保留的输入，取消后重新打开。最新情况：'+(latest?.entry.description??'不可用')
      return
    }
    if(d?.draft&&!fresh.drafts.some(r=>r.id===d.draft.id&&r.version===d.draft.version)){
      error.value='原草稿已变更，不能覆盖。请复制需要保留的输入，取消后核对。'
      return
    }
    if(d&&Object.keys(d.entry.values).some(id=>!fresh.fields.some(f=>f.id===id&&f.active))){
      error.value='已填写的栏位被停用，不能直接提交。请保留输入并联系项目负责人。'
      return
    }
    const change=prior.phase===fresh.phase?'当前阶段 '+fresh.phase:prior.phase+' → '+fresh.phase
    await ElMessageBox.confirm(change+'。将保留本次输入，重新载入项目和问题记录。请核对后再保存。','核对新版',
      {confirmButtonText:'保留输入并载入',cancelButtonText:'继续核对'})
    if(!alive||book.value!==prior||draft.value!==d)return
    if(d&&latest&&d.issue)d.expected=latest.version
    book.value=fresh
    reset()
    void preview(pictureFiles(fresh))
    conflict.value=false;error.value='已载入新版，请核对当前阶段、类别、型号及输入内容。'
  }catch(e){
    if(e?.status===403){purge();emit('reload')}
    if(e instanceof Error)error.value='读取失败，请重新核对。'
  }finally{busy.value=false}
}
function saveRow(asDraft=false,destination){
  const {action,entry,issue,expected,draft:source}=draft.value
  if(!asDraft){
    if(!entry.description.trim()){
      error.value=repeat.value?'请填写本次发生情况':'请填写问题点说明'
      tab.value.querySelector('.qi-writing textarea')?.focus()
      return
    }
    if(!entry.models.length){error.value='请至少选择一个适用型号';return}
    if(!entry.category){error.value='请选择问题类别';return}
  }
  return submit(adding.value?{action:asDraft?'draft':'create',entry,draft:source}:{action,entry,issue,expected},destination)
}
async function removeDraft(d){
  try{await ElMessageBox.confirm('删除后无法恢复该草稿，已登记的问题不受影响。','删除草稿？',{confirmButtonText:'删除草稿',cancelButtonText:'取消'})}
  catch{return}
  await submit({action:'discard',draft:{id:d.id,version:d.version}})
}
function saveNote(){
  if(!note.value.description.trim())return error.value='请填写进展说明'
  return submit({action:'progress',issue:focus.value.issue,expected:focus.value.version,...note.value})
}
function resize(width,old,column){
  if(editing.value||!column.columnKey||width===old)return
  const name=column.columnKey
  const stored=layoutForSave()
  const col=stored.find(c=>c.name===name)
  if(!col)return
  col.width=Math.min(1600,Math.max(60,width))
  return submit({action:'settings',layoutVersion:book.value.layoutVersion,layout:stored})
}
function layoutForSave(){
  return layout.value.map(({name,width,visible})=>({name,width,visible})).concat(
    book.value.layout.filter(c=>!layout.value.some(f=>f.name===c.name)))
}
const openLabel={create:'登记',edit:'编辑',repeat:'再次发生',progress:'普通跟进'}
onMounted(()=>{
  window.addEventListener('beforeunload',guard)
  enter(state.project)
})
onUnmounted(()=>{
  alive=false;generation++;suggestion++;pictureSerial++
  window.removeEventListener('beforeunload',guard)
})
</script>
<template>
<Teleport to="#qe-issue-head">
  <div class="qi-head">
    <ElSelect :model-value="state.project" @change="enter" :disabled="busy||typing" filterable aria-label="当前项目" style="width:184px">
      <ElOption v-for="r in items" :key="r.id" :label="r.name+' · '+r.spec" :value="r.id"/>
    </ElSelect>
    <template v-if="stage">
      <ElTag>{{stage.name}}</ElTag>
      <div><small>{{current.project.group}}　主负责 {{current.members.find(m=>m.id===current.project.lead)?.name}}</small>
        <small class="target">本阶段目标 {{stage.target||'未设置'}}</small></div>
      <ElButton :disabled="editing||!!drill" @click="$emit('project',current,'edit')">{{current.edit?'项目设置':'查看项目'}}</ElButton>
      <ElButton v-if="current.edit&&next" :disabled="editing||!!drill" type="primary" plain @click="$emit('project',current,'advance')">进入 {{next.name}} →</ElButton>
    </template>
  </div>
</Teleport>
<div ref="tab" class="qdesk qi" :aria-busy="busy" :data-qe-editing="editing?'true':undefined">
<main>
  <ElAlert v-if="error" type="warning" role="alert" :closable="false" :title="error"/>
  <ElButton v-if="conflict&&book&&!unavailable" :loading="busy" @click="compareLatest">核对新版</ElButton>
  <div v-if="waiting&&!config" class="qflex qstrip">
    <strong>保存结果待核对，请勿重复提交</strong>
    <ElButton type="primary" :loading="busy" @click="verify">核对回执</ElButton>
  </div>
  <div v-if="unavailable||!book" class="qflex qstrip">
    <span v-if="busy">正在读取问题台账…</span>
    <ElButton v-else-if="!waiting" @click="typing?$emit('reload'):read()">重新读取台账</ElButton>
  </div>
  <section v-if="held&&!config&&!unavailable" class="qi-held">
    <h2>本次未保存的输入</h2>
    <p v-for="(line,n) in localChanges.lines" :key="n">{{line}}</p>
    <Pictures v-if="localChanges.images.length" :entry="localChanges" :cache="{}" label="本次添加的图片"/>
    <div class="qflex">
      <ElButton plain type="danger" :disabled="busy||processing" @click="abandon">放弃输入</ElButton>
      <ElButton v-if="recovering" type="primary" :disabled="processing||waiting" :loading="busy" @click="resumeEditor">继续编辑</ElButton>
      <ElButton v-else @click="$emit('recheck')">重新核对权限</ElButton>
    </div>
  </section>
  <div v-if="book&&(!held||processing)" v-show="!unavailable&&!held">
    <section class="qe-summary qflex" :inert="editing">
      <h2>项目汇总</h2>
      <ElButton v-for="[k,title,num] in totals"
        :key="k" text :class="{active:(drill?'repeat':snapshot.mode)===k}" @click="summary(k)">{{title}} <b>{{num}}</b></ElButton>
      <small class="qright">{{editing?'保存或取消当前操作后可筛选':'点击统计项查看明细'}}</small>
    </section>
    <section v-if="drill" class="repeat-view">
      <div class="qstrip qflex">
        <ElButton aria-label="返回原筛选" @click="back">‹ 返回原筛选</ElButton>
        <h2>再次发生明细</h2>
        <ElTag>{{new Set(repeated.map(r=>r.issue)).size}} 个问题</ElTag>
        <small>再次发生 {{repeatCount}} 次，含首次共 {{repeated.length}} 行</small>
      </div>
      <ElTable :data="repeated" row-key="serial" max-height="380" scrollbar-always-on
        :row-class-name="({row})=>row.serial===focus?.serial?'qi-active':''"
        @row-click="row=>drill.serial=row.serial" empty-text="本项目尚无再次发生记录">
        <ElTableColumn label="NO" width="84" fixed><template #default="{row}">
          <ElButton link size="small" @click="drill.serial=row.serial">{{row.ordinal?'↳ ':''}}{{row.serial}}</ElButton>
        </template></ElTableColumn>
        <ElTableColumn label="发生类型" width="105"><template #default="{row}">
          <ElTag :type="row.ordinal?'primary':'info'">{{row.ordinal?'再次发生':'首次发现'}}</ElTag>
        </template></ElTableColumn>
        <ElTableColumn label="问题点说明" min-width="250"><template #default="{row}">
          <div class="qi-text"><Pictures :load-image="loadImage" :entry="row.entry" :cache="pictures" label="问题图片"/>
            <b>{{row.entry.description}}</b></div>
        </template></ElTableColumn>
        <ElTableColumn v-for="key in ['phase','grade','category','models','author','time']" :key="key"
          :label="layout.find(c=>c.name===key).label" :min-width="key==='time'||key==='models'?150:90">
          <template #default="{row}">{{display(row,key)}}</template>
        </ElTableColumn>
        <ElTableColumn label="操作" width="118" fixed="right">
          <template #default="{row}"><ElButton size="small" @click="drill.serial=row.serial">查看履历</ElButton></template>
        </ElTableColumn>
      </ElTable>
    </section>
    <section v-show="!drill" class="qledger" :inert="busy||waiting||!!drill">
      <div class="qflex qstrip qfilters" :inert="editing">
        <ElInput v-model="snapshot.query" :prefix-icon="Search" placeholder="模糊查找，例如 线轮 干涉" clearable/>
        <ElButton link type="primary" @click="snapshot.extra=!snapshot.extra">{{snapshot.extra?'收起筛选':'更多筛选'}}</ElButton>
        <ElButton v-if="snapshot.query||snapshot.grade||snapshot.phase||snapshot.category||snapshot.model||Object.keys(filters).length||snapshot.mode!=='all'" link type="primary" @click="reset">清空筛选</ElButton>
        <small v-else>输入 1 或 1.1 可精确查找编号</small>
        <div class="qright qflex"><ElButton :icon="Refresh" @click="read()">刷新</ElButton>
          <ElButton v-if="project?.add&&current" @click="startImport">Excel 导入</ElButton>
          <small v-if="rights.export||rights.print">当前筛选 · {{lines.length}} 行</small>
          <ElButton v-if="rights.export" :icon="Download" :disabled="!lines.length||!!working||output.stale.value" :loading="working==='export'" @click="output.run('export')">下载</ElButton>
          <ElButton v-if="rights.print" :icon="Printer" :disabled="!lines.length||!!working||output.stale.value" :loading="working==='print'" @click="output.run('print')">打印</ElButton>
          <ElButton :icon="Setting" @click="error='';config=true">栏位设置</ElButton></div>
      </div>
      <small v-if="output.notice.value" role="status" class="output-notice">{{output.notice.value}}</small>
      <div class="qflex qstrip qfilters" v-if="snapshot.extra" :inert="editing">
        <ElSelect v-for="[k,label,options] in [['phase','阶段',phaseOptions],['category','类别',categories],['grade','等级',['A','B','C']]]"
          :key="k" v-model="snapshot[k]" :placeholder="label+' · 全部'" :aria-label="label+'筛选'" clearable>
          <ElOption v-for="v in options" :key="v" :value="v"/>
        </ElSelect>
        <ElSelect v-model="snapshot.model" placeholder="型号 · 全部" aria-label="型号筛选" filterable clearable>
          <ElOption v-for="[id,name] in modelOptions" :key="id" :label="name" :value="id"/>
        </ElSelect>
      </div>
      <ElTable ref="grid" :data="visibleRows" :row-key="r=>r.lineKey||r.serial" border scrollbar-always-on
        :max-height="adding?'max(230px,calc(100vh - 450px))':'max(240px,calc(100vh - 480px))'"
        :row-class-name="({row})=>row.writing?'qi-writing':row.child?'qm-child':row.serial===selected?'qi-active':row.old?'qi-past':''"
        :expand-row-keys="measures.inline&&measures.review?[measures.row.serial]:draft&&!adding?[draft.serial]:[]" @header-dragend="resize"
        @scroll="e=>{if(!drill){snapshot.top=e.scrollTop;snapshot.left=e.scrollLeft}}" empty-text="暂无符合条件的问题">
        <ElTableColumn type="expand" width="1" class-name="qi-expand">
          <template #default="{row}">
            <DecisionPanel v-if="measures.inline&&measures.review&&row.serial===measures.row.serial" :editor="measures" :item="row.measure"/>
            <div v-else-if="row.writing&&!adding" class="qi-save qflex">
              <b>{{repeat?'再次发生 · 预计编号 '+draft.serial:draft.serial+' · 编辑'}}</b>
              <small>{{repeat?'填写本次发生情况，图片选填。保存后分配子编号，仍计为同一问题。':'编辑只保留修改履历，不增加发生次数。'}}</small>
              <ElButton class="qright" :disabled="processing" @click="abandon">取消</ElButton>
              <ElButton type="primary" :icon="Check" :loading="busy" :disabled="processing" @click="saveRow()">{{repeat?'保存本次发生':'保存本行'}}</ElButton>
            </div>
          </template>
        </ElTableColumn>
        <ElTableColumn label="NO" width="65" fixed :resizable="false">
          <template #header><ElButton link size="small" :disabled="editing" @click="snapshot.desc=!snapshot.desc">NO {{snapshot.desc?'↓':'↑'}}</ElButton></template>
          <template #default="{row}">
            <small v-if="row.child">└</small>
            <ElButton v-else link size="small" type="primary" :disabled="editing" :aria-label="'查看 '+row.serial+' 操作履历'" @click="select(row)">{{row.serial.includes('.')?'↳ ':''}}{{row.serial}}</ElButton>
          </template>
        </ElTableColumn>
        <ElTableColumn v-for="(c,ci) in shown" :key="c.name"
          :column-key="c.name" :fixed="ci===0&&c.name==='description'&&c.width<=310" :width="c.width" :resizable="!editing">
          <template #header>
            <ElPopover :ref="el=>bindFilter(c.name,el)" width="260" trigger="click" :hide-after="0" :disabled="editing"
              @before-enter="popup=c.name;choice=structuredClonePlain(filters[c.name]||{search:'',values:[]})"
              @after-leave="popup===c.name&&(popup='')">
              <template #reference><ElButton link size="small" class="filter-label" :type="filters[c.name]?'primary':'default'">{{c.label}}<ElIcon><ArrowDown/></ElIcon></ElButton></template>
              <div v-if="popup===c.name" class="qi-filter">
                <ElInput v-model="choice.search" placeholder="输入关键词" clearable @keyup.enter="applyFilter(c.name)"/>
                <ElCheckbox :model-value="!!distinct(c.name).length&&choice.values.length===distinct(c.name).length"
                  :indeterminate="!!choice.values.length&&choice.values.length!==distinct(c.name).length"
                  @change="v=>choice.values=v?distinct(c.name):[]">全选</ElCheckbox>
                <ElCheckboxGroup v-model="choice.values">
                  <ElCheckbox v-for="v in distinct(c.name)" :key="v" :value="v">{{v||'（空白）'}}</ElCheckbox>
                </ElCheckboxGroup>
                <ElButton size="small" @click="applyFilter(c.name,true)">清空</ElButton>
                <ElButton size="small" type="primary" @click="applyFilter(c.name)">筛选</ElButton>
              </div>
            </ElPopover>
          </template>
          <template #default="{row}">
            <template v-if="row.writing">
              <span v-if="isMeasure(c.name)">—</span>
              <Pictures :load-image="loadImage" v-else-if="c.name==='description'" :entry="entry" :cache="pictures" write :label="repeat?'本次发生情况':'问题点说明'" @processing="processing=$event"/>
              <ElSelect v-else-if="c.name==='grade'" v-model="entry.grade" size="small" aria-label="严重等级">
                <ElOption v-for="v in ['A','B','C']" :key="v" :value="v"/></ElSelect>
              <span v-else-if="c.name==='phase'">{{adding||repeat?book.phase:focus?.phase}}</span>
              <span v-else-if="c.name==='author'">{{adding||repeat?actor.name:focus?.author}}</span>
              <small v-else-if="c.name==='time'">{{adding||repeat?'保存时记录':timestamp(focus.at)}}</small>
              <template v-else-if="adding&&['category','models','part','code'].includes(c.name)">
                {{c.name==='models'?entry.models.map(m=>labels.get(m)).join(' / '):entry[c.name]||'—'}}
              </template>
              <ElSelect v-else-if="c.name==='category'" v-model="entry.category" size="small" aria-label="问题类别">
                <ElOption v-for="v in book.categories" :key="v" :value="v"/></ElSelect>
              <ElSelect v-else-if="c.name==='models'" v-model="entry.models" size="small" multiple collapse-tags collapse-tags-tooltip aria-label="适用型号">
                <ElOption v-for="m in book.models" :key="m.id" :label="m.name" :value="m.id"/></ElSelect>
              <ElInput v-else-if="['code','part'].includes(c.name)" v-model="entry[c.name]" :aria-label="c.label" maxlength="200" size="small"/>
              <ElInput v-else v-model="entry.values[c.name]" size="small" maxlength="1000" :aria-label="c.label"/>
            </template>
            <MeasureCell v-else-if="isMeasure(c.name)" :editor="measures" :row="row" :column="c" :context="context(row)"
              :disabled="editing" @open="key=>openMeasures(row,key)"/>
            <small v-else-if="row.child">{{c.name==='description'?'同次发生':''}}</small>
            <div v-else-if="c.name==='description'" class="qi-text">
              <Pictures :load-image="loadImage" :entry="row.entry" :cache="pictures" label="问题图片"/>
              <ElButton link size="small" :type="row.old?'default':'primary'" :disabled="editing"
                @click="project?.edit&&!row.old&&!row.decision?.closed?start('edit',row):select(row)">{{row.entry.description}}</ElButton>
            </div>
            <ElTag v-else-if="c.name==='grade'" size="small" :type="({A:'danger',B:'warning',C:'info'})[row.entry.grade]">{{row.entry.grade}}</ElTag>
            <span v-else>{{display(row,c.name)||'—'}}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn label="结案状态" width="156" fixed="right" align="center">
          <template #default="{row}">
            <template v-if="!row.writing&&!row.child&&row.decision">
              <ElTag v-if="row.voidRecord" size="small" type="info">已作废</ElTag>
              <ElTag v-else size="small" :type="resultTone(row.decision.status)">{{row.decision.status}}</ElTag>
              <ElButton v-if="!row.old&&!row.decision.closed&&row.decision.canVerify&&row.decision.steps.some(s=>s.status!=='改善中')"
                link type="primary" size="small" :disabled="editing" @click="openCheck(row)">{{row.decision.status==='待结案'?'确认结案':'验证'}}</ElButton>
              <ElButton v-else-if="!row.old&&!row.decision.closed&&project?.edit" type="warning" link size="small"
                :disabled="editing" @click="openMeasures(row)">处理</ElButton>
            </template>
          </template>
        </ElTableColumn>
        <ElTableColumn label="操作" fixed="right" :width="book.canVoid?181:116" :resizable="false" align="center">
          <template #default="{row}">
            <small v-if="row.writing">编辑中</small>
            <ElButton v-else-if="row.child" size="small" :disabled="editing" @click="openMeasures(row)">查看措施</ElButton>
            <ElButton v-else-if="row.voidRecord" size="small" :disabled="editing" @click="select(row)">查看作废</ElButton>
            <small v-else-if="row.old">历史 · 只读</small>
            <ElButton v-else-if="project?.edit&&!row.decision?.closed" size="small" plain type="primary" :icon="Plus" :disabled="editing"
              :aria-label="row.serial+' 再次发生'" @click="start('repeat',row)">再次发生</ElButton>
            <ElButton v-else size="small" @click="row.decision?.closed?openMeasures(row):select(row)">查看履历</ElButton>
            <ElButton v-if="book.canVoid&&!row.writing&&!row.child&&!row.old" type="danger" plain size="small"
              :aria-label="row.serial+' 作废'" :disabled="editing" @click="startVoid(row)">作废</ElButton>
          </template>
        </ElTableColumn>
      </ElTable>
      <MeasureButtons v-if="measures.inline&&!measures.review" :editor="measures"/>
      <div v-if="adding" class="qi-new">
        <div class="qflex"><b>新增问题</b><small>{{book.phase}}　{{actor.name}}　保存后自动编号 · 框内 ＋、拖入或 Ctrl + V 配图</small>
          <ElSwitch v-model="continuous" active-text="连续新增"/>
          <ElButton class="qright" :disabled="processing" @click="abandon">取消</ElButton>
          <ElButton :disabled="processing" @click="saveRow(true)">保存草稿</ElButton>
          <ElButton type="primary" :disabled="processing" :loading="busy" @click="saveRow()">{{continuous?'保存并继续':'保存问题'}}</ElButton>
        </div>
        <div class="qi-meta">
          <ElSelect v-model="entry.category" aria-label="问题类别"><ElOption v-for="v in book.categories" :key="v" :value="v"/></ElSelect>
          <ElSelect v-model="entry.models" multiple collapse-tags collapse-tags-tooltip placeholder="适用型号" aria-label="适用型号">
            <ElOption v-for="m in book.models" :key="m.id" :label="m.name" :value="m.id"/></ElSelect>
          <ElInput v-model="entry.part" placeholder="零件名称" maxlength="200"/><ElInput v-model="entry.code" placeholder="料号" maxlength="200"/>
        </div>
        <small v-if="matchError">{{matchError}} <ElButton link size="small" @click="suggest">重试</ElButton></small>
        <div v-for="(m,index) in matches" :key="m.issue" class="qi-similar qflex">
          <b>{{index===0?'相似问题':''}}</b><small>{{m.project===book.id?'本项目':'历史项目'}}</small>
          <span>{{m.name}} · {{m.spec}}　/　{{m.number}}{{m.ordinal?'.'+m.ordinal:''}}</span><strong>{{m.description}}</strong>
          <small>{{m.phase}}　{{m.code}}</small>
          <ElButton v-if="m.project===book.id" class="qright" type="primary" size="small" link :disabled="processing" @click="saveRow(true,m.issue)">暂存草稿，转入原问题</ElButton>
          <small v-else class="qright">仅供参考</small>
        </div>
      </div>
      <div v-else-if="!draft" class="qstrip qflex">
        <template v-if="project?.add"><ElButton type="primary" :disabled="editing" :icon="Plus" @click="start('create')">新增一行</ElButton>
          <ElSwitch v-model="continuous" active-text="连续新增"/></template>
        <small>{{new Set(filtered.map(r=>r.issue)).size}} 个问题 · {{filtered.length}} 条发生记录</small>
        <small class="qright">{{project?.edit?'点击最新行描述编辑，点击 NO 查看履历':'只读 · 点击 NO 查看履历'}}</small>
      </div>
      <div v-for="d in !draft&&project?.add?book.drafts:[]" :key="d.id" class="qstrip qflex">
        <ElTag type="info">草稿</ElTag><span>{{d.entry.description||'未命名问题'}}</span>
        <ElButton size="small" :disabled="editing" @click="start('create',null,d)">继续填写</ElButton>
        <ElButton size="small" plain type="danger" :disabled="editing" @click="removeDraft(d)">删除草稿</ElButton>
      </div>
    </section>
    <section v-if="focus&&!adding" ref="historyBox" class="qi-history" :inert="busy||waiting">
      <div class="qflex"><h2>问题 {{focus.number}} · 操作履历</h2><small>点击 NO 切换问题</small><small class="qright">{{focus.voidRecord?'作废前状态':'当前状态'}}</small><ElTag :type="resultTone(focus.decision?.status)" size="small">{{focus.decision?.status||stageOf(focus.measureState)}}</ElTag>
        <small>{{focus.voidRecord?'作废前在用措施':'在用措施'}} {{live(focus.measureState).length}} 条</small>
        <ElButton type="primary" plain :disabled="editing" @click="openMeasures(focus)">{{measures.hasPending(context(focus))?'核对措施回执':'措施与图片'}}</ElButton></div>
      <div v-if="focus.voidRecord" class="qstrip" style="overflow-wrap:anywhere;white-space:pre-wrap">
        <ElTag type="info" size="small">已作废</ElTag>　{{timestamp(focus.voidRecord.at)}} · {{focus.voidRecord.phase}} · {{focus.voidRecord.author}}　原因　{{focus.voidRecord.reason}}
      </div>
      <div class="traces">
        <article v-for="r in group" :key="r.serial" :class="{chosen:r.serial===focus.serial}">
          <b>{{r.serial}}　{{r.phase}} · {{r.ordinal?'再次发生':'首次发现'}}</b>
          <span>{{r.entry.description}}</span><small>{{r.author}}　{{timestamp(r.at)}}</small>
        </article>
        <article class="recent"><b>最新进展</b><span>{{progress?.entry.description||'暂无进展'}}</span>
          <small v-if="progress">{{progress.author}}　{{timestamp(progress.at)}}</small></article>
      </div>
      <!-- Keep a pending decode mounted until it hands the local image to the
           review strip. No controls or previous content are visible while held. -->
      <div class="qflex progress" v-if="!drill&&!focus.old&&!focus.decision?.closed&&(project?.edit||processing&&!draft)" :inert="!!draft||!project?.edit||measures.editing">
        <Pictures :load-image="loadImage" write compact :readonly="busy||waiting" :entry="note" :cache="pictures" label="最新进展" :placeholder="draft?'请先保存或取消本次编辑，再记录进展':'填写最新进展，例如送样或复测情况。记录进展不占用发生编号。'" @processing="processing=$event"/>
        <ElButton v-if="hasNote" size="small" :disabled="processing" @click="abandon">放弃进展</ElButton>
        <ElButton type="primary" plain :disabled="busy||waiting||processing||!!draft||!hasNote" @click="saveNote">记录进展</ElButton>
      </div>
      <details :key="focus.issue" @toggle="expandedHistory=$event.target.open">
        <summary>全部操作记录（{{trail.length}}）　普通跟进 {{trail.filter(e=>e.action==='progress').length}} 条　·　再次发生 {{group.length-1}} 次</summary>
        <div class="event" v-for="e in trail" :key="e.version">
          <b>{{e.number}}{{e.ordinal?'.'+e.ordinal:''}}　{{e.label||openLabel[e.action]}}</b>
          <small>{{timestamp(e.at)}}　{{e.phase}}　{{e.author}}</small>
          <div>{{e.entry.description}}
            <OriginalLine v-for="src in originals.filter(s=>s.issue===focus.issue&&s.version===e.version)" :key="src.issue+':'+src.version" :expanded="expandedHistory" :source="src" :project="book.id" :call="call"/>
            <small v-if="e.entry.models">{{e.entry.category}} · {{e.entry.grade}} 级　{{display(e,'models')}}　{{e.entry.part}} {{e.entry.code}}</small>
            <small v-for="[id,v] in Object.entries(e.entry.values??{})" :key="id">{{book.fields.find(f=>f.id===id)?.label}}　{{v}}</small>
          </div><span v-if="e.decision&&e.entry.images.length">请在措施与图片中查看验证图</span>
        <Pictures v-else :load-image="loadImage" :entry="e.entry" :cache="pictures" label="履历图片"/>
        </div>
      </details>
    </section>
  </div>
  <QeImportPreview v-if="importing" ref="importBox" :model-value="true" :project="importing" :budget="budget"
    :actor="actor" :call="call" :allow-template="rights.export" :downloading="working==='template'"
    @template="output.run('export',true)" @update:model-value="importing=null" @complete="imported"/>
  <IssueVoid v-if="voiding" ref="voidBox" :record="voiding" :actor="actor" :call="call" @finish="endVoid"/>
  <MeasureDetail v-if="!unavailable&&project&&book" :project="project" :editor="measures" :actor="actor" :load-image="loadImage"/>
  <IssueColumns v-if="config&&project&&book" ref="configBox" :book="book" :project="project" :busy="busy" :error="error"
    :pending="waiting" :offline="unavailable" :held="!!held" :recovering="recovering"
    @resume="resumeEditor" @verify="verify" @retry="$emit('recheck')"
    @close="releaseInput" @save="submit"/>
</main>
</div>
</template>
<style scoped>
.qi-head,.qi-head :deep(.el-button),.qi .qflex{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.qi-head :deep(.el-button){margin-left:0}.qi-head small{display:block;color:#5a738c}.qi-head .target{color:#206ac0}
.qdesk.qi{min-height:auto}
.qi section{max-width:none;margin:0;padding:0;min-width:0}
.qi h2{margin:0}
.qi .qi-held{margin-top:10px;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere}
.qi-held .qflex{margin-top:12px}
.qi .qi-history{margin-top:12px;padding:11px 16px}
.qi .qledger :deep(.el-table){--el-table-header-bg-color:#f3f7fb;--el-table-text-color:#193851;--el-table-header-text-color:#445e76}
.qi main{padding:14px 16px}.qi .qe-summary{margin-bottom:12px;padding:0 16px;gap:0}
.qe-summary h2{margin-right:18px}.qe-summary .el-button{height:48px;border:0;border-bottom:3px solid transparent;border-radius:0;color:#486584;margin:0}
.qe-summary b{font-size:17px;margin-left:7px}.qe-summary .active{color:#1272c5;border-color:#409eff}
.qi .qledger{overflow:hidden}.qi .qledger .qfilters{flex-wrap:wrap;padding:8px 16px;gap:12px}
.qi .output-notice{display:block;padding:0 16px 6px;color:#526986}.qi .qfilters .el-input{width:290px}.qi .qfilters .el-select{width:160px}
.qi .qledger :deep(.cell){padding-inline:7px;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.qi .qledger :deep(th.el-table__cell){background:#f4f7fb;color:#37526d;height:37px}
.qi :deep(.qi-expand .cell){display:none}
.qi :deep(td.el-table__cell){height:52px;color:#183753}
.qi :deep(td.el-table__expanded-cell){padding:0!important}
.qi :deep(.qi-active td){background:#edf6ff!important}
.qi :deep(.qm-child td){background:#f5faff;color:#425e79}
.qi :deep(.qi-past td){background:#fafcfe;color:#506a84}
.qi :deep(.qi-writing td){background:#e6f2ff!important}
.qi .filter-label,.qi-text .el-button{height:auto;font-size:13px;white-space:normal;text-align:left;font-weight:600}
.qi .filter-label :deep(span),.qi-text :deep(.el-button span){display:block;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.qi-text{display:flex;gap:8px;align-items:center}.qi-text .el-button{min-width:0}
.qi-new,.qi-save{padding:10px 14px;background:#f3f8ff}
.qi-meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-top:10px}
.qi-similar{font-size:13px;padding-top:7px}.qi-similar b{width:66px}.qi-similar strong,.qstrip span{overflow-wrap:anywhere}
.traces{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:10px;margin:10px 0;max-height:195px;overflow:auto}
.traces article{border-left:3px solid #8fb5e6;padding:4px 10px;display:grid;gap:3px;align-content:start;font-size:13px;overflow-wrap:anywhere;white-space:pre-wrap}
.traces .chosen{border-color:#3284e0;background:#f4f9ff}.traces .recent{border-color:#10a68d}
.qi-history details{border-top:1px solid #e1eaf3;margin-top:10px;padding-top:6px;font-size:13px}
.qi-history summary{cursor:pointer;color:#496684}
.event{display:grid;grid-template-columns:115px 225px 1fr minmax(80px,16%);gap:8px;align-items:start;white-space:pre-wrap;overflow-wrap:anywhere;padding:9px 0;border-bottom:1px solid #e7edf4}
.event small{display:block}.qi-filter .el-checkbox-group{max-height:224px;overflow:auto;margin:8px 0}
.qi-filter :deep(.el-checkbox){display:flex;height:auto;padding:5px 0;white-space:normal}
.qi-filter :deep(.el-checkbox__label){overflow-wrap:anywhere}
@media(max-width:1100px){.event{grid-template-columns:1fr 2fr}.qi main{padding:9px}.qi .qledger .qfilters{padding:6px 10px}}
</style>
