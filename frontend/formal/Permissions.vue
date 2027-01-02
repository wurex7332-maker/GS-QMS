<script setup>
import {condition as roleCondition} from './roleScope.js'
import {ElConfigProvider} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import {ref,shallowRef,computed,onMounted,onUnmounted} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElCheckbox,ElTable,ElTableColumn,ElMessageBox,ElIcon,ElDrawer,ElDialog,ElTag} from 'element-plus'
import {ArrowRight,ArrowDown,Plus,Check,User,Search,EditPen,FolderOpened,Grid,Tools,Document} from '@element-plus/icons-vue'
import 'element-plus/dist/index.css'
import '../src/auth/auth.css'
import '../src/auth/roles.css'
import './roleLayout.css'
import {profiles,areas,operations,permissionApi,supports,applicable,needsReview,onlyLegacyRemoval} from '../../backend/src/permission'
import RoleMember from './RoleMember.vue'
import RoleScope from './RoleScope.vue'
const props=defineProps(['actor','call','mode','restoreUi'])
const data=shallowRef(),draft=ref(),confirmedBy=ref(''),cover=ref(),message=ref(''),busy=ref(false)
const search=ref(''),candidate=ref(''),adding=ref(false),tab=ref('features'),collapsed=ref([]),target=ref(),empty=ref([]),reviewed=ref(false)
const groups=[
 ['QE 项目问题',FolderOpened,[
  ['我的项目','projects',['view']],
  ['问题台账','issues',['view','add','edit','voidIssue','export','print']],
  ['验证清单','verify',['view','close']],
  ['项目管理','projects',['add','edit']]]],
 ['项目工程 · PE',Tools,[
  ['本人改善措施','improvement',['view','add','edit']],['本人验证反馈'],['本人已结问题']]],
 ['来料检验',Document,[
  ['来料台账','ledger',['view','inspect','paperStart','paperResolve','calendar']],['检验模板','templates',['view','maintain','raise','resolve']],
  ['历史报告','reports',['view','inspect','measure','print','export','upload','download']],
  ['初检交接','ledger',['takeDraft','transferDraft']],['指定报告签核','reports',['sign']],['采购特别申请','purchase',['view','add']],['品质经理复核','purchase',['edit']]]],
 ['品质看板',Grid,[['来料品质看板','iqcBoard',['view']],['项目问题看板','qeBoard',['view']]]]
]
const captions={
  issues:{add:'登记',edit:'跟进'},verify:{close:'验证与结案'},projects:{edit:'编辑与分配'},
  improvement:{add:'填写'},reports:{sign:'签署意见'},purchase:{add:'提交申请',edit:'复核与改判'}
}
const caption=(area,op)=>captions[area]?.[op]||operations[op]
const tree=ref()
const rows=computed(()=>groups.flatMap(([name,icon,items])=>[
 {id:name,label:name,group:true,icon},...(collapsed.value.includes(name)?[]:items.map(([label,area,ops=[]])=>({
   id:label,label,area,cells:ops.filter(op=>supports(draft.value.profile,area,op)),pending:!area
 })))
]))
function fold(id){collapsed.value=collapsed.value.includes(id)?collapsed.value.filter(k=>k!==id):[...collapsed.value,id]}
const people=computed(()=>{
  const byMask=new Map()
  for(const p of data.value.people){
    if(!byMask.has(p.masked))byMask.set(p.masked,[])
    byMask.get(p.masked).push(p)
  }
  return data.value.people.map(p=>{
    const same=byMask.get(p.masked)
    const ambiguous=same.some(q=>q.account!==p.account&&q.person===p.person)
    const label=p.name+' · '+p.masked+(same.length>1?' · '+p.external:'')
    return {...p,ambiguous,dept:p.paths.join('、')||'部门待核对',label}
  })
})
const person=id=>people.value.find(p=>p.account===id)
const count=r=>new Set(r.members.map(m=>m.person)).size
const matches=(p,text)=>[p.label,p.dept,p.external,p.org].some(s=>s?.toLowerCase().includes(text.trim().toLowerCase()))
const members=computed(()=>draft.value.members.filter(m=>matches(person(m.account)||{label:'账号待核对'},search.value)))
const otherRoles=m=>data.value.roles.filter(r=>r.id!==draft.value.id&&r.members.some(a=>a.account===m.account)).map(r=>{
  const binding=r.members.find(a=>a.account===m.account)
  return r.name+(needsReview(r.defaults,binding.limit)?'（待核对，未生效）':'')
})
const slot='role.'+props.actor.account
const waiting=ref(history.state?.[slot])
const name=id=>data.value.people.find(p=>p.person===id)?.name||data.value.managers.find(p=>p.person===id)?.name||'历史人员待核对'
const scopeName=key=>data.value.names.find(n=>n.key===key)?.label||'名称待核对'
const prior=computed(()=>data.value?.roles.find(r=>r.id===draft.value?.id))
const held=computed(()=>prior.value?.members.filter(m=>needsReview(prior.value.defaults,m.limit))||[])
const legacy=computed(()=>held.value.length>0)
const removal=computed(()=>legacy.value&&onlyLegacyRemoval(prior.value,draft.value))
const memberLocked=computed(()=>owns.value||(!legacy.value&&(dirty()||!!invalid.value)))
const owns=computed(()=>[...draft.value.members,...(prior.value?.members||[])].some(m=>m.person===props.actor.person))
const invalid=computed(()=>{
  if(empty.value.length)return '已选择限定，请选择具体对象'
  const r=draft.value
  const before=prior.value
  const keys=[...r.defaults,...r.members.flatMap(m=>m.limit),...before?.defaults||[],...before?.members.flatMap(m=>m.limit)||[]]
  if(!removal.value&&keys.some(k=>!data.value.names.some(n=>n.key===k)))return '原范围名称待核对，不得静默放宽'
  if(incompatible.value.length)return '原操作不适用或缺少前置权限，请先核对'
  return ''
})
const incompatible=computed(()=>draft.value.features.flatMap(f=>f.ops.filter(op=>!applicable(draft.value,f.area,op))
  .map(op=>areas[f.area]+' · '+caption(f.area,op))))
