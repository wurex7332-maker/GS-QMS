import { z } from 'zod'

export const profiles={iqc:'IQC 检验员',qe:'QE 工程师',pe:'项目工程',leader:'品质组长',supervisor:'品质主管',
  manager:'品质经理',purchase:'采购',plan:'计划部',engineering:'制工部',design:'设计开发部',production:'生产',warehouse:'仓库'}
const recordAreas={ledger:'来料台账',reports:'历史报告',projects:'我的项目',issues:'问题台账',verify:'验证清单',
  improvement:'本人改善',purchase:'采购特别申请',iqcBoard:'来料品质看板',qeBoard:'项目问题看板'}
const recordOperations={view:'查看',add:'新增',edit:'编辑',inspect:'检验与处置',sign:'签核',close:'结案',
  print:'打印',export:'导出',measure:'实测字段',upload:'关联附件',download:'下载附件'}
export const areas={...recordAreas,templates:'检验模板'}
const templateOps={...recordOperations,maintain:'新建、编辑、复制',raise:'提交来源歧义',resolve:'核实来源歧义'}
const paperOps={...templateOps,paperStart:'本人起检',paperResolve:'核实纸单歧义',calendar:'维护公司日历'}
const draftOps={...paperOps,takeDraft:'接手初检草稿',transferDraft:'指定转交初检'}
export const operations={...draftOps,voidIssue:'作废问题'}
const v4Op=options(draftOps)
export const draftOnly=(op:string)=>op==='takeDraft'||op==='transferDraft'
export const paperOnly=(op:string)=>draftOnly(op)||['paperStart','paperResolve','calendar'].includes(op)
function options<T extends Record<string,string>>(o:T){return z.enum(Object.keys(o) as [keyof T & string,...(keyof T & string)[]])}
const area=options(recordAreas),op=options(recordOperations)
const fullArea=options(areas),fullOp=options(operations),v2Op=options(templateOps),v3Op=options(paperOps)
export type Op=z.infer<typeof fullOp>
export type Area=z.infer<typeof fullArea>
const feature=z.strictObject({area,ops:z.array(op).min(1).max(11)})
export const scope=z.string().regex(/^(project|team|supplier|customer|item|batch|document|workshop|issue):[^\s:]{1,64}$/)
const id=z.uuid().regex(/^[0-9a-f-]+$/)
const member=z.strictObject({person:id,account:id,binding:id,limit:z.array(scope).max(50),
  until:z.iso.datetime().nullable()})
export const role=z.strictObject({id,name:z.string().trim().min(1).max(32),version:z.int().min(0),
  profile:options(profiles),features:z.array(feature).max(9),members:z.array(member).max(500)})
const fullFeature=z.strictObject({area:fullArea,ops:z.array(fullOp).min(1).max(11)})
const fullRole=role.extend({features:z.array(fullFeature).max(10)})
export type Role=z.infer<typeof fullRole>
export type Grant=Pick<Role,'profile'|'features'> & {limit:string[],defaults?:string[]}
const field=z.string().max(1024).optional()
export const fields=z.strictObject({progress:field,decision:field,result:field,defect:field,picture:field,
  measure:field,opinion:field,performance:field})
export const facts=z.strictObject({area,formal:z.boolean(),keys:z.array(scope),fields,
  relations:z.record(id,z.partialRecord(options(profiles),z.array(z.string()))),signed:z.array(id).optional(),
  names:z.record(scope,z.string().trim().min(1).max(120)).optional()})
export type Facts=z.infer<typeof facts>
export const visible=z.strictObject({id,version:z.int().positive(),area,fields})
export const objectRequest=z.strictObject({id,op})
const record=z.strictObject({actor:id,account:id,confirmedBy:id,at:z.string(),before:role.nullable(),after:role,
  cover:z.string().nullable(),requestId:id})
const save=z.strictObject({role,confirmedBy:id,cover:z.enum(['absent','unreachable','peer']).optional(),
  key:z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)})
