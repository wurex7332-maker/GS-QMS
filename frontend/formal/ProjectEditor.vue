<script setup>
import {ref,computed,nextTick,onMounted,onUnmounted} from 'vue'
import {ElConfigProvider,ElButton,ElTag,ElForm,ElFormItem,ElInput,ElSelect,ElOption,ElAutocomplete,ElDatePicker,ElMessage,ElAlert,ElIcon} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import {Plus,ArrowDown,Right} from '@element-plus/icons-vue'
import {ElDialog} from '../src/iqcDialog'
import {qeApi} from '../../backend/src/qeContract'
import ProjectModels from './ProjectModels.vue'
import ProjectRecord from './ProjectRecord.vue'
import ProjectHistory from './ProjectHistory.vue'
import {memberName} from './projectChanges'
import 'element-plus/theme-chalk/el-alert.css'
import {nextTrial} from './qePlan.js'
import {pendingAction} from './pending'

const openCount=ref(0)
const props=defineProps(['actor','info','call','drafts','rechecking'])
let active=true
const emit=defineEmits(['refresh','closed','recheck'])
const opened=ref(false),busy=ref(false),mode=ref(''),record=ref(),form=ref(),initial=ref('')
const message=ref(''),events=ref([]),choices=ref({leaders:[],candidates:[]})
// Store only request references. Each project and recovery epoch owns its slot.
const prefix='qe.'+props.actor.person+'.'+props.actor.account+'.'
const storage={
  getItem:k=>history.state?.[k]??null,
  setItem:(k,v)=>history.replaceState({...history.state,[k]:v},''),
  removeItem:k=>{const s={...history.state};delete s[k];history.replaceState(s,'')}
}
const slot=computed(()=>prefix+props.actor.epoch+'.'+(record.value?.project.id??'create'))
const tracker=key=>pendingAction(storage,key)
function outstanding(){
  const refs=[]
  for(const name of Object.keys(history.state??{})){
    if(!name.startsWith('qms.pending.'+prefix))continue
    const key=name.slice('qms.pending.'.length)
    const entry=tracker(key).read()
    if(entry)refs.push({slot:key,key:entry.key,operation:entry.operation})
  }
  return refs
}
const queue=ref(outstanding())
const pending=computed(()=>queue.value.some(r=>r.slot===slot.value))
const optionsFailed=ref(false)
const inactive=computed(()=>!optionsFailed.value&&!busy.value&&form.value&&!readOnly.value?
  options(choices.value.candidates).filter(m=>m.disabled&&form.value.assist.includes(m.id)):[])
