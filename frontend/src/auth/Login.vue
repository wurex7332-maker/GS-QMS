<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElIcon,ElInput,ElForm,ElFormItem,ElTag,ElDrawer} from 'element-plus'
import {Lock,User,Document,DataAnalysis,Finished,Tickets} from '@element-plus/icons-vue'
import {persons,admin,status,roleNames} from './model.js'
const props=defineProps({error:String,db:Object})
const roster=ref(false),filter=ref('')
const groups=computed(()=>{
  const byRole=new Map()
  for(const p of persons){
    const label=p===admin?'系统管理':roleNames(props.db.users[p.id]?.roles||[],props.db)||'未分配'
    if(![p.name,p.login,p.job,label].some(s=>s.toLowerCase().includes(filter.value.trim().toLowerCase())))continue
    if(!byRole.has(label))byRole.set(label,[])
    byRole.get(label).push(p)
  }
  return byRole
})
const emit=defineEmits(['login'])
const name=ref(''),code=ref('')
const samples=persons.filter(p=>['P01','P03','SIM-ADMIN'].includes(p.id))
const features=[[Tickets,'我的工作台','查看待办与签核任务'],[Document,'IQC 来料检验','批次检验与异常处置'],[Finished,'QE 问题跟进','登记、验证与结案'],[DataAnalysis,'品质看板','供应商与项目分析']]
function select(p){name.value=p.login;code.value='demo';roster.value=false}
</script>
<template>
  <div class="auth-login">
    <div class="ocean">
      <div class="wordmark"><img src="/gs.svg" width="38" alt="">Globalsino <span>广东赛肯户外运动器械有限公司</span></div>
      <h1>GS 品质管理系统</h1><div class="subtitle">QUALITY MANAGEMENT SYSTEM</div>
      <div class="features">
        <div v-for="[icon,title,text] in features" :key="title">
          <ElIcon :size="25"><component :is="icon"/></ElIcon><b>{{ title }}</b>{{ text }}
        </div>
      </div>
    </div>
    <div class="login-form">
      <ElTag type="success">内网原型 · 模拟数据</ElTag>
      <h2>账号登录</h2><p>使用 QMS 本地账号进入「我的工作台」</p>
      <ElForm label-position="top" size="large" @submit.prevent="emit('login',name,code)">
        <ElFormItem label="登录账号"><ElInput v-model="name" :prefix-icon="User" autocomplete="off" placeholder="输入模拟账号"/></ElFormItem>
        <ElFormItem label="模拟口令"><ElInput v-model="code" type="password" :prefix-icon="Lock" autocomplete="off" show-password placeholder="仅限测试口令"/></ElFormItem>
        <div v-if="error" role="alert">{{ error }}</div>
        <ElButton type="primary" native-type="submit">登录</ElButton>
      </ElForm>
      <div class="examples"><b>填入测试账号</b><span>统一模拟口令　demo</span></div>
      <div class="choices"><ElButton v-for="p in samples" :key="p.id" @click="select(p)">{{p.id==='SIM-ADMIN'?p.name:p.job+' · '+p.name}}</ElButton></div>
      <ElButton class="roster-link" link type="primary" @click="roster=true">按角色选择全部测试人员（{{persons.length}}） ›</ElButton>
      <ElDrawer v-model="roster" size="min(670px, 94vw)" title="选择测试人员" class="roster" destroy-on-close>
        <ElInput aria-label="搜索测试人员" v-model="filter" clearable placeholder="搜索岗位、姓名或账号"/>
        <p>按当前授权角色分组。选人后点击登录，林悦可兼办来料签核。</p>
        <p v-if="!groups.size">未找到匹配人员</p>
        <div v-for="[label,people] in groups" :key="label" class="roster-group">
          <h3>{{label}}　<small>{{people.length}} 人</small></h3>
          <div class="roster-grid">
            <ElButton v-for="p in people" :key="p.id" :data-login="p.login" :disabled="p!==admin&&status(db,p.id)!=='已启用'" @click="select(p)">
              <span><b>{{p.name}}</b>　{{p.login}}<small v-if="p!==admin&&status(db,p.id)!=='已启用'">{{status(db,p.id)}}</small>
                <small v-else-if="p!==admin&&roleNames(db.users[p.id].roles,db)!==label">{{roleNames(db.users[p.id].roles,db)||'无角色'}}</small>
              </span>
            </ElButton>
          </div>
        </div>
      </ElDrawer>
    </div>
  </div>
</template>
<style scoped>
.roster-link{margin:22px 0 0;width:100%}
.roster-group{padding:8px 0;border-top:1px solid #dfe7ef;display:grid;grid-template-columns:108px 1fr;align-items:start}
.roster-group h3{margin:7px 0 0;font-size:14px}
.roster-group h3 small{display:inline}
.roster-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.roster-grid .el-button{margin:0;height:auto;min-height:36px;text-align:left;justify-content:flex-start;white-space:normal;line-height:1.55;padding:5px 9px}
.roster-grid small{display:block;color:#56748b}
.auth-login{display:grid;grid-template-columns:55.55% auto;min-height:100vh;background:white;align-items:center}
.ocean{align-self:stretch;display:flex;flex-direction:column;background:#061f36 url('./wave.png') center 65% / cover no-repeat;color:#fff;padding:5.5vh 3.5vw}
.wordmark{display:flex;align-items:center;gap:12px;font:700 25px Arial}
.wordmark span{border-left:1px solid #61829a;padding-left:17px;font:15px "Microsoft YaHei";letter-spacing:1px;color:#dfebf7}
h1{font-size:clamp(34px,3vw,49px);margin:6vh 0 5px;letter-spacing:2px}
.subtitle{font:14px Arial;letter-spacing:3.5px;color:#9ad5ef}
.features{margin-top:auto;display:flex;gap:12px;justify-content:space-between;font-size:14px;color:#c3d6e8;padding-top:230px}
.features div{flex:1}
.features div+div{border-left:1px solid #365573;padding-left:1.6vw}
.features b{display:block;color:white;margin:6px 0;font-size:17px}
.features .el-icon{color:#60d7e7}
.login-form{width:min(380px,85%);margin:32px auto}
h2{font-size:30px;margin-top:22px}
p{margin:8px 0 27px;font-size:15px}
form .el-button{margin-top:8px;width:100%;height:46px;font-size:17px;font-weight:600;background:#2377d3}
[role=alert]{color:#b9372f;margin:6px 0}
.examples,.choices{display:flex;align-items:center;justify-content:space-between;margin-top:15px}
.examples{border-top:1px solid #dee7ef;padding-top:20px;margin-top:28px}
.examples span{font-size:13px;color:#516982}
.choices .el-button{margin:0;padding:0 10px}
@media(max-width:1160px){.features{display:grid;grid-template-columns:1fr 1fr}.features div+div{padding-left:0;border:0}.choices{flex-wrap:wrap;gap:6px}}
</style>
