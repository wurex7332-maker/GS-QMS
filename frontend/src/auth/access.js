import {grants} from './grants.js'
import {admin,status} from './model.js'
import {demoBatches,ownerOf,statusOf,workMatches} from '../iqc.js'
import {tasksFor} from '../disposition.js'
import {seed,roleOf,projectName} from '../qe/model.js'
import {verificationGroup} from '../qe/trial.js'
import {atStage} from '../quality/projects.js'
import {peAccess,personalRights} from './personal.js'

// 仅供配置预览与内存测试。运行中的权限表使用原 QE 工作台的当前项目。
const batches=demoBatches()
const examples=seed().projects
const feature=(target,view,action,condition,source)=>({target,view,action,condition,source})
const item=(area,target,title,state,scope,more)=>({area,target,title,state,scope,more})

export function access(db,person,projects=examples){
  const rights=[],tasks=[],pages={}
  const result={rights,tasks,pages}
  if(!person)return result
  if(person.id===admin.id){
    pages.users=[]
    pages.roles=[]
    rights.push(feature('组织人员','模拟目录、账号状态','开通、启停、分配角色','仅限本地模拟人员','模拟管理员'),
      feature('业务角色','权限与成员','调整角色功能','仅限预设业务功能','模拟管理员'))
    return result
  }
  if(status(db,person.id)!=='已启用')return result
  if(person.projectEngineer){
    rights.push(...personalRights(peAccess(db,person)))
    return result
  }
  const {can,source,job:native,visibleBatch,company,sources}=grants(db,person)
  const iq=can
  const guest=[
    ['team','班组工作台','本人及班组进度','检验、转交、维护模板与客诉','按原经办归属办理，不能代签'],
    ['apply','采购特别申请','来料异常报告','提交特别申请','按异常单据申请，不得代替经理复核'],
    ['review','品质经理复核','采购特别申请及关联报告','逐单复核、按条件改判','提前结案须说明原因和处置结果，不得代签工程或 QE 意见']
  ]
  for(const [key,...row] of guest)if(key==='team'?visibleBatch('team',null):can(key))rights.push(feature(...row,source(key)))
  const unrestricted=visibleBatch('inspect',null)
  if(unrestricted)rights.push(feature('检验模板','共用模板','维护检验模板','按原检验模板校验规则',source('inspect')))
  const own=b=>Boolean(person.actor)&&ownerOf(b)===person.actor
  const record=b=>item('IQC',b.id,b.name,statusOf(b),own(b)?'本人经办':'共同待检',b.code+' · '+b.supplier+' · '+b.qty+' 件')
  if(iq('ledger')){
    pages.ledger=batches.filter(b=>workMatches(b,'全部')&&visibleBatch('ledger',b)).map(record)
    tasks.push(...batches.filter(b=>own(b)&&workMatches(b,'全部')&&visibleBatch('inspect',b)).map(record))
    for(const entry of sources('ledger')){
      const edit=sources('inspect').includes(entry)
      const view=entry.id==='manager'?(entry.scope.incoming?'仅采购申请关联批次':'全公司未完成来料批次'):edit?'个人与团队来料批次':'本人批次、共同待检'
      rights.push(feature('来料台账',view,edit?'录入、处置、贴标':'仅查看',edit?'按批次归属及当前状态处理':'查看不授予检验或处置权限',entry.source))
    }
  }
  if(iq('reports')){
    pages.reports=batches.filter(b=>visibleBatch('reports',b)&&b.records.length).map(record)
    const view=company('reports')?'全公司历史检验报告':sources('reports').every(e=>e.id==='manager')?'采购申请关联报告':'模拟检验记录'
    rights.push(feature('历史报告',view,'仅查看','不增加修改或放行资格',source('reports')))
  }
  const mine=projects.filter(p=>['projects','issues','verify'].some(k=>can(k,p)))
  if(can('create'))rights.push(feature('项目管理','项目基础资料','建立项目','按原岗位建项',source('create')))
  const list=[],issues=[],checks=[]
  const grouped=new Map()
  for(const p of mine){
    const role=roleOf(p,person.name)||'授权查阅',name=projectName(p),stage=p.phases[p.stage]
    const operations={projects:'项目',issues:'问题台账',verify:'验证清单',register:'登记',follow:'跟进',close:'验证与结案',manage:'编辑与分配',exportLedger:'导出 / 打印'}
    const byRole=new Map()
    for(const [key,name] of Object.entries(operations)){
      if(!can(key,p))continue
      const origin=source(key,p)
      if(!byRole.has(origin))byRole.set(origin,{views:[],actions:[]})
      const {views,actions}=byRole.get(origin)
      ;(['projects','issues','verify'].includes(key)?views:actions).push(name)
    }
    for(const [origin,{views,actions}] of byRole){
      const row=feature('',views.join('、')||'关联记录',actions.join('、')||'仅查看',
        role==='品质主管'||role==='授权查阅'?'不代替项目 QE 验证或结案':actions.includes('验证与结案')?'须核对措施有效性、验证依据和签核人':'仅限本人参与项目',origin+' · '+role)
      const key=JSON.stringify(row)
      if(!grouped.has(key))grouped.set(key,{row,names:[],role})
      grouped.get(key).names.push(name)
    }
    if(can('projects',p))list.push(item('QE',p.code,name,stage,role,p.group))
    for(const i of atStage(p).list){
      const group=verificationGroup(i,p)
      const entry=item('QE',name,i.title,i.event.status,role,stage+' · '+i.id)
      if(can('issues',p))issues.push(entry)
      if(can('verify',p)&&group){
        checks.push({...entry,state:group})
        if(can('close',p)&&['当前待验证','待确认结案'].includes(group))tasks.push({...entry,state:group})
      }
    }
  }
  for(const {row,names,role} of grouped.values()){
    row.target=role==='授权查阅'&&names.length===projects.length&&['projects','issues','verify'].some(company)
      ? '全公司项目（'+names.length+' 个）' : names.join('\n')
    rights.push(row)
  }
  if(can('projects'))pages.projects=list
  if(can('issues'))pages.issues=issues
  if(can('verify'))pages.verify=checks
  if(!grouped.size&&['projects','issues','verify'].some(k=>can(k)))
    rights.push(feature('QE 项目','暂无关联项目','暂无','需具有对应项目职责',source('projects')||source('issues')||source('verify')))
  if(can('sign')){
    const title=native==='engineering'?'工程':'QE'
    rights.push(feature('来料签核','指定给本人的报告','签署'+title+'意见','工程和 QE 必须由两人签署，不可代签',source('sign')+' · 指定签署人'))
    for(const {batch,task} of tasksFor(batches,person.actor))tasks.push({...record(batch),state:task,scope:'指定 '+title})
  }
  if(can('iqcBoard')){
    for(const id of ['A','B','C','D'])pages[id]=[]
    rights.push(feature('IQC 来料品质','来料品质看板','仅查看','统计样本，不增加业务操作权',source('iqcBoard')))
  }
  if(can('qeBoard')){
    const board=projects.filter(p=>can('qeBoard',p))
    pages.qe=board.map(p=>item('QE',p.code,p.series,p.phases[p.stage],'项目问题看板',''))
    rights.push(feature('QE 项目问题',company('qeBoard')?'全公司项目（'+board.length+' 个）':board.map(p=>p.code).join('、')||'暂无匹配项目','仅查看','看板不授予项目操作权',source('qeBoard')))
  }
  return result
}
