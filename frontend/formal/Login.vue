<script setup>
import { ElForm,ElFormItem,ElIcon,ElInput,ElButton,ElDrawer,ElMessageBox,ElSelect,ElOption,ElTag } from 'element-plus'
import 'element-plus/theme-chalk/el-table.css'
import 'element-plus/theme-chalk/el-select.css'
import 'element-plus/theme-chalk/el-option.css'
import 'element-plus/theme-chalk/el-popper.css'
import 'element-plus/theme-chalk/el-scrollbar.css'
import 'element-plus/theme-chalk/el-tag.css'
import {computed,ref,watch,onUnmounted} from 'vue'
import logo from '../public/gs.svg?inline'
import {User,Key,Clock,Lock,Tickets,Document,Finished,DataAnalysis} from '@element-plus/icons-vue'
import Workbench from './Workbench.vue'
import AccountRoles from './AccountRoles.vue'
import PreviewAccess from './PreviewAccess.vue'
import People from './People.vue'
import Permissions from './Permissions.vue'
import { useAccount } from './account'
const {directory,clear,call,mode,actor,selected,phone,password,repeat,filter,error,notice,busy,pending,ready,issued,labels,
  action,basis,confirmedBy,effective,cover,rows,officers,verifying,needsPhone,approval,login,
  change,logout,select,save,lookup,reload}=useAccount()
const features=[[Tickets,'我的工作台','查看待办与入口'],[Document,'组织人员','人员与账号管理'],[Finished,'角色授权','功能与数据范围'],[DataAnalysis,'我的权限','查看权限来源']]
const permissions=ref(),person=ref(),target=ref()
const emptyUi=()=>({filters:{term:'',role:'',state:'',dept:''},role:{},accounts:{}})
const ui=ref(emptyUi())
watch(actor,()=>{person.value=undefined;target.value=undefined;ui.value=emptyUi()})
watch(target,id=>{if(id&&person.value)ui.value.accounts[person.value.person]=id})
const active=computed(()=>person.value?.accounts.find(a=>a.account===target.value)||person.value)
const ambiguous=a=>person.value.accounts.some(b=>a.account!==b.account&&a.masked===b.masked)
const editor=ref(),saving=ref(false),waiting=ref(),roleError=ref('')
const slot=user=>'qms.assign.'+user.person+'.'+user.account
watch(actor,user=>{
  const pendingKey=user?.duty&&history.state?.[slot(user)]
  waiting.value=pendingKey?.startsWith(user.epoch+'.')?pendingKey:undefined
  roleError.value=pendingKey&&!waiting.value?'原授权请求属于旧恢复批次，请先核对授权记录，勿重复提交。原请求 '+pendingKey:''
  saving.value=false
})
watch(target,()=>{roleError.value=''})
const blocked=computed(()=>saving.value||!!waiting.value)
const editing=computed(()=>blocked.value||editor.value?.dirty||editor.value?.approval)
const editable=computed(()=>active.value?.account&&active.value.enabled&&!selected.value&&
  actor.value.person!==person.value.person&&!ambiguous(active.value))
