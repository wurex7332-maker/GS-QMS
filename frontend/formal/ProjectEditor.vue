<script setup>
import {ref,computed,nextTick,onMounted,onUnmounted} from 'vue'
import {ElConfigProvider,ElButton,ElTag,ElForm,ElFormItem,ElInput,ElSelect,ElOption,ElAutocomplete,ElDatePicker,ElMessage} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import {Plus,ArrowDown} from '@element-plus/icons-vue'
import {ElDialog,ElMessageBox,mayDiscard} from '../src/iqcDialog'
import {qeApi} from '../../backend/src/qeContract'
import {nextTrial} from './qePlan.js'
import {pendingAction} from './pending'

const props=defineProps(['actor','info','call'])
const emit=defineEmits(['refresh','closed'])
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
const trial=computed(()=>nextTrial(form.value.phases,first.value))
const title=computed(()=>({create:'建立项目',advance:'进入下一阶段',history:'变更记录',edit:readOnly.value?'查看项目':'项目设置'})[mode.value])
const dirty=()=>form.value&&JSON.stringify(form.value)!==initial.value
function guard(e){if(opened.value&&(dirty()||busy.value))e.preventDefault()}
onMounted(()=>window.addEventListener('beforeunload',guard))
onUnmounted(()=>window.removeEventListener('beforeunload',guard))
async function close(){
  if(!busy.value&&await mayDiscard(dirty(),'项目资料'))opened.value=false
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
      models:source?.models.map(({id,name})=>({id,name}))??[],modelText:'',
      catText:(source?.categories??['组装','可靠性测试','客户反馈','结构检查']).join('，'),
      phases:source?.phases.map(s=>({...s}))??['FOT','TR','SS','量产'].map(name=>({name,target:null}))
    }
    initial.value=JSON.stringify(form.value)
  }
  opened.value=true;busy.value=true
  try{
    if(action==='history')events.value=(await props.call('qeHistory',{id:source.id})).events
    else if(form.value&&!readOnly.value)await loadChoices()
  }catch(e){message.value=e.message}
  finally{busy.value=false}
}
async function loadChoices(){
  busy.value=true;message.value=''
  try{
    choices.value=await props.call('qeOptions',{id:p.value?.id??null})
    optionsFailed.value=false
  }catch(e){
    optionsFailed.value=true
    message.value='未能核验成员，已保留原资料。'+e.message
  }finally{busy.value=false}
}
async function startAnother(){
  if(busy.value||mode.value!=='create'||!pending.value)return
  const original=tracker(slot.value).read()
  try{
    await ElMessageBox.confirm('原建项请求仍待核对，可能已成功。仅在需要建立另一独立项目时继续，原请求不会重发。','另建新项目？',
      {confirmButtonText:'确认另建',cancelButtonText:'返回核对'})
  }catch{return}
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
defineExpose({opened,open})

function insert(index,name=''){
  if(index<first.value)return
  form.value.phases.splice(index,0,{name,target:null,uid:crypto.randomUUID()})
  focus('phase-'+index)
}
function move(n,to){
  const phases=form.value.phases
  if(n>=first.value&&to>=first.value&&to<phases.length)phases.splice(to,0,...phases.splice(n,1))
}
async function removeModel(i){
  try{await ElMessageBox.confirm('移除型号「'+form.value.models[i].name+'」，保存后生效。','移除型号？',{confirmButtonText:'移除型号',cancelButtonText:'取消'})}
  catch{return}
  form.value.models.splice(i,1)
}
async function remove(n){
  const phases=form.value.phases
  if(n<first.value||phases.length===1)return
  if(phases[n].name||phases[n].target){
    try{await ElMessageBox.confirm('移除阶段「'+phases[n].name+'」及其时间目标，保存后生效。','移除阶段？',{confirmButtonText:'移除阶段',cancelButtonText:'取消'})}
    catch{return}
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
  const {modelText,models:existing,catText,phases,...base}=form.value
  for(const [key,label] of Object.entries({name:'项目名称',spec:'规格',group:'项目组',lead:'主负责 QE',catText:'问题类别'})){
    if(!form.value[key]?.trim())return warn(key,'请填写'+label)
  }
  if(base.assist.includes(base.lead))return warn('assist','主负责不能同时担任协助 QE')
  const seen=new Set()
  for(const [i,s] of phases.entries()){
    const name=s.name.trim()
    if(!name||seen.has(name))return warn('phase-'+i,'第 '+(i+1)+' 个阶段名称为空或重复')
    seen.add(name)
  }
  const names=split(modelText)
  if(!names.length&&!existing.length||existing.some(m=>!m.name.trim()))return warn('modelText','请填写适用型号')
  const categories=split(catText)
  if(!categories.length||new Set(categories).size!==categories.length)return warn('catText','请检查问题类别，不能为空或重复')
  // Existing entries keep their own ID even if two labels are identical.
  const models=[...existing,...names.map(name=>({name}))]
  return {...base,engineer:base.engineer.trim(),models,categories,
    phases:phases.map(({id,name,target})=>({id,name,target:target||null}))}
}
function done(result){
  if(result.state==='unknown'){message.value='未查到原回执。可再次查询，或取消该请求后重新保存。';return}
  if(result.state==='void'){message.value='已取消未生效请求';return}
  opened.value=false
  ElMessage.success(({qeCreate:'项目已建立',qeUpdate:'项目设置已保存',qeAdvance:'已进入下一阶段'})[result.action])
  emit('refresh',result.id)
}
async function run(task){
  if(busy.value)return
  busy.value=true;message.value=''
  try{done(await task())}catch(e){message.value=e.message}
  finally{busy.value=false;queue.value=outstanding()}
}
function lookup(cancel,target=slot.value){
  run(()=>tracker(target).lookup(({key})=>props.call('qeReceipt',{key,cancel})))
}
function save(){
  if(readOnly.value||busy.value||pending.value||optionsFailed.value)return
  const action=mode.value==='advance'?'qeAdvance':p.value?'qeUpdate':'qeCreate'
  const {id,version,membersVersion,stageVersion}=p.value??{}
  const cmd=id?{id,version,membersVersion,stageVersion}:{}
  if(action!=='qeAdvance'){
    cmd.project=prepare()
    if(!cmd.project)return
  }
  const payload=JSON.parse(JSON.stringify(cmd))
  const parsed=qeApi[action].input.safeParse({...payload,key:props.actor.epoch+'.'+crypto.randomUUID()})
  if(!parsed.success){
    const issue=parsed.error.issues[0],field=issue.path[1]
    return warn(({models:'modelText',phases:'phase-'+issue.path[2],categories:'catText'})[field]||field,'请核对字段长度、日期与数量，单项文字最多 100 字')
  }
  const request=tracker(slot.value)
  run(()=>request.send(action,props.actor.epoch,payload,async({operation,...body})=>{
    try{return await props.call(operation,body)}
    catch(e){if([400,401,403,409,422].includes(e.status))request.rejected({operation,key:body.key});throw e}
  }))
}
function displayPeople(event){
  const labels=ids=>ids.map(id=>event.members.find(m=>m.id===id)?.name).join('、')||'无'
  return '主负责 '+labels([event.snapshot.lead])+'　协助 '+labels(event.snapshot.assist)
}
</script>
<template>
  <div v-if="queue.length&&!opened" class="qe-receipt" role="alert">
    {{message}}
    <div v-for="entry in queue" :key="entry.key">
      {{({qeCreate:'建立项目',qeUpdate:'项目设置',qeAdvance:'阶段推进'})[entry.operation]}} · 待核对
      <small :title="entry.key">{{entry.key.slice(-8)}}</small>
      <ElButton :loading="busy" @click="lookup(false,entry.slot)">查询回执</ElButton>
      <ElButton :disabled="busy" @click="lookup(true,entry.slot)">取消未生效请求</ElButton>
    </div>
  </div>
  <ElConfigProvider :locale="zhCn">
    <ElDialog v-model="opened" @closed="emit('closed')" :title="title" :before-close="close" destroy-on-close
      :width="mode==='advance'?'460px':'min(760px,96vw)'" top="4vh" class="qe-project qe-formal">
      <div v-if="mode==='advance'&&p">
        <b>{{p.name}} · {{p.spec}}</b>
        <p>从 {{p.phases[p.current].name}} 进入 {{p.phases[p.current+1]?.name}}，系统将记录当前阶段实际结束日期。确认后不能回退。</p>
      </div>
      <div v-else-if="mode==='history'">
        <div v-for="e in events" :key="e.version" class="qe-version">
          <b>第 {{e.version}} 版 · {{e.snapshot.name}} · {{e.snapshot.spec}}</b>
          <small>　{{e.author}}　{{new Date(e.at).toLocaleString('zh-CN')}}</small>
          <p>{{displayPeople(e)}}　{{e.snapshot.group}}　{{e.snapshot.engineer}}</p>
          <p>型号 {{e.snapshot.models.map(m=>m.name).join('、')}}　问题类别 {{e.snapshot.categories.join('、')}}</p>
          <div v-for="s in e.snapshot.phases" :key="s.id">
            {{s.name}}　目标 {{s.target||'—'}}　实际结束 {{s.end||'—'}}
          </div>
        </div>
      </div>
      <ElForm v-else-if="form" :disabled="busy||pending||readOnly||optionsFailed" label-position="top" class="qgrid" @submit.prevent>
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
        <ElFormItem data-field="modelText" class="qwide" label="适用型号（多个用逗号分隔）" required><div class="qe-models">
          <div v-for="(model,i) in form.models" :key="model.id" class="qflex">
            <ElInput v-model="model.name" :aria-label="'适用型号 '+(i+1)"/>
            <ElButton v-if="!readOnly" size="small" plain type="danger" @click="removeModel(i)">移除型号</ElButton>
          </div>
          <ElInput v-if="!readOnly" v-model="form.modelText" :placeholder="record?'新增型号，多个用逗号分隔':'例如 RX-100，RX-200'"/>
        </div></ElFormItem>
        <div class="qwide qplan">
          <div class="qflex"><b>项目阶段与时间目标</b><small>已开始阶段保留名称和顺序</small>
            <template v-if="!readOnly">
              <ElButton v-if="trial" class="qright" type="primary" link :icon="Plus" @click="insert(trial.index,trial.name)">增加试产 {{trial.name}}</ElButton>
              <ElButton :class="{qright:!trial}" type="primary" link :icon="Plus" @click="insert(form.phases.length)">增加阶段</ElButton>
            </template>
          </div>
          <div class="qphase qphase-label"><span>顺序</span><span>阶段名称</span><span>目标完成日期</span><span>实际结束日期</span><span>操作</span></div>
          <div v-for="(s,n) in form.phases" :key="s.id||s.uid||n" class="qphase" :class="{current:p?.current===n}" :data-field="'phase-'+n">
            <span>{{n+1}}</span>
            <ElInput v-model="s.name" :disabled="n<first||readOnly||busy||pending||optionsFailed" :aria-label="'阶段名称 '+(n+1)" size="small" placeholder="输入阶段名称"/>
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
        <div class="qflex">
          <span v-if="message||pending" role="alert">{{message||'提交结果待核对'}}</span>
          <ElButton class="qright" :disabled="busy" @click="close">{{readOnly||mode==='history'?'关闭':'取消'}}</ElButton>
          <ElButton v-if="optionsFailed" :disabled="busy" @click="loadChoices">重试加载成员</ElButton>
          <template v-if="pending">
            <ElButton v-if="mode==='create'" :disabled="busy" @click="startAnother">另建新项目</ElButton>
            <ElButton :disabled="busy" @click="lookup(true)">取消未生效请求</ElButton>
            <ElButton :loading="busy" type="primary" @click="lookup(false)">查询回执</ElButton>
          </template>
          <ElButton v-else-if="!readOnly&&mode!=='history'" :disabled="optionsFailed" :loading="busy" type="primary" @click="save">
            {{mode==='advance'?'确认进入下一阶段':record?'保存设置':'保存项目'}}
          </ElButton>
        </div>
      </template>
    </ElDialog>
  </ElConfigProvider>
</template>
<style>
.qe-formal .qe-models{display:grid;width:100%;gap:5px;grid-template-columns:repeat(auto-fit,minmax(225px,1fr))}
.qe-formal .qphase{grid-template-columns:38px 1fr 155px 102px 147px}
.qe-formal .qphase-tools{gap:4px}
.qe-formal .qphase-tools .el-button{padding:0 7px}
.qe-formal .el-dialog__footer .qflex{flex-wrap:wrap}
.qe-formal [role=alert],.qe-receipt{color:#ad4b02;text-align:left;font-size:13px}
.qe-receipt{max-height:28vh;overflow:auto;position:fixed;bottom:18px;right:18px;background:#fff;padding:14px;border:1px solid #e8c99a;border-radius:8px;z-index:90}
.qe-version{border-left:3px solid #447ec7;padding:6px 15px;margin-bottom:18px;overflow-wrap:anywhere;line-height:1.6}
.qe-version p{margin:4px 0}
.qe-version small{color:#516981}
</style>
