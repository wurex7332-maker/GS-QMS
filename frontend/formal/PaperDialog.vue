<script setup>
import {labelKey} from './labelClient'
import LabelNotice from './LabelNotice.vue'
import {computed,inject,ref,watch,onMounted,onUnmounted} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElAutocomplete,ElForm,ElFormItem,ElDatePicker,ElTag,ElMessage} from 'element-plus'
import {ElDialog,ElMessageBox,mayDiscard} from '../src/iqcDialog'
import {paperApi,sheet,deadline,plan,calendarIssue} from '../../backend/src/paperContract'
import {pendingAction} from './pending'
import {ElConfigProvider} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import {initialReview} from '../../backend/src/initialReview'
import {flowApi} from '../../backend/src/flow01Contract'
import {readQueue,readWithFlow} from './flow01Client'
import {useFlow01} from './useFlow01'
import {otherHandlerHint} from './flow01Plan'
import Flow01Choice from './Flow01Choice.vue'
import {initialApi} from '../../backend/src/initialContract'
import PartLookup from './PartLookup.vue'
import InitialReport from './InitialReport.vue'
import PaperCalendar from './PaperCalendar.vue'
import DraftEditor from './DraftEditor.vue'
import {draftApi,emptyDraft} from '../../backend/src/draftContract'
import StandardPoints from './StandardPoints.vue'
import {version} from './standards'
import {ArrowLeft} from '@element-plus/icons-vue'
import {receiving,beijing as dateTime} from './paperRows'

const labels=inject(labelKey),markNote=ref('')
const props=defineProps(['view','actor','call'])
const emit=defineEmits(['close','page'])
const {home,item}=props.view
const mode=ref(props.view.mode)
const busy=ref(false),loading=ref(false),problem=ref(''),notice=ref(''),field=ref('')

const saveBar=ref(),editor=ref(),submitted=ref(),receipt=ref()
const reportCheck=computed(()=>form.value?initialReview(form.value,paper.value.quantity):null)
const shownIssue=ref(false)
const inlineChoice=ref()
async function submitInitial(){
  if(!reportCheck.value||busy.value||stale.value||upgrade.value||pending.value||waiting.value||editingPhotos.value||loading.value)return
  shownIssue.value=true
  problem.value=''
  const issue=reportCheck.value.issue
  if(issue){
    await editor.value?.locate(issue)
    return
  }
  const state=current.value.draft
  return run(async()=>{
    const initial={startId:state?.startId??current.value.id,expected:state?.version??0,body:draftData()}
    if(disposition.inline.value){
      let intent
      try{intent=disposition.intent()}catch(e){
        // Keep the live eligibility check as the only source of its message.
        if(e.qualification)return inlineChoice.value?.$el.scrollIntoView({block:'nearest'})
        return warn(e.message)
      }
      if(intent)return send('flowApply',{initial,intent})
    }
    return send('initialSubmit',initial)
  })
}
let reportRead=0,submittedToken=''
async function openSubmitted(result,refresh=false){
  const serial=++reportRead
  receipt.value=result
  submitted.value=null
  notice.value='初检已提交 · '+result.status
  problem.value=''
  form.value=null
  upgrade.value=null
  beforeAdoption=undefined
  if(!refresh){
    disposition.reset()
    baseline=snapshot()
  }
  try{
    if(!result.flow&&(result.action||result.status!=='待贴标')){
      const next=(await readQueue(props.call)).find(row=>row.batch===result.batch)
      if(serial!==reportRead)return
      if(next)receipt.value=next
    }
    const id=receipt.value.id
    if(!id){problem.value='暂无本报告查阅权限';return}
    const report=await readWithFlow(props.call,'initialRead',{id})
    if(serial!==reportRead)return
    if(markNote.value&&submittedToken&&report.labeling?.target?.expected!==submittedToken){
      changed('贴标依据已变化，请保留原备注并重新核对。')
      return
    }
    submittedToken=report.labeling?.target?.expected
    submitted.value=report
    if(!refresh&&report.decision==='合格'&&report.labeling?.target)window.scrollTo(0,0)
  }catch(e){if(serial===reportRead)problem.value=e.status===403?'暂无本报告查阅权限':'报告读取失败，原提交结果不变。请重新读取。'}
}
async function applyFlow(take=false){
  const state=queued.value
  if(!state||busy.value||pending.value||stale.value)return
  if(take&&!await confirm('接手后由你办理本批处置，原检验记录和署名保留。','确认接手处置'))return
  let intent
  try{intent=take?{kind:'take'}:disposition.intent()}catch(e){return warn(e.message)}
  await run(()=>send('flowApply',{report:state.report,expected:state.version,intent}))
}
function revealField({target}){
  if(!target.matches('input,textarea'))return
  requestAnimationFrame(()=>{
    const bar=saveBar.value
    if(!bar||document.activeElement!==target||getComputedStyle(bar).position!=='sticky')return
    const overlap=target.getBoundingClientRect().bottom-bar.getBoundingClientRect().top
    if(overlap>0)window.scrollBy(0,Math.ceil(overlap)+8)
  })
}
const page=computed(()=>['active','batch'].includes(mode.value))
watch(page,value=>{
  emit('page',value)
  if(value)window.scrollTo(0,0)
},{immediate:true})
const {choices:startSites,showSite}=receiving(home)
const sites=computed(()=>mode.value==='new'?startSites:home.sites)
const paper=ref(item?.paper?{...item.paper}:{site:sites.value[0]?.code,number:'',lot:'',supplier:'',supplierId:null,
  code:'',quantity:'',received:home.today,template:null})
const current=ref(item),choices=ref(),note=ref(''),asking=ref(false)
async function suggestMaterials(query,done){
  try{
    const result=await props.call('templateListV2')
    const text=query.trim().toLowerCase()
    done(result.items.filter(t=>t.version&&[t.code,t.name].some(s=>s.toLowerCase().includes(text))).map(t=>({value:t.code,name:t.name})))
  }catch{done([]);warn('料号候选读取失败，请核对权限或重试')}
}
const cal=home.calendar
const calendar=ref(cal?{from:cal.from,to:cal.to,week:[...cal.week],off:[...cal.off],on:[...cal.on],notice:cal.notice}:
  {from:'',to:'',week:[],off:[],on:[],notice:''})
