<script setup>
import {computed,ref,watch,shallowRef,onUnmounted,toRefs} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElInput,ElSelect,ElOption,ElTag} from 'element-plus'
import {Search,Folder,OfficeBuilding} from '@element-plus/icons-vue'
import '../src/auth/auth.css'
import '../src/auth/roles.css'
import {needsReview} from '../../backend/src/permission'
import DirectoryImport from './DirectoryImport.vue'
const props=defineProps(['actor','rows','call','busy','labels','filters'])
const emit=defineEmits(['reload','select','expired'])
const departments=shallowRef(new Map())
const {term,role,state,dept}=toRefs(props.filters)
const roles=shallowRef([]),error=ref('')
let revision=0,expiry
const ready=ref(false)
async function load(){
  const token=++revision
  clearTimeout(expiry)
  ready.value=false
  roles.value=[]
  error.value=''
  // The roster is temporarily absent during refresh. Wait for its actual result.
  if(!props.rows)return
  try{
    const response=await fetch('/api/v1/directory/persons',{cache:'no-store',signal:AbortSignal.timeout(15000),
      headers:{'x-qms-client':'web','x-qms-csrf':props.actor.csrf}})
    if(token!==revision)return
    if(response.status===403){emit('expired');return}
    if(!response.ok)throw Error('部门加载失败，请刷新')
    const data=await response.json()
    if(token!==revision)return
    if(data.person!==props.actor.person||data.epoch!==props.actor.epoch){emit('expired');return}
    const map=new Map()
    for(const row of data.people){
      if(!map.has(row.personId))map.set(row.personId,[])
      map.get(row.personId).push(row.path)
    }
    departments.value=map
    const result=await props.call('roleOptionsV4')
    if(token!==revision)return
    roles.value=result.roles
    ready.value=true
    if(!roles.value.some(r=>r.id===role.value))role.value=''
    const end=Math.min(...result.roles.flatMap(r=>r.members.filter(m=>m.until).map(m=>Date.parse(m.until))))
    if(Number.isFinite(end))expiry=setTimeout(load,Math.min(2147483647,Math.max(100,end-Date.now())))
  }
  catch(e){
    if(token===revision)error.value=e.status?e.message:'部门或角色加载失败，请刷新后核对'
  }
}
watch(()=>props.rows,load,{immediate:true})
window.addEventListener('focus',load)
onUnmounted(()=>{revision++;clearTimeout(expiry);window.removeEventListener('focus',load)})
function refresh(){emit('reload')}
const status=p=>!p.account?'未建号':p.enabled?'已启用':'已停用'
const people=computed(()=>{
  const map=new Map()
  for(const row of props.rows||[]){
    if(!map.has(row.person))map.set(row.person,{...row,id:row.external,dept:departments.value.get(row.person)||['部门待核对'],accounts:[]})
    if(row.account)map.get(row.person).accounts.push(row)
  }
  return [...map.values()]
})
const groups=computed(()=>['',...new Set(people.value.flatMap(p=>p.dept.flatMap(path=>path.split('/').map((_,i,a)=>a.slice(0,i+1).join('/')))))].sort((a,b)=>a.localeCompare(b,'zh')))
const contains=(p,g)=>!g||p.dept.some(x=>x===g||x.startsWith(g+'/'))
const assigned=(p,a)=>roles.value.filter(r=>r.members.some(m=>m.person===p.person&&p.accounts.some(row=>row.enabled&&row.account===m.account)&&(!a||a.account===m.account)&&(!m.until||Date.parse(m.until)>Date.now())))
const list=computed(()=>people.value.filter(p=>contains(p,dept.value)&&
  (p.accounts.length?p.accounts:[p]).some(a=>(!role.value||assigned(p,a).some(r=>r.id===role.value))&&
    (!state.value||status(a)===state.value)&&[p.name,p.external,p.org,a.masked,...p.dept].some(s=>s?.toLowerCase().includes(term.value.trim().toLowerCase())))))
