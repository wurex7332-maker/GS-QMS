<script setup>
import {computed,ref,onUnmounted,watch,provide,reactive,defineAsyncComponent} from 'vue'
import {ElTable,ElTableColumn,ElTag,ElButton,ElDrawer,ElMessage} from 'element-plus'
import {Key,SwitchButton} from '@element-plus/icons-vue'
import 'element-plus/es/components/drawer/style/css'
import 'element-plus/es/components/checkbox/style/css'
import 'element-plus/es/components/date-picker/style/css'
import 'element-plus/es/components/alert/style/css'
import './auth.css'
import AppFrame from '../AppFrame.vue'
import {admin,initial,change,currentPerson,authenticate,directory,status,idsOf,restore} from './model.js'
import {access} from './access.js'
import {grants} from './grants.js'
import {previewMenus} from './navigation.js'
import Login from './Login.vue'
import Directory from './Directory.vue'
import Roles from './Roles.vue'
import {business,loginKey} from './business'
import {demoUser} from '../qe/demoIdentity'
import {db as projectData} from '../qe/store'
const Iqc=defineAsyncComponent(()=>import('../Iqc.vue'))
const PersonalDesk=defineAsyncComponent(()=>import('./PersonalDesk.vue'))
const query=new URLSearchParams(location.search)
const signing=query.get('seat')==='sign'