const site=computed(()=>home.sites.find(s=>s.code===paper.value.site))
const editing=computed(()=>['new','known'].includes(mode.value))
const canStart=computed(()=>mode.value==='known'?current.value?.canStart:site.value?.start)
const waiting=computed(()=>['active','known'].includes(mode.value)&&current.value?.waiting)
watch(()=>props.view.home,latest=>{
  if(busy.value||pending.value||labels.busy)return
  if(receipt.value){
    const row=latest.batches.find(r=>r.id===receipt.value.batch)?.initial
    if(!row||row.flow?.version!==receipt.value.flow?.version||
       (receipt.value.flow?.canAct&&!row.flow?.canAct)){
      submitted.value=null
      changed(otherHandlerHint(receipt.value.flow,row?.flow)||'本批处置已变化，请返回台账核对最新记录。')
      return
    }
    openSubmitted(row,true)
    disposition.refresh()
    return
  }
  if(mode.value==='batch'||handoff.value){
    const row=latest.batches.find(r=>r.id===current.value.id)
    if(handoff.value&&!(mode.value==='take'?row?.draft?.canTake:row?.draft?.canTransfer)){
      changed('当前已无交接资格或经办人已变化，请返回工作台核对。')
      return
    }
    if(!row||row.draft?.version!==(current.value.draft?.version??0)||row.draft?.canEdit!==current.value.draft?.canEdit){
      changed(otherHandlerHint(current.value.draft,row?.draft))
      return
    }
    if(form.value)checkLatest()
  }
  if(mode.value==='active'){
    if(form.value)checkLatest()
    const updated=latest.active.find(r=>r.id===current.value.id)
    if(updated){
      if(current.value.waiting&&!updated.waiting)problem.value=''
      current.value=updated
    }else{
      const saved=latest.batches.find(r=>r.paper.site===paper.value.site&&r.paper.number===paper.value.number)
      if(form.value)return changed('本单已由其他窗口办理。已保留本页输入供核对，请返回工作台。')
      if(saved)show('batch',saved,'已由首次保存者建立批次，原记录保持不变')
      else emit('close')
    }
  }
  if(mode.value==='known'){
    const updated=latest.known.find(r=>r.paper.site===paper.value.site&&r.paper.number===paper.value.number)
    if(updated){
      if(current.value.waiting&&!updated.waiting)problem.value=''
      current.value=updated
    }
    else if(baseline!==snapshot()){
      conflict.value=true
      problem.value='该纸单已由他人建批，已保留本次输入。请核对原批次。'
    }else find()
  }
  if(mode.value==='review'&&!latest.pending.some(r=>r.id===current.value.id)){
    current.value={...current.value,canResolve:false}
    notice.value='来源状态已更新，请重新查询'
  }
})
const heading=computed(()=>({take:'接手工作',transfer:'转交工作',new:'开始来料检验',review:'纸单来源核实',known:'已知来料 · 未检',
  calendar:'维护公司工作日历'})[mode.value])
const payload=computed(()=>({...paper.value,quantity:Number(paper.value.quantity),template:choices.value?.template?.id??null}))

const form=ref(),base=ref(),latestTemplate=ref(),writable=ref(false),upgrade=ref()
const disposition=useFlow01(props.call,form,current,receipt)
const {plan:flowPlan,fields:flowFields,queued,error:flowError,title:flowTitle}=disposition
const trail=ref([]),editingPhotos=ref(false),stale=ref(false)
const handoff=computed(()=>['take','transfer'].includes(mode.value))
const receiver=ref(''),targets=ref([]),canConfirm=ref(true)
const choicesForReason=(q,done)=>done(['工作安排调整','工作量平衡','临时请假','班次交接','支援其他工作','检验设备或量具限制','专业检验能力匹配','紧急任务调整']
  .filter(x=>x.includes(q)).map(value=>({value})))
