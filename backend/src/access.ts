import {genericRecords,initialPreviewRows} from './initialAccess.ts'
import {queueCounts} from './qeDecisionView.ts'
import {measureContext,personalTasks} from './qeMeasureAccess.ts'
import {projectPolicy,qeScopeNames} from './qePolicy.ts'
import {readProjects} from './qeStore.ts'
import {scopeNames,explain} from './explain.ts'
import {authority,materialIndex} from './inspectionScope.ts'
import {desk} from './workbench.ts'
import type {Client} from 'pg'
import {hash} from 'node:crypto'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {draftOnly,paperOnly,permissionApi as api,configuredRole,applicable,needsReview,onlyLegacyRemoval,type ConfiguredRole,type Assignment,facts,project,type Role,type Area,type Op} from './permission.ts'

async function templates(db:Client){
  return (await db.query('select body from role_template order by id')).rows.map(r=>configuredRole.parse(r.body))
}
async function eligible(db:Client){
  return (await db.query(`select a.id as account,a.person,a.binding,d.name,d.org,d.external_id as external,
    left(phone,3)||'****'||right(phone,4) as masked from auth_account a join directory_person d
    on d.person_id=a.person where enabled and not inactive order by d.org,d.external_id,a.id`)).rows
}
async function assignments(db:Client,who:Session){
  const account=(await db.query(`select binding from auth_account a join directory_person d on person=person_id
    where a.id=$1 and person=$2 and enabled and not inactive`,[who.account,who.person])).rows[0]
  if(!account || who.restricted) deny(403)
  const roles=await templates(db)
  return roles.flatMap(({id,name,profile,features,version,members,defaults})=>members.filter(m=>
    m.account===who.account && m.person===who.person && m.binding===account.binding &&
    live(m)).map(({limit,until})=>({id,name,profile,features,version,limit,until,defaults})))
}
// All operational callers (including snapshots and attachments) use only effective grants.
export async function grants(db:Client,who:Session){
  return (await assignments(db,who)).filter(g=>!needsReview(g.defaults,g.limit))
}
export async function objects(db:Client,id?:string){
  const rows=await db.query('select id,version,facts from '+genericRecords+(id?' and id=$1':'')+' order by id',id?[id]:[])
  return rows.rows.map(r=>({id:r.id as string,version:r.version as number,facts:facts.parse(r.facts)}))
}
export async function visibleRecords(db:Client,actor:Session,op:Op,area?:Area,id?:string){
  const records=await objects(db,id)
  const active=await grants(db,actor)
  return records.flatMap(row=>{
    if(area && row.facts.area!==area) return []
    const fields=project(actor.person,active,row.facts,op)
    return fields?[{id:row.id,version:row.version,area:row.facts.area,fields}]:[]
  })
}
const unique=(values:string[])=>new Set(values).size===values.length
function validate(next:Role){
  if(!unique(next.members.map(m=>m.account))||!unique(next.features.map(f=>f.area))||
    next.features.some(f=>!f.ops.includes('view')||!unique(f.ops)||f.ops.some(op=>!applicable(next,f.area,op)))||
    next.members.some(m=>m.until && Date.parse(m.until)<=Date.now())) deny(400)
}
function live(m:Role['members'][number]){
  return m.until===null||Date.parse(m.until)>Date.now()
}
async function directory(db:Client){
  const people=await eligible(db)
  const active=new Set(people.map(p=>p.binding))
  const roles=(await templates(db)).map(r=>({...r,members:r.members.filter(m=>live(m)&&active.has(m.binding))}))
  const managers=(await db.query(`select person,name from auth_officer join directory_person
    on person_id=person where kind='quality' and not inactive`)).rows
  // A personnel save is one audited request. Expand its parallel version
  // arrays for the existing per-role history view, retaining the request ID.
  const history=(await db.query(`select actor,account,confirmed_by as "confirmedBy",cover,
    recorded_at as at,prior as before,updated as after,request_id as "requestId"
    from role_history order by recorded_at desc`)).rows.flatMap(r=>{
      const at=r.at.toISOString()
      if(!Array.isArray(r.after))return [{...r,at}]
      return r.after.map((after:ConfiguredRole,i:number)=>({...r,at,before:r.before[i],after}))
    })
  return {people,roles,managers,history}
}
// Derive changes from locked templates, never from client-supplied scopes or members.
async function allNames(db:Client,rows:Parameters<typeof scopeNames>[0]){
  return new Map([...scopeNames(rows),...await qeScopeNames(db)])
}
async function propose(db:Client,actor:Session,cmd:Assignment,extended:number){
  if(cmd.person===actor.person)deny(403)
  if(!unique(cmd.changes.map(c=>c.id)))deny(400)
  const users=await eligible(db)
  const target=users.find(p=>p.person===cmd.person&&p.account===cmd.account&&p.binding===cmd.binding)
  if(!target||users.some(p=>p.person===cmd.person&&p.account!==cmd.account&&p.masked===target.masked))deny(409)
  const roles=await templates(db)
  const rows=await objects(db)
  const names=await allNames(db,rows)
  const updates=cmd.changes.map(c=>{
    const prior=roles.find(r=>r.id===c.id)
    if(!prior||prior.version!==c.version)deny(409)
    if(extended<5&&prior.features.some(f=>f.ops.includes('voidIssue')))deny(409)
    if(extended<4&&prior.features.some(f=>f.ops.some(draftOnly)))deny(409)
    if(extended<3&&hasPaper(prior))deny(409)
    if(!extended&&prior.features.some(f=>f.area==='templates'))deny(409)
    const current=prior.members.filter(m=>live(m)&&users.some(p=>p.binding===m.binding))
    if(current.some(m=>m.person===actor.person))deny(403)
    const old=current.find(m=>m.account===cmd.account)
    if(!!old!==c.wasAssigned)deny(409)
    if(!c.assigned&&(!old||c.until!==null))deny(400)
    if(c.assigned){
      if(!prior.features.length||current.some(m=>needsReview(prior.defaults,m.limit)))deny(409)
      if([...(prior.defaults??[]),...(old?.limit??[])].some(k=>!names.has(k)))deny(409)
    }
    const members=current.filter(m=>m.account!==cmd.account)
    if(c.assigned)members.push({account:cmd.account,person:cmd.person,binding:cmd.binding,
      limit:old?.limit??[],until:c.until})
    const updated={...prior,members,version:prior.version+1}
    if(members.length>500)deny(400)
    if(c.assigned)validate(updated)
    return {prior,updated}
  })
  return {roles,updates,rows}
}

