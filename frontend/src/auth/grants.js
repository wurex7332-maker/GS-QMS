import {originalRole,status,nameOf} from './model.js'
import {documents,docType,recommended,requires} from './catalog.js'
import {roleOf} from '../qe/model.js'
import {isException,progress} from '../disposition.js'
import {canWork} from '../iqc.js'

const projectReads=['projects','issues','verify','qeBoard']
const personal=['myView','actions','editAction','feedback','myHistory']

// 管理范围属于授予该功能的角色，不看角色显示名称，也不跨角色拼接。
export function grants(db,p){
  const job=originalRole(p)
  const ids=status(db,p.id)==='已启用'?db.users[p.id].roles:[]
  const entries=ids.map(id=>({id,source:nameOf(db,id),scope:db.scopes[id]??recommended(),keys:db.roles[id]||[]}))
  function permits(entry,key,project){
    const {id,scope,keys}=entry
    if(!keys.includes(key)||scope.jobs&&!scope.jobs.includes(p.job))return false
    const doc=docType[key]||key
    if(scope.docs&&Object.hasOwn(documents,doc)&&!scope.docs.includes(doc))return false
    if(project&&scope.projects&&!scope.projects.includes(project.code))return false
    if(requires[key]&&!permits(entry,requires[key],project))return false
    if(p.projectEngineer)return personal.includes(key)
    if(projectReads.includes(key)){
      if(id==='manager'||p.supervisor)return true
      if(p.tester!=null)return !project||roleOf(project,p.name).endsWith('QE')
      // 未绑定 QE 的其他岗位只有显式指定项目时才能查阅。
      return !!scope.projects
    }
    switch(key){
      case 'ledger':case 'reports':return id==='manager'||job==='iqc'||job==='leader'
      case 'inspect':return job==='iqc'||job==='leader'
      case 'sign':return p.actor==='qe'||p.actor==='engineering'
      case 'team':return job==='leader'
      case 'review':return job==='manager'
      case 'apply':return job==='buyer'
      case 'iqcBoard':case 'exportLedger':return true
      case 'create':return !scope.projects&&(p.supervisor||p.tester!=null)
      case 'manage':return p.supervisor||p.tester!=null&&(!project||project.lead===p.name)
      case 'follow':case 'register':case 'close':
        return p.tester!=null&&(!project||roleOf(project,p.name).endsWith('QE'))
      default:return false
    }
  }
  const sources=(key,project)=>entries.filter(e=>permits(e,key,project))
  const can=(key,project)=>entries.some(e=>permits(e,key,project))
  const source=(key,project)=>sources(key,project).map(e=>e.source).join('、')
  const company=key=>sources(key).some(e=>e.id==='manager'&&
    (projectReads.includes(key)?!e.scope.projects:e.scope.incoming!=='applications'))
  // 对某一实际批次，只合并各角色独立计算的结果。无批次时仅判断不限批次的能力。
  function visibleBatch(key,batch){
    return sources(key).some(e=>{
      if(e.id==='manager')return e.scope.incoming!=='applications'||!!batch&&relatedBatch(batch,'manager')
      return key==='reports'||permits(e,'inspect')||!!batch&&canWork(batch,p.actor)
    })
  }
  function effective(key,projects){
    if(!can(key))return false
    if(key==='team')return visibleBatch('team',null)
    return ![...projectReads,'manage','exportLedger','register','follow','close'].includes(key)||
      projects.some(x=>can(key,x))
  }
  return {entries,job,can,source,sources,company,visibleBatch,effective}
}

// 协作待办资格独立于台账、历史的查阅范围。
export function relatedBatch(batch,actor){
  if(!['manager','buyer','engineering','qe'].includes(actor))return false
  return batch.records.some(r=>{
    if(actor==='buyer')return isException(r)
    const info=progress(r)
    return actor==='manager'?info.history.some(e=>e.type==='apply'):!!info.request
  })
}