const roleResult=z.strictObject({id,version:z.int(),requestId:id})
export const deskOutput=z.strictObject({
  menu:z.array(area),
  rights:z.array(z.strictObject({area,ops:z.array(op),source:z.string(),profile:options(profiles),
    limit:z.array(scope),until:z.iso.datetime().nullable()})),
  tasks:z.array(z.strictObject({id,area,op,progress:z.string().optional()}))
})
// Additive endpoints keep the existing role/receipt wire format stable.
const legacyConfigured=role.extend({defaults:z.array(scope).max(50).optional()})
export const configuredRole=fullRole.extend({defaults:legacyConfigured.shape.defaults})
const v4Role=configuredRole.extend({features:z.array(fullFeature.extend({ops:z.array(v4Op).min(1).max(11)})).max(10)})
const v3Role=configuredRole.extend({features:z.array(fullFeature.extend({ops:z.array(v3Op).min(1).max(11)})).max(10)})
const v2Role=configuredRole.extend({features:z.array(fullFeature.extend({ops:z.array(v2Op).min(1).max(11)})).max(10)})
export type ConfiguredRole=z.infer<typeof configuredRole>
// Legacy templates have no defaults field. A reviewed role explicitly stores even an empty default.
export function needsReview(defaults:string[]|undefined,limit:string[]){
  return defaults===undefined&&new Set(limit.map(key=>key.split(':')[0])).size>1
}
// Removing an assignment must not convert the remaining unreviewed assignments.
export function onlyLegacyRemoval(before:ConfiguredRole|undefined,after:ConfiguredRole){
  if(!before||before.defaults!==undefined||after.defaults?.length!==0||
    before.name!==after.name||before.profile!==after.profile||
    before.members.length<=after.members.length||
    JSON.stringify(before.features)!==JSON.stringify(after.features))return false
  const previous=new Map(before.members.map(m=>[m.account,m]))
  return after.members.every(m=>{
    const old=previous.get(m.account)
    return old&&old.binding===m.binding&&old.person===m.person&&old.until===m.until&&
      JSON.stringify(old.limit)===JSON.stringify(m.limit)
  })
}
const names=z.array(z.strictObject({key:scope,label:z.string()}))
const explanation=z.strictObject({name:z.string(),profile:options(profiles),area,
  until:z.iso.datetime().nullable(),range:z.string(),ops:z.array(op),reasons:z.array(z.string()),count:z.int()})