function draftData(){
  if(!form.value)return null
  const visual={...form.value.visual}
  delete visual.code
  delete visual.recommended
  return {...form.value,visual}
}
const snapshot=()=>JSON.stringify([markNote.value,paper.value,calendar.value,note.value,receiver.value,draftData(),upgrade.value,disposition.userInput.value])
let baseline=snapshot(),seq=0
watch(()=>labels.succeeded,()=>{
  if(receipt.value){
    markNote.value=''
    submitted.value=null
    baseline=snapshot()
  }
},{flush:'sync'})
const standards=ref(),sourceError=ref('')
let reading=0
const reload=ref(0)
function changed(message){
  stale.value=true
  if(handoff.value){canConfirm.value=false;targets.value=[]}
  problem.value=message||'经办人或数据已变更。已保留本页输入供核对，不能覆盖，请返回查看最新记录。'
}
async function checkLatest(){
  try{
    const result=await props.call('templateReadV2',{code:paper.value.code})
    latestTemplate.value=result.record
    writable.value=result.write
  }catch{warn('新版读取失败，当前输入保留，请稍后重试')}
}
let beforeAdoption
function undoUpgrade(){
  if(!beforeAdoption||stale.value||busy.value||pending.value)return
  form.value=beforeAdoption.form
  base.value=beforeAdoption.base
  beforeAdoption=undefined
  upgrade.value=null
}
function adopt(value,record,change){
  if(stale.value||busy.value||pending.value)return
  beforeAdoption={form:form.value,base:base.value}
  form.value=value
  base.value=record
  upgrade.value=change
}
watch([mode,()=>current.value?.id,reload],async()=>{
  const n=++reading
  standards.value=base.value=latestTemplate.value=form.value=upgrade.value=null
  trail.value=[]
  writable.value=stale.value=false
  sourceError.value=''
  if(!page.value||receipt.value)return
  const {code,template}=paper.value
  loading.value=true
  try{
    if(mode.value==='batch'){
      const {items}=await props.call('draftDesk')
      if(n!==reading)return
      const info=items.find(r=>r.id===current.value.id)
      if(!info)throw Error()
      current.value={...current.value,draft:info}
      const queue=await readQueue(props.call)
      if(n!==reading)return
      const done=queue.find(r=>r.batch===info.id)
      if(done)return await openSubmitted(done)
    }
    const info=current.value.draft
    const edit=mode.value==='active'||info?.canEdit
    const draft=edit&&info?await props.call('flowDraftRead',{id:info.id}):null
    if(n!==reading)return
    if(draft&&draft.version!==info.version)throw Error()
    const selected=info?info.template:template
    let source=null
    if(selected){
      const history=(await props.call('templateHistory')).items.find(r=>r.id===selected)
      if(!history)throw Error()
      source=(await props.call('templateReadV2',{code,version:history.version})).record
      if(source?.id!==selected)throw Error()
    }
    const latest=edit?await props.call('templateReadV2',{code}):null
    if(n!==reading)return
    standards.value=base.value=source
    if(edit){
      latestTemplate.value=latest.record
      writable.value=latest.write
      form.value=draft?.body??emptyDraft(source)
      if(draft?.plan)flowPlan.value=draft.plan
      trail.value=draft?.history??[]
    }
    baseline=snapshot()
  }catch{
    if(n===reading)sourceError.value='未能读取检验标准或草稿，请核对权限后重试。原记录未改变。'
  }finally{if(n===reading)loading.value=false}
},{immediate:true})
async function loadTargets(){
  if(mode.value!=='transfer')return
  canConfirm.value=false
  try{
    const result=await props.call('draftTargets',{id:item.id})
    if(stale.value)return
    if(result.version!==item.draft.version)return changed()
    targets.value=result.items
    if(!targets.value.length)return warn('当前范围暂无其他具备检验资格的接收人')
    canConfirm.value=true
  }catch(e){warn(e.message||'无法核对接收资格，请重新打开')}
}
function move(){
  if(stale.value||!canConfirm.value||pending.value)return
  if(mode.value==='transfer'&&(!receiver.value||!note.value.trim()))return warn('请选择接收人并填写转交原因')
  const common={id:item.id,expected:item.draft.version}
  run(()=>send(mode.value==='transfer'?'draftTransfer':'draftTake',mode.value==='transfer'?
    {...common,to:receiver.value,reason:note.value.trim()}:common))
}
function saveDraft(){
  if(!form.value||stale.value||busy.value||pending.value||editingPhotos.value||loading.value)return
  const state=current.value.draft
  const plan=disposition.userInput.value
  run(()=>send(plan?'flowDraftSave':'draftSave',{startId:state?.startId??current.value.id,expected:state?.version??0,body:draftData(),
    ...(plan?{plan}:{}),
    ...(upgrade.value?{upgrade:upgrade.value}:{})}))
}
async function leave(target){
  if(labels.busy||busy.value||editingPhotos.value||loading.value||pending.value)return
  if(await mayDiscard(baseline!==snapshot(),'本次检验输入'))emit('close',target)
}
defineExpose({busy,canLeave:async()=>!labels.busy&&!busy.value&&!editingPhotos.value&&!loading.value&&!pending.value&&await mayDiscard(baseline!==snapshot(),'本次检验输入'),
  protect:()=>{
    if(receipt.value){
      reportRead++
      submitted.value=null
      changed('授权已变化，当前输入仅保留供核对。请返回工作台。')
      return true
    }
    if(!handoff.value&&(!page.value||!form.value))return false
    changed('授权或关联记录已变化，当前输入仅保留供核对，请返回工作台。')
    return true
  }})
