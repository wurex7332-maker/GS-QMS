<script setup>
import {computed,onMounted,onUnmounted,ref,shallowRef} from 'vue'
import {ElButton,ElTag,ElDrawer,ElTable,ElTableColumn,ElEmpty} from 'element-plus'
import 'element-plus/theme-chalk/el-drawer.css'
import 'element-plus/theme-chalk/el-overlay.css'
import 'element-plus/theme-chalk/el-empty.css'
import 'element-plus/theme-chalk/el-icon.css'
import {HomeFilled,Tickets,FolderOpened,DataAnalysis,Document} from '@element-plus/icons-vue'
import Layout from '../src/AppFrameLayout.vue'
import logo from '../public/gs.svg?inline'
import {areas,operations,profiles} from '../../backend/src/permission'
const props=defineProps(['actor','call','busy','error','locked','canLeave'])
const emit=defineEmits(['logout'])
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
  for(const [id,label,title,icon,items] of groups){
    const pages=items.filter(k=>data.value?.menu.includes(k)).map(k=>({id:k,title:areas[k],icon:Document}))
    if(pages.length)result.push({id,label,title,icon,sections:[{pages}]})
  }
  return result
})
function scopeText(r){
  const scope=r.limit.join('、')||(r.profile==='manager'?'全公司品质记录':'本人职责范围')
  const measurements=['purchase','production'].includes(r.profile)&&r.ops.includes('measure')?' · 含获准实测数据':''
  return scope+measurements
}
function operationsText(r){
  return r.ops.filter(k=>!['view','measure'].includes(k)).map(k=>operations[k]).join('、')||'仅查看'
}
function condition(r){
  const role={manager:'按限定范围，办理另核资格',leader:'所辖班组及本人负责事项',supervisor:'所辖团队与项目',
    pe:'本人在用措施',iqc:'本人职责，跨岗关联只读',qe:'项目职责，跨岗关联只读'}
  return (role[r.profile]||'按本人职责及部门允许字段')+(r.until?' · 截至 '+new Date(r.until).toLocaleString():'')
}
let serial=0,timer
async function load(next=view.value,open=false){
  if(props.locked && next!=='admin')return
  if(view.value==='admin'&&next!=='admin'&&!await props.canLeave())return
  const n=++serial
  loading.value=true;problem.value='';clearTimeout(timer)
  rows.value=[];data.value=undefined;show.value=false
  try{
    const d=await props.call('workbench')
    if(n!==serial)return
    if(!(next==='admin'&&props.actor.duty)&&next!=='home'&&!d.menu.includes(next)) next='home'
    const list=next==='home'||next==='admin'?[]:(await props.call('records',{area:next})).rows
    if(n!==serial)return
    data.value=d;view.value=next;rows.value=list;show.value=open
    const expires=Math.min(...d.rights.filter(r=>r.until).map(r=>Date.parse(r.until)))
    if(next!=='admin'&&Number.isFinite(expires))timer=setTimeout(()=>load(),Math.min(2147483647,Math.max(1000,expires-Date.now())))
  }catch(e){
    if(n===serial){problem.value=e.message;if(view.value!=='admin')view.value='home'}
  }finally{if(n===serial)loading.value=false}
}
function focused(){if(view.value!=='admin'&&!loading.value)load(view.value,show.value)}
onMounted(()=>{load();window.addEventListener('focus',focused)})
onUnmounted(()=>{serial++;clearTimeout(timer);window.removeEventListener('focus',focused)})
</script>
<template>
  <Layout label="工作台导航" :logo="logo" :view="view" :menus="menu" @select="id=>load(id)">
    <header class="desk-bar">
      <strong>GS 品质管理系统</strong>
      <span>{{actor.name}}　{{actor.duty==='primary'?'主管理员':actor.duty?'备用管理员':''}}</span>
      <ElButton v-if="actor.duty" :disabled="locked||busy" @click="view==='admin'?load('home'):load('admin')">{{view==='admin'?'返回工作台':'账号管理'}}</ElButton>
      <ElButton v-if="view!=='admin'" :disabled="loading" @click="load(view,true)">我的权限</ElButton>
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
      <ElTable v-else-if="data" :data="rows" empty-text="当前范围内暂无可查看的记录" max-height="65vh">
        <ElTableColumn type="index" label="序号" width="68"/>
        <ElTableColumn v-for="k in columns" :key="k" :label="labels[k]" :prop="'fields.'+k" min-width="138"/>
      </ElTable>
    </section>
    <ElDrawer v-model="show" title="我的权限" size="min(900px,94vw)" destroy-on-close>
      <h2>{{actor.name}}　<ElTag>仅查看</ElTag></h2>
      <ElTable :data="data?.rights||[]" border empty-text="当前没有生效的业务权限">
        <ElTableColumn label="业务 / 项目" min-width="130"><template #default="{row}">{{areas[row.area]}}</template></ElTableColumn>
        <ElTableColumn label="可查看" min-width="150"><template #default="{row}">{{scopeText(row)}}</template></ElTableColumn>
        <ElTableColumn label="可操作" min-width="115"><template #default="{row}">{{operationsText(row)}}</template></ElTableColumn>
        <ElTableColumn label="操作条件" min-width="185"><template #default="{row}">{{condition(row)}}</template></ElTableColumn>
        <ElTableColumn label="权限来源" min-width="145"><template #default="{row}">{{row.source}} · {{profiles[row.profile]}}</template></ElTableColumn>
      </ElTable>
      <template #footer>查阅权限不包含修改、签核、结案或放行资格。<ElButton @click="show=false">关闭</ElButton></template>
    </ElDrawer>
  </Layout>
</template>
<style scoped>
.desk{max-width:none;margin:20px;padding:22px}
.desk-bar,.links{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.desk-bar :is(h1,strong){margin-right:auto}
.desk-bar .el-button,.links .el-button{margin-left:0}
.desk h2{font-size:16px;margin:24px 0 12px}
.error{color:var(--el-color-danger);margin:20px}
</style>
