<script setup>
import { ElInput,ElButton,ElTable,ElTableColumn,ElSelect,ElOption,ElTag } from 'element-plus'
import 'element-plus/theme-chalk/el-table.css'
import 'element-plus/theme-chalk/el-select.css'
import 'element-plus/theme-chalk/el-option.css'
import 'element-plus/theme-chalk/el-popper.css'
import 'element-plus/theme-chalk/el-scrollbar.css'
import 'element-plus/theme-chalk/el-tag.css'
import {ref} from 'vue'
import {User,Key,Clock} from '@element-plus/icons-vue'
import Workbench from './Workbench.vue'
import Permissions from './Permissions.vue'
import { useAccount } from './account'
const {call,mode,actor,selected,phone,password,repeat,filter,error,notice,busy,pending,ready,issued,labels,
  action,basis,confirmedBy,effective,cover,rows,officers,verifying,needsPhone,approval,login,
  change,logout,select,save,lookup,reload}=useAccount()
const permissions=ref()
async function canLeave(){return permissions.value?await permissions.value.canLeave():true}
async function switchTab(k){
  if(k===mode.value || !await canLeave())return
  mode.value=k;notice.value='';error.value=''
  if(k==='accounts')reload()
}
const coverNames={absent:'主管理员缺席',unreachable:'紧急失联',risk:'疑似冒用',peer:'另一位管理员本人办理'}
</script>
<template>
  <div v-if="!ready" class="waiting">正在核对会话…</div>
  <div v-else-if="!actor || actor.restricted" class="login">
    <div class="ocean">
      <strong>Globalsino　｜　广东赛肯户外运动器械有限公司</strong>
      <h1>GS 品质管理系统</h1>
      <div>QUALITY MANAGEMENT SYSTEM</div>
    </div>
    <form class="credentials" @submit.prevent="actor ? change() : login()">
      <ElTag type="success">内网登录</ElTag>
      <h2>{{ actor ? '设置新密码' : '账号登录' }}</h2>
      <template v-if="!actor">
        <label>手机号<ElInput v-model="phone" size="large" placeholder="请输入手机号" autocomplete="username"/></label>
        <label>QMS 密码<ElInput v-model="password" size="large" placeholder="请输入密码" type="password" show-password autocomplete="current-password"/></label>
      </template>
      <template v-else>
        <p>{{ actor.name }}，请设置至少 15 位的新密码。设置后需重新登录。</p>
        <label>新密码<ElInput v-model="password" type="password" autocomplete="new-password" show-password/></label>
        <label>再次输入<ElInput v-model="repeat" type="password" autocomplete="new-password"/></label>
      </template>
      <p v-if="error" role="alert">{{ error }}</p><p v-if="notice">{{ notice }}</p>
      <ElButton type="primary" native-type="submit" size="large" :loading="busy">{{ actor ? '保存新密码' : '登录' }}</ElButton>
      <ElButton v-if="actor" :disabled="busy" text @click="logout">退出登录</ElButton>
      <p v-else>忘记密码或更换手机号，请联系系统管理员核实办理。</p>
    </form>
  </div>
  <Workbench v-else :actor="actor" :call="call" :busy="busy" :can-leave="canLeave" :admin-mode="mode" @admin-tab="switchTab" :locked="!!(selected||issued?.temporary||pending)" :error="error" @logout="logout">
    <section :class="mode==='accounts'?'directory':'auth-shell auth-body role-page'">
      <p v-if="error" role="alert">{{error}}</p>
      <p v-if="notice" class="ok">{{notice}}</p>
      <div v-if="issued?.temporary" class="handoff">
        单独交付本人，关闭后不可回看。有效至 {{new Date(issued.expires).toLocaleString()}}
        <code>{{issued.temporary}}</code>
        <ElButton @click="issued=undefined">已交付</ElButton>
      </div>
      <div v-if="pending" class="bar">保存结果待核对<ElButton :loading="busy" @click="lookup()">查询保存结果</ElButton>
        <ElButton :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton></div>
      <div class="auth-tabs" v-if="actor.duty&&!selected&&!pending&&!issued?.temporary">
        <ElButton v-for="(label,k) in {accounts:'组织人员',roles:'角色管理',history:'授权记录'}" :key="k"
          :disabled="busy" text :icon="({accounts:User,roles:Key,history:Clock})[k]" :class="{active:mode===k}" @click="switchTab(k)">{{label}}</ElButton>
      </div>
      <Permissions ref="permissions" v-if="actor.duty && mode!=='accounts'" :key="mode" :actor="actor" :call="call" :mode="mode"/>
      <form v-else-if="selected && !pending" @submit.prevent="save" class="edit">
        <h1>{{labels[action]}} · {{selected.name}}</h1>
        <p>{{selected.org}} / {{selected.external}}　{{selected.masked}}</p>
        <label v-if="needsPhone">手机号<ElInput v-model="phone" placeholder="请输入手机号" autocomplete="off"/></label>
        <label>办理依据
          <ElSelect v-model="basis" placeholder="请选择办理依据" @change="confirmedBy='';cover=undefined">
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
          <label>确认人<ElSelect v-model="confirmedBy" placeholder="请选择确认人">
            <ElOption v-for="o in officers" :key="o.person" :label="o.name" :value="o.person"/>
          </ElSelect></label>
          <label>确认的生效时间<input v-model="effective" type="datetime-local" required/></label>
          <small>请在生效时办理。离职通知逾期收到时立即停用。</small>
        </template>
        <label v-if="actor.duty==='backup'">代办原因<ElSelect v-model="cover" placeholder="请选择代办原因">
          <ElOption v-for="(label,k) in coverNames" :key="k" :value="k" :label="label"
            :disabled="k==='risk'&&basis!=='risk'||k==='peer'&&!(selected.admin&&verifying)"/>
        </ElSelect></label>
        <p>{{ action==='create'?'建号后需另行启用，临时密码只显示一次。':action==='enable'?'启用不会恢复权限或旧会话。':'保存后该账号所有设备上的旧会话立即失效。' }}</p>
        <ElButton :disabled="busy" @click="selected=undefined;phone='';error=''">取消</ElButton>
        <ElButton type="primary" native-type="submit" :loading="busy">确认{{labels[action]}}</ElButton>
      </form>
      <template v-else>
        <div class="bar"><h1>组织人员</h1><ElInput v-model="filter" clearable placeholder="姓名、组织或人员编号"/><ElButton :loading="busy" @click="reload">刷新</ElButton></div>
        <ElTable :data="rows" max-height="65vh">
          <ElTableColumn prop="org" label="来源组织"/><ElTableColumn prop="external" label="人员编号"/>
          <ElTableColumn prop="name" label="姓名"/><ElTableColumn prop="masked" label="登录账号" min-width="125"/>
          <ElTableColumn label="状态" width="100"><template #default="{row}">{{row.enabled?'已启用':row.account?'已停用':'未建号'}}</template></ElTableColumn>
          <ElTableColumn label="账号管理" min-width="245">
            <template #default="{row}">
              <span v-if="row.person===actor.person">本人请由另一位管理员办理</span>
              <template v-else>
                <ElButton v-for="op in (row.account?[row.enabled?'disable':'enable','reset','changePhone']:['create'])"
                  :key="op" size="small" :disabled="busy||pending||!!issued?.temporary" @click="select(row,op)">{{labels[op]}}</ElButton>
              </template>
            </template>
          </ElTableColumn>
        </ElTable>
      </template>
    </section>
  </Workbench>