const person=z.strictObject({person:id,account:id,binding:id,name:z.string(),org:z.string(),external:z.string(),masked:z.string()})
const managers=z.array(z.strictObject({person:id,name:z.string()}))
// Change one account's membership and per-role expiry only.
const assignment=z.strictObject({person:id,account:id,binding:id,changes:z.array(z.strictObject({
  id,version:z.int().positive(),wasAssigned:z.boolean(),assigned:z.boolean(),until:member.shape.until
})).min(1).max(500)})
export type Assignment=z.infer<typeof assignment>
const legacyApi={
  assignRoles:{method:'POST',input:assignment.extend(save.omit({role:true}).shape),output:roleResult},
  previewAssignments:{method:'POST',input:assignment,output:z.strictObject({items:z.array(explanation),reasons:z.array(z.string())})},
  roleOptions:{method:'POST',input:z.strictObject({}),output:z.strictObject({names,
    people:z.array(person.extend({paths:z.array(z.string())})),managers,
    roles:z.array(legacyConfigured),history:z.array(record.extend({before:legacyConfigured.nullable(),after:legacyConfigured}))})},
  previewAccess:{method:'POST',input:z.strictObject({account:id,person:id,role:legacyConfigured.optional()}),
    output:z.strictObject({items:z.array(explanation),reasons:z.array(z.string())})},
  myAccess:{method:'POST',input:z.strictObject({}),output:z.strictObject({items:z.array(explanation),masked:z.string(),paths:z.array(z.string())})},
  configureRole:{method:'POST',input:save.extend({role:legacyConfigured,reviewed:z.boolean()}),output:roleResult},
  workbench:{method:'POST',input:z.strictObject({}),output:deskOutput},
  roles:{method:'POST',input:z.strictObject({}),output:z.strictObject({roles:z.array(role),
    people:z.array(person),managers,history:z.array(record)})},
  saveRole:{method:'POST',input:save,output:roleResult},
  roleReceipt:{method:'POST',input:save.pick({key:true}).extend({cancel:z.boolean()}),
    output:z.union([roleResult,z.strictObject({state:z.enum(['unknown','void'])})])},
  records:{method:'POST',input:z.strictObject({area}),output:z.strictObject({rows:z.array(visible)})},
  record:{method:'POST',input:objectRequest,output:visible}
} as const
// Clients that understand template permissions use the extended schemas.
// Record, snapshot and attachment contracts remain limited to business records.
const items=z.array(explanation.extend({area:fullArea,ops:z.array(fullOp)}))
const preview=legacyApi.previewAccess.output.extend({items})
const v4Items=z.array(explanation.extend({area:fullArea,ops:z.array(v4Op)}))
const v4Preview=legacyApi.previewAccess.output.extend({items:v4Items})
const v3Items=z.array(explanation.extend({area:fullArea,ops:z.array(v3Op)}))
const v3Preview=legacyApi.previewAccess.output.extend({items:v3Items})
const oldItems=z.array(explanation.extend({area:fullArea,ops:z.array(v2Op)}))
const oldPreview=legacyApi.previewAccess.output.extend({items:oldItems})
export const permissionApi={
  ...legacyApi,
  assignRolesV2:legacyApi.assignRoles,
  roleOptionsV2:{...legacyApi.roleOptions,output:legacyApi.roleOptions.output.extend({
    roles:z.array(v2Role),history:z.array(record.extend({before:v2Role.nullable(),after:v2Role}))})},
  configureRoleV2:{...legacyApi.configureRole,input:legacyApi.configureRole.input.extend({role:v2Role})},
  previewAccessV2:{...legacyApi.previewAccess,input:legacyApi.previewAccess.input.extend({role:v2Role.optional()}),output:oldPreview},
  previewAssignmentsV2:{...legacyApi.previewAssignments,output:oldPreview},
  myAccessV2:{...legacyApi.myAccess,output:legacyApi.myAccess.output.extend({items:oldItems})},
  assignRolesV3:legacyApi.assignRoles,
  roleOptionsV3:{...legacyApi.roleOptions,output:legacyApi.roleOptions.output.extend({
    roles:z.array(v3Role),history:z.array(record.extend({before:v3Role.nullable(),after:v3Role}))})},
  configureRoleV3:{...legacyApi.configureRole,input:legacyApi.configureRole.input.extend({role:v3Role})},
  previewAccessV3:{...legacyApi.previewAccess,input:legacyApi.previewAccess.input.extend({role:v3Role.optional()}),output:v3Preview},
  previewAssignmentsV3:{...legacyApi.previewAssignments,output:v3Preview},
  myAccessV3:{...legacyApi.myAccess,output:legacyApi.myAccess.output.extend({items:v3Items})},
  assignRolesV4:legacyApi.assignRoles,
  roleOptionsV4:{...legacyApi.roleOptions,output:legacyApi.roleOptions.output.extend({
    roles:z.array(v4Role),history:z.array(record.extend({before:v4Role.nullable(),after:v4Role}))})},
  configureRoleV4:{...legacyApi.configureRole,input:legacyApi.configureRole.input.extend({role:v4Role})},
  previewAccessV4:{...legacyApi.previewAccess,input:legacyApi.previewAccess.input.extend({role:v4Role.optional()}),output:v4Preview},
  previewAssignmentsV4:{...legacyApi.previewAssignments,output:v4Preview},
  myAccessV4:{...legacyApi.myAccess,output:legacyApi.myAccess.output.extend({items:v4Items})},
  assignRolesV5:legacyApi.assignRoles,
  roleOptionsV5:{...legacyApi.roleOptions,output:legacyApi.roleOptions.output.extend({
    roles:z.array(configuredRole),history:z.array(record.extend({before:configuredRole.nullable(),after:configuredRole}))})},
  configureRoleV5:{...legacyApi.configureRole,input:legacyApi.configureRole.input.extend({role:configuredRole})},
  previewAccessV5:{...legacyApi.previewAccess,input:legacyApi.previewAccess.input.extend({role:configuredRole.optional()}),output:preview},
  previewAssignmentsV5:{...legacyApi.previewAssignments,output:preview},
  myAccessV5:{...legacyApi.myAccess,output:legacyApi.myAccess.output.extend({items})},
  workbenchV2:{...legacyApi.workbench,output:deskOutput.extend({menu:z.array(fullArea),
    rights:z.array(deskOutput.shape.rights.element.extend({area:fullArea,ops:z.array(v2Op)}))})}
} as const
export type Change=z.infer<typeof save>