const held=(p,r)=>r.members.some(m=>m.person===p.person&&needsReview(r.defaults,m.limit))
const roleName=id=>roles.value.find(r=>r.id===id)?.name
const unavailable=computed(()=>!props.rows?(props.busy?'正在加载人员':'人员名单加载失败，请刷新'):
  role.value&&!ready.value?(error.value||'正在核对角色'):'')
</script>

<template>
  <div class="auth-box toolbar">
    <ElInput aria-label="搜索人员" v-model="term" placeholder="姓名、账号或人员编号" clearable :prefix-icon="Search" style="width:230px"/>
    <ElSelect v-model="role" :disabled="!ready" placeholder="全部角色" clearable style="width:168px"><ElOption v-for="r in roles.map(v=>v.id)" :key="r" :label="roleName(r)" :value="r"/></ElSelect>
    <ElSelect v-model="state" placeholder="全部状态" clearable style="width:134px"><ElOption v-for="s in ['未建号','已启用','已停用']" :key="s" :value="s"/></ElSelect>
    <ElButton @click="term=role=state=dept=''">重置筛选</ElButton>
    <DirectoryImport :actor="actor" :roster-loading="busy&&!rows" @saved="refresh" @expired="emit('expired')"/>
    <span class="subtle"><ElButton :loading="busy" link @click="refresh">刷新</ElButton></span>
  </div>
  <div class="auth-box split">
    <div class="org"><h2>组织架构</h2>
      <ElButton v-for="g in groups" :key="g" :icon="g?Folder:OfficeBuilding" text :class="{selected:g===dept}" @click="dept=g">
        {{g||'赛肯户外'}}　{{rows?people.filter(p=>contains(p,g)).length:'待核对'}}
      </ElButton>
    </div>
    <div class="grow">
      <h2 aria-label="组织人员">{{dept||'全部人员'}}　<small v-if="unavailable">待核对</small><small v-else>{{list.length}} 人　{{list.reduce((n,p)=>n+p.accounts.length,0)}} 个账号</small></h2>
      <ElTable :data="list" max-height="calc(100vh - 288px)" :empty-text="unavailable||'没有符合条件的人员'">
        <ElTableColumn label="姓名" width="100"><template #default="{row}"><b>{{row.name}}</b><small>{{row.id}}</small></template></ElTableColumn>
        <ElTableColumn label="部门 / 岗位" min-width="118"><template #default="{row}">{{row.dept.join('、')||'部门待核对'}}<small>{{row.org}} · 岗位待核对</small></template></ElTableColumn>
        <ElTableColumn label="本地账号" min-width="110"><template #default="{row}"><div v-for="a in row.accounts" :key="a.account">{{a.masked}}</div><span v-if="!row.account">未建号</span></template></ElTableColumn>
        <ElTableColumn label="业务角色" min-width="244">
          <template #default="{row}">
            <small v-if="!ready">{{error?'待核对':'正在核对'}}</small>
            <div v-else-if="assigned(row).length" class="role-badges">
              <ElTag v-for="r in assigned(row).map(v=>v.id)" :key="r" :title="roleName(r)" class="role-badge" disable-transitions>{{roleName(r)}}{{held(row,roles.find(item=>item.id===r))?' · 待核对':''}}</ElTag>
            </div>
            <small v-else>未授权</small>
          </template>
        </ElTableColumn>
        <ElTableColumn label="状态" width="96"><template #default="{row}"><div v-for="a in row.accounts.length?row.accounts:[row]" :key="a.account"><ElTag :type="a.enabled?'success':'info'">{{status(a)}}</ElTag></div></template></ElTableColumn>
        <ElTableColumn label="操作" width="110"><template #default="{row}"><ElButton size="small" :disabled="busy" @click="emit('select',row)">{{row.account?'编辑授权':'开通账号'}}</ElButton></template></ElTableColumn>
      </ElTable>
    </div>
  </div>
  <p v-if="error" role="alert">{{error}}</p>
</template>