const tracker=pendingAction({
 getItem:k=>history.state?.[k]??null,
 setItem:(k,v)=>history.replaceState({...history.state,[k]:v},''),
 removeItem:k=>{const s={...history.state};delete s[k];history.replaceState(s,'')}
},'paper.'+props.actor.person+'.'+props.actor.account)
const pending=ref(!!tracker.read())
function warn(text,invalid=''){
  field.value=invalid
  problem.value=text
  ElMessage.warning({message:text,grouping:true})
}
function guard(e){
  if(busy.value||editingPhotos.value||baseline!==snapshot()){e.preventDefault();e.returnValue=true}
}
function checkReport(){
  if(!receipt.value)return
  reportRead++
  submitted.value=null
  if(!document.hidden&&!busy.value&&!labels.busy&&!stale.value)openSubmitted(receipt.value,true)
}
onMounted(()=>{
  window.addEventListener('beforeunload',guard)
  document.addEventListener('visibilitychange',checkReport)
  loadTargets()
})
onUnmounted(()=>{
  seq++;reportRead++
  window.removeEventListener('beforeunload',guard)
  document.removeEventListener('visibilitychange',checkReport)
})
async function close(){
  if(busy.value)return
  if(await mayDiscard(baseline!==snapshot(),'纸单或日历信息'))emit('close')
}
async function loadChoices(){
  const n=++seq
  choices.value=null
  const {site,code}=paper.value
  loading.value=false
  if(!editing.value||!code||!site||!canStart.value)return
  loading.value=true
  try{
    const result=await props.call('paperChoices',{site,code})
    if(n===seq)choices.value=result
  }catch(e){
    if(n===seq)warn(e.status?e.message:'模板或供货方读取失败，请重新读取')
  }finally{if(n===seq)loading.value=false}
}
watch(()=>[mode.value,paper.value.site,paper.value.code],loadChoices,{immediate:true})
let lookupId=0
const check=ref(null)
function changeReceipt(){
  lookupId++
  check.value=null
  clearSupplier()
  asking.value=false
  note.value=''
}
function clearSupplier(){
  paper.value.supplier=''
  paper.value.supplierId=null
  notice.value=''
}
function suggest(text,done){
  done((choices.value?.suppliers||[]).filter(s=>s.name.toLowerCase().includes(text.trim().toLowerCase())).map(s=>({...s,value:s.name})))
}
function show(next,data,message=''){
  lookupId++
  check.value=null
  conflict.value=null
  mode.value=next;current.value=data
  if(data?.paper)paper.value={...data.paper}
  asking.value=false;note.value='';problem.value='';notice.value=message
  baseline=snapshot()
}
function identify(){
  const {site,number}=paper.value
  if(!site||!number){warn(site?'请填写收货单号':'没有可用的收货厂区，请核对授权','number');return}
  return {site,number}
}
async function run(work){
  if(busy.value)return
  busy.value=true
  problem.value=notice.value=field.value=''
  try{await work()}
  catch(e){
    if(e.status===403&&tracker.read())return warn('当前无权核对原请求，请联系管理员恢复授权。其他单据可在新标签页办理。')
    warn(e.status?e.message:'服务暂不可用，请重试或核对上次结果')
  }finally{busy.value=false;pending.value=!!tracker.read()}
}
// A lookup is read-only. Moving to the next field never replaces a typed form.
// Re-check on open and submit because a colleague may have saved in the meantime.
async function checkNumber(){
  if(mode.value!=='new'||busy.value||pending.value||!paper.value.number)return
  const n=++lookupId
  problem.value=field.value=''
  const {site,number}=paper.value
  if(!site)return
  check.value={message:'正在核对单号…'}
  try{
    const r=await props.call('paperFind',{site,number})
    if(n!==lookupId||mode.value!=='new'||busy.value)return
    if(r.batch)check.value={message:'该收货单已建批',action:'打开原批次'}
    else if(r.start)check.value=r.waiting?{message:'来源待组长核实，保留原计时',action:'查看本次检验'}:
      {message:'已开始检验，保留原计时',action:'继续检验'}
    else if(r.waiting)check.value={message:'来源待组长核实，核实后按回车重新核对',blocked:true,action:r.issue?'查看核实记录':''}
    else if(r.known)check.value={message:'纸单已登记，尚未检验',action:'打开未检单'}
    else if(r.issue?.answer&&r.issue.canStart)check.value={message:'纸单来源已核实',action:'带入已核实信息'}
    else check.value={message:'无记录，可按纸单继续填写'}
  }catch(e){
    if(n===lookupId)check.value={message:e.status?e.message:'单号核对失败，请按回车重试',error:true}
  }
}
function find(){
  const ref=identify()
  if(!ref)return
  return run(async()=>{
    const result=await props.call('paperFind',ref)
    if(result.batch)return show('batch',result.batch,'已有批次，原记录保持不变')
    if(result.start)return show('active',result.start,'已恢复本人的起算时间')
    if(result.issue&&!result.issue.answer)return show('review',result.issue)
    if(result.waiting){check.value={message:'来源待组长核实，核实后按回车重新核对',blocked:true};return}
    if(result.known)return show('known',{paper:result.known,canStart:result.canStart},result.issue?.answer?'组长已核实 · '+result.issue.answer:'')
    if(result.issue?.answer&&result.issue.canStart){
      return show('new',result.issue,'组长已核实 · '+result.issue.answer)
    }
    check.value=null
    conflict.value=null
    notice.value='无记录 · 该纸单未在系统登记'
  })
}
async function done(r){
  if(r.state==='unknown')return warn('尚未查到结果，请重新核对或作废未提交请求')
  if(r.state==='void'){notice.value='本次请求未生效，可以重新办理';return}
  if(r.report){
    reading++
    ElMessage.success(r.action==='take'?'已接手本批处置':r.action==='self'?'自主处置已生效':'已提交工程和 QE')
    if((mode.value==='active'&&current.value?.id===r.startId)||(mode.value==='batch'&&current.value?.id===r.batch))
      return openSubmitted({...r,id:r.report,flow:null})
    return emit('close')
  }
  if(r.action==='initialSubmit'){
    reading++
    ElMessage.success('初检已提交 · '+r.status)
    if((mode.value==='active'&&current.value?.id===r.startId)||(mode.value==='batch'&&current.value?.id===r.batch))
      return openSubmitted(r)
    // A pending receipt may be recovered on a different row after reload.
    return emit('close')
  }
  if(['save','take','transfer'].includes(r.action)){
    const message=r.action==='save'?'初检草稿已保存':r.action==='take'?'已接手，可继续检验':'已转交，原始记录保留'
    ElMessage.success(message)
    if(r.action==='transfer')return emit('close')
    try{
      const fresh=await props.call('paperHome')
      const record=fresh.batches.find(b=>b.id===r.id)
      if(!record)throw Error()
      if(r.action==='save'&&form.value){
        const info=(await props.call('draftDesk')).items.find(d=>d.id===r.id)
        if(!info?.canEdit||info.version!==r.version)return changed()
      }
      const same=mode.value==='batch'&&current.value.id===r.id
      show('batch',record,message)
      if(same)reload.value++
    }catch{changed('办理已成功，读取最新状态失败。请返回工作台重新打开。')}
    return
  }
  const message={paperStart:'已进入检验',paperSave:'已建立来料批次',paperDiscard:'已放弃，未建批',
    paperRaise:'已交组长核实',paperResolve:'已记录核实依据',paperCalendar:'公司工作日历已更新'}[r.action]
  ElMessage.success(message)
  if(['paperStart','paperSave'].includes(r.action)){
    const fresh=await props.call('paperHome')
    const record=(r.action==='paperStart'?fresh.active:fresh.batches).find(v=>v.id===r.id)
    if(record)return show(r.action==='paperStart'?'active':'batch',record,message)
    ElMessage.warning('纸单状态已变化，请从来料待办核对最新记录')
  }
  emit('close')
}
async function send(action,body){
  if(!(draftApi[action]??paperApi[action]??initialApi[action]??flowApi[action]).input.safeParse({...body,key:props.actor.epoch+'.'+crypto.randomUUID()}).success)
    return warn(['draftSave','initialSubmit'].includes(action)?'请核对字段长度、图片及样板数量，当前输入仍保留':'请检查日期和必填信息')
  const response=await tracker.send(action,props.actor.epoch,JSON.parse(JSON.stringify(body)),async({operation,...data})=>{
    try{return await props.call(operation,data)}
    catch(e){
      if([400,401,403,409,422].includes(e.status))tracker.rejected({operation,key:data.key})
      if(action==='flowApply'&&[403,409,422].includes(e.status)){
        if(receipt.value&&data.intent.kind==='request'&&e.status===409){
          const same=await disposition.recoverRequest(queued.value).catch(()=>false)
          if(same){
            await openSubmitted(receipt.value,true)
            throw Object.assign(Error('签署人或资格已变化，原输入已保留。请核对后重新确认送签，或改选自主处置。'),{status:409})
          }
        }else await disposition.refresh()
        if(receipt.value&&e.status!==422){
          submitted.value=null
          changed('处置或权限已变化，请返回核对最新报告。原处置输入已保留。')
        }
        throw e
      }
      if((action.startsWith('draft')||action==='flowDraftSave'||action==='initialSubmit')&&[403,409].includes(e.status)){
        if(mode.value==='active'&&e.status===409){
          const latest=await props.call('paperFind',{site:paper.value.site,number:paper.value.number})
          if(latest.start&&latest.waiting){
            current.value.waiting=true
            throw Object.assign(Error('来源待组长核实，原计时和输入均保留。'),{status:409})
          }
        }
        if(e.status===409&&upgrade.value){
          // Ownership/version loss takes precedence over a simultaneous publication.
          const info=current.value.draft
          const eligible=info?(await props.call('draftDesk')).items.some(d=>d.id===info.id&&d.canEdit&&d.version===info.version):
            (await props.call('paperFind',{site:paper.value.site,number:paper.value.number})).start?.id===current.value.id
          if(!eligible){
            changed()
            throw Object.assign(Error(problem.value),{status:409})
          }
          const latest=await props.call('templateReadV2',{code:paper.value.code})
          if(latest.record?.id!==form.value?.template){
            latestTemplate.value=latest.record
            throw Object.assign(Error('模板再次更新，请撤回本次升级后重新核对差异。原输入保留。'),{status:409})
          }
        }
        changed()
        throw Object.assign(Error(problem.value),{status:e.status})
      }
      if(e.status===409&&['paperSave','paperStart'].includes(operation)){
        const latest=await props.call('paperFind',{site:paper.value.site,number:paper.value.number})
        if(latest.waiting){
          if(latest.start)current.value=latest.start
          throw Object.assign(new Error('纸单来源待组长核实，原计时保留'),{status:409})
        }
        if(latest.batch)conflict.value=latest
      }
      throw e
    }
  })
  if(response)await done(response)
}
async function lookup(cancel){
  if(cancel&&!await confirm('确认作废未提交的请求？已保存的结果仍会返回。','确认作废'))return
  run(async()=>done(await tracker.lookup(({key})=>props.call(tracker.read()?.operation==='flowApply'?'flowReceipt':tracker.read()?.operation==='initialSubmit'?'initialReceipt':(tracker.read()?.operation==='flowDraftSave'||tracker.read()?.operation.startsWith('draft'))?'draftReceipt':'paperReceipt',{key,cancel}))))
}
async function confirm(message,label){
  try{await ElMessageBox.confirm(message,'核对操作',{confirmButtonText:label,cancelButtonText:'返回'});return true}
  catch{return false}
}
async function discard(){
  if(await confirm('放弃本次计时及本页未保存的输入，不新建批次，已有未检记录保持不变。','放弃检验'))
    run(()=>send('paperDiscard',{startId:current.value.id}))
}
function recheckKnown(){
  const {site,number}=paper.value
  run(async()=>{
    const latest=await props.call('paperFind',{site,number})
    if(latest.batch||latest.start){
      conflict.value=latest
      return warn('纸单状态已变化，已保留本次输入。请打开原批次核对。')
    }
    if(!latest.known)return warn('未查到原纸单，请核对后重新打开')
    current.value={...current.value,waiting:latest.waiting,canStart:latest.canStart}
    notice.value=latest.waiting?'来源仍待组长核实':'核对完成'
  })
}
function enter(){
  const ref=identify()
  if(!ref)return
  if(mode.value==='new'&&check.value?.action)return original()
  const p=payload.value
  if(!p.code)return warn('请输入料号','code')
  if(!choices.value)return warn(loading.value?'正在读取检验模板，请稍候':'模板未能读取，请重新读取')
  if(!p.supplier)return warn('请选择或填写本批供应商','supplier')
  if(!p.lot)return warn('请填写来料批次号','lot')
  if(!/^\d+$/.test(String(paper.value.quantity))||!Number.isSafeInteger(p.quantity)||p.quantity<1)return warn('数量应为正整数','quantity')
  if(!sheet.safeParse(p).success)return warn('请核对来料日期、料号和纸单信息')
  if(asking.value&&!note.value)return warn('请填写纸单歧义说明')
  run(async()=>{
    const found=await props.call('paperFind',ref)
    if(found.waiting&&mode.value==='known'&&!found.issue){
      current.value={...current.value,waiting:true}
      return warn('纸单来源待组长核实，核实后请点击重新核对')
    }
    if(found.waiting&&!found.issue){
      check.value={message:'来源待组长核实，核实后按回车重新核对',blocked:true}
      return warn('该纸单来源待组长核实，核实后再办理')
    }
    if(found.batch||found.start||found.issue&&!found.issue.answer||found.known&&mode.value!=='known'){
      conflict.value=found
      return warn(found.batch?'该收货单已建立批次，请查看原批次。':found.start?'本人已开始此单，请恢复原检验。':found.known?'已有未检来料，请核对原单。':'该纸单正在等待组长核实。')
    }
    if(!asking.value&&found.issue?.answer&&['lot','supplier','supplierId','received','quantity','code'].some(k=>found.issue.paper[k]!==p[k]))
      return warn('与已核实的纸单信息不一致，请查询原单或重新提交来源歧义')
    if(!asking.value&&!cal)return warn('公司日历未配置，请联系获授权的 IQC 组长')
    await send(asking.value?'paperRaise':'paperStart',{paper:p,...(asking.value?{note:note.value}:{})})
  })
}
const conflict=ref()
watch(paper,()=>{conflict.value=null;notice.value='';field.value='';problem.value=''}, {deep:true,flush:'sync'})
async function toggleIssue(){
  if(asking.value&&!await mayDiscard(!!note.value,'来源说明'))return
  note.value=''
  asking.value=!asking.value
}
async function original(){
  const onlyNumber=mode.value==='new'&&!note.value&&!paper.value.code&&!paper.value.lot&&!paper.value.supplier&&!paper.value.quantity&&paper.value.received===home.today
  if(!await mayDiscard(!onlyNumber&&baseline!==snapshot(),'本次试填'))return
  await find()
}
async function openStart(){
  if(await mayDiscard(!!note.value,'核实依据'))show('active',current.value.start)
}
function saveCalendar(){
  const value={...calendar.value,off:calendar.value.off||[],on:calendar.value.on||[]}
  if(!plan.safeParse(value).success)return warn('请填写有效日期、常规工作日和通知依据')
  const issue=calendarIssue(value)
  if(issue)return warn(issue)
  if(!deadline(new Date(home.today+'T00:00:00+08:00').toISOString(),value))return warn('日历须覆盖今天及后续两个工作日')
  run(()=>send('paperCalendar',{expected:cal?.version||0,plan:value}))
}
</script>
<template>
 <ElConfigProvider :locale="zhCn">
 <section v-if="page" class="inspection" @focusin="revealField" aria-label="初检信息">
  <div class="back-row">
    <ElButton size="small" :icon="ArrowLeft" :disabled="busy||editingPhotos||loading||pending" @click="leave('home')">返回 IQC 工作台</ElButton>
    <ElButton v-if="view.source==='ledger'" size="small" :icon="ArrowLeft" :disabled="busy||editingPhotos||loading||pending" @click="leave('ledger')">返回来料台账</ElButton>
  </div>
  <div class="report-title">
    <h1>{{submitted?.name||base?.name||standards?.name||paper.code}} · IQC 检验报告</h1>
    <ElTag v-if="receipt" type="info">初检 · {{queued?.canAct?'待处置':submitted?.labeling?.target?'待贴标':submitted?.status==='已完成'?'已完成':'只读'}}</ElTag>
    <ElTag v-else :type="current.saved?'info':'primary'">{{current.draft?.saved?'初检 · 草稿':current.saved?'初检 · 已建批':'初检 · 录入中'}}</ElTag>
  </div>
  <template v-if="receipt">
    <strong v-if="!submitted">{{notice}}</strong>
    <div v-if="problem" class="notice bad" role="alert">{{problem}}
      <ElButton v-if="receipt.id&&!stale&&!pending" @click="openSubmitted(receipt,true)">重新读取</ElButton>
    </div>
    <LabelNotice/>
    <InitialReport v-if="submitted" :report="submitted">
      <template #label>
        <div v-if="submitted?.labeling?.target&&!stale" class="report-info label-form">
          <b>应贴标签 · {{submitted.labeling.label}}</b>
          <ElInput v-model="markNote" aria-label="贴标备注" maxlength="2000" placeholder="贴标备注（选填）" :disabled="labels.locked"/>
          <ElButton type="success" :disabled="labels.locked||labels.stale||busy" @click="labels.mark([],[],{target:submitted.labeling.target,note:markNote})">确认已贴标</ElButton>
        </div>
      </template>
    </InitialReport>
    <p v-if="stale&&markNote">未提交的贴标备注　{{markNote}}</p>
    <div v-if="stale&&disposition.userInput.value" class="report-info">
      <b>本次未提交的输入 · 仅供核对</b>
      <p v-if="flowPlan.result">本次处置　{{flowPlan.result}}</p>
      <p v-if="flowPlan.note" style="white-space:pre-wrap">{{flowPlan.kind==='request'?'异常原因':'判定说明'}}　{{flowPlan.note}}</p>
    </div>
    <div v-if="!stale&&!pending&&(queued?.canAct||queued?.canTake)" class="report-info">
      <div class="timing">收货厂区 {{site?.name||paper.site}}　收货单号 {{paper.number}}　来料批次 {{paper.lot}}　料号 {{paper.code}}　当前经办人 {{queued.by}}</div>
      <template v-if="queued.canTake">
        <div class="timing">待处置
          <ElButton type="primary" :disabled="busy" @click="applyFlow(true)">接手处置</ElButton>
        </div>
      </template>
      <template v-else>
        <strong>初检不合格 · 办理处置</strong>
        <div v-if="flowError" role="alert">{{flowError}} <ElButton size="small" @click="disposition.refresh">重新核对</ElButton></div>
        <Flow01Choice v-model="flowPlan" v-bind="flowFields" :locked="busy" @verify="disposition.refresh" @confirm="applyFlow()"/>
      </template>
    </div>
  </template>
  <template v-else>
  <div class="report-info">
    <div class="facts">
      <span v-if="showSite">收货厂区<b>{{site?.name}}</b></span><span>收货单号<b>{{paper.number}}</b></span>
      <span>来料批次<b>{{paper.lot}}</b></span><span>检验员<b>{{current.draft?.by||current.by}}</b></span>
      <span>料号<b>{{paper.code}}</b></span><span>供应商<b>{{paper.supplier}}</b></span>
      <span>数量<b>{{paper.quantity}} 件</b></span><span>来料日期<b>{{paper.received}}</b></span>
    </div>
    <div v-if="!form" class="basis">
      <span>{{current.draft?.saved?'草稿所用模板 · 只读':'检验依据'}}</span>
      <template v-if="standards">
        <b>{{standards.basis}} {{standards.drawing}} · {{standards.revision}}</b>
        <ElTag size="small">模板 {{version(standards.version)}}</ElTag>
      </template>
      <template v-else-if="sourceError"><span class="bad" role="alert">{{sourceError}}</span>
        <ElButton size="small" @click="reload++">重新读取</ElButton>
      </template>
      <span v-else>{{loading?'正在读取检验标准…':'本批未引用共用模板'}}</span>
    </div>
    <div class="timing">
      <span>进入初检 <b>{{dateTime(current.started)}}</b></span>
      <span>初检截止 <b>{{dateTime(current.due)}}</b></span>
      <span>北京时间 · 公司日历 {{version(current.calendar)}}</span>
    </div>
  </div>
  <div class="notice" role="status" :class="{bad:problem||waiting}">
    {{problem||(pending?'请先核对上次提交结果':waiting?'来源待组长核实，核实前暂停保存':notice)}}
    <span v-if="current.draft?.saved">草稿保存于 {{dateTime(current.draft.saved)}} · 尚未正式提交</span>
    <span v-else-if="current.saved">首次保存 {{dateTime(current.saved)}} · 已建批，尚未提交正式报告。</span>
    <span v-else>首次保存草稿时建立批次。返回后计时不重置。</span>
  </div>
  <DraftEditor v-if="form" ref="editor" :review="reportCheck" v-model="form" :actor="actor" :call="call" :base="base" :latest="latestTemplate" :upgrade="upgrade" :paper="paper"
    :has-disposition="!!(flowPlan.result||flowPlan.note)" :writable="writable" :history="trail" :locked="busy||pending||stale||waiting" @refresh="checkLatest" @adopt="adopt" @undo="undoUpgrade"
    @busy="v=>{editingPhotos=v;loading=v}">
    <template #disposition v-if="disposition.inline.value">
      <div v-if="flowError&&!stale" role="alert">{{flowError}} <ElButton size="small" @click="disposition.refresh">重新核对</ElButton></div>
      <Flow01Choice ref="inlineChoice" v-model="flowPlan" v-bind="flowFields" @verify="disposition.refresh" inline :stale="stale" :locked="busy||pending||stale"/>
    </template>
    <PartLookup v-if="!stale" :key="current.id" :start-id="current.draft?.startId??current.id" :paper="paper" :call="call"/>
  </DraftEditor>
  <div v-else-if="standards" class="report-points">
    <StandardPoints :form="standards" readonly/>
  </div>
  </template>
  <div ref="saveBar" v-if="pending||(!receipt&&(conflict||form&&!stale))" class="submit-strip">
    <small v-if="shownIssue&&reportCheck?.issue&&!problem&&!pending&&!waiting" class="bad" role="alert">{{reportCheck.issue.message}}</small>
    <small v-else :class="{bad:problem}">{{problem||(waiting?'待核实后再保存':pending?'请核对上次结果':'草稿未正式提交')}}</small>
    <span class="spacer"/>
    <template v-if="pending">
      <ElButton type="danger" plain :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton>
      <ElButton type="primary" :loading="busy" @click="lookup(false)">核对提交结果</ElButton>
    </template>
    <template v-else-if="conflict">
      <ElButton type="primary" :disabled="busy" @click="original">打开原批次</ElButton>
    </template>
    <template v-else-if="form&&!stale">
      <small v-if="baseline!==snapshot()">有未保存的修改</small>
      <ElButton v-if="!current.saved" type="danger" plain :disabled="busy||editingPhotos" @click="discard">放弃检验</ElButton>
      <ElButton type="primary" plain :loading="busy" :disabled="waiting||loading||editingPhotos" @click="saveDraft">保存初检草稿</ElButton>
      <ElButton type="primary" :disabled="waiting||loading||editingPhotos||!!upgrade" :loading="busy" @click="submitInitial">{{flowTitle}}</ElButton>
    </template>
  </div>
 </section>
 <ElDialog v-else :model-value="true" :title="heading" :before-close="close" width="min(740px,94vw)" class="paper-window">
  <ElForm :disabled="busy||pending||stale" label-position="top" @submit.prevent>
    <template v-if="handoff">
      <p><b>{{item.paper.lot}} · {{item.name||item.paper.code}}</b>　{{item.paper.supplier}}　{{item.paper.quantity}} 件</p>
      <div class="template-line">当前经办人 {{item.draft.by}}　{{item.draft.saved?'草稿保存于 '+dateTime(item.draft.saved):'已建批，尚未暂存'}}
        <br>已录入 {{item.draft.filled}} / {{item.draft.total}} 格　初检截止 {{dateTime(item.due)}}</div>
      <template v-if="mode==='transfer'">
        <ElFormItem label="转交给"><ElSelect v-model="receiver" placeholder="选择具备检验资格的接收人">
          <ElOption v-for="p in targets" :key="p.person" :label="p.name+' · 当前 '+p.load+' 批未完成'" :value="p.person"/>
        </ElSelect></ElFormItem>
        <ElFormItem label="转交原因"><ElAutocomplete v-model="note" aria-label="转交原因" :fetch-suggestions="choicesForReason" :debounce="0" maxlength="500" placeholder="选择、补充或自定义原因"/></ElFormItem>
      </template>
      <p>仅交接已保存内容。原经办人未保存的输入不会转移，原始署名和期限不变。</p>
    </template>
    <PaperCalendar v-else-if="mode==='calendar'" v-model="calendar" :current="cal"/>
    <template v-else-if="editing">
      <div class="grid">
        <ElFormItem v-if="showSite" label="收货厂区">
          <ElSelect v-model="paper.site" :disabled="mode==='known'" @change="changeReceipt">
            <ElOption v-for="s in sites" :key="s.code" :label="s.name" :value="s.code"/>
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="收货单号" :error="field==='number'?problem:''" :class="{'full-number':!showSite}">
          <ElInput v-model.trim="paper.number" maxlength="96" @input="changeReceipt" @blur="!check&&checkNumber()" @keydown.enter.prevent="checkNumber"
            placeholder="输入收货单号，回车核对" :disabled="mode==='known'"/>
          <div v-if="check&&!conflict" aria-live="polite" :class="{bad:check.error}">{{check.message}}
            <ElButton v-if="check.action" size="small" @click="original">{{check.action}}</ElButton>
          </div>
        </ElFormItem>
      </div>
        <div class="grid">
          <ElFormItem label="料号" :error="field==='code'?problem:''">
            <ElAutocomplete v-model="paper.code" maxlength="96" aria-label="纸单料号" placeholder="输入料号或搜索品名" :fetch-suggestions="suggestMaterials" :disabled="mode==='known'" @input="clearSupplier" @select="clearSupplier">
              <template #default="{item:m}">{{m.value}} · {{m.name}}</template>
            </ElAutocomplete>
          </ElFormItem>
          <ElFormItem label="来料日期"><ElDatePicker v-model="paper.received" value-format="YYYY-MM-DD" :disabled="mode==='known'" :clearable="false"/></ElFormItem>
        </div>
        <div class="template-line">
          <template v-if="!canStart">已登记 · 只读</template>
          <template v-else-if="loading">正在读取…</template>
          <template v-else-if="choices?.template">
            <b>{{choices.template.name}}</b>　{{version(choices.template.version)}}　{{choices.template.basis}} {{choices.template.drawing}} · {{choices.template.revision}}　{{choices.template.count}} 个检验点
          </template>
          <span v-else-if="choices">当前料号无模板，可先起检，后续补齐检验依据。</span>
          <ElButton v-else-if="paper.code" size="small" @click="loadChoices">重新读取</ElButton>
          <span v-else>输入料号后调取当前有效模板</span>
        </div>
        <ElFormItem label="本批供应商" :error="field==='supplier'?problem:''">
          <ElAutocomplete v-model.trim="paper.supplier" aria-label="本批供应商" value-key="value" clearable
            :disabled="mode==='known'" :debounce="0" :fetch-suggestions="suggest" maxlength="160"
            @input="paper.supplierId=null" @select="v=>paper.supplierId=v.id" placeholder="搜索全部供应商或按收货单填写">
            <template #default="{item:s}"><span>{{s.name}}</span> <ElTag v-if="s.history" size="small" type="success">该料号历史</ElTag></template>
          </ElAutocomplete>
        </ElFormItem>
        <div class="grid">
          <ElFormItem label="来料批次号" :error="field==='lot'?problem:''"><ElInput v-model.trim="paper.lot" maxlength="96" aria-label="纸单批次" :disabled="mode==='known'"/></ElFormItem>
          <ElFormItem label="来料数量" :error="field==='quantity'?problem:''"><ElInput v-model.trim="paper.quantity" maxlength="15" aria-label="纸单数量" inputmode="numeric" :disabled="mode==='known'"><template #append>件</template></ElInput></ElFormItem>
        </div>
        <ElFormItem v-if="asking" label="纸单来源歧义"><ElInput v-model.trim="note" maxlength="500" placeholder="填写需要组长核实的内容"/></ElFormItem>
    </template>
    <template v-else>
      <dl>
        <template v-if="showSite"><dt>收货厂区</dt><dd>{{site?.name}}</dd></template><dt>收货单号</dt><dd>{{paper.number}}</dd>
        <dt>料号</dt><dd>{{paper.code}}</dd><dt>本批供应商</dt><dd>{{paper.supplier}}</dd>
        <dt>来料批次</dt><dd>{{paper.lot}}</dd><dt>数量</dt><dd>{{paper.quantity}} 件</dd>
        <dt>来料日期</dt><dd>{{paper.received}}</dd><dt>提交人</dt><dd>{{current.by}}</dd>
      </dl>
      <template v-if="mode==='review'">
        <ElButton v-if="current.start" size="small" @click="openStart">查看本次检验</ElButton>
        <p>待核实 · {{current.note}}</p>
        <ElFormItem v-if="current.canResolve" label="核实依据"><ElInput v-model.trim="note" placeholder="按纸质收货单填写核实结果" maxlength="500"/></ElFormItem>
      </template>
    </template>
  </ElForm>
  <template #footer>
    <div class="feedback" role="status">
      <span :class="{bad:problem}">{{problem||(pending?'请先核对上次提交结果':waiting?'来源待组长核实，核实前暂停办理':notice)||actor.name}}</span>
      <ElButton v-if="conflict&&!pending" size="small" @click="original">打开原批次</ElButton>
    </div>
    <ElButton :disabled="busy" @click="close">{{editing||handoff?'取消':'关闭'}}</ElButton>
    <template v-if="pending">
      <ElButton type="danger" plain @click="lookup(true)">作废未提交请求</ElButton>
      <ElButton type="primary" :loading="busy" @click="lookup(false)">核对提交结果</ElButton>
    </template>
    <ElButton v-else-if="handoff" type="primary" :disabled="stale||!canConfirm" :loading="busy" @click="move">{{mode==='transfer'?'确认转交':'确认接手并继续'}}</ElButton>
    <ElButton v-else-if="mode==='calendar'" type="primary" :loading="busy" @click="saveCalendar">保存公司日历</ElButton>
    <ElButton v-else-if="mode==='known'&&waiting&&!conflict" :loading="busy" @click="recheckKnown">重新核对</ElButton>
    <template v-else-if="editing&&canStart&&!waiting&&!conflict&&!check?.action&&!check?.blocked">
      <ElButton :disabled="busy" @click="toggleIssue">{{asking?'返回纸单':'来源有歧义'}}</ElButton>
      <ElButton type="primary" :loading="busy" @click="enter">{{asking?'交组长核实':'进入检验'}}</ElButton>
    </template>
    <ElButton v-else-if="mode==='review'&&current.canResolve" type="primary" :loading="busy"
      @click="note?run(()=>send('paperResolve',{issueId:current.id,note})):warn('请填写核实依据')">确认核实依据</ElButton>
  </template>
 </ElDialog>
 </ElConfigProvider>
