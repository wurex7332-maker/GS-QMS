<script setup>
import {condition as roleCondition} from './roleScope.js'
import {computed,onMounted,onUnmounted,ref,shallowRef} from 'vue'
import {ElButton,ElTag,ElDrawer,ElTable,ElTableColumn,ElEmpty} from 'element-plus'
import 'element-plus/theme-chalk/el-drawer.css'
import 'element-plus/theme-chalk/el-overlay.css'
import 'element-plus/theme-chalk/el-empty.css'
import 'element-plus/theme-chalk/el-icon.css'
import {HomeFilled,Tickets,FolderOpened,DataAnalysis,Document} from '@element-plus/icons-vue'
import {Setting,User,Key,Clock,SwitchButton} from '@element-plus/icons-vue'
import Layout from '../src/AppFrameLayout.vue'
import logo from '../public/gs.svg?inline'
import {areas,operations,profiles} from '../../backend/src/permission'
const props=defineProps(['actor','call','busy','error','locked','canLeave','adminMode','pendingAccount'])
const emit=defineEmits(['logout','adminTab'])
const adminPages=[{id:'accounts',title:'组织人员',icon:User},{id:'roles',title:'角色管理',icon:Key},{id:'history',title:'授权记录',icon:Clock}]
async function navigate(id){
  if(!props.actor.duty||!adminPages.some(p=>p.id===id))return load(id)
  // An enabled admin entry can supersede the initial home request.
  // load() discards late responses using its request serial.
  if(props.busy||props.locked||(view.value==='admin'&&loading.value))return
  if(props.pendingAccount)id='accounts'
  if(view.value==='admin')return emit('adminTab',id)
  // Select the destination while the previous tab is still unmounted.
  emit('adminTab',id,true)
  await load('admin')
}
async function exit(){if(await props.canLeave())emit('logout')}
const data=shallowRef(),rows=shallowRef([]),view=ref('home'),show=ref(false),loading=ref(false),problem=ref('')
const labels={progress:'检验进度',result:'结论',decision:'处置结果',defect:'不良描述',picture:'图片',measure:'实测数据',opinion:'签核意见',performance:'绩效'}
const columns=computed(()=>Object.keys(labels).filter(k=>rows.value.some(r=>k in r.fields)))
const groups=[
  ['iqc','来料','来料品质',Tickets,['ledger','reports','purchase']],
  ['qe','项目','项目问题',FolderOpened,['projects','issues','verify','improvement']],
  ['board','看板','品质看板',DataAnalysis,['iqcBoard','qeBoard']]
]
const menu=computed(()=>{
  const result=[{id:'home',direct:'home',label:'工作台',icon:HomeFilled,sections:[{pages:[{id:'home'}]}]}]
  if(props.actor.duty)result.push({id:'manage',label:'管理',title:'用户与权限',icon:Setting,sections:[{pages:adminPages}]})
  for(const [id,label,title,icon,items] of groups){
    const pages=items.filter(k=>data.value?.menu.includes(k)).map(k=>({id:k,title:areas[k],icon:Document}))
    if(pages.length)result.push({id,label,title,icon,sections:[{pages}]})
  }
  return result
})
const effective=shallowRef([]), masked=ref("")
function operationsText(r){
  return r.ops.filter(k=>k!=='view').map(k=>operations[k]).join('、')||(r.count?'仅查看':'暂无')
}
function condition(r){
  return [roleCondition(r.profile),...r.reasons,r.until?'截至 '+new Date(r.until).toLocaleString():'长期有效'].join(' · ')
}
const snapshot=shallowRef(),detail=shallowRef(),showDetail=ref(false)
let serial=0,timer
function invalidate(message){
  serial++;clearTimeout(timer)
  problem.value=message;view.value='home';loading.value=false
  data.value=snapshot.value=detail.value=undefined;rows.value=[];show.value=showDetail.value=false
}
async function drill(id){
  const n=++serial
  loading.value=true
  try{
    const result=await props.call('snapshotRead',{snapshotId:snapshot.value.snapshotId,mode:'detail',id})
    if(n!==serial)return
    detail.value=result.rows[0]
    showDetail.value=true
  }catch(e){if(n===serial)invalidate(e.message)}
  finally{if(n===serial)loading.value=false}
}
async function load(next=view.value,open=false,keepPage=0){
  if((props.locked||props.pendingAccount&&view.value==='admin') && next!=='admin')return
  if(view.value==='admin'&&next!=='admin'&&!await props.canLeave())return
  const n=++serial
  loading.value=true;problem.value='';clearTimeout(timer)
  const previous=snapshot.value
  rows.value=[];data.value=detail.value=snapshot.value=undefined;show.value=showDetail.value=false
  try{
    const d=await props.call('workbench')
    const rights=open?await props.call('myAccess'):null
    if(n!==serial)return
    effective.value=rights?.items||[]
    masked.value=rights?.masked||''
    if(!(next==='admin'&&props.actor.duty)&&next!=='home'&&!d.menu.includes(next)) next='home'
    const result=next==='home'||next==='admin'?null:
      previous && next===previous.filter.area && (open||keepPage)
        ?await props.call('snapshotRead',{snapshotId:previous.snapshotId,mode:'page',page:keepPage||previous.page})
        :await props.call('snapshotOpen',{area:next,order:'progress',size:20})
    if(n!==serial)return
    data.value=d;view.value=next;snapshot.value=result;rows.value=result?.rows??[];show.value=open
    const expires=Math.min(result?Date.parse(result.expires):Infinity,...d.rights.filter(r=>r.until).map(r=>Date.parse(r.until)))
    if(next!=='admin'&&Number.isFinite(expires))timer=setTimeout(()=>result?invalidate('查询已到期，请整体刷新'):load(),Math.min(2147483647,Math.max(1000,expires-Date.now())))
  }catch(e){
    if(n===serial){problem.value=e.message;if(view.value!=='admin')view.value='home'}
  }finally{if(n===serial)loading.value=false}
}
function focused(){if(view.value!=='admin'&&!loading.value)load(view.value,show.value,snapshot.value?.page)}
onMounted(()=>{load();window.addEventListener('focus',focused)})
onUnmounted(()=>{serial++;clearTimeout(timer);window.removeEventListener('focus',focused)})
</script>
<template>
  <Layout label="工作台导航" :logo="logo" :view="view==='admin'?adminMode:view" :menus="menu" @select="navigate">
    <div v-if="view==='admin' && actor.duty" class="auth-shell permission-host">
      <div class="auth-head">
        <h1>用户与权限</h1>
        <span class="auth-avatar">{{actor.name[0]}}</span><b>{{actor.name}}</b>
        <span>{{actor.duty==='primary'?'主管理员':'备用管理员'}}</span>
        <ElButton :disabled="locked||busy||pendingAccount" @click="load('home')">返回工作台</ElButton>
        <ElButton :disabled="busy" text :icon="SwitchButton" @click="exit">退出登录</ElButton>
      </div>
    </div>
    <header v-else class="desk-bar">
      <strong>GS 品质管理系统</strong>
      <span>{{actor.name}}　{{actor.duty==='primary'?'主管理员':actor.duty?'备用管理员':''}}</span>
      <ElButton v-if="actor.duty" :disabled="locked||busy" @click="navigate('accounts')">账号管理</ElButton>
      <ElButton :disabled="loading" @click="load(view,true)">我的权限</ElButton>
      <ElButton :disabled="busy" @click="exit">退出登录</ElButton>
    </header>
    <p v-if="problem" class="error" role="alert">{{problem}}</p>
    <div v-if="view==='admin' && actor.duty" :inert="loading"><slot/></div>
    <section v-else class="desk">
      <p v-if="error" role="alert">{{error}}</p>
      <div class="desk-bar">
        <h1>{{view==='home'?'我的工作台':areas[view]}}</h1>
        <ElButton v-if="view!=='home'" @click="load('home')">返回工作台</ElButton>
        <ElButton :loading="loading" @click="load()">刷新工作台</ElButton>
      </div>
      <template v-if="data && view==='home'">
        <h2>业务入口</h2>
        <div class="links">
          <ElButton v-for="a in data.menu" :key="a" @click="load(a)">{{areas[a]}}</ElButton>
          <span v-if="!data.menu.length">当前没有生效的业务权限</span>
        </div>
        <h2>我的待办 · {{data.tasks.length}}</h2>
        <ElTable v-if="data.tasks.length" :data="data.tasks" max-height="45vh">
          <ElTableColumn label="业务" width="180"><template #default="{row}">{{areas[row.area]}}</template></ElTableColumn>
          <ElTableColumn prop="progress" label="进度"/>
          <ElTableColumn label="待办事项"><template #default="{row}">{{operations[row.op]}}</template></ElTableColumn>
          <ElTableColumn label="入口" width="130"><template #default="{row}"><ElButton size="small" @click="load(row.area)">查看清单</ElButton></template></ElTableColumn>
        </ElTable>
        <ElEmpty v-else description="暂无已指派事项" :image-size="76"/>
        <p v-if="!actor.duty&&!data.menu.length">当前账号没有账号管理权限。</p>
      </template>
      <template v-else-if="data&&snapshot">
      <div class="summary">
        <span>数据截至 {{new Date(snapshot.cutoff).toLocaleString()}} · 共 {{snapshot.total}} 条</span>
        <span v-for="g in snapshot.groups" :key="g.value">{{g.value??'无结论'}} {{g.count}}</span>
      </div>
      <ElTable :data="rows" empty-text="当前范围内暂无可查看的记录" max-height="65vh">
        <ElTableColumn type="index" :index="(snapshot.page-1)*snapshot.filter.size+1" label="序号" width="68"/>
        <ElTableColumn v-for="k in columns" :key="k" :label="labels[k]" :prop="'fields.'+k" min-width="138"/>
        <ElTableColumn width="90" label="详情"><template #default="{row}"><ElButton size="small" :disabled="loading" @click="drill(row.id)">下钻</ElButton></template></ElTableColumn>
      </ElTable>
      <div class="summary" v-if="snapshot.total>snapshot.filter.size">
        <ElButton :disabled="snapshot.page===1||loading" @click="load(view,false,snapshot.page-1)">上一页</ElButton>
        第 {{snapshot.page}} 页
        <ElButton :disabled="snapshot.page*snapshot.filter.size>=snapshot.total||loading" @click="load(view,false,snapshot.page+1)">下一页</ElButton>
      </div>
      </template>
    </section>
    <ElDrawer v-model="showDetail" title="快照明细" destroy-on-close>
      <template v-if="detail&&snapshot">
        <p>第 {{detail.version}} 版 · {{new Date(snapshot.cutoff).toLocaleString()}}</p>
        <p v-for="(v,k) in detail.fields" :key="k"><b>{{labels[k]}}</b>　{{v}}</p>
      </template>
    </ElDrawer>
    <ElDrawer v-model="show" title="我的权限" size="min(900px,94vw)" destroy-on-close>
      <h2>{{actor.name}}　{{masked}}　<ElTag>仅查看</ElTag></h2>
      <ElTable :data="effective" border empty-text="当前没有生效的业务权限">
        <ElTableColumn label="业务 / 项目" min-width="130"><template #default="{row}">{{areas[row.area]}}</template></ElTableColumn>
        <ElTableColumn label="可查看" min-width="150"><template #default="{row}">{{row.range}} · 可查 {{row.count}} 条</template></ElTableColumn>
        <ElTableColumn label="可操作" min-width="115"><template #default="{row}">{{operationsText(row)}}</template></ElTableColumn>
        <ElTableColumn label="操作条件" min-width="185"><template #default="{row}">{{condition(row)}}</template></ElTableColumn>
        <ElTableColumn label="权限来源" min-width="145"><template #default="{row}">{{row.name}} · {{profiles[row.profile]}}</template></ElTableColumn>
      </ElTable>
      <template #footer>查阅权限不包含修改、签核、结案或放行资格。<ElButton @click="show=false">关闭</ElButton></template>
    </ElDrawer>
  </Layout>
</template>
<style scoped>
.desk{max-width:none;margin:20px;padding:22px}
.summary{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:16px 0;overflow-wrap:anywhere}
.desk-bar,.links{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.desk-bar :is(h1,strong){margin-right:auto}
.desk-bar .el-button,.links .el-button{margin-left:0}
.desk h2{font-size:16px;margin:24px 0 12px}
.error{color:var(--el-color-danger);margin:20px}
</style>
