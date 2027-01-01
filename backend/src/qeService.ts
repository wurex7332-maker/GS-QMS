import {randomUUID,hash} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {lockRequest} from './operations.ts'
import {qeApi,type QeAction,type Project} from './qeContract.ts'
import {projectPolicy} from './qePolicy.ts'
import {readProjects,advance,revise,persist} from './qeStore.ts'

const members=(p:Project)=>[p.lead,...p.assist]
export async function handleQe(db:Client,actor:Session,kind:QeAction,input:unknown,requestId:string){
  const cmd=qeApi[kind].input.parse(input)
  const {person,account}=actor
  const active=await grants(db,actor)
  const policy=await projectPolicy(db,person,account)
  const {allows,names,create}=policy
  const can=(p:Project,op:'view'|'edit')=>active.filter(g=>allows(g,p,op))
  const find=async(id:string)=>{
    const p=(await readProjects(db,id))[0]
    if(!p||!can(p,'view').length)deny(403)
    return p
  }
  const self=active.some(g=>g.profile==='qe'&&create(g))
  const assign=active.some(g=>g.profile==='supervisor'&&create(g))
  if(!('key' in cmd)){
    if(!('id' in cmd)){
      if(!active.some(g=>g.features.some(f=>f.area==='projects'&&f.ops.includes('view'))))deny(403)
      const projects=await readProjects(db)
      const rows=projects.flatMap(project=>{
        const view=can(project,'view')
        if(!view.length)return []
        const edit=can(project,'edit')
        // A read-only supervisor can see the team. Another post's view cannot extend it.
        return [{project,supervised:view.some(g=>g.profile==='supervisor'),
          edit:!!edit.length,transfer:edit.some(g=>g.profile==='supervisor'),members:names(members(project))}]
      })
      const groups=[...new Set(rows.map(r=>r.project.group))]
      return {rows,self,assign,groups}
    }
    const p=cmd.id?await find(cmd.id):null
    if(kind==='qeHistory'){
      if(!p)deny(400)
      const events=(await db.query(`select project id,version,action,request_id as "requestId",snapshot,members,
        author,recorded_at from qe_event where project=$1 order by version desc`,[p.id])).rows
      return {events:events.map(({recorded_at,...e})=>({...e,state:'done',at:recorded_at.toISOString()}))}
    }
    const roles=p?can(p,'edit'):active.filter(create)
    if(!roles.length)deny(403)
    const leaders=policy.qualified.filter(lead=>{
      const proposal={id:p?.id??'',lead,assist:[]}
      return policy.eligible(lead,proposal)&&roles.some(g=>allows(g,proposal,p?'edit':'add'))
    })
    const candidates=new Set<string>()
    for(const lead of leaders)for(const id of policy.candidates({id:p?.id??'',lead,assist:[]})){
      const scope={id:p?.id??'',lead:id,assist:[]}
      if(roles.some(g=>g.profile==='qe'||allows(g,scope,p?'edit':'add')))candidates.add(id)
    }
    return {leaders:names(leaders),candidates:names([...candidates])}
  }
  if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
  const who=[person,account,cmd.key]
  await lockRequest(db,['qe',...who])
  const old=(await db.query('select * from qe_event where actor=$1 and account=$2 and request_key=$3',who)).rows[0]
  const digest=hash('sha256',JSON.stringify([kind,cmd]))
  if(old?.project){
    const p=await find(old.project)
    if(!active.some(g=>g.id===old.role_id&&allows(g,p,old.action==='qeCreate'?'add':'edit')))deny(403)
    if(!('cancel' in cmd)&&digest!==old.digest)deny(409)
    return {state:'done',id:p.id,action:old.action,version:old.version,requestId:old.request_id}
  }
  if('cancel' in cmd){
    if(!active.some(g=>g.features.some(f=>f.area==='projects'&&f.ops.some(o=>o==='add'||o==='edit'))))deny(403)
    if(old)return {state:'void'}
    if(!cmd.cancel)return {state:'unknown'}
    await db.query(`insert into qe_event(actor,account,request_key,request_id,author,action)
      values($1,$2,$3,$4,$5,'void')`,[...who,requestId,actor.name])
    return {state:'void'}
  }
  if(old)deny(409)
  const prior='id' in cmd?await find(cmd.id):undefined
  const roles=prior?can(prior,'edit'):active.filter(create)
  if(!roles.length)deny(403)
  if(prior&&'id' in cmd&&(cmd.version!==prior.version||cmd.membersVersion!==prior.membersVersion||
    cmd.stageVersion!==prior.stageVersion))deny(409)
  if(prior&&(kind==='qeAdvance'||kind==='qeAdvanceOpen')){
    // Only open issues require confirmation on a phase transition.
    const count=(await db.query('select count(*)::int as n from qe_effective_issue where project=$1 and closed_at is null',[prior.id])).rows[0].n
    if(count!==('confirmedOpen' in cmd?cmd.confirmedOpen:0))deny(409)
  }
  const action=kind==='qeAdvanceOpen'?'qeAdvance':kind
  const p='project' in cmd?await revise(db,prior?.id??randomUUID(),cmd.project,prior):await advance(db,prior!)
  const operation=prior?'edit':'add'
  const role=roles.find(g=>allows(g,p,operation)&&
    (g.profile!=='supervisor'||p.assist.every(id=>prior?.assist.includes(id)||allows(g,{...p,lead:id},operation))))
  if(!role)deny(403)
  if('project' in cmd){
    const candidates=policy.candidates(p)
    if(members(p).some(id=>!candidates.includes(id)))deny(403)
  }
  await persist(db,p,prior)
  const live=(await grants(db,actor)).find(g=>g.id===role.id&&allows(g,p,operation))
  if(!live||prior&&!allows(live,prior,'edit'))deny(403)
  if('project' in cmd&&members(p).some(id=>!policy.eligible(id,p)))deny(403)
  await db.query(`insert into qe_event(actor,account,request_key,request_id,author,action,project,
    version,digest,role_id,role_version,snapshot,members)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [...who,requestId,actor.name,action,p.id,p.version,digest,role.id,role.version,p,JSON.stringify(names(members(p)))])
  return {state:'done',action,requestId,id:p.id,version:p.version}
}
