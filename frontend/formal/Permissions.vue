<script setup>
import {ref,shallowRef,computed,onMounted,onUnmounted} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElCheckbox} from 'element-plus'
import 'element-plus/theme-chalk/el-checkbox.css'
import {ElMessageBox} from 'element-plus'
import 'element-plus/theme-chalk/el-message-box.css'
import {profiles,areas,operations,permissionApi} from '../../backend/src/permission'
const props=defineProps(['actor','call','mode'])
const data=shallowRef(),draft=ref(),confirmedBy=ref(''),cover=ref(),message=ref(''),busy=ref(false)
const scopeText=ref({})
const slot='role.'+props.actor.account
const waiting=ref(history.state?.[slot])
const name=id=>data.value.people.find(p=>p.person===id)?.name||data.value.managers.find(p=>p.person===id)?.name||id
const owns=computed(()=>draft.value?.members.some(m=>m.person===props.actor.person))
const fingerprint=()=>JSON.stringify([draft.value,scopeText.value,confirmedBy.value,cover.value])
let saved='',confirming=false
function dirty(){return !!draft.value && fingerprint()!==saved}
async function canLeave(){
  if(busy.value||confirming)return false
  if(!dirty())return true
  confirming=true
  try{
    await ElMessageBox.confirm(waiting.value?'授权结果待核对。离开会丢失草稿，重新进入后只能按请求编号核对结果。':'尚有未保存的角色配置，放弃后无法恢复。','离开角色编辑',{
      confirmButtonText:'放弃修改',cancelButtonText:'继续编辑',closeOnClickModal:false})
    return true
  }catch{return false}finally{confirming=false}
}
function beforeUnload(e){
  if(busy.value||dirty()){e.preventDefault();e.returnValue=true}
}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
defineExpose({canLeave})
async function choose(r){if(await canLeave())edit(r)}
function edit(role){
  draft.value=role?structuredClone(role):{id:crypto.randomUUID(),version:0,name:'',profile:'iqc',features:[],members:[]}
  scopeText.value=Object.fromEntries(draft.value.members.map(m=>[m.account,m.limit.join(',')]))
  confirmedBy.value='';cover.value=undefined;message.value=''
  saved=fingerprint()
}
function ops(area){return draft.value.features.find(f=>f.area===area)?.ops||[]}
function toggle(area,op,checked){
  const values=new Set(ops(area))
  if(checked){values.add('view');values.add(op)}
  else if(op==='view')values.clear()
  else values.delete(op)
  draft.value.features=draft.value.features.filter(f=>f.area!==area)
  if(values.size)draft.value.features.push({area,ops:[...values]})
}
const member=p=>draft.value.members.find(m=>m.account===p.account)
function assign(p,on){
  if(on) scopeText.value[p.account]=''
  if(on) draft.value.members.push({account:p.account,person:p.person,binding:p.binding,limit:[],until:null})
  else draft.value.members=draft.value.members.filter(m=>m.account!==p.account)
}
async function run(fn){
  if(busy.value)return
  busy.value=true;message.value=''
  try{await fn()}catch(e){message.value=e.message}finally{busy.value=false}
}
async function refresh(){
  draft.value=undefined
  data.value=await props.call('roles')
  if(data.value.roles.length) edit(data.value.roles[0])
}
function pending(key){
  waiting.value=key
  history.replaceState({...history.state,[slot]:key},'')
}
function save(){return run(async()=>{
  const members=draft.value.members.map(m=>{
    const raw=scopeText.value[m.account]
    const limit=raw===''?[]:raw.split(/[,，]/).map(k=>k.trim())
    return {...m,limit}
  })
  const parsed=permissionApi.saveRole.input.safeParse({role:{...draft.value,members},confirmedBy:confirmedBy.value,
    cover:cover.value,key:props.actor.epoch+'.'+crypto.randomUUID()})
  if(!parsed.success)throw Error('请核对角色名称、确认人、范围和有效期')
  pending(parsed.data.key)
  try{await props.call('saveRole',parsed.data)}
  catch(e){if([400,401,403,409].includes(e.status))pending(null);throw e}
  pending(null)
  await refresh()
  message.value='授权已保存'
})}
function lookup(cancel){return run(async()=>{
  const r=await props.call('roleReceipt',{key:waiting.value,cancel})
  if(r.state==='unknown')throw Error('尚未确认保存，可继续核对或作废未提交请求')
  pending(null);await refresh()
  message.value=r.state==='void'?'未提交请求已作废':'授权已保存'
})}
function local(iso){
  if(!iso)return ''
  const d=new Date(iso)
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
onMounted(()=>run(refresh))
</script>
<template>
  <p v-if="message" role="alert">{{message}}</p>
  <div v-if="waiting">授权结果待核对
    <ElButton :loading="busy" @click="lookup(false)">查询授权结果</ElButton>
    <ElButton :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton>
  </div>
  <template v-if="data">
    <template v-if="mode==='history'">
      <h1>授权记录</h1>
      <details v-for="h in data.history" :key="h.requestId">
        <summary>{{new Date(h.at).toLocaleString()}}　{{h.after.name}} · 第 {{h.after.version}} 版　经办 <b>{{name(h.actor)}}</b>　确认 {{name(h.confirmedBy)}}</summary>
        <p>请求编号 {{h.requestId}}　{{h.cover?('代办 '+h.cover):''}}</p>
        <div v-for="r in [h.before,h.after].filter(Boolean)" :key="r.version">
          第 {{r.version}} 版 · {{profiles[r.profile]}} · {{r.name}}
          <div v-for="f in r.features" :key="f.area">{{areas[f.area]}}　{{f.ops.map(o=>operations[o]).join('、')}}</div>
          <div v-for="m in r.members" :key="m.account">{{name(m.person)}}　账号 {{m.account}}　{{m.limit.join('、')||'按职责'}}　{{m.until||'长期'}}</div>
        </div>
      </details>
      <p v-if="!data.history.length">暂无授权记录</p>
    </template>
    <div v-else class="roles" :inert="busy||!!waiting">
      <aside><ElButton type="primary" :disabled="busy||!!waiting" @click="choose()">新增角色</ElButton>
        <ElButton v-for="r in data.roles" :key="r.id" :disabled="busy" :type="r.id===draft?.id?'primary':'default'" plain @click="choose(r)">{{r.name}}</ElButton>
      </aside>
      <template v-if="draft">
        <div>
          <div class="line">
            <ElInput v-model="draft.name" placeholder="角色名称" maxlength="32"/>
            <ElSelect v-model="draft.profile" aria-label="岗位模板">
              <ElOption v-for="(v,k) in profiles" :key="k" :value="k" :label="v"/>
            </ElSelect>
          </div>
          <p>勾选操作同时开通查看，取消查看会移除该功能的全部操作。办理仍须符合实际职责。</p>
          <div v-for="(label,k) in areas" :key="k" class="feature">
            <b>{{label}}</b>
            <div><ElCheckbox v-for="(title,o) in operations" :key="o" :model-value="ops(k).includes(o)" @change="on=>toggle(k,o,on)">{{title}}</ElCheckbox></div>
          </div>
        </div>
        <div>
          <h1>角色成员 · {{draft.members.length}}</h1>
          <p>选择本人获准使用的账号。范围留空按岗位职责，品质经理默认全公司。</p>
          <div class="members">
            <div v-for="p in data.people" :key="p.account">
              <ElCheckbox :model-value="!!member(p)" :disabled="p.person===actor.person" @change="on=>assign(p,on)">{{p.name}} · {{p.org}} / {{p.external}} · {{p.masked}}</ElCheckbox>
              <template v-if="member(p)">
                <ElInput v-model="scopeText[p.account]" placeholder="范围，如 project:A,supplier:B"/>
                <label>失效时间（可选）<input type="datetime-local" :value="local(member(p).until)" @change="e=>member(p).until=e.target.value?new Date(e.target.value).toISOString():null"/></label>
              </template>
            </div>
          </div>
          <p v-if="owns">本角色包含本人，请由另一位管理员办理。</p>
          <ElSelect v-model="confirmedBy" placeholder="品质经理确认人"><ElOption v-for="o in data.managers" :key="o.person" :value="o.person" :label="o.name"/></ElSelect>
          <ElSelect v-if="actor.duty==='backup'" v-model="cover" placeholder="代办原因">
            <ElOption value="absent" label="主管理员缺席"/><ElOption value="unreachable" label="紧急失联"/><ElOption value="peer" label="办理主管理员本人授权"/>
          </ElSelect>
          <ElButton type="primary" :disabled="owns||!!waiting" :loading="busy" @click="save">保存授权</ElButton>
          <ElButton :disabled="busy" @click="async()=>{if(await canLeave())run(refresh)}">刷新</ElButton>
        </div>
      </template>
      <p v-else>请新增角色，从人员目录中选择成员。</p>
    </div>
  </template>
</template>
<style scoped>
.roles{display:grid;grid-template-columns:170px minmax(360px,1fr) minmax(310px,32%);gap:20px}
aside{display:flex;flex-direction:column;gap:8px}
aside .el-button{margin:0;height:auto;white-space:normal;overflow-wrap:anywhere}
.line{display:flex;gap:12px}
.feature{border-top:1px solid var(--el-border-color-lighter);padding:6px 0}
.el-checkbox{margin-right:12px}
.members{max-height:45vh;overflow:auto;margin-bottom:16px}
.el-select{margin-bottom:10px}
input{padding:4px;border:1px solid var(--el-border-color);border-radius:4px}
details{border-bottom:1px solid var(--el-border-color);padding:12px 0;overflow-wrap:anywhere}
summary{cursor:pointer}
@media(max-width:980px){.roles{grid-template-columns:1fr}}
</style>