async function removeInvalid(){
  try{await ElMessageBox.confirm(incompatible.value.join('、')+'。仅从草稿移除，保存后生效。','核对不适用权限',{
    confirmButtonText:'移除不适用项',cancelButtonText:'取消',draggable:true})}catch{return}
  draft.value.features=draft.value.features.map(f=>({...f,ops:f.ops.filter(op=>applicable(draft.value,f.area,op))}))
    .filter(f=>f.ops.includes('view'))
}
const fingerprint=()=>JSON.stringify([draft.value,empty.value,reviewed.value])
const editor=ref(),naming=ref(false),creating=ref(false),title=ref(''),profile=ref('')
const approval=ref(false),proposal=shallowRef(),failed=ref(false)
const changedAccount=ref()
const memberChange=computed(()=>{
  const next=proposal.value
  if(!next||!changedAccount.value)return ''
  const same=m=>m.account===changedAccount.value
  const changed=next.members.find(same)
  const who=person(changedAccount.value)?.label||'账号待核对'
  if(!changed)return '移除成员　'+who
  return (draft.value.members.some(same)?'调整成员　':'新增成员　')+who+'　'+(changed.until?'授权至 '+new Date(changed.until).toLocaleString():'长期有效')
})
const candidates=computed(()=>people.value.filter(p=>matches(p,candidate.value)&&!draft.value.members.some(m=>m.account===p.account)))
function beginMember(p,m){
  if(memberLocked.value||!p||p.ambiguous||p.person===props.actor.person)return
  adding.value=false
  editor.value.edit(p,m)
}
async function nameRole(create){
  if(create&&!await canLeave())return
  creating.value=create
  title.value=create?'':draft.value.name
  profile.value=create?'':draft.value.profile
  naming.value=true
}
function applyName(){
  if(!title.value.trim()||!profile.value)return
  if(creating.value){edit();tab.value='features'}
  draft.value.name=title.value.trim()
  draft.value.profile=profile.value
  naming.value=false
}
function confirmRole(role,account){
  if(account&&legacy.value){
    draft.value.members=role.members
    reviewed.value=false
    target.value=role.members.some(m=>m.account===account)?account:role.members[0]?.account
    tab.value='scope'
    editor.value.close()
    message.value='成员调整已暂存，请核对后保存配置。'
    return
  }
  changedAccount.value=account
  confirmedBy.value='';cover.value=undefined;message.value=''
  proposal.value=role
  approval.value=true
}
let saved='',confirming=false
function dirty(){return !!draft.value&&fingerprint()!==saved}
async function canLeave(){
  if(busy.value||confirming)return false
  if(!dirty()&&!editor.value?.dirty()&&!waiting.value)return true
  confirming=true
  try{
    await ElMessageBox.confirm(waiting.value?'授权结果待核对，离开会丢失编辑草稿。':'尚有未保存的角色配置，放弃后无法恢复。','离开角色编辑',{
      confirmButtonText:'放弃修改',cancelButtonText:'继续编辑',closeOnClickModal:false,draggable:true})
    return true
  }catch{return false}finally{confirming=false}
}
function beforeUnload(e){if(busy.value||dirty()||editor.value?.dirty()){e.preventDefault();e.returnValue=true}}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>{
  window.removeEventListener('beforeunload',beforeUnload)
  if(props.mode==='roles'&&draft.value?.version)Object.assign(props.restoreUi,{id:draft.value.id,search:search.value,tab:tab.value,account:target.value})
})
defineExpose({canLeave})
async function choose(r){if(r?.id!==draft.value?.id&&await canLeave())edit(r)}
function edit(role){
  draft.value=role?structuredClone(role):{id:crypto.randomUUID(),version:0,name:'',profile:'iqc',features:[],members:[]}
  draft.value.defaults??=[]
  target.value=draft.value.members[0]?.account
  confirmedBy.value='';cover.value=undefined;message.value=search.value=''
  empty.value=[];collapsed.value=[];reviewed.value=false
  tree.value?.setScrollTop(0)
  saved=fingerprint()
}
function ops(area){return draft.value.features.find(f=>f.area===area)?.ops||[]}
function toggle(area,op,checked){
  if(checked&&['takeDraft','transferDraft'].includes(op)&&!applicable(draft.value,'ledger',op)){
    ElMessageBox.alert('请先在同一角色勾选「检验模板 · 查看」和「来料台账 · 检验与处置」或组长的「本人起检」。','核对交接资格')
    return
  }
  if(checked&&area==='issues'&&op==='voidIssue'&&!ops('projects').includes('view'))toggle('projects','view',true)
  if(!checked&&area==='projects'&&op==='view'&&ops('issues').includes('voidIssue'))toggle('issues','voidIssue',false)
  if(checked&&area==='projects'&&op==='edit'&&!ops('issues').includes('view'))toggle('issues','view',true)
  if(!checked&&area==='issues'&&op==='view'&&ops('projects').includes('edit'))toggle('projects','edit',false)
  const values=new Set(ops(area))
  if(checked){values.add('view');values.add(op)}
  else if(op==='view')values.clear()
  else values.delete(op)
  draft.value.features=draft.value.features.filter(f=>f.area!==area)
  if(values.size)draft.value.features.push({area,ops:[...values]})
  if(!checked){
    const ledger=draft.value.features.find(f=>f.area==='ledger')
    if(ledger)ledger.ops=ledger.ops.filter(k=>!['takeDraft','transferDraft'].includes(k)||applicable(draft.value,'ledger',k))
  }
}
async function run(fn){
  if(busy.value)return
  busy.value=true;message.value=''
  try{await fn()}catch(e){message.value=e.status||/[一-龥]/.test(e.message)?e.message:'连接失败，请核对请求结果'}finally{busy.value=false}
}
async function refresh(id){
  const options=await props.call('roleOptionsV5')
  const order=Object.keys(profiles)
  options.roles.sort((a,b)=>order.indexOf(a.profile)-order.indexOf(b.profile)||a.name.localeCompare(b.name,'zh'))
  failed.value=false
  data.value=options
  const remembered=props.restoreUi
  const previous=!id&&props.mode==='roles'&&options.roles.find(r=>r.id===remembered.id)
  edit(previous||options.roles.find(r=>r.id===id)||options.roles.find(r=>r.profile==='qe')||options.roles[0])
  if(previous){
    search.value=remembered.search
    tab.value=remembered.tab
    if(previous.members.some(m=>m.account===remembered.account))target.value=remembered.account
  }
}
function pending(key){
  waiting.value=key
  history.replaceState({...history.state,[slot]:key},'')
}
async function complete(id,notice){
  approval.value=false
  editor.value?.close()
  try{await refresh(id);message.value=notice}
  catch{failed.value=true;message.value=notice+'，列表刷新失败，请重新加载'}
}
function save(){return run(async()=>{
  if(invalid.value||owns.value||legacy.value&&!removal.value&&!reviewed.value)throw Error(invalid.value||'请先核对授权资格及范围')
  const parsed=permissionApi.configureRoleV5.input.safeParse({role:proposal.value,confirmedBy:confirmedBy.value,reviewed:reviewed.value,
    cover:cover.value,key:props.actor.epoch+'.'+crypto.randomUUID()})
  if(!parsed.success)throw Error('请核对角色名称、确认人、范围和有效期')
  pending(parsed.data.key)
  try{await props.call('configureRoleV5',parsed.data)}
  catch(e){
    if([400,401,403,409].includes(e.status))pending(null)
    else approval.value=false
    throw e
  }
  pending(null)
  await complete(parsed.data.role.id,'授权已保存')
})}
function lookup(cancel){return run(async()=>{
  const r=await props.call('roleReceipt',{key:waiting.value,cancel})
  if(r.state==='unknown')throw Error('尚未确认保存，可继续核对或作废未提交请求')
  pending(null)
  if(r.state==='void'){message.value='未提交请求已作废';return}
  await complete(r.id,'授权已保存')
})}
onMounted(()=>run(()=>refresh()))
</script>
<template>
  <ElConfigProvider :locale="zhCn">
  <div v-if="!approval&&(message||failed)" role="alert" class="role-notice">{{message}}
    <ElButton v-if="!data||failed" link type="primary" :loading="busy" @click="run(()=>refresh(draft?.id))">重新加载</ElButton>
  </div>
  <div v-if="waiting">授权结果待核对
    <ElButton :loading="busy" @click="lookup(false)">查询授权结果</ElButton>
    <ElButton :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton>
  </div>
  <template v-if="data">
    <ElTable v-if="mode==='history'" :data="data.history" empty-text="暂无授权记录">
      <ElTableColumn type="expand">
        <template #default="{row:h}">
          <div class="role-hint">
            <p>角色和授权内容取自变更时的版本。人员、脱敏账号和范围名称按当前目录标注，历史名称待核对。</p>
            <p>请求编号 {{h.requestId}}　确认人 {{name(h.confirmedBy)}}　{{h.cover?('代办原因 '+({absent:'主管理员缺席',unreachable:'紧急失联',peer:'另一管理员本人办理'})[h.cover]):''}}</p>
            <div v-for="r in [h.before,h.after].filter(Boolean)" :key="r.version">
              <b>第 {{r.version}} 版 · {{profiles[r.profile]}} · {{r.name}}</b>　{{r.defaults?.map(scopeName).join('、')||'按职责'}}
              <div v-for="f in r.features" :key="f.area">{{areas[f.area]}}　{{f.ops.map(o=>operations[o]).join('、')}}</div>
              <div v-for="m in r.members" :key="m.account">{{name(m.person)}}　{{person(m.account)?.masked||'历史账号已停用'}}　{{m.limit.map(scopeName).join('、')||'按职责'}}　{{m.until?new Date(m.until).toLocaleString():'长期'}}</div>
            </div>
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="版本" width="90"><template #default="{row}">{{row.after.version}}</template></ElTableColumn>
      <ElTableColumn label="变更时间" width="208"><template #default="{row}">{{new Date(row.at).toLocaleString()}}</template></ElTableColumn>
      <ElTableColumn label="经办人" width="150"><template #default="{row}">{{name(row.actor)}}</template></ElTableColumn>
      <ElTableColumn label="授权变更"><template #default="{row}">{{row.before?'调整':'新增'}} {{row.after.name}} · {{row.after.features.length}} 项功能 · {{count(row.after)}} 人 · {{row.after.members.length}} 个账号</template></ElTableColumn>
    </ElTable>
    <div v-else class="auth-box role-layout" :inert="busy||!!waiting||failed">
      <div class="role-column">
        <div class="role-head"><h2>业务角色</h2><small>{{data.roles.length}} 类</small><ElButton link type="primary" :icon="Plus" aria-label="新增角色" @click="nameRole(true)">新增</ElButton></div>
        <div class="role-scroll role-list">
          <ElButton v-for="r in data.roles" :key="r.id" text :aria-label="r.name" :aria-pressed="draft.id===r.id" :class="{selected:draft.id===r.id}" @click="choose(r)">
            <ElIcon><Check v-if="draft.id===r.id"/><User v-else/></ElIcon>
            {{r.name}}<span>{{count(r)}} 人</span>
          </ElButton>
        </div>
        <small class="role-hint">兼岗人员按角色分别统计</small>
      </div>
      <div class="role-column">
        <div class="role-head">
          <h2>{{draft.name||'请选择或新增角色'}}{{draft.profile==='pe'?' PE':''}}</h2>
          <ElButton v-if="draft.name" link :icon="EditPen" aria-label="编辑角色名称" :disabled="owns" @click="nameRole(false)"/>
          <ElButton v-if="dirty()" text @click="edit(prior||data.roles[0])">还原勾选</ElButton>
          <ElButton type="primary" :disabled="!draft.name||!dirty()||owns||!!invalid||legacy&&!removal&&!reviewed" @click="confirmRole(draft)">保存配置</ElButton>
        </div>
        <div class="auth-tabs permission-tabs" :inert="!draft.name">
          <ElButton text :class="{active:tab==='features'}" @click="tab='features'">功能权限</ElButton>
          <ElButton text :class="{active:tab==='scope'}" @click="tab='scope'">数据范围</ElButton>
          <ElButton v-if="tab==='features'" link type="primary" @click="collapsed=collapsed.length?[]:groups.map(g=>g[0])">{{collapsed.length?'全部展开':'全部收起'}}</ElButton>
        </div>
        <RoleScope v-if="tab==='scope'" :key="draft.id" :role="draft" :names="data.names" :people="people" :call="call" :target="target" :held="held" :reviewed="reviewed"
          :removal="removal" :empty="empty" :invalid="invalid" @empty="v=>empty=v" @review="v=>reviewed=v" @target="v=>target=v"/>
        <p class="empty-members" v-else-if="!draft.name">新增角色后配置权限，初始不授予任何功能。</p>
        <div v-else class="role-scroll auth-grants">
          <ElTable ref="tree" :data="rows" row-key="id" height="100%" :row-class-name="({row})=>row.group?'permission-group':'feature'">
            <ElTableColumn label="功能模块" width="172">
              <template #default="{row}">
                <ElButton v-if="row.group" text size="small" :aria-expanded="!collapsed.includes(row.id)" @click="fold(row.id)">
                  <ElIcon><ArrowRight v-if="collapsed.includes(row.id)"/><ArrowDown v-else/></ElIcon>
                  <ElIcon><component :is="row.icon"/></ElIcon>{{row.label}}
                </ElButton>
                <span v-else class="feature-label">{{row.label}}
                  <small v-if="row.label==='历史报告'&&row.cells.includes('view')&&!row.cells.includes('measure')">
                    {{['plan','warehouse'].includes(draft.profile)?'实测不开放':'含实测'}}
                  </small>
                </span>
              </template>
            </ElTableColumn>
            <ElTableColumn label="可配置权限" min-width="155">
              <template #default="{row}">
                <div v-if="!row.group" class="permission-cells">
                  <small v-if="!row.cells.length">{{row.pending?'暂未接入':'本角色不适用'}}</small>
                  <ElCheckbox v-for="op in row.cells" :key="op" :aria-label="row.label+' · '+caption(row.area,op)" :disabled="owns" :model-value="ops(row.area).includes(op)" @change="on=>toggle(row.area,op,on)">{{caption(row.area,op)}}</ElCheckbox>
                </div>
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
        <div v-if="tab==='features'||owns||invalid" class="role-notice">
          <span>{{owns?'本人授权须由另一管理员办理':invalid||(legacy?'旧混合范围待核对，受影响账号的该角色暂未生效。':roleCondition(draft.profile))}}</span>
          <ElButton v-if="incompatible.length&&!owns" link type="primary" @click="removeInvalid">核对不适用项</ElButton>
          <ElButton v-else-if="tab==='features'" link type="primary" @click="tab='scope'">设置数据范围 ›</ElButton>
        </div>
      </div>
      <div class="role-column people">
        <div class="role-head">
          <h2>角色成员</h2><small>{{count(draft)}} 人 · {{draft.members.length}} 个账号</small>
          <ElButton link type="primary" :icon="Plus" :disabled="dirty()||owns||!draft.version||!!invalid||legacy&&!reviewed" @click="candidate='';adding=true">添加</ElButton>
        </div>
        <div class="member-search"><ElInput v-model="search" aria-label="搜索成员" :prefix-icon="Search" clearable placeholder="搜索成员"/></div>
        <div class="role-scroll">
          <div v-for="m in members" :key="m.account" class="role-person">
            <span class="auth-avatar">{{name(m.person)[0]}}</span>
            <div class="role-name"><b>{{name(m.person)}}</b>
              <small>{{person(m.account)?.dept}} · {{person(m.account)?.masked}}</small>
              <small v-if="held.some(a=>a.account===m.account)">旧混合范围待核对 · 暂未生效</small>
              <small v-if="otherRoles(m).length" class="also">兼任 {{otherRoles(m).join('、')}}</small>
            </div>
            <ElTag v-if="person(m.account)?.ambiguous" type="warning" size="small">同号待核对</ElTag>
            <ElButton size="small" text :icon="EditPen" :disabled="memberLocked||person(m.account)?.ambiguous"
              :aria-label="'编辑'+name(m.person)+'的授权'" @click="beginMember(person(m.account),m)"/>
          </div>
          <p v-if="!members.length" class="empty-members">{{search?'未找到匹配成员':'此角色暂无成员'}}</p>
        </div>
        <small v-if="legacy" class="role-hint">可先修正或移除成员，再一次保存。</small>
        <small v-else-if="dirty()" class="role-hint">请先保存或还原权限，再编辑成员。</small>
      </div>
    </div>
    <ElDrawer v-model="adding" title="添加角色成员" size="430px" destroy-on-close>
      <p>选择人员及指定账号，保存配置后生效。</p>
      <ElInput :prefix-icon="Search" v-model="candidate" clearable placeholder="搜索可添加人员"/>
      <div v-for="p in candidates" :key="p.account" class="role-person">
        <div class="role-name"><b>{{p.name}}</b><small>{{p.dept}} · {{p.external}} · {{p.masked}}</small>
          <small v-if="p.ambiguous">同一人员有多个相同脱敏号码，请先核对账号。</small>
        </div>
        <ElButton size="small" :disabled="p.person===actor.person||p.ambiguous" @click="beginMember(p)">选择</ElButton>
      </div>
      <p v-if="!candidates.length" class="empty-members">未找到可添加人员</p>
    </ElDrawer>
    <RoleMember v-if="draft&&mode==='roles'" ref="editor" :role="draft" :legacy="legacy" :names="data.names" :call="call" :locked="busy||approval||!!waiting" @submit="confirmRole">
      <div v-if="waiting">授权结果待核对　{{message}}
        <ElButton :loading="busy" @click="lookup(false)">查询授权结果</ElButton>
        <ElButton :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton>
      </div>
    </RoleMember>
    <ElDialog v-model="naming" class="role-dialog" :title="creating?'新增角色':'编辑角色名称'" width="420px" draggable :close-on-click-modal="false" destroy-on-close>
      <label>业务角色名称<ElInput v-model="title" placeholder="角色名称" maxlength="32"/></label>
      <label v-if="creating">岗位模板
        <ElSelect v-model="profile" placeholder="请选择岗位模板">
          <ElOption v-for="(v,k) in profiles" :key="k" :value="k" :label="v"/>
        </ElSelect>
      </label>
      <template #footer>
        <ElButton @click="naming=false">取消</ElButton>
        <ElButton type="primary" :disabled="!title.trim()||!profile" @click="applyName">确定</ElButton>
      </template>
    </ElDialog>
    <ElDialog v-model="approval" class="role-dialog" title="保存配置" width="460px" draggable :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy" destroy-on-close>
      <template v-if="proposal">
        <p v-if="memberChange"><b>{{memberChange}}</b></p>
        <p v-if="removal">仅移除指定成员，其余待核对授权继续暂停。</p>
        <p>「{{proposal.name}}」保存后包含 {{count(proposal)}} 名成员、{{proposal.members.length}} 个授权账号。办理仍须满足实际职责和单据条件。</p>
        <label>品质经理确认人
          <ElSelect v-model="confirmedBy" :disabled="busy" placeholder="请选择确认人">
            <ElOption v-for="o in data.managers" :key="o.person" :label="o.name" :value="o.person"/>
          </ElSelect>
        </label>
        <label v-if="actor.duty==='backup'">代办原因
          <ElSelect v-model="cover" :disabled="busy" placeholder="请选择代办原因">
            <ElOption value="absent" label="主管理员缺席"/><ElOption value="unreachable" label="紧急失联"/><ElOption value="peer" label="另一位管理员本人办理"/>
          </ElSelect>
        </label>
        <p v-if="approval&&message" role="alert">{{message}}</p>
      </template>
      <template #footer>
        <ElButton :disabled="busy" @click="approval=false">继续编辑</ElButton>
        <ElButton type="primary" :loading="busy" :disabled="!confirmedBy||actor.duty==='backup'&&!cover" @click="save">确认保存</ElButton>
      </template>
    </ElDialog>
  </template>
  </ElConfigProvider>
</template>