const p=computed(()=>record.value?.project)
const readOnly=computed(()=>!!record.value&&!record.value.edit)
const first=computed(()=>p.value?p.value.current+1:0)
const modelBox=ref()
const title=computed(()=>({create:'建立项目',advance:'进入下一阶段',history:'变更记录',edit:readOnly.value?'查看项目':'项目设置'})[mode.value])
const dirty=()=>form.value&&JSON.stringify(form.value)!==initial.value
function guard(e){if(opened.value&&(dirty()||busy.value))e.preventDefault()}
onMounted(()=>window.addEventListener('beforeunload',guard))
const question=ref()
function answer(ok){
  const active=question.value
  question.value=null
  active?.resolve(ok)
}
// A confirmation belongs to this editor, including while authority is refreshed.
async function confirmEdit(title,text,accept,cancel='取消'){
  if(question.value||!opened.value||busy.value)return false
  const source=form.value
  const accepted=await new Promise(resolve=>{question.value={title,text,accept,cancel,resolve}})
  return !props.rechecking&&active&&accepted&&opened.value&&source===form.value&&!busy.value
}
onUnmounted(()=>{
  active=false
  answer(false)
  window.removeEventListener('beforeunload',guard)
})
async function close(){
  if(busy.value||question.value)return
  if(!dirty()||await confirmEdit('放弃未保存的修改？','尚未保存的项目资料将丢失。','放弃修改','继续编辑'))opened.value=false
}
const split=value=>value.split(/[,，、\n]/).map(s=>s.trim()).filter(Boolean)
function suggest(values){return (term,cb)=>cb(values.filter(v=>v.includes(term)).map(value=>({value})))}
const specs=['05','10','20','30','40','50','60','80']
function options(list){
  const result=new Map(list.map(o=>[o.id,o]))
  for(const m of record.value?.members??[])if(!result.has(m.id))result.set(m.id,{...m,disabled:true})
  return [...result.values()]
}
async function open(row,action){
  if(opened.value||busy.value)return
  mode.value=action;record.value=row;message.value='';events.value=[]
  optionsFailed.value=false
  form.value=null;choices.value={leaders:[],candidates:[]}
  const source=row?.project
  if(action==='edit'||action==='create'){
    form.value={
      name:source?.name??'',spec:source?.spec??'',group:source?.group??'',engineer:source?.engineer??'',
      lead:source?.lead??(props.info.self?props.actor.person:''),assist:[...(source?.assist??[])],
      models:source?.models.map(({id,name})=>({id,name}))??[],modelText:'',editIndex:null,
      catText:(source?.categories??['组装','可靠性测试','客户反馈','结构检查']).join('，'),
      phases:source?.phases.map(s=>({...s}))??['FOT','TR','SS','量产'].map(name=>({name,target:null}))
    }
    initial.value=JSON.stringify(form.value)
    const saved=props.drafts.get(slot.value)
    if(saved&&!readOnly.value&&saved.version===source?.version&&saved.transfer===row?.transfer){
      form.value=saved.form
      props.drafts.delete(slot.value)
      message.value='已恢复本账号未保存的输入。'
    }
  }
  opened.value=true;busy.value=true
  try{
    if(action==='advance'){
      openCount.value=null
      const {items}=await props.call('issueProjects')
      const authorized=items.find(r=>r.id===source.id&&r.manage)
      if(!authorized)throw Error('项目权限已变化，请返回后重新核对。')
      openCount.value=authorized.open
    }
    else if(action==='history')await loadHistory()
    else if(form.value&&!readOnly.value)await loadChoices()
  }catch(e){message.value=e.message;if(action==='advance')optionsFailed.value=true}
  finally{busy.value=false}
}
async function loadChoices(){
  if(optionsFailed.value)message.value=''
  busy.value=true
  try{
    choices.value=await props.call('qeOptions',{id:p.value?.id??null})
    optionsFailed.value=false
  }catch(e){
    optionsFailed.value=true
    message.value='成员名单加载失败。原成员已保留，重新核验前不能保存。'
    if(e.status===403)emit('recheck')
  }finally{busy.value=false}
}
async function startAnother(){
  if(busy.value||mode.value!=='create'||!pending.value)return
  const original=tracker(slot.value).read()
  if(!await confirmEdit('另建新项目？','原项目可能已保存。仅在需要建立另一项目时继续，原保存结果仍可查询。','确认另建','返回核对'))return
  if(!original||original.key!==tracker(slot.value).read()?.key)return
  // Move only the reference in one history update. Never resend or copy the old payload.
  const state={...history.state}
  const from='qms.pending.'+slot.value
  state[from+'.held.'+original.key]=state[from]
  delete state[from]
  history.replaceState(state,'')
  queue.value=outstanding()
  opened.value=false
  await open(null,'create')
}
// Keep drafts in this authenticated workbench only. Do not rebase onto a newer version.
function reconcile(info){
  if(!opened.value)return
  const current=p.value&&info?.rows.find(r=>r.project.id===p.value.id)
  const permitted=p.value?current&&(!record.value.edit||current.edit)&&(!record.value.transfer||current.transfer):
    info&&(info.self||info.assign)&&(!props.info.assign||info.assign)
  if(permitted)return
  answer(false)
  if(dirty()&&!pending.value)props.drafts.set(slot.value,{form:form.value,version:p.value?.version,transfer:record.value?.transfer})
  opened.value=false
  mode.value=''
  record.value=null
  form.value=null
  events.value=[]
}
defineExpose({opened,open,reconcile,busy})