function remember(user,key){
  history.replaceState({...history.state,[slot(user)]:key},'')
  waiting.value=key
}
async function authorize(payload,cancelRequest=false){
  const user=actor.value
  if(busy.value||saving.value||(payload?waiting.value:!waiting.value))return
  saving.value=true
  roleError.value=''
  const key=waiting.value||user.epoch+'.'+crypto.randomUUID()
  try{
    if(payload)remember(user,key)
    const result=payload?await call('assignRolesV3',{...payload,key}):await call('roleReceipt',{key,cancel:cancelRequest})
    if(actor.value!==user)return
    if(result.state==='unknown'){roleError.value='尚未确认保存，请继续核对或作废未提交请求';return}
    remember(user,null)
    if(result.state==='void'){roleError.value='未提交请求已作废';return}
    person.value=undefined
    await reload()
    if(actor.value===user)notice.value='授权已保存 · '+result.requestId
  }catch(e){
    if(actor.value!==user)return
    if(payload&&[400,403,409].includes(e.status))remember(user,null)
    roleError.value=e.status?e.message:'连接中断，请查询授权结果'
  }finally{if(actor.value===user)saving.value=false}
}
function edit(row){
  roleError.value=''
  person.value=row
  const previous=ui.value.accounts[row.person]
  target.value=row.accounts.find(a=>a.account===previous&&!ambiguous(a))?.account??row.accounts.find(a=>!ambiguous(a))?.account??row.account
  if(!row.account)select(row,'create')
}
const dirty=computed(()=>editor.value?.dirty||selected.value&&!!(phone.value||confirmedBy.value||cover.value||effective.value||basis.value!==(verifying.value?undefined:'quality')))
async function cancel(){
  if(busy.value||blocked.value||editor.value?.approval)return false
  if(dirty.value){
    try{await ElMessageBox.confirm('未保存的账号修改将丢失。','放弃修改？',{draggable:true,confirmButtonText:'放弃修改',cancelButtonText:'继续编辑'})}
    catch{return false}
  }
  selected.value=person.value=undefined
  roleError.value=''
  phone.value=error.value=''
  return true
}
function guard(e){if(dirty.value||saving.value||busy.value&&person.value){e.preventDefault();e.returnValue=true}}
window.addEventListener('beforeunload',guard)
onUnmounted(()=>window.removeEventListener('beforeunload',guard))
async function submit(){
  await save()
  if(!selected.value||pending.value)person.value=undefined
}
async function canLeave(){
  if(saving.value||person.value&&!await cancel())return false
  return permissions.value?await permissions.value.canLeave():true
}
async function switchTab(k,entering=false){
  if(entering&&(pending.value||waiting.value))k='accounts'
  if(!entering&&(pending.value||k===mode.value||!await canLeave()))return
  mode.value=k;notice.value='';error.value=''
  if(k==='accounts'&&!pending.value)reload()
}
const coverNames={absent:'主管理员缺席',unreachable:'紧急失联',risk:'疑似冒用',peer:'另一位管理员本人办理'}
</script>
<template>
  <div v-if="!ready" class="waiting">正在核对会话…</div>
  <div v-else-if="!actor || actor.restricted" class="auth-login">
    <div class="ocean">
      <div class="wordmark"><img :src="logo" width="38" alt="">Globalsino <span>广东赛肯户外运动器械有限公司</span></div>
      <h1>GS 品质管理系统</h1><div class="subtitle">QUALITY MANAGEMENT SYSTEM</div>
      <div class="features">
        <div v-for="[icon,title,text] in features" :key="title">
          <ElIcon :size="25"><component :is="icon"/></ElIcon><b>{{ title }}</b>{{ text }}
        </div>
      </div>
    </div>
    <div class="login-form">
      <ElTag type="success">内网登录</ElTag>
      <h2>{{actor?'设置新密码':'账号登录'}}</h2><p>{{actor?actor.name+'，请设置至少 15 位的新密码。设置后需重新登录。':'使用 QMS 本地账号进入「我的工作台」'}}</p>
      <ElForm label-position="top" size="large" @submit.prevent="actor ? change() : login()">
        <template v-if="!actor"><ElFormItem label="手机号"><ElInput v-model="phone" :prefix-icon="User" autocomplete="username" placeholder="请输入手机号"/></ElFormItem>
        <ElFormItem label="QMS 密码"><ElInput v-model="password" type="password" :prefix-icon="Lock" autocomplete="current-password" show-password placeholder="请输入密码"/></ElFormItem>
        </template>
        <template v-else>
          <ElFormItem label="新密码"><ElInput v-model="password" :prefix-icon="Lock" type="password" autocomplete="new-password" show-password/></ElFormItem>
          <ElFormItem label="再次输入"><ElInput v-model="repeat" :prefix-icon="Lock" type="password" autocomplete="new-password" show-password/></ElFormItem>
        </template>
        <p v-if="notice">{{notice}}</p>
        <div v-if="error" role="alert">{{ error }}</div>
        <ElButton type="primary" native-type="submit" :loading="busy">{{actor?'保存新密码':'登录'}}</ElButton>
      </ElForm>
      <ElButton v-if="actor" :disabled="busy" text @click="logout">退出登录</ElButton>
      <p v-else>忘记密码或更换手机号，请联系系统管理员核实办理。</p>
    </div>
  </div>
  <Workbench v-else :admin-mode="mode" @admin-tab="switchTab" :actor="actor" :call="call" :busy="busy" :can-leave="canLeave" :pending-account="pending||blocked" :locked="!!((selected&&!pending)||issued?.temporary)" :error="error" @logout="logout">
    <div class="auth-shell permission-host"><div class="auth-body" :class="{'role-page':mode!=='accounts'}">
      <p v-if="error" role="alert">{{error}}</p>
      <p v-if="notice" class="ok">{{notice}}</p>
      <div v-if="issued?.temporary" class="handoff">
        单独交付本人，关闭后不可回看。有效至 {{new Date(issued.expires).toLocaleString()}}
        <code>{{issued.temporary}}</code>
        <ElButton @click="issued=undefined">已交付</ElButton>
      </div>
      <div v-if="pending" class="bar">保存结果待核对<ElButton :loading="busy" @click="lookup()">查询保存结果</ElButton>
        <ElButton :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton></div>
      <div v-if="!person&&waiting" class="bar">授权结果待核对　{{roleError}}
        <ElButton :loading="saving" @click="authorize()">查询授权结果</ElButton>
        <ElButton :disabled="saving" @click="authorize(null,true)">作废未提交请求</ElButton>
      </div>
      <p v-else-if="!person&&roleError" role="alert">{{roleError}}</p>
      <div class="auth-tabs" v-if="actor.duty">
        <ElButton v-for="(label,k) in {accounts:'组织人员',roles:'角色管理',history:'授权记录'}" :key="k"
          :disabled="busy||pending||blocked||!!issued?.temporary" :icon="({accounts:User,roles:Key,history:Clock})[k]" text :class="{active:mode===k}" @click="switchTab(k)">{{label}}</ElButton>
      </div>
      <Permissions :restore-ui="ui.role" ref="permissions" v-if="actor.duty && mode!=='accounts'" :key="mode" :actor="actor" :call="call" :mode="mode"/>
      <People v-else :filters="ui.filters" :rows="directory?.rows" :actor="actor" :labels="labels" :call="call" :busy="busy||pending||blocked||!!issued?.temporary"
        @reload="reload" @expired="clear" @select="edit"/>
      <ElDrawer v-if="person" :show-close="!busy&&!blocked" :model-value="true" title="账号与角色" size="530px" :close-on-click-modal="false" :before-close="cancel" destroy-on-close>
        <div class="auth-form">
          <h2>{{person.name}}　{{person.external}}</h2>
          <p>{{person.dept.join('、')||'部门待核对'}}</p>
          <div class="auth-line">本地账号
            <ElSelect v-if="person.accounts.length>1" v-model="target" :disabled="!!selected||!!editing" aria-label="选择账号" style="width:220px">
              <ElOption v-for="a in person.accounts" :key="a.account" :value="a.account" :disabled="ambiguous(a)" :label="a.masked+' · '+(a.enabled?'已启用':'已停用')"/>
            </ElSelect>
            <b v-else>{{active.masked||'未建号'}}</b>
          </div>
          <div v-if="active.account" class="auth-line">账号状态　<ElTag :type="active.enabled?'success':'info'">{{active.enabled?'已启用':'已停用'}}</ElTag></div>
          <p v-if="active.account&&ambiguous(active)">同人脱敏账号重复，请先核对。</p>
          <p v-else-if="actor.person===person.person">本人账号请由另一位管理员办理。</p>
          <div class="auth-line" v-else-if="!selected">
            <ElButton v-for="op in [active.enabled?'disable':'enable','reset','changePhone']" :key="op" :disabled="!!editing" @click="select(active,op)">{{labels[op]}}</ElButton>
            <ElButton :disabled="!!editing" @click="select({...person,account:null,version:0,masked:null},'create')">建立账号</ElButton>
          </div>
          <AccountRoles v-if="editable" :key="active.account" ref="editor" :call="call" :actor="actor" :account="active" :person="person.person"
            :waiting="waiting" :busy="saving" :error="roleError" @submit="authorize" @lookup="v=>authorize(null,v)"/>
          <PreviewAccess v-else-if="active.account&&!selected&&!ambiguous(active)" :key="active.account" :account="active.account" :person="person.person" :call="call" :blocked="active.enabled?'':'账号已停用，当前没有生效权限'"/>
      <form v-if="selected && !pending" @submit.prevent="submit" class="edit">
        <h3>{{labels[action]}}</h3><p v-if="error" role="alert">{{error}}</p>
        <p>{{selected.org}} / {{selected.external}}　{{selected.masked}}</p>
        <label v-if="needsPhone">手机号<ElInput :disabled="busy" v-model="phone" placeholder="请输入手机号" autocomplete="off"/></label>
        <label>办理依据
          <ElSelect :disabled="busy" v-model="basis" placeholder="请选择办理依据" @change="confirmedBy='';cover=undefined">
            <template v-if="verifying">
              <ElOption value="inPerson" label="已当面核实本人"/><ElOption value="callback" label="已通过预先登记的可信渠道回拨核实"/>
            </template>
            <template v-else>
              <ElOption value="quality" label="品质经理已确认"/>
              <ElOption v-if="action==='disable'" value="departure" label="人事已确认离职"/>
              <ElOption v-if="action==='disable'" value="risk" label="疑似冒用，先停用再通知品质经理"/>
            </template>
          </ElSelect>
        </label>
        <template v-if="approval">
          <label>确认人<ElSelect :disabled="busy" v-model="confirmedBy" placeholder="请选择确认人">
            <ElOption v-for="o in officers" :key="o.person" :label="o.name" :value="o.person"/>
          </ElSelect></label>
          <label>确认的生效时间<input :disabled="busy" v-model="effective" type="datetime-local" required/></label>
          <small>请在生效时办理。离职通知逾期收到时立即停用。</small>
        </template>
        <label v-if="actor.duty==='backup'">代办原因<ElSelect :disabled="busy" v-model="cover" placeholder="请选择代办原因">
          <ElOption v-for="(label,k) in coverNames" :key="k" :value="k" :label="label"
            :disabled="k==='risk'&&basis!=='risk'||k==='peer'&&!(selected.admin&&verifying)"/>
        </ElSelect></label>
        <p>{{ action==='create'?'建号后需另行启用，临时密码只显示一次。':action==='enable'?'启用不会恢复权限或旧会话。':'保存后该账号所有设备上的旧会话立即失效。' }}</p>
        <ElButton :disabled="busy" @click="cancel()">取消</ElButton>
        <ElButton type="primary" native-type="submit" :loading="busy">确认{{labels[action]}}</ElButton>
      </form>
        </div>
        <template #footer v-if="!selected"><ElButton :disabled="blocked" @click="cancel">{{editor?.dirty?'取消':'关闭'}}</ElButton>
          <ElButton v-if="editable" type="primary" :disabled="!editor?.ready||blocked" :loading="saving" @click="editor.confirm()">保存授权</ElButton></template>
      </ElDrawer>
    </div></div>
  </Workbench>