</template>
<style scoped>
.label-form{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.label-form .el-input{flex:1 1 180px}
.inspection{box-sizing:border-box;min-height:100vh;margin:auto;max-width:1700px;background:#f1f5fa;padding:18px clamp(14px,2.5vw,40px) 30px;color:#173553;font:14px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif;overflow-wrap:anywhere}
.back-row,.report-title,.basis,.timing,.notice{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.inspection .el-button{margin:0}
.report-title{margin:18px 0}.report-title h1{font-size:24px;line-height:1.4;margin:0;color:#102d48}
.spacer{flex:1}
.submit-strip{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;background:white;border:1px solid #dbe5ef;border-radius:8px;padding:12px 16px}
.submit-strip small:first-child{flex:1 1 200px}
@media screen and (min-height:576px) and (min-width:900px){
 .submit-strip{position:sticky;bottom:5px;z-index:8;box-shadow:0 -3px 12px #193d5c10}
 .inspection :deep(input),.inspection :deep(textarea){scroll-margin-bottom:84px}
}
.report-info,.report-points{background:white;border:1px solid #dbe5ef;border-radius:10px;padding:18px 22px;box-shadow:0 3px 12px #1e456106}
.facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
@media(max-width:1080px){.facts{grid-template-columns:repeat(2,minmax(0,1fr))}}
.facts b{margin-left:10px}
.basis{margin:16px 0}
.timing{background:#eef6ff;padding:10px 14px;gap:8px 24px;border-radius:6px;color:#355778}
.timing b{margin-left:6px;color:#163e66}
.notice{margin:12px 4px;color:#456380}
.report-points :deep(.el-table){font-size:14px;--el-table-header-bg-color:#f3f7fc;--el-table-header-text-color:#385575}
.report-points :deep(.el-table__cell){padding:9px 0}
.full-number{grid-column:1/-1}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 18px}
.grid :deep(.el-date-editor),:deep(.el-autocomplete){width:100%}
.template-line{padding:12px 14px;border-radius:6px;background:var(--el-color-primary-light-9);margin:0 0 14px;color:#21476a}

dl{display:grid;grid-template-columns:85px minmax(0,1fr) 85px minmax(0,1fr);gap:12px}
dd{margin:0;font-weight:bold;overflow-wrap:anywhere}
.feedback{flex:1 1 160px;text-align:left}

.bad{color:var(--el-color-danger-dark-2)}
@media(max-width:650px){.grid{grid-template-columns:1fr}dl{grid-template-columns:90px 1fr}}
</style>