function withoutVoid<T extends {features:Role['features']}>(r:T){
  return {...r,features:r.features.map(f=>({...f,ops:f.ops.filter(o=>o!=='voidIssue')}))}
}
function withoutDraft<T extends {features:Role['features']}>(r:T){
  return {...r,features:r.features.map(f=>({...f,ops:f.ops.filter(o=>!draftOnly(o))}))}
}
function hasPaper(role:Role){
  return role.features.some(f=>f.ops.some(paperOnly))
}
function withoutPaper<T extends {features:Role['features']}>(r:T){
  return {...r,features:r.features.map(f=>({...f,ops:f.ops.filter(o=>!paperOnly(o))}))}
}
function withoutTemplates<T extends {features:Role['features']}>(r:T){
  return {...r,features:withoutPaper(r).features.filter(f=>f.area!=='templates')}
}
async function describe(db:Client,person:string,account:string,roles:Parameters<typeof explain>[1],rows:Parameters<typeof explain>[2],extended:number){
  if(roles.some(g=>g.features.some(f=>f.area==='reports'&&f.ops.includes('view'))))
    rows=rows.concat(await initialPreviewRows(db,person,account,roles))
  if(roles.some(g=>g.features.some(f=>f.area==='purchase'))){
    // Report readers also use grants. Load the optional projection after module initialization.
    const {purchasePreview}=await import('./flow03Read.ts')
    rows=rows.concat(await purchasePreview(db,person,account,roles))
  }
  if(extended<5)roles=roles.map(withoutVoid)
  if(!extended)return explain(person,roles.map(withoutTemplates),rows)
  const codes=roles.some(r=>r.features.some(f=>f.area==='templates'))?
    (await db.query(materialIndex)).rows.map(r=>String(r.code)):[]
  if(extended<3)return explain(person,roles.map(withoutPaper),rows,codes)
  if(extended===3)roles=roles.map(withoutDraft)
  const sites=await db.query('select r.role_id,s.name from iqc_site_role r join iqc_site s on s.code=r.site order by s.code')
  const hasPE=roles.some(g=>g.profile==='pe')
  if(!hasPE&&!roles.some(g=>g.features.some(f=>f.area==='projects')))return explain(person,roles,rows,codes,sites.rows)
  const policy=await projectPolicy(db,person,account)
  const projects=await readProjects(db)
  const names=await qeScopeNames(db)
  const ids=projects.filter(p=>roles.some(g=>policy.issues(g,p,'view'))).map(p=>p.id)
  const counts=new Map<string,number>(ids.length?(await db.query(
    'select project,count(*)::int n from qe_effective_issue where project=any($1::uuid[]) group by project',[ids]
  )).rows.map(r=>[r.project,r.n]):[])
  const checks=await queueCounts(db,projects.filter(p=>roles.some(g=>policy.decision(g,p,'view'))))
  const pe=hasPE?await measureContext(db,{person,account}):null
  const assigned=new Map<typeof roles[number],Awaited<ReturnType<typeof personalTasks>>>()
  if(pe)for(const g of roles)if(g.profile==='pe')assigned.set(g,await personalTasks(db,pe,[g],projects))
  return roles.flatMap(g=>explain(person,[g],rows,codes,sites.rows,names).map(item=>{
    if(item.area==='improvement'&&assigned.has(g)){
      const tasks=assigned.get(g)!
      const ops:Op[]=tasks.length?['view']:[]
      if(tasks.some(t=>t.add))ops.push('add')
      if(tasks.some(t=>t.edit&&t.state.items.length))ops.push('edit')
      const reasons=item.reasons.filter(s=>!s.endsWith('未满足办理条件')&&
        !['暂无接入记录','无符合职责与范围的记录'].includes(s))
      reasons.push(tasks.length?'仅本人当前指派或在用措施':'当前范围暂无本人改善事项')
      return {...item,count:tasks.length,ops,reasons}
    }
    if(item.area==='verify'){
      const visible=projects.filter(p=>policy.decision(g,p,'view'))
      if(!visible.length)return item
      const ops=new Set<Op>(item.ops)
      ops.add('view')
      if(visible.some(p=>policy.decision(g,p,'verify')&&policy.decision(g,p,'close')))ops.add('close')
      const reasons=item.reasons.filter(s=>!['暂无接入记录','无符合职责与范围的记录'].includes(s)&&
        !(ops.has('close')&&s==='结案未满足办理条件'))
      if(ops.has('close'))reasons.push('仅项目主负责或协助 QE 办理，结案另核本次在用措施')
      const count=visible.reduce((n,p)=>n+(checks.get(p.id)??0),item.count)
      return {...item,count,ops:[...ops],reasons}
    }
    if(item.area==='issues'){
      const visible=projects.filter(p=>policy.issues(g,p,'view'))
      if(!visible.length)return item
      const ops=new Set<Op>(item.ops)
      ops.add('view')
      for(const op of ['add','edit','voidIssue','export','print'] as const)if(visible.some(p=>policy.issues(g,p,op)))ops.add(op)
      const reasons=item.reasons.filter(s=>!['暂无接入记录','无符合职责与范围的记录'].includes(s)&&
        !(ops.has('add')&&s==='新增未满足办理条件')&&!(ops.has('edit')&&s==='编辑未满足办理条件')&&!(ops.has('voidIssue')&&s==='作废问题未满足办理条件')&&
        !(ops.has('export')&&s==='导出未满足办理条件')&&!(ops.has('print')&&s==='打印未满足办理条件'))
      if(ops.has('voidIssue'))reasons.push('仅主负责或协助 QE 可整项作废，含已结案问题，保留历史')
      if(visible.some(p=>policy.issues(g,p,'manage')))reasons.push('可在获授权管理的项目维护共享栏位')
      const count=visible.reduce((n,p)=>n+(counts.get(p.id)??0),item.count)
      return {...item,ops:[...ops],count,reasons}
    }
    if(item.area!=='projects')return item
    const visible=projects.filter(p=>policy.allows(g,p,'view'))
    const ops:Op[]=item.count||visible.length?['view']:[]
    if(policy.create(g))ops.push('add')
    if(visible.some(p=>policy.allows(g,p,'edit')))ops.push('edit')
    const reasons=item.reasons.filter(s=>!s.endsWith('未满足办理条件')&&(!visible.length||
      !['暂无接入记录','无符合职责与范围的记录'].includes(s)))
    if(ops.includes('edit'))reasons.push(g.profile==='qe'?'仅主负责可维护，不能更换主负责':'限所辖项目，可调整主负责')
    return {...item,count:item.count+visible.length,ops,reasons}
  }))
}

