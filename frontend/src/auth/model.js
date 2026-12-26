import {labels,requires,recommended,documents} from './catalog.js'
import {accounts} from '../disposition.js'
import {testers, engineers} from '../qe/model.js'

// 只读目录适配。已知的两个演示身份通过来源槽位显式关联，不按姓名合并人员。
const origin = [
  ['iqc','P01','品质部','chenmin'],['iqc2','P06','品质部','lifang'],
  ['leader','P07','品质部'],['qe','P03','品质部','linyue'],
  ['engineering','P02'],['buyer','P04'],['manager','P05','品质部']
]
export const directory = origin.map(([actor,id,dept='部门待核对',login])=>{
  const [job,name]=accounts[actor].split(' · ')
  return {id,actor,dept,job,name,login:login||id.toLowerCase(),tester:actor==='qe'?0:null}
})
if(directory.find(p=>p.actor==='qe').name!==testers[0]) throw Error('请核对 QE 模拟人员映射')
testers.slice(1).forEach((name,index)=>directory.push({
  name,dept:'品质部',job:'QE',tester:index+1,id:'Q0'+(index+2),login:'qe0'+(index+2)
}))
engineers.forEach((name,index)=>directory.push({
  name,dept:'部门待核对',job:'项目工程',id:'E'+(101+index),login:'eng'+(101+index),projectEngineer:true
}))
directory.push({name:'品质主管',dept:'品质部',job:'品质主管',id:'Q-SUP',login:'supervisor',supervisor:true})
export function originalRole(p){
  if(p.supervisor)return 'supervisor'
  if(p.projectEngineer)return 'engineer'
  if(p.tester!=null)return 'qe'
  return ['iqc','iqc2'].includes(p.actor)?'iqc':p.actor
}
// 独立的演示管理员仅用于评审，不映射任何业务签署人。
export const admin={id:'SIM-ADMIN',name:'模拟管理员',job:'账号管理',dept:'原型专用',login:'admin'}
export const persons=[admin,...directory]
export const capabilities={
  iqc:{name:'IQC 检验员', options:{ledger:'查看来料台账',inspect:'检验与处置',reports:'查询历史报告',iqcBoard:'查看来料品质看板'}},
  qe:{name:'QE 工程师', options:{projects:'查看我的项目',issues:'查看问题台账',follow:'登记与跟进',verify:'查看验证清单',close:'验证与结案',sign:'指定报告签核',qeBoard:'查看项目问题看板'}},
  leader:{name:'IQC 组长',bound:true,options:{team:'本人检验与班组管理',iqcBoard:'查看来料品质看板'}},
  supervisor:{name:'品质主管',bound:true,options:{manage:'项目管理与分配',qeBoard:'查看项目问题看板',iqcBoard:'查看来料品质看板'}},
  engineer:{name:'项目工程',bound:true,options:{myView:'查看本人改善事项',actions:'填写本人改善措施',feedback:'查看本人措施的 QE 反馈',myHistory:'查看本人已结问题'}},
  engineering:{name:'工程签核',bound:true,options:{sign:'指定报告签署工程意见'}},
  buyer:{name:'采购',bound:true,options:{apply:'采购特别申请'}},
  manager:{name:'品质经理',bound:true,options:{review:'采购特别申请复核'}},
  reader:{name:'品质看板查阅',options:{iqcBoard:'查看来料品质看板',qeBoard:'查看项目问题看板'}}
}
export const roleIds=Object.keys(capabilities)
export const idsOf=db=>Object.keys(db.roles)
export const nameOf=(db,id)=>db?.names?.[id]||capabilities[id]?.name
export const roleNames=(ids,db)=>ids.map(id=>nameOf(db,id)).join('、')
export const jobs=[...new Set(directory.map(p=>p.job))]
function validateScope(scope){
  if(scope?.incoming!=null&&scope.incoming!=='applications')throw Error('来料范围不正确')
  for(const key of ['projects','jobs','docs']){
    const list=scope?.[key]
    const valid=v=>typeof v==='string'&&(key==='projects'?/^[A-Za-z0-9_-]+$/.test(v):key==='jobs'?jobs.includes(v):Object.hasOwn(documents,v))
    if(list!==null&&(!Array.isArray(list)||!list.length||!list.every(valid)))throw Error('指定范围不能为空，请选择具体项目、岗位或单据')
  }
}
function expand(roles){
  // 旧版的组合权限按原来实际包含的操作拆分，不恢复已撤销的权限。
  const add=(id,key,...keys)=>{
    if(roles[id]?.includes(key))roles[id]=[...new Set([...roles[id],...keys])]
  }
  add('leader','team','ledger','inspect','reports')
  add('supervisor','manage','projects','issues','verify','create','exportLedger')
  add('engineer','actions','editAction')
  add('qe','issues','exportLedger')
  add('qe','follow','register','manage')
  if(roles.qe?.includes('projects'))add('qe','follow','create')
  return roles
}
export const blank=()=>({enabled:false,roles:[],until:'',version:0})
export function initial(){
  const users={}
  for(const person of directory){
    const role=originalRole(person)
    if(role)users[person.id]={...blank(),enabled:true,roles:[role]}
  }
  const roles=Object.fromEntries(roleIds.map(id=>[id,id==='reader'?[]:Object.keys(capabilities[id].options)]))
  return {users,roles:expand(roles),names:{},scopes:{},version:1,events:[],schema:4}
}
// 旧版只补未配置过的样本，不覆盖已有停用、期限和角色设置。
export function restore(raw){
  const defaults=initial()
  if(raw==null)return defaults
  const saved=JSON.parse(raw)
  if(!saved?.users||!saved.roles||!Array.isArray(saved.events))throw Error('模拟授权数据异常')
  if(saved.schema===4){
    for(const id of idsOf(saved)){
      if(!Array.isArray(saved.roles[id])||!nameOf(saved,id)||saved.roles[id].some(k=>!Object.hasOwn(labels,k)||requires[k]&&!saved.roles[id].includes(requires[k])))throw Error('模拟角色异常')
      validateScope(saved.scopes[id]??recommended())
    }
    return saved
  }
  const roles={...defaults.roles,...saved.roles}
  // 旧版 PE 一项授权包含查看及处理。已撤销的角色保留空权限。
  if(saved.schema!==3)roles.engineer=roles.engineer.includes('actions')?Object.keys(capabilities.engineer.options):[]
  return {...saved,schema:4,names:{},scopes:{},users:{...defaults.users,...saved.users},roles:expand(roles)}
}
export const dayKey=()=>new Date().toLocaleDateString('sv-SE')
export function status(db,id){
  const u=db.users[id]
  if(!u)return '未开通'
  if(!u.enabled)return '已停用'
  return u.until && u.until<dayKey()?'已过期':'已启用'
}
export function authenticate(db,login,code){
  const p=persons.find(item=>item.login===login.trim())
  if(!p||code!=='demo')throw Error('账号或模拟口令不正确')
  if(p!==admin&&status(db,p.id)!=='已启用')throw Error('该账号'+status(db,p.id)+'，请联系管理员')
  return {id:p.id,version:db.users[p.id]?.version??0}
}
export function currentPerson(db,session){
  if(!session)return null
  if(session.id===admin.id)return admin
  return status(db,session.id)==='已启用'&&session.version===db.users[session.id].version
    ?directory.find(p=>p.id===session.id):null
}
export function change(db,session,edit){
  if(currentPerson(db,session)!==admin)throw Error('仅模拟管理员可以修改授权')
  if(edit.base!==db.version)throw Error('授权已更新，请关闭后重新选择')
  const next=JSON.parse(JSON.stringify(db))
  const {kind,id}=edit
  let summary
  if(kind==='user'){
    const p=directory.find(item=>item.id===id)
    const {enabled,roles,until}=edit.value
    if(!p||typeof enabled!=='boolean'||!Array.isArray(roles)||roles.some(r=>!idsOf(db).includes(r)))throw Error('请核对人员与角色')
    if(until&&(!/^\d{4}-\d{2}-\d{2}$/.test(until)||!Number.isFinite(Date.parse(until))))throw Error('有效期不正确')
    next.users[id]={roles:[...new Set(roles)],enabled,until:until||'',version:db.version+1}
    summary=p.name+' · '+status(next,id)+' · '+(roleNames(roles,db)||'无角色')+' · '+(until||'长期')
  }else if(kind==='create'||kind==='rename'){
    const name=String(edit.value||'').trim()
    if(!name||name.length>16||['模拟管理员','系统管理员','管理员'].includes(name))throw Error('请填写 1 至 16 字的业务角色名')
    if(idsOf(db).some(r=>nameOf(db,r).toLowerCase()===name.toLowerCase()))throw Error('角色名称已存在')
    const key=kind==='create'?'custom-'+(db.version+1):id
    if(kind==='create')next.roles[key]=[]
    else if(!idsOf(db).includes(key))throw Error('找不到角色')
    next.names[key]=name
    summary=kind==='create'?'新增角色 · '+name:'角色更名 · '+nameOf(db,id)+' → '+name
  }else if(kind==='role'&&idsOf(db).includes(id)){
    if(!Array.isArray(edit.value)||edit.value.some(k=>!Object.hasOwn(labels,k)))throw Error('功能超出业务权限目录')
    if(edit.value.some(k=>requires[k]&&!edit.value.includes(requires[k])))throw Error('请先授予对应查看权限')
    const scope=edit.scope??db.scopes[id]??recommended()
    validateScope(scope)
    next.scopes[id]=JSON.parse(JSON.stringify(scope))
    next.roles[id]=[...new Set(edit.value)]
    summary=nameOf(db,id)+' · '+(next.roles[id].map(k=>labels[k]).join('、')||'无权限')+
      ' · 项目 '+(scope.projects?.join('、')||'推荐')+' · 岗位 '+(scope.jobs?.join('、')||'推荐')+
      ' · 单据 '+(scope.docs?.map(k=>documents[k]).join('、')||'推荐')+
      (id==='manager'?' · 来料 '+(scope.incoming?'采购申请关联批次':'全公司'):'')
  }else throw Error('无法识别的授权变更')
  next.version++
  next.events.unshift({summary,version:next.version,operator:admin.name,time:new Date().toLocaleString('zh-CN')})
  return next
}
