<script setup>
import {computed,ref,onMounted,shallowRef} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElInput,ElSelect,ElOption,ElTag} from 'element-plus'
import {Search,Folder,OfficeBuilding} from '@element-plus/icons-vue'
import DirectoryImport from '../src/auth/DirectoryImport.vue'
const props=defineProps(['actor','rows','call','busy','labels'])
const emit=defineEmits(['reload','select','expired'])
const departments=shallowRef(new Map())
const term=ref(''),role=ref(''),state=ref(''),dept=ref(''),roles=shallowRef([]),error=ref('')
async function load(){
  roles.value=[]
  error.value=''
  try{
    const response=await fetch('/api/v1/directory/persons',{cache:'no-store',signal:AbortSignal.timeout(15000),
      headers:{'x-qms-client':'web','x-qms-csrf':props.actor.csrf}})
    if(response.status===403){emit('expired');return}
    if(!response.ok)throw Error('部门加载失败，请刷新')
    const data=await response.json()
    if(data.person!==props.actor.person||data.epoch!==props.actor.epoch){emit('expired');return}
    const map=new Map()
    for(const row of data.people){
      if(!map.has(row.personId))map.set(row.personId,[])
      map.get(row.personId).push(row.path)
    }
    departments.value=map
    roles.value=(await props.call('roles')).roles
  }
  catch(e){error.value=e.message}
}
onMounted(load)
function refresh(){emit('reload');load()}
const status=p=>!p.account?'未建号':p.enabled?'已启用':'已停用'
const paths=p=>departments.value.get(p.person)||['部门待核对']
const groups=computed(()=>{
  const map=new Map()
  for(const row of props.rows){
    for(const path of paths(row)){
      const parts=path.split('/')
      for(let i=0;i<parts.length;i++){
        const id=parts.slice(0,i+1).join('/')
        if(!map.has(id))map.set(id,new Set())
        map.get(id).add(row.person)
      }
    }
  }
  return [...map.keys()].sort((a,b)=>a.localeCompare(b,'zh')).map(id=>({id,label:id.split('/').at(-1),depth:id.split('/').length,n:map.get(id).size}))
})
const count=rows=>new Set(rows.map(p=>p.person)).size
const assigned=p=>roles.value.filter(r=>r.members.some(m=>m.person===p.person&&m.account===p.account&&(!m.until||Date.parse(m.until)>Date.now())))
const list=computed(()=>props.rows.filter(p=>
  (!dept.value||paths(p).some(path=>path===dept.value||path.startsWith(dept.value+'/')))&&
  (!role.value||assigned(p).some(r=>r.id===role.value))&&(!state.value||status(p)===state.value)&&
  [p.org,p.name,p.external,p.masked,...paths(p)].some(t=>t?.toLowerCase().includes(term.value.trim().toLowerCase()))))
function reset(){term.value=role.value=state.value=dept.value=''}
</script>
<template>
  <div class="people-view">
    <div class="filter-row">
      <ElInput v-model="term" placeholder="姓名、编号、部门或脱敏账号" clearable :prefix-icon="Search" style="width:245px"/>
      <ElSelect v-model="role" placeholder="全部角色" clearable style="width:168px"><ElOption v-for="r in roles" :key="r.id" :label="r.name" :value="r.id"/></ElSelect>
      <ElSelect v-model="state" placeholder="全部状态" clearable style="width:134px"><ElOption v-for="s in ['已启用','已停用','未建号']" :key="s" :value="s"/></ElSelect>
      <ElButton @click="reset">重置筛选</ElButton>
      <DirectoryImport :actor="actor" @saved="refresh" @expired="emit('expired')"/>
      <ElButton :loading="busy" @click="refresh">刷新</ElButton>
    </div>
    <p role="alert" v-if="error">{{error}}</p>
    <div class="split">
      <aside><h2>组织架构</h2>
        <ElButton text :icon="OfficeBuilding" :class="{chosen:!dept}" @click="dept=''">全部人员　{{count(rows)}}</ElButton>
        <ElButton v-for="g in groups" :key="g.id" :title="g.id" text :icon="Folder" :class="{chosen:dept===g.id}"
          :style="{paddingLeft:Math.min(48,g.depth*14)+'px'}" @click="dept=g.id">{{g.label}}　{{g.n}}</ElButton>
      </aside>
      <main>
        <h1 aria-label="组织人员">组织人员 <small>{{dept||'全部人员'}}　{{count(list)}} 人　{{list.filter(p=>p.account).length}} 个账号</small></h1>
        <ElTable :data="list" max-height="calc(100dvh - 290px)" empty-text="无匹配人员">
          <ElTableColumn label="姓名" width="115"><template #default="{row}"><b>{{row.name}}</b><small>{{row.external}}</small></template></ElTableColumn>
          <ElTableColumn label="部门路径" min-width="150"><template #default="{row}">{{paths(row).join('、')}}<small>{{row.org}}</small></template></ElTableColumn>
          <ElTableColumn label="登录账号" min-width="128"><template #default="{row}">{{row.masked||'未建号'}}</template></ElTableColumn>
          <ElTableColumn label="业务角色" min-width="167"><template #default="{row}"><span v-if="error">待核对</span><span v-else-if="!assigned(row).length">未授权</span><ElTag v-for="r in assigned(row)" :key="r.id">{{r.name}}</ElTag></template></ElTableColumn>
          <ElTableColumn label="状态" width="98"><template #default="{row}"><ElTag :type="row.enabled?'success':'info'">{{status(row)}}</ElTag></template></ElTableColumn>
          <ElTableColumn label="操作" width="232" fixed="right"><template #default="{row}">
            <span v-if="row.person===actor.person">本人请由另一位管理员办理</span>
            <ElButton v-else v-for="op in (row.account?[row.enabled?'disable':'enable','reset','changePhone']:['create'])" :key="op" size="small" :disabled="busy" @click="emit('select',row,op)">{{labels[op]}}</ElButton>
          </template></ElTableColumn>
        </ElTable>
      </main>
    </div>
  </div>
</template>
<style scoped>
.filter-row,.split{display:flex;gap:12px;background:white;border:1px solid #dce6ef;border-radius:8px}
.filter-row{flex-wrap:wrap;align-items:center;padding:14px 18px;margin-bottom:14px}
.el-button+.el-button{margin:0}
aside{flex:0 0 clamp(160px,18%,232px);border-right:1px solid #dce6ef;overflow:auto;max-height:calc(100dvh - 228px)}
aside .el-button{width:94%;margin:4px 3%;justify-content:flex-start;white-space:normal;height:auto;min-height:38px;overflow-wrap:anywhere}
aside .chosen{background:#def5f0;color:#087566;font-weight:bold}
h1,h2{font-size:17px;margin:0;padding:14px 16px;border-bottom:1px solid #dce6ef}
main{min-width:0;flex:1}
small{color:#536d84;font-size:13px;font-weight:400}td small{display:block}
.el-tag{margin:2px;min-width:80px;height:auto;white-space:normal;overflow-wrap:anywhere;line-height:22px}
[role=alert]{color:#a53120}
</style>