async function previewChanges(db:Client,actor:Session,cmd:Assignment,extended:number){
  const {roles,updates,rows}=await propose(db,actor,cmd,extended)
  const grants=roles.flatMap(r=>{
    const role=updates.find(u=>u.updated.id===r.id)?.updated??r
    return role.members.filter(m=>m.account===cmd.account&&m.person===cmd.person&&m.binding===cmd.binding&&live(m))
      .map(m=>({...role,limit:m.limit,until:m.until}))
  })
  const items=await describe(db,cmd.person,cmd.account,grants,rows,extended)
  return {items,reasons:items.length?[]:['当前账号没有有效功能授权']}
}

export async function access(db:Client,actor:Session,kind:keyof typeof api,input:unknown,requestId:string){
  const extended=kind.endsWith('V5')?5:kind.endsWith('V4')?4:kind.endsWith('V3')?3:kind.endsWith('V2')?2:0
  if(kind==='myAccess'||kind==='myAccessV2'||kind==='myAccessV3'||kind==='myAccessV4'||kind==='myAccessV5'){
    const rows=await objects(db)
    const items=await describe(db,actor.person,actor.account,await assignments(db,actor),rows,extended)
    const row=(await db.query(`select left(phone,3)||'****'||right(phone,4) as masked,
      array(select path from directory_membership where person_id=$2 order by path) as paths
      from auth_account where id=$1 and person=$2`,[actor.account,actor.person])).rows[0]
    return {...row,items}
  }
  if(kind==='workbench'||kind==='workbenchV2'){
    const rows=await objects(db)
    const active=(await grants(db,actor)).map(withoutVoid)
    return desk(actor.person,active.map(g=>extended&&authority([g]).read?withoutPaper(g):withoutTemplates(g)),rows)
  }
  if(kind==='records'){
    const {area}=api.records.input.parse(input)
    return {rows:await visibleRecords(db,actor,'view',area)}
  }
  if(kind==='record'){
    const {id,op}=api.record.input.parse(input)
    const rows=await visibleRecords(db,actor,op,undefined,id)
    if(!rows.length) deny(403)
    return rows[0]
  }
  if(!actor.duty) deny(403)
  if(kind==='roleOptions'||kind==='roleOptionsV2'||kind==='roleOptionsV3'||kind==='roleOptionsV4'||kind==='roleOptionsV5'){
    const {roles,history,people,managers}=await directory(db)
    const paths=(await db.query('select person_id,array_agg(path order by path) as paths from directory_membership group by person_id')).rows
    const departments=new Map(paths.map(row=>[row.person_id,row.paths]))
    const names=Array.from(await allNames(db,await objects(db)),([key,label])=>({key,label}))
    const projectRole=(r:ConfiguredRole)=>{
      if(extended===5)return r
      const role=withoutVoid(r)
      return extended===4?role:extended===3?withoutDraft(role):extended?withoutPaper(role):withoutTemplates(role)
    }
    return {names,roles:roles.map(projectRole),
      history:history.map(h=>({...h,before:h.before?projectRole(h.before):null,after:projectRole(h.after)})),
      managers,people:people.map(p=>({...p,paths:departments.get(p.person)??[]}))}
  }
  if(kind==='previewAccess'||kind==='previewAccessV2'||kind==='previewAccessV3'||kind==='previewAccessV4'||kind==='previewAccessV5'){
    const {account,person,role}=api[kind].input.parse(input)
    const target=(await eligible(db)).find(p=>p.account===account&&p.person===person)
    if(!target)return {items:[],reasons:['账号未启用或绑定失效']}
    const member=role?.members.find(m=>m.account===account&&m.person===person&&m.binding===target.binding)
    if(role&&(!member||!live(member)))return {items:[],reasons:[member?'授权已过期':'未分配给此账号']}
    const list=role&&member?[{...role,limit:member.limit,until:member.until}]:
      await assignments(db,{...actor,person,account})
    const items=await describe(db,person,account,list,await objects(db),extended)
    return {items,reasons:items.length?[]:['当前账号没有有效功能授权']}
  }
  if(kind==='roles'){
    const d=await directory(db)
    const legacy=({defaults:_,...r}:ConfiguredRole)=>withoutTemplates(withoutVoid(r))
    return {...d,roles:d.roles.map(legacy),history:d.history.map(h=>({...h,before:h.before?legacy(h.before):null,after:legacy(h.after)}))}
  }
  if(kind==='previewAssignments'||kind==='previewAssignmentsV2'||kind==='previewAssignmentsV3'||kind==='previewAssignmentsV4'||kind==='previewAssignmentsV5')return previewChanges(db,actor,api[kind].input.parse(input),extended)
  const batch=kind==='assignRoles'||kind==='assignRolesV2'||kind==='assignRolesV3'||kind==='assignRolesV4'||kind==='assignRolesV5'?api[kind].input.parse(input):null
  const scoped=kind==='configureRole'||kind==='configureRoleV2'||kind==='configureRoleV3'||kind==='configureRoleV4'||kind==='configureRoleV5'?api[kind].input.parse(input):null
  const cmd=batch??scoped??(kind==='saveRole'?api.saveRole.input.parse(input):null)
  const ref=cmd??api.roleReceipt.input.parse(input)
  if(ref.key.split('.')[0]!==actor.epoch) deny(409)
  const digest=hash('sha256',JSON.stringify(cmd))
  const tuple=[actor.person,ref.key]
  const old=(await db.query(`select * from role_history where actor=$1 and request_key=$2`,tuple)).rows[0]
  if(old){
    if(old.account!==actor.account) deny(403)
    if(cmd && digest!==old.digest) deny(409)
    const first=Array.isArray(old.updated)?old.updated[0]:old.updated
    return {id:first.id,version:first.version,requestId:old.request_id}
  }
  if((await db.query("select 1 from operation_receipt where person=$1 and operation='role' and request_key=$2",tuple)).rowCount){
    if(cmd) deny(409)
    return {state:'void'}
  }
  if(!cmd){
    if(!('cancel' in ref && ref.cancel)) return {state:'unknown'}
    await db.query("insert into operation_receipt(person,operation,request_key,state) values($1,'role',$2,'void')",tuple)
    return {state:'void'}
  }
  const {confirmedBy,cover}=cmd
  if(!(await db.query(`select 1 from auth_officer join directory_person on person_id=person
    where person=$1 and kind='quality' and not inactive`,[confirmedBy])).rowCount) deny(403)
  if('changes' in cmd){
    if(actor.duty==='backup'){
      if(!cover)deny(403)
      if(cover==='peer'&&!(await db.query("select 1 from auth_account where duty='primary' and person=$1",[cmd.person])).rowCount)deny(403)
    }else if(cover)deny(400)
    const {updates}=await propose(db,actor,cmd,extended)
    for(const {updated} of updates){
      await db.query('update role_template set body=$2 where id=$1',[updated.id,updated])
    }
    await db.query(`insert into role_history(request_id,actor,account,request_key,digest,confirmed_by,cover,prior,updated)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[requestId,actor.person,actor.account,cmd.key,digest,confirmedBy,cover,
        JSON.stringify(updates.map(u=>u.prior)),JSON.stringify(updates.map(u=>u.updated))])
    const {id,version}=updates[0].updated
    return {id,version,requestId}
  }
  const next=cmd.role
  const current=await templates(db)
  const prior=current.find(r=>r.id===next.id)
  if((prior?.version??0)!==next.version) deny(409)
  const users=await eligible(db)
  // An older form cannot round-trip the independent template grant.
  if(extended<5&&prior?.features.some(f=>f.ops.includes('voidIssue')))deny(409)
  if(extended<4&&prior?.features.some(f=>f.ops.some(draftOnly)))deny(409)
  if(extended<3&&prior&&hasPaper(prior))deny(409)
  if(!extended&&prior?.features.some(f=>f.area==='templates'))deny(409)
  const previous=prior?.members.filter(m=>live(m)&&users.some(p=>p.binding===m.binding))??[]
  if([...next.members,...previous].some(m=>m.person===actor.person)) deny(403)
  if(actor.duty==='backup'){
    if(!cover) deny(403)
    if(cover==='peer' && !(await db.query("select 1 from auth_account where duty='primary' and person=any($1::uuid[])",
      [[...previous,...next.members].map(m=>m.person)])).rowCount) deny(403)
  }else if(cover) deny(400)
  validate(next)
  const held=previous.some(m=>needsReview(prior?.defaults,m.limit))
  const removeOnly=held&&prior&&scoped&&onlyLegacyRemoval({...prior,members:previous},scoped.role)
  if(held&&!removeOnly&&!scoped?.reviewed)deny(409)
  if(!scoped&&(prior?.defaults!==undefined||next.members.some(m=>needsReview(undefined,m.limit))))deny(409)
  const limits=[...(scoped?.role.defaults??[]),...next.members.flatMap(m=>m.limit),
    ...(prior?.defaults??[]),...previous.flatMap(m=>m.limit)]
  if(!removeOnly&&limits.length){
    const names=await allNames(db,await objects(db))
    if(limits.some(k=>!names.has(k)))deny(409)
  }
  if(scoped&&!scoped.role.defaults)deny(400)
  if(next.members.some(m=>!users.some(p=>m.person===p.person && m.account===p.account && m.binding===p.binding))) deny(409)
  if(current.some(r=>r.id!==next.id&&r.name.toLowerCase()===next.name.toLowerCase())) deny(409)
  const updated={...next,version:next.version+1}
  if(removeOnly)delete (updated as ConfiguredRole).defaults
  await db.query('insert into role_template values($1,$2) on conflict(id) do update set body=excluded.body',[next.id,updated])
  await db.query(`insert into role_history(request_id,actor,account,request_key,digest,confirmed_by,cover,prior,updated)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[requestId,actor.person,actor.account,ref.key,digest,confirmedBy,cover,prior,updated])
  return {id:next.id,version:updated.version,requestId}
}