document.title='GS QMS · 登录与授权试改'
const key='gs-qms:ui-t04:sandbox:v1'
const db=ref(initial()),session=ref(),error=ref(''),show=ref(false)
const person=computed(()=>currentPerson(db.value,session.value))
const managing=computed(()=>person.value?.id===admin.id)
const binding=computed(()=>person.value&&!managing.value?business(db.value,person.value,signing):null)
const rights=computed(()=>access(db.value,person.value,projectData.projects))
function latestBinding(){
  const latest=read()
  const who=currentPerson(latest,session.value)
  if(!who||who.id!==person.value?.id||latest.version!==db.value.version)throw Error('授权已变更，请刷新后核对')
  return business(latest,who,signing)
}
const auth=reactive({person,binding,show,
  currentGrants:()=>latestBinding().pe,
  recheckBatches:(action,batches)=>{
    try{
      const link=latestBinding()
      return batches.length>0&&batches.every(batch=>link.visibleBatch(action,batch))
    }catch{return false}
  },
  recheck:(key,project)=>{
    try{
      const link=latestBinding()
      return key==='team'?link.lead===true:link.can?.(key,project)===true
    }
    catch{return false}
  },
  exit:()=>location.replace('/?auth=logout#/auth'),
  switchSeat:()=>location.replace(binding.value.sign?'/?auth=1#/qe':'/?auth=1&seat=sign#/iqc/workbench')
})
provide(loginKey,auth)
const menus=computed(()=>previewMenus(rights.value.pages))
const paths=computed(()=>menus.value.flatMap(m=>m.sections.flatMap(s=>s.pages)))
const requested=ref('')
const page=computed(()=>paths.value.find(p=>p.id===requested.value)??paths.value[0])
const account=computed(()=>db.value.users[person.value?.id])
const rolePanel=ref(null)
async function go(id){
  if(!paths.value.some(p=>p.id===id))return
  if(rolePanel.value&&id!=='roles'&&!await rolePanel.value.canLeave())return
  location.hash='/auth/'+id
  requested.value=id
}
function route(){
  const target=location.hash.split('/')[2]
  if(!person.value){history.replaceState(null,'','/#/auth');return}
  if(!managing.value){
    const link=binding.value
    if(!link.home){history.replaceState(null,'','/?auth=1#/auth/limited');return}
    const permitted=link.allowed(location.hash)
    if(!permitted&&!location.hash.startsWith('#/auth'))ElMessage.warning('页面未授权，已返回工作台')
    const url=new URL(location.href)
    url.searchParams.set('auth','1')
    if(!permitted)url.hash=link.hash
    if(location.href!==url.href)history.replaceState(null,'',url)
    return
  }
  if(!paths.value.some(p=>p.id===target)){
    if(target)ElMessage.warning('页面未授权，已返回工作台')
    go(managing.value?'users':'workbench')
  }else requested.value=target
}
function logout(message=''){
  session.value=null
  requested.value=''
  show.value=false
  error.value=message
  history.replaceState(null,'','/#/auth')
  sessionStorage.removeItem(key)
}
function read(){
  const raw=localStorage.getItem(key)
  return restore(raw)
}
function refresh(){
  try{
    const next=read()
    if(!next?.roles||!next.users||!Array.isArray(next.events))throw Error()
    if(next.version!==db.value.version)db.value=next
    if(session.value&&!currentPerson(next,session.value))logout('账号状态或授权已变更，请重新登录')
  }catch{logout('无法读取模拟授权，请检查浏览器存储')}
}
function login(name,code){
  try{
    db.value=read()
    const active=authenticate(db.value,name,code)
    sessionStorage.setItem(key,JSON.stringify(active))
    session.value=active
    error.value=''
    route()
  }catch(e){error.value=e.message}
}
function save(edit){
  try{
    const updated=change(read(),session.value,edit)
    localStorage.setItem(key,JSON.stringify(updated))
    db.value=updated
    const unmatched=edit.kind==='role'&&directory.filter(p=>{
      const u=updated.users[p.id]
      if(!u?.roles.includes(edit.id)||status(updated,p.id)!=='已启用')return false
      const isolated={...updated,users:{[p.id]:{...u,roles:[edit.id]}}}
      const {effective}=grants(isolated,p)
      return updated.roles[edit.id].some(k=>!effective(k,projectData.projects))
    })
    if(unmatched.length)ElMessage.warning('已保存。'+unmatched.length+' 名成员有未匹配的权限，请在「数据范围」核对成员预览。')
    else ElMessage.success('模拟授权已保存')
    return true
  }catch(e){ElMessage.error(e.message);refresh();return false}
}
if(query.get('auth')==='logout')logout()
try{session.value=JSON.parse(sessionStorage.getItem(key)||'null')}catch{error.value='无法恢复模拟会话'}
refresh()
route()
watch(paths,()=>{if(managing.value&&!paths.value.some(p=>p.id===requested.value))route()})
watch(binding,(now,old)=>{
  if(!now)return
  demoUser.value=now.project?person.value.name:null
  if(old&&now.home&&!now.allowed(location.hash))location.hash=now.hash
},{immediate:true,flush:'sync'})
window.addEventListener('hashchange',route)
window.addEventListener('storage',refresh)
window.addEventListener('focus',refresh)
const timer=setInterval(refresh,30000)
onUnmounted(()=>{
  window.removeEventListener('hashchange',route)
  window.removeEventListener('storage',refresh)
  window.removeEventListener('focus',refresh)
  clearInterval(timer)
})
</script>
<template>
  <Login v-if="!person" :db="db" :error="error" @login="login"/>
  <PersonalDesk v-else-if="binding?.pe?.view" :key="person.id+':'+JSON.stringify(binding.pe)"/>
  <Iqc v-else-if="binding?.home" :key="person.id+':'+JSON.stringify(account.roles.map(r=>[db.roles[r],db.scopes[r]]))"/>
  <div v-else-if="!managing" class="auth-shell">
    <div class="auth-head"><b>{{person.name}}</b>　暂无匹配的工作台，请联系模拟管理员核对岗位。
      <ElButton @click="show=true">我的权限</ElButton><ElButton @click="auth.exit">退出登录</ElButton>
    </div>
  </div>
  <AppFrame v-else :preview-menus="menus" :view="page.id" @select="go">
    <div class="auth-shell">
      <div class="auth-head">
        <h1>{{page.id==='workbench'?page.title:'用户与权限'}}</h1><ElTag type="info">模拟数据</ElTag>
        <span class="auth-avatar">{{person.name[0]}}</span><b>{{person.name}}</b>
        <span>{{person.dept}}</span>
        <ElButton :icon="Key" @click="show=true">我的权限</ElButton>
        <ElButton text :icon="SwitchButton" @click="logout()">退出登录</ElButton>
      </div>
      <div class="auth-body">
        <div v-if="managing" class="auth-tabs">
          <ElButton text v-for="p in paths.filter(p=>p.id!=='workbench')" :key="p.id" :icon="p.icon" :class="{active:p.id===page.id}" @click="go(p.id)">{{p.title}}</ElButton>
        </div>
        <div v-if="managing&&page.id==='workbench'" class="auth-box">
          <div class="toolbar"><h2>账号概览</h2>共 {{directory.length}} 位模拟人员 · {{idsOf(db).length}} 个可配置角色</div>
          <div class="toolbar"><ElTag v-for="s in ['已启用','已停用','未开通','已过期']" :key="s">{{s}}　{{directory.filter(p=>status(db,p.id)===s).length}}</ElTag></div>
          <p class="sample-text">当前目录仅使用本地样本，未接入钉钉。账号和授权由 QMS 管理。</p>
        </div>
        <Directory v-else-if="managing&&page.id==='users'" :db="db" :save="save"/>
        <Roles v-else-if="managing&&page.id==='roles'" ref="rolePanel" :db="db" :save="save"/>
        <ElTable v-else-if="managing&&page.id==='events'" :data="db.events" empty-text="暂无模拟授权变更">
          <ElTableColumn prop="version" label="版本" width="90"/><ElTableColumn prop="time" label="生效时间" width="205"/>
          <ElTableColumn prop="operator" label="操作人" width="145"/><ElTableColumn prop="summary" label="授权变更"/>
        </ElTable>
      </div>
    </div>
  </AppFrame>
  <div v-if="person" class="auth-shell permission-host">
      <ElDrawer v-model="show" size="min(900px, 94vw)" title="我的权限" destroy-on-close>
        <div class="auth-identity">
          <span class="auth-avatar">{{person.name[0]}}</span>
          <div><b>{{person.name}}　{{person.dept}} · {{person.job}}</b><small>本地账号　{{person.login}}　/　{{person.id}}</small></div>
          <ElTag>仅查看</ElTag><small>{{account?.until?'有效至 '+account.until:'长期有效'}}</small>
        </div>
        <ElTable :data="rights.rights" border empty-text="当前没有生效的业务权限">
          <ElTableColumn prop="target" label="业务 / 项目" min-width="136" class-name="auth-target"/>
          <ElTableColumn prop="view" label="可查看" min-width="136"/>
          <ElTableColumn prop="action" label="可操作" min-width="118">
            <template #default="{row}"><b :style="{color:row.action==='仅查看'?'#506780':'#087868'}">{{row.action}}</b></template>
          </ElTableColumn>
          <ElTableColumn prop="condition" label="操作条件" min-width="182"/>
          <ElTableColumn prop="source" label="权限来源" min-width="137">
            <template #default="{row}"><span class="auth-source">{{row.source.replace(' · ','\n')}}</span></template>
          </ElTableColumn>
        </ElTable>
        <template #footer><div class="auth-bottom">查阅权限不包含修改、签核、结案或放行资格。<ElButton @click="show=false">关闭</ElButton></div></template>
      </ElDrawer>
  </div>
</template>