</template>
<style scoped>
.auth-login,.auth-login *{box-sizing:border-box}
.auth-login{font-family:"Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif;display:grid;grid-template-columns:55.55% auto;min-height:100vh;background:white;align-items:center}
.ocean{align-self:stretch;display:flex;flex-direction:column;background:#061f36 url('../src/auth/wave.png?inline') center 65% / cover no-repeat;color:#fff;padding:5.5vh 3.5vw}
.wordmark{display:flex;align-items:center;gap:12px;font:700 25px Arial}
.wordmark span{border-left:1px solid #61829a;padding-left:17px;font:15px "Microsoft YaHei";letter-spacing:1px;color:#dfebf7}
.auth-login h1{font-size:clamp(34px,3vw,49px);margin:6vh 0 5px;letter-spacing:2px}
.subtitle{font:14px Arial;letter-spacing:3.5px;color:#9ad5ef}
.features{margin-top:auto;display:flex;gap:12px;justify-content:space-between;font-size:14px;color:#c3d6e8;padding-top:230px}
.features div{flex:1}
.features div+div{border-left:1px solid #365573;padding-left:1.6vw}
.features b{display:block;color:white;margin:6px 0;font-size:17px}
.features .el-icon{color:#60d7e7}
.login-form{width:min(380px,85%);margin:32px auto}
.auth-login h2{font-size:30px;margin-top:22px}
.auth-login p{margin:8px 0 27px;font-size:15px}
.auth-login form .el-button{margin-top:8px;width:100%;height:46px;font-size:17px;font-weight:600;background:#2377d3}
[role=alert]{color:#b9372f;margin:6px 0}

.edit label{display:grid;gap:6px;margin:16px 0}
p,small{color:var(--el-text-color-regular)}
[role=alert]{color:var(--el-color-danger)}
.ok{color:#287343}
.directory{max-width:none;margin:16px 20px;padding:0;background:none}
.edit{max-width:480px;margin:auto}
.bar,.handoff{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.bar strong,.bar h1{margin-right:auto}
.bar .el-input{max-width:270px}
.handoff{padding:16px;background:var(--el-color-warning-light-9)}
code{font-size:16px;overflow-wrap:anywhere}
input{font:inherit;padding:5px;border:1px solid var(--el-border-color);border-radius:4px}
.waiting{text-align:center;margin:20vh auto}
@media(max-width:1160px){.features{display:grid;grid-template-columns:1fr 1fr}.features div+div{padding-left:0;border:0}}
</style>