function insert(){
  const phases=form.value.phases
  const blank=phases.findIndex(s=>!s.name.trim())
  if(blank>=0)return focus('phase-'+blank)
  const index=nextTrial(phases,first.value)?.index??phases.length
  phases.splice(index,0,{name:'',target:null,uid:crypto.randomUUID()})
  focus('phase-'+index)
}
function suggestTrial(step,term,show){
  const candidate=nextTrial(form.value.phases.filter(s=>s!==step),first.value)
  const matches=candidate&&candidate.name.toLowerCase().startsWith(term.trim().toLowerCase())
  show(matches?[{value:candidate.name}]:[])
}
function move(n,to){
  const phases=form.value.phases
  if(n>=first.value&&to>=first.value&&to<phases.length)phases.splice(to,0,...phases.splice(n,1))
}
async function removeModel(i){
  if(!await confirmEdit('移除型号？','移除型号「'+form.value.models[i].name+'」，保存后生效。','移除型号'))return
  form.value.models.splice(i,1)
}
async function remove(n){
  const phases=form.value.phases
  if(n<first.value||phases.length===1)return
  if(phases[n].name||phases[n].target){
    if(!await confirmEdit('移除阶段？','移除阶段「'+phases[n].name+'」及其时间目标，保存后生效。','移除阶段'))return
  }
  phases.splice(n,1)
}
async function focus(field){
  await nextTick()
  const el=document.querySelector('.qe-project [data-field="'+field+'"]')
  el?.scrollIntoView({block:'nearest'})
  el?.querySelector('input:not(:disabled)')?.focus({preventScroll:true})
}
function warn(field,reason){message.value=reason;focus(field)}
function prepare(){
  if(!modelBox.value?.finish())return
  const {name,spec,group,engineer,lead,assist,models,catText,phases}=form.value
  for(const [key,label] of Object.entries({name:'项目名称',spec:'规格',group:'项目组',lead:'主负责 QE',catText:'问题类别'})){
    if(!form.value[key]?.trim())return warn(key,'请填写'+label)
  }
  if(assist.includes(lead))return warn('assist','主负责不能同时担任协助 QE')
  const seen=new Set()
  for(const [i,s] of phases.entries()){
    const name=s.name.trim()
    if(!name||seen.has(name))return warn('phase-'+i,'第 '+(i+1)+' 个阶段名称为空或重复')
    seen.add(name)
  }
  if(!models.length)return warn('modelText','请填写适用型号')
  const categories=split(catText)
  if(!categories.length||new Set(categories).size!==categories.length)return warn('catText','请检查问题类别，不能为空或重复')
  return {name,spec,group,engineer:engineer.trim(),lead,assist,models,categories,
    phases:phases.map(({id,name,target})=>({id,name,target:target||null}))}
}
function success(result){
  if(!active)return
  opened.value=false
  ElMessage.success(({qeCreate:'项目已建立',qeUpdate:'项目设置已保存',qeAdvance:'已进入下一阶段'})[result.action])
  emit('refresh',result.id,result.action)
}
const checking=ref(false)
const reasons=ref({})
const operation=entry=>({qeCreate:'建立项目',qeUpdate:'项目设置',qeAdvance:'阶段推进',qeAdvanceOpen:'阶段推进'})[entry.operation]
const retryText='暂时无法确认是否保存成功，请重新查询。'
// A lost response never triggers another write of the project. If the first
// lookup finds no result, fence the old key before enabling a manual save.
// The locked server returns the original result if it committed in between.
async function verify(target){
  const request=tracker(target)
  if(!request.read())return
  checking.value=true
  try{
    let result=await request.lookup(({key})=>props.call('qeReceipt',{key,cancel:false}))
    if(result.state==='unknown')
      result=await request.lookup(({key})=>props.call('qeReceipt',{key,cancel:true}))
    if(result.state==='done')return result
    reasons.value[target]='本次未保存，请核对后重新操作。'
  }catch(e){
    reasons.value[target]=e.status===403?'权限已变化，无法查看原保存结果，请联系主管核对。':
      e.status===409?'原保存结果需由主管核对，请勿重复提交。':retryText
  }finally{
    checking.value=false
    queue.value=outstanding()
  }
}
async function lookup(target){
  if(busy.value)return
  busy.value=true
  try{
    const result=await verify(target)
    if(!active)return
    if(result)success(result)
    else if(opened.value)message.value=reasons.value[target]
    else if(!tracker(target).read())ElMessage.warning(reasons.value[target])
  }finally{busy.value=false}
}
onMounted(async()=>{
  if(!queue.value.length)return
  busy.value=true
  let saved
  try{
    for(const entry of queue.value){
      if(!active)return
      const result=await verify(entry.slot)
      if(result)saved=result
      else if(!tracker(entry.slot).read())ElMessage.warning(reasons.value[entry.slot])
    }
    if(saved)success(saved)
  }finally{busy.value=false}
})
async function submit(action,payload){
  const target=slot.value
  const request=tracker(target)
  busy.value=true;message.value=''
  try{
    const result=await request.send(action,props.actor.epoch,payload,async({operation,...body})=>{
      try{return await props.call(operation,body)}
      catch(e){if([400,401,403,409,422].includes(e.status))request.rejected({operation,key:body.key});throw e}
    })
    success(result)
  }catch(e){
    if(!active)return
    if(request.read()){
      const saved=await verify(target)
      if(saved)success(saved)
      else message.value=reasons.value[target]
    }else{
      message.value=e.status===409?'项目资料已更新，请重新打开核对，原记录未被覆盖。':e.message
      if(e.status===403)emit('recheck')
    }
  }finally{busy.value=false;queue.value=outstanding()}
}
function save(){
  if(props.rechecking||readOnly.value||busy.value||pending.value||optionsFailed.value||!opened.value)return
  const action=mode.value==='advance'?(openCount.value?'qeAdvanceOpen':'qeAdvance'):p.value?'qeUpdate':'qeCreate'
  const {id,version,membersVersion,stageVersion}=p.value??{}
  const cmd=id?{id,version,membersVersion,stageVersion}:{}
  if(action==='qeAdvanceOpen')cmd.confirmedOpen=openCount.value
  if(mode.value!=='advance'){
    cmd.project=prepare()
    if(!cmd.project)return
  }
  const payload=JSON.parse(JSON.stringify(cmd))
  const parsed=qeApi[action].input.safeParse({...payload,key:props.actor.epoch+'.'+crypto.randomUUID()})
  if(!parsed.success){
    const issue=parsed.error.issues[0],field=issue.path[1]
    return warn(({models:'modelText',phases:'phase-'+issue.path[2],categories:'catText'})[field]||field,'请核对字段长度、日期与数量，单项文字最多 100 字')
  }
  submit(action,payload)
}
const transferNote=computed(()=>{
  if(!form.value||!p.value||form.value.lead===p.value.lead)return ''
  const old=memberName(record.value.members,p.value.lead)
  const next=memberName(choices.value.leaders,form.value.lead)
  const assist=p.value.assist.includes(form.value.lead)?'新主负责已移出协助名单。':''
  return '主负责 QE 将由 '+old+' 改为 '+next+'。'+assist+'保存后，原主负责'+
    (form.value.assist.includes(p.value.lead)?'将以协助 QE 身份参与。':'将不再担任本项目 QE。')
})
const nextPhase=computed(()=>p.value?.phases[p.value.current+1])
const duty=computed(()=>p.value?.assist.includes(props.actor.person)?'协助 QE':'授权查阅')
async function loadHistory(){
  busy.value=true;message.value=''
  try{events.value=(await props.call('qeHistory',{id:p.value.id})).events}
  catch(e){message.value=e.message;if(e.status===403)emit('recheck')}
  finally{busy.value=false}
}
</script>
<template>
  <div v-if="queue.length&&!opened" class="qe-receipt">
    <div class="qflex" v-for="entry in queue" :key="entry.key">
      <ElAlert type="warning" show-icon :closable="false" :title="operation(entry)+' · '+(checking?'正在核对保存结果…':reasons[entry.slot]||retryText)"/>
      <ElButton :loading="busy" @click="lookup(entry.slot)">重新查询</ElButton>
    </div>
  </div>
  <ElConfigProvider :locale="zhCn">
    <ProjectHistory :class="{'qe-check-hidden':rechecking}" v-if="mode==='history'&&opened" :record="record" :events="events" :loading="busy" :message="message"
      @close="opened=false;emit('closed')" @retry="loadHistory"/>
    <ElDialog v-else-if="mode!=='history'" v-model="opened" @closed="emit('closed')" :title="title" :class="{'qe-check-hidden':rechecking}" :before-close="close" destroy-on-close
      :width="mode==='advance'?'min(550px,96vw)':'min(806px,96vw)'" class="qe-project qe-formal">
      <template #header>
        <div class="qflex qe-title"><h2>{{title}}</h2>
          <template v-if="readOnly"><ElTag size="small" type="info">{{duty}}</ElTag><ElTag type="info" size="small">只读</ElTag></template>
          <small v-else-if="mode==='edit'&&p">{{p.name}} · {{p.spec}}</small>
        </div>
      </template>
      <ProjectRecord v-if="readOnly" :project="p" :members="record.members"/>
      <div v-else-if="mode==='advance'&&nextPhase" class="qe-advance">
        <div class="qflex"><b>{{p.name}} · {{p.spec}}</b><small>{{p.group}}</small><small class="qright">主负责 QE　{{memberName(record.members,p.lead)}}</small></div>
        <div class="qflex qe-step-box">
          <div><small>当前阶段</small><strong>{{p.phases[p.current].name}}</strong><small>目标完成　{{p.phases[p.current].target||'未填写'}}</small></div>
          <ElIcon :size="22"><Right/></ElIcon>
          <div><small>下一阶段</small><strong>{{nextPhase.name}}{{/^TR\d*$/i.test(nextPhase.name)?' · 试产':''}}</strong><small>目标完成　{{nextPhase.target||'未填写'}}</small></div>
        </div>
        <ElAlert v-if="openCount" type="warning" show-icon :closable="false" :title="'还有 '+openCount+' 个未结问题，进入下一阶段后可继续跟进。'"/>
        <p>确认后，系统将以服务器当天日期记录 {{p.phases[p.current].name}} 的实际结束日期，原目标日期保留。</p>
        <ElAlert type="warning" show-icon :closable="false" :title="'进入 '+nextPhase.name+' 后，项目不能回退到 '+p.phases[p.current].name+'。'"/>
      </div>
      <ElForm v-else-if="form" :disabled="busy||pending||optionsFailed" label-position="top" class="qgrid" @submit.prevent>
        <ElFormItem data-field="name" label="项目名称" required><ElInput v-model="form.name" placeholder="例如 RX 水滴轮" clearable/></ElFormItem>
        <ElFormItem data-field="spec" label="规格" required><ElAutocomplete v-model="form.spec" :fetch-suggestions="suggest(specs)" :debounce="0" clearable placeholder="选择或输入规格" :suffix-icon="ArrowDown"/></ElFormItem>
        <ElFormItem data-field="group" label="项目组" required><ElAutocomplete v-model="form.group" :fetch-suggestions="suggest(info.groups)" :debounce="0" clearable placeholder="选择或输入项目组" :suffix-icon="ArrowDown"/></ElFormItem>
        <ElFormItem data-field="engineer" label="项目工程师"><ElInput v-model="form.engineer" placeholder="输入工程师姓名" clearable/></ElFormItem>
        <ElFormItem data-field="lead" label="主负责 QE" required>
          <ElSelect v-model="form.lead" filterable :disabled="busy||pending||optionsFailed||(record?!record.transfer:!info.assign)" @change="form.assist=form.assist.filter(id=>id!==form.lead)">
            <ElOption v-for="m in options(choices.leaders)" :key="m.id" :value="m.id" :label="m.name+' · '+m.external" :disabled="m.disabled"/>
          </ElSelect>
        </ElFormItem>
        <ElFormItem data-field="assist" label="协助 QE"><ElSelect v-model="form.assist" multiple filterable>
          <ElOption v-for="m in options(choices.candidates)" :key="m.id" :value="m.id" :label="m.name+' · '+m.external" :disabled="m.id===form.lead||m.disabled"/>
        </ElSelect>
          <div v-for="m in inactive" :key="m.id" class="qflex">
            <span>{{m.name}} · 资格失效或不在可选范围</span>
            <ElButton type="danger" plain size="small" @click="form.assist=form.assist.filter(id=>id!==m.id)">移除失效协助</ElButton>
          </div>
        </ElFormItem>
        <div v-if="optionsFailed" class="qwide qflex qe-feedback">
          <ElAlert type="warning" show-icon :closable="false" :title="message"/>

        </div>
        <ElAlert v-else-if="transferNote" class="qwide qe-feedback" type="warning" show-icon :closable="false" :title="transferNote"/>
        <ElFormItem data-field="modelText" class="qwide" label="适用型号" required>
          <template #label>适用型号　<small>回车或逗号添加，点击已有型号可改名</small></template>
          <ProjectModels ref="modelBox" :draft="form" :disabled="busy||pending||optionsFailed||rechecking"
            @remove="removeModel" @invalid="text=>warn('modelText',text)"/>
        </ElFormItem>
        <div class="qwide qplan">
          <div class="qflex"><b>项目阶段与时间目标</b><small>已开始阶段保留名称和顺序</small>
            <ElButton class="qright" type="primary" link :icon="Plus" @click="insert">增加阶段</ElButton>
          </div>
          <div class="qphase qphase-label"><span>顺序</span><span>阶段名称</span><span>目标完成日期</span><span>实际结束日期</span><span>操作</span></div>
          <div v-for="(s,n) in form.phases" :key="s.id||s.uid||n" class="qphase" :class="{current:p?.current===n}" :data-field="'phase-'+n">
            <span>{{n+1}}</span>
            <ElAutocomplete v-if="s.uid" v-model="s.name" :fetch-suggestions="(term,show)=>suggestTrial(s,term,show)"
              :debounce="0" :aria-label="'阶段名称 '+(n+1)" size="small" placeholder="选择或输入阶段名称" :suffix-icon="ArrowDown"/>
            <ElInput v-else v-model="s.name" :disabled="n<first||readOnly||busy||pending||optionsFailed" :aria-label="'阶段名称 '+(n+1)" size="small" placeholder="输入阶段名称"/>
            <ElDatePicker v-model="s.target" type="date" size="small" value-format="YYYY-MM-DD" :aria-label="s.name+' 目标完成日期'" placeholder="选择目标日期"/>
            <span>{{s.end||'—'}}</span>
            <div v-if="n>=first&&!readOnly" class="qphase-tools">
              <ElButton size="small" :disabled="n===first" @click="move(n,n-1)">上移</ElButton>
              <ElButton size="small" :disabled="n===form.phases.length-1" @click="move(n,n+1)">下移</ElButton>
              <ElButton size="small" plain type="danger" :disabled="form.phases.length===1" @click="remove(n)">移除</ElButton>
            </div>
            <ElTag v-else size="small">{{n>=first?'未开始':n===p.current?'当前阶段':'已结束'}}</ElTag>
          </div>
        </div>
        <ElFormItem data-field="catText" class="qwide" label="问题类别（逗号分隔）" required><ElInput v-model="form.catText"/></ElFormItem>
      </ElForm>
      <template #footer>
        <div class="qe-footer">
          <div v-if="checking||pending" class="qflex qe-feedback">
            <ElAlert type="warning" show-icon :closable="false" :title="checking?'正在自动核对保存结果…':message||reasons[slot]||retryText"/>
          </div>
          <div class="qflex">
            <span v-if="message&&!pending&&!optionsFailed&&!checking" role="alert">{{message}}</span>
            <small v-else-if="readOnly">你以{{duty}}身份查看此项目</small>
            <small v-else-if="!pending&&!checking&&mode==='create'">保存后定位到新项目</small>
            <small v-else-if="!pending&&!checking&&transferNote">保存后可在变更记录中查看本次改派</small>
            <ElButton class="qright" :disabled="busy" @click="close">{{readOnly?'关闭':'取消'}}</ElButton>
            <ElButton v-if="optionsFailed" :loading="busy" type="warning" plain @click="loadChoices">重新加载</ElButton>
            <template v-if="pending">
              <ElButton v-if="mode==='create'" :disabled="busy" @click="startAnother">另建新项目</ElButton>
              <ElButton :loading="busy" type="primary" @click="lookup(slot)">重新查询</ElButton>
            </template>
            <ElButton v-else-if="!readOnly" :disabled="optionsFailed||checking" :loading="busy" :type="mode==='advance'?'success':'primary'" @click="save">
              {{mode==='advance'?'确认进入 '+nextPhase?.name:record?'保存设置':'保存项目'}}
            </ElButton>
          </div>
        </div>
      </template>
    </ElDialog>
    <ElDialog :class="{'qe-check-hidden':rechecking}" v-if="question" :model-value="true" :title="question.title" width="440px" @close="answer(false)">
      {{question.text}}
      <template #footer>
        <ElButton @click="answer(false)">{{question.cancel}}</ElButton>
        <ElButton type="danger" plain @click="answer(true)">{{question.accept}}</ElButton>
      </template>
    </ElDialog>
  </ElConfigProvider>