// Exclude impossible post/feature combinations before explaining effective grants.
// Record-specific eligibility remains mandatory even when the area has no records yet.
export function supports(profile:Role['profile'],area:Area,op:Op){
  if(op==='voidIssue')return area==='issues'&&profile==='qe'
  if(draftOnly(op))return area==='ledger'&&(profile==='leader'||profile==='iqc'&&op==='takeDraft')
  if(op==='paperStart'||op==='calendar'||op==='paperResolve')return area==='ledger'&&profile==='leader'
  if(area==='templates')return ['iqc','leader'].includes(profile)&&
    (['view','maintain','raise'].includes(op)||op==='resolve'&&profile==='leader')
  if(op==='maintain'||op==='raise'||op==='resolve')return false
  if(profile==='pe'&&area!=='improvement') return false
  switch(op){
    case 'view':return area!=='improvement'||profile==='pe'
    case 'close':return area==='verify'&&profile==='qe'
    case 'inspect':return (area==='ledger'||area==='reports')&&['iqc','leader'].includes(profile)
    case 'measure':return area==='reports'&&['purchase','production'].includes(profile)
    case 'download':case 'upload':return area==='reports'&&!['plan','warehouse'].includes(profile)
    case 'print':case 'export':return area==='reports'||(area==='issues'&&['qe','supervisor'].includes(profile))
    case 'sign':return area==='reports'&&['engineering','qe','iqc','leader'].includes(profile)
    case 'add':case 'edit':return area==='improvement'&&profile==='pe'||area==='issues'&&profile==='qe'||
      area==='projects'&&['qe','supervisor'].includes(profile)||area==='purchase'&&profile===(op==='add'?'purchase':'manager')
  }
}

// Project assignment uses the issue ledger. Its prerequisite must come from this role.
export function applicable(g:Pick<Grant,'profile'|'features'>,area:Area,op:Op){
  if(op==='voidIssue')return supports(g.profile,area,op)&&g.features.some(f=>f.area==='projects'&&f.ops.includes('view'))
  if(draftOnly(op)){
    const ops=g.features.find(f=>f.area==='ledger')?.ops??[]
    return supports(g.profile,area,op)&&ops.includes('view')&&(ops.includes('inspect')||g.profile==='leader'&&ops.includes('paperStart'))&&
      g.features.some(f=>f.area==='templates'&&f.ops.includes('view'))
  }
  return supports(g.profile,area,op)&&(area!=='projects'||op!=='edit'||
    g.features.some(f=>f.area==='issues'&&f.ops.includes('view')))
}

// 仅核对本角色明确限定的维度。未限定供应商时，不影响按项目和职责查阅。
export function matchesScope(limit:string[],keys:string[]){
  if(!limit.length)return true
  const matched=new Map<string,boolean>()
  for(const key of limit){
    const dimension=key.slice(0,key.indexOf(':'))
    matched.set(dimension,matched.get(dimension)||keys.includes(key))
  }
  return [...matched.values()].every(Boolean)
}

export const reportDetailFields=(profile:Grant['profile'])=>!['plan','warehouse'].includes(profile)

// Facts and responsibility edges are supplied by the owning service, never by the request.
export function project(person:string,grants:Grant[],f:Facts,operation:Op){
  if(operation==='voidIssue')return null
  const out:z.infer<typeof fields>={}
  let allowed=false
  for(const {profile,features,limit,defaults=[]} of grants){
    // A duty in one post never supplies responsibility or action eligibility in another.
    if(!applicable({profile,features},f.area,operation)) continue
    const rel=f.relations[person]?.[profile]??[]
    const feature=features.find(x=>x.area===f.area)
    if(!feature?.ops.includes('view') || !feature.ops.includes(operation)) continue
    if(!matchesScope(defaults,f.keys)||!matchesScope(limit,f.keys)) continue
    const technical=profile==='engineering'||profile==='design'
    const outside=technical||['purchase','production','plan','warehouse'].includes(profile)
    const manager=profile==='manager'
    const own=rel.includes('own')
    const managed=(profile==='leader'&&rel.includes('team'))||
      (profile==='supervisor'&&(rel.includes('team')||rel.includes('project')))
    const cross=!outside && profile!=='pe' && f.formal && rel.includes('linked') &&
      ['ledger','reports'].includes(f.area)
    const direct=outside?rel.includes('responsible'):profile==='pe'?own&&f.area==='improvement':own||managed||manager
    if(!direct && !(cross&&operation==='view')) continue
    if(!f.formal && (!own||outside)) continue
    if(!['view','print','export','download','measure'].includes(operation) && !rel.includes(operation)) continue
    if(operation==='sign' && f.signed?.includes(person)) continue
    if(operation==='close' && !rel.includes('project')) continue
    const detail=reportDetailFields(profile)
    const measurements=!outside||technical||(['production','purchase'].includes(profile)&&feature.ops.includes('measure'))
    if(operation==='measure'&&!measurements) continue
    allowed=true
    const {progress,decision,result,defect,picture,measure,opinion,performance}=f.fields
    Object.assign(out,{progress,decision,result},detail?{defect,picture}:{},measurements?{measure}:{},
      (technical||!outside)&&direct&&rel.includes('opinion')?{opinion}:{},
      !outside&&own&&rel.includes('performance')?{performance}:{})
  }
  return allowed?Object.fromEntries(Object.entries(out).filter(([,v])=>v!==undefined)):null
}
