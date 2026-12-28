<script setup>
import {computed,ref,watch,onMounted,onUnmounted} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElAutocomplete,ElForm,ElFormItem,ElDatePicker,ElTag,ElMessage} from 'element-plus'
import {ElDialog,ElMessageBox,mayDiscard} from '../src/iqcDialog'
import {paperApi,sheet,deadline,plan,calendarIssue} from '../../backend/src/paperContract'
import {pendingAction} from './pending'
import {ElConfigProvider} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import PaperCalendar from './PaperCalendar.vue'
import StandardPoints from './StandardPoints.vue'
import {version} from './standards'
import {ArrowLeft} from '@element-plus/icons-vue'
import {receiving,beijing as dateTime} from './paperRows'

const props=defineProps(['view','actor','call'])
const emit=defineEmits(['close','page'])
const {home,item}=props.view
const mode=ref(props.view.mode)
const busy=ref(false),loading=ref(false),problem=ref(''),notice=ref(''),field=ref('')
defineExpose({busy})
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
  if(busy.value||pending.value)return
  if(mode.value==='active'){
    const updated=latest.active.find(r=>r.id===current.value.id)
    if(updated){
      if(current.value.waiting&&!updated.waiting)problem.value=''
      current.value=updated
    }else{
      const saved=latest.batches.find(r=>r.paper.site===paper.value.site&&r.paper.number===paper.value.number)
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
const heading=computed(()=>({new:'开始来料检验',review:'纸单来源核实',known:'已知来料 · 未检',
  calendar:'维护公司工作日历'})[mode.value])
const payload=computed(()=>({...paper.value,quantity:Number(paper.value.quantity),template:choices.value?.template?.id??null}))

const snapshot=()=>JSON.stringify([paper.value,calendar.value,note.value])
let baseline=snapshot(),seq=0
const standards=ref(),sourceError=ref('')
let reading=0
const reload=ref(0)
watch(()=>[mode.value,current.value,reload.value],async()=>{
  const n=++reading
  standards.value=null
  sourceError.value=''
  if(!['active','batch'].includes(mode.value)||!paper.value.template)return
  const {code,template}=paper.value
  try{
    const history=(await props.call('templateHistory')).items.find(r=>r.id===template)
    if(!history)throw Error()
    const {record}=await props.call('templateReadV2',{code,version:history.version})
    if(record?.id!==template)throw Error()
    if(n===reading)standards.value=record
  }catch{
    if(n===reading)sourceError.value='未能读取起检时的模板，请核对访问权限或重新打开'
  }
},{immediate:true})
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
  if(busy.value||baseline!==snapshot()){e.preventDefault();e.returnValue=true}
}
onMounted(()=>window.addEventListener('beforeunload',guard))
onUnmounted(()=>{seq++;window.removeEventListener('beforeunload',guard)})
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
  if(!paperApi[action].input.safeParse({...body,key:props.actor.epoch+'.'+crypto.randomUUID()}).success)
    return warn('请检查日期和必填信息')
  const response=await tracker.send(action,props.actor.epoch,JSON.parse(JSON.stringify(body)),async({operation,...data})=>{
    try{return await props.call(operation,data)}
    catch(e){
      if([400,401,403,409,422].includes(e.status))tracker.rejected({operation,key:data.key})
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
  run(async()=>done(await tracker.lookup(({key})=>props.call('paperReceipt',{key,cancel}))))
}
async function confirm(message,label){
  try{await ElMessageBox.confirm(message,'核对操作',{confirmButtonText:label,cancelButtonText:'返回'});return true}
  catch{return false}
}
async function discard(){
  if(await confirm('放弃本次计时，不新建批次，已有未检记录保持不变。','放弃检验'))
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
 <section v-if="page" class="inspection" aria-label="初检信息">
  <div class="back-row">
    <ElButton size="small" :icon="ArrowLeft" :disabled="busy" @click="emit('close','home')">返回 IQC 工作台</ElButton>
    <ElButton v-if="view.source==='ledger'" size="small" :icon="ArrowLeft" :disabled="busy" @click="emit('close','ledger')">返回来料台账</ElButton>
  </div>
  <div class="report-title">
    <h1>{{standards?.name||paper.code}} · IQC 检验报告</h1>
    <ElTag :type="current.saved?'info':'primary'">{{current.saved?'初检 · 已建批':'初检 · 检验中'}}</ElTag>
    <span class="spacer"/>
    <template v-if="pending">
      <ElButton type="danger" plain :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton>
      <ElButton type="primary" :loading="busy" @click="lookup(false)">核对提交结果</ElButton>
    </template>
    <template v-else-if="conflict">
      <ElButton type="primary" :disabled="busy" @click="original">打开原批次</ElButton>
    </template>
    <template v-else-if="!current.saved">
      <ElButton type="danger" plain :disabled="busy" @click="discard">放弃检验</ElButton>
      <ElButton type="primary" :loading="busy" :disabled="waiting||!!paper.template&&!standards" @click="run(()=>send('paperSave',{startId:current.id}))">保存检验信息</ElButton>
    </template>
  </div>
  <div class="report-info">
    <div class="facts">
      <span v-if="showSite">收货厂区<b>{{site?.name}}</b></span><span>收货单号<b>{{paper.number}}</b></span>
      <span>来料批次<b>{{paper.lot}}</b></span><span>检验员<b>{{current.by}}</b></span>
      <span>料号<b>{{paper.code}}</b></span><span>供应商<b>{{paper.supplier}}</b></span>
      <span>数量<b>{{paper.quantity}} 件</b></span><span>来料日期<b>{{paper.received}}</b></span>
    </div>
    <div class="basis">
      <span>检验依据</span>
      <template v-if="standards">
        <b>{{standards.basis}} {{standards.drawing}} · {{standards.revision}}</b>
        <ElTag size="small">模板 {{version(standards.version)}}</ElTag>
      </template>
      <template v-else-if="sourceError"><span class="bad" role="alert">{{sourceError}}</span>
        <ElButton size="small" @click="reload++">重新读取</ElButton>
      </template>
      <span v-else>{{paper.template?'正在读取起检时的模板…':'起检时无模板，可先保存检验信息，后续补齐检验依据。'}}</span>
    </div>
    <div class="timing">
      <span>进入初检 <b>{{dateTime(current.started)}}</b></span>
      <span>初检截止 <b>{{dateTime(current.due)}}</b></span>
      <span>北京时间 · 公司日历 {{version(current.calendar)}}</span>
    </div>
  </div>
  <div class="notice" role="status" :class="{bad:problem||waiting}">
    {{problem||(pending?'请先核对上次提交结果':waiting?'来源待组长核实，核实前暂停保存':notice)}}
    <span v-if="current.saved">首次保存 {{dateTime(current.saved)}} · 已建批，尚未提交正式报告。</span>
    <span v-else>返回后可继续检验，计时不重置。保存仅建立批次，暂未开放实测录入和报告提交。</span>
  </div>
  <div v-if="standards" class="report-points">
    <StandardPoints :form="standards" readonly/>
  </div>
 </section>
 <ElDialog v-else :model-value="true" :title="heading" :before-close="close" width="min(740px,94vw)" class="paper-window">
  <ElForm :disabled="busy||pending" label-position="top" @submit.prevent>
    <PaperCalendar v-if="mode==='calendar'" v-model="calendar" :current="cal"/>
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
    <ElButton :disabled="busy" @click="close">{{editing?'取消':'关闭'}}</ElButton>
    <template v-if="pending">
      <ElButton type="danger" plain @click="lookup(true)">作废未提交请求</ElButton>
      <ElButton type="primary" :loading="busy" @click="lookup(false)">核对提交结果</ElButton>
    </template>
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
.inspection{box-sizing:border-box;min-height:100vh;margin:auto;max-width:1700px;background:#f1f5fa;padding:18px clamp(14px,2.5vw,40px) 30px;color:#173553;font:14px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif;overflow-wrap:anywhere}
.back-row,.report-title,.basis,.timing,.notice{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.inspection .el-button{margin:0}
.report-title{margin:18px 0}.report-title h1{font-size:24px;line-height:1.4;margin:0;color:#102d48}
.spacer{flex:1}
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