</template>
<style scoped>
.login{display:grid;grid-template-columns:55.55% 1fr;min-height:100vh;background:white;align-items:center}
.ocean{align-self:stretch;background:#061f36 url('../src/auth/wave.png?inline') center 65% / cover;color:white;padding:6vh 4vw;letter-spacing:1px}
.ocean h1{font-size:clamp(32px,3vw,49px);margin:6vh 0 6px}
.ocean div{letter-spacing:3px;color:#9ad5ef}
.credentials{width:min(380px,85%);margin:32px auto}
.credentials h2{font-size:30px;margin:16px 0}
.credentials .el-button{width:100%;margin:10px 0 0}
label{display:grid;gap:6px;margin:16px 0}
p,small{color:var(--el-text-color-regular)}
[role=alert]{color:var(--el-color-danger)}
.ok{color:#287343}
.directory{max-width:1200px;margin:24px auto}
.edit{max-width:480px;margin:auto}
.bar,.handoff{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.bar strong,.bar h1{margin-right:auto}
.bar .el-input{max-width:270px}
.handoff{padding:16px;background:var(--el-color-warning-light-9)}
code{font-size:16px;overflow-wrap:anywhere}
input{font:inherit;padding:5px;border:1px solid var(--el-border-color);border-radius:4px}
.waiting{text-align:center;margin:20vh auto}
@media(max-width:850px){.login{display:block}.ocean{padding:24px}.ocean h1{margin:16px 0}}
</style>
