<script setup>
import {computed,ref,watch,nextTick} from 'vue'
import {ElButton,ElCheckbox,ElDrawer,ElIcon,ElInput,ElMessageBox,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {ArrowDown,ArrowRight,Check,Document,FolderOpened,Grid,Plus,Search,User,EditPen,Setting,Tools} from '@element-plus/icons-vue'
import {directory,nameOf,idsOf,status} from './model.js'
import RoleScope from './RoleScope.vue'
import {recommended} from './catalog.js'
import {limits,modules,canAddMember,permissionRows,togglePermission} from './rolePresentation.js'
import AccountEditor from './AccountEditor.vue'
import './roles.css'

const props=defineProps({db:Object,save:Function})
const role=ref('qe'),base=ref(),choice=ref([]),collapsed=ref([]),saved=ref([])
const search=ref(''),candidate=ref(''),adding=ref(false),editor=ref()
const tree=ref(),tab=ref('features'),scope=ref(recommended()),savedScope=ref('')
const roleIds=computed(()=>idsOf(props.db))
const title=id=>nameOf(props.db,id)
async function roleName(kind){
  if(!await canLeave())return
  const base=props.db.version
  const creating=kind==='create'
  try{
    const {value}=await ElMessageBox.prompt('业务角色名称',creating?'新增角色':'编辑角色名称',{
      draggable:true,inputValue:creating?'':title(role.value),inputValidator:v=>!!v?.trim()&&v.trim().length<=16,
      inputErrorMessage:'请填写 1 至 16 字',confirmButtonText:'保存',cancelButtonText:'取消'})
    if(props.save({kind,id:role.value,value,base})){
      await nextTick()
      choose(creating?'custom-'+(base+1):role.value)
      tab.value='features'
      document.querySelector('.role-list .selected')?.scrollIntoView({block:'nearest'})
    }
  }catch(e){if(e instanceof Error)throw e}
}
const icons={personal:Tools,settings:Setting,projects:FolderOpened,incoming:Document,boards:Grid}
const rows=computed(()=>permissionRows(role.value,choice.value,collapsed.value))
const members=id=>directory.filter(p=>props.db.users[p.id]?.roles.includes(id))
const match=(p,text)=>[p.name,p.login,p.dept,p.id].some(t=>t.toLowerCase().includes(text.trim().toLowerCase()))
const people=computed(()=>members(role.value).filter(p=>match(p,search.value)))
const candidates=computed(()=>directory.filter(p=>canAddMember(p,role.value,props.db)))
const otherRoles=p=>props.db.users[p.id].roles.filter(k=>k!==role.value).map(k=>title(k))
const dirty=computed(()=>JSON.stringify(scope.value)!==savedScope.value||choice.value.slice().sort().join()!==saved.value.slice().sort().join())
function update(cell,on){
  choice.value=togglePermission(choice.value,cell.id,on)
}
function readScope(id){
  savedScope.value=JSON.stringify({...recommended(),...props.db.scopes[id]})
  scope.value=JSON.parse(savedScope.value)
}
function choose(id){
  role.value=id
  readScope(id)
  choice.value=[...props.db.roles[id]]
  saved.value=[...choice.value]
  base.value=props.db.version
  collapsed.value=[]
  tree.value?.setScrollTop(0)
  search.value=''
}
choose(role.value)
watch(()=>props.db.version,()=>{
  if(!dirty.value){
    readScope(role.value)
    saved.value=[...props.db.roles[role.value]]
    choice.value=[...saved.value]
    base.value=props.db.version
  }
})
async function canLeave(){
  if(dirty.value){
    try{await ElMessageBox.confirm('离开后，未保存的权限和范围将丢失。','放弃权限更改？',{draggable:true,confirmButtonText:'放弃更改',cancelButtonText:'继续编辑'})}catch{return false}
  }
  return true
}
defineExpose({canLeave})
async function switchTo(id){
  if(id===role.value||!await canLeave())return
  choose(id)
}
function fold(id){
  collapsed.value=collapsed.value.includes(id)?collapsed.value.filter(x=>x!==id):[...collapsed.value,id]
}
function submit(){
  if(props.save({kind:'role',id:role.value,base:base.value,value:choice.value,scope:scope.value}))choose(role.value)
}
function add(p){
  adding.value=false
  editor.value.edit(p,role.value)
}
</script>
<template>
  <div class="auth-box role-layout">
    <div class="role-column">
      <div class="role-head"><h2>业务角色</h2><small>{{roleIds.length}} 类</small><ElButton link type="primary" :icon="Plus" @click="roleName('create')">新增</ElButton></div>
      <div class="role-scroll role-list">
        <ElButton v-for="r in roleIds" :key="r" text :aria-pressed="role===r"
          :class="{selected:role===r}" @click="switchTo(r)">
          <ElIcon><Check v-if="role===r"/><User v-else/></ElIcon>
          {{title(r)}}<span>{{members(r).length}} 人</span>
        </ElButton>
      </div>
      <small class="role-hint">兼岗人员按角色分别统计</small>
    </div>

    <div class="role-column">
      <div class="role-head">
        <h2>{{title(role)}}{{role==='engineer'?' PE':''}}</h2>
        <ElButton link :icon="EditPen" aria-label="编辑角色名称" @click="roleName('rename')"/>
        <ElButton v-if="dirty" text @click="choose(role)">还原勾选</ElButton>
        <ElButton type="primary" :disabled="!dirty" @click="submit">保存配置</ElButton>
      </div>
      <div class="auth-tabs permission-tabs">
        <ElButton text :class="{active:tab==='features'}" @click="tab='features'">功能权限</ElButton>
        <ElButton text :class="{active:tab==='scope'}" @click="tab='scope'">数据范围</ElButton>
        <ElButton v-if="tab==='features'" link type="primary" @click="collapsed=collapsed.length?[]:modules.map(g=>g.id)">{{collapsed.length?'全部展开':'全部收起'}}</ElButton>
      </div>
      <RoleScope v-if="tab==='scope'" :key="role" :role="role" :members="members(role)" :db="db" :choice="choice" v-model:scope="scope"/>
      <template v-else>
        <div class="role-scroll auth-grants">
          <ElTable ref="tree" :data="rows" row-key="id" height="100%" :row-class-name="({row})=>row.group?'permission-group':''">
            <ElTableColumn label="功能模块" width="172">
              <template #default="{row}">
                <ElButton v-if="row.group" text size="small" :aria-expanded="!collapsed.includes(row.group)" @click="fold(row.group)">
                  <ElIcon><ArrowRight v-if="collapsed.includes(row.group)"/><ArrowDown v-else/></ElIcon>
                  <ElIcon><component :is="icons[row.group]"/></ElIcon>{{row.label}}
                </ElButton>
                <label v-else :for="'grant-'+row.id" class="feature-label">{{row.label}}</label>
              </template>
            </ElTableColumn>
            <ElTableColumn label="可配置权限" min-width="155">
              <template #default="{row}">
                <div v-if="!row.group" class="permission-cells">
                  <ElCheckbox v-for="c in row.cells" :key="c.id" :id="'grant-'+c.id" :aria-label="c.label"
                    :model-value="c.checked" @change="on=>update(c,on)">{{c.title}}</ElCheckbox>
                </div>
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
        <div class="role-notice">
          <span>{{limits[role]||'操作权限须匹配实际岗位、项目职责和单据关系。'}}</span>
          <ElButton link type="primary" @click="tab='scope'">设置数据范围 ›</ElButton>
        </div>
      </template>
    </div>

    <div class="role-column people">
      <div class="role-head">
        <h2>角色成员</h2><small>{{members(role).length}} 人</small>
        <ElButton v-if="candidates.length" link type="primary" :icon="Plus" :disabled="dirty" @click="candidate='';adding=true">添加</ElButton>
      </div>
      <div class="member-search"><ElInput v-model="search" aria-label="搜索成员" :prefix-icon="Search" clearable placeholder="搜索成员"/></div>
      <div class="role-scroll">
        <div v-for="p in people" :key="p.id" class="role-person">
          <span class="auth-avatar">{{p.name[0]}}</span>
          <div class="role-name"><b>{{p.name}}</b><small>{{p.dept}} · {{p.login}}</small>
            <small v-if="otherRoles(p).length" class="also">兼任 {{otherRoles(p).join('、')}}</small>
          </div>
          <ElTag v-if="status(db,p.id)!=='已启用'" type="info" size="small">{{status(db,p.id)}}</ElTag>
          <ElButton size="small" text :icon="EditPen" :aria-label="'编辑'+p.name+'的授权'" :disabled="dirty" @click="editor.edit(p)"/>
        </div>
        <p v-if="!people.length" class="empty-members">{{search?'未找到匹配成员':'此角色暂无成员'}}</p>
      </div>
      <small v-if="dirty" class="role-hint">请先保存或还原权限，再编辑成员。</small>
    </div>
  </div>
  <ElDrawer v-model="adding" title="添加角色成员" size="430px" destroy-on-close>
    <p>选择人员后核对「{{title(role)}}」，保存授权后生效。</p>
    <ElInput :prefix-icon="Search" v-model="candidate" clearable placeholder="搜索可添加人员"/>
    <div v-for="p in candidates.filter(x=>match(x,candidate))" :key="p.id" class="role-person">
      <div class="role-name"><b>{{p.name}}</b><small>{{p.dept}} · {{p.login}} · {{status(db,p.id)}}</small></div>
      <ElButton size="small" @click="add(p)">选择</ElButton>
    </div>
    <p v-if="!candidates.some(x=>match(x,candidate))" class="empty-members">未找到可添加人员</p>
  </ElDrawer>
  <AccountEditor ref="editor" :db="db" :save="save"/>
</template>