</template>
<style>
.qe-check-hidden{visibility:hidden!important;pointer-events:none!important}
.qe-formal .qphase{grid-template-columns:38px 1fr 155px 102px 147px}
.qe-formal .qphase-tools{gap:4px}
.qe-formal .qphase-tools .el-button{padding:0 7px}

.qe-formal{padding:0;color:#1b354f;font:14px/1.5 "Segoe UI","Microsoft YaHei UI",sans-serif}
.qe-formal .el-dialog__header{padding:15px 21px;border-bottom:1px solid #e3eaf1}
.qe-formal .el-dialog__body{padding:13px 21px;max-height:calc(100dvh - 158px)}
.qe-formal .el-dialog__footer{padding:12px 21px;border-top:1px solid #e3eaf1}
.qe-formal .qe-title{pointer-events:none}
.qe-formal .qe-title>*{pointer-events:auto}
.qe-formal .qe-title h2{margin:0;font-size:18px}
.qe-formal .qflex{flex-wrap:wrap;gap:9px}
.qe-formal .qe-footer{width:100%;max-height:30vh;overflow:auto}
.qe-formal .el-form-item{min-width:0;margin-bottom:10px}
.qe-formal .el-form-item__label{font-size:13px;line-height:18px;margin-bottom:5px}
.qe-formal .qplan{margin:0 0 10px}
.qe-formal .qphase{min-height:36px;min-width:655px;box-sizing:border-box}
.qe-formal .qe-title{flex-wrap:nowrap;padding-right:30px}
.qe-formal .qe-title h2{flex:none}
.qe-formal .qe-title small{overflow-wrap:anywhere;max-height:64px;overflow:auto}
.qe-formal small{font-size:13px;color:#5b728a}
.qe-formal .qe-feedback{margin-bottom:10px;gap:6px}
.qe-formal .qe-feedback .el-alert{flex:1;min-width:180px}
.qe-formal .el-alert__title,.qe-receipt .el-alert__title{font-size:13px;line-height:20px}
.qe-formal .el-alert--warning,.qe-receipt .el-alert--warning,.qe-footer [role=alert]{color:#8b570d;text-align:left}
.qe-formal .el-alert{padding:7px 10px}
.qe-advance{overflow-wrap:anywhere;line-height:1.6}
.qe-advance b{font-size:16px}
.qe-step-box{margin:15px 0;padding:14px 18px;border-radius:6px;background:#f3f7fc;border:1px solid #e0e9f3}
.qe-step-box>div{flex:1;min-width:110px}
.qe-step-box strong{display:block;font-size:20px}
.qe-step-box div:last-child strong{color:#1e72c9}
.qe-step-box .el-icon{margin:0 20px;color:#7b93ae}
.qe-receipt{padding:8px 18px;max-height:25vh;overflow:auto;background:#f1f5fa}
.qe-receipt .qflex+.qflex{margin-top:6px}
</style>
