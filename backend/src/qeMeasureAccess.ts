import type {Client} from 'pg'
import {configuredRole,type Grant} from './permission.ts'
import type {Project} from './qeContract.ts'
import type {Session} from './authContract.ts'
import type {MeasureState,Owner} from './qeIssueContract.ts'
import {peScope,owns,active,summary} from './qeMeasureRules.ts'
import {deny} from './authRoutes.ts'

type Bound={person:string,account:string,ref:string,name:string,external:string,masked:string}
type Source=Grant & {until:string|null}
export type Context=Awaited<ReturnType<typeof measureContext>>
export async function measureContext(db:Client,actor:Pick<Session,'person'|'account'>){
  const {rows}=await db.query<{person:string,team:string}>('select person,team from qe_team_member')
  const keys=(p:Project)=>['project:'+p.id,...rows.filter(t=>t.person===p.lead).map(t=>'team:'+t.team)]
  const binding=(await db.query<Bound>(`select a.binding ref,a.id account,a.person,d.name,d.external_id as external,
    right(a.phone,4) masked from auth_account a join directory_person d on a.person=d.person_id
    where a.enabled and not d.inactive and a.valid_until is null and a.id=$1 and a.person=$2`,[actor.account,actor.person])).rows[0]
  return {keys,binding}
}

// Only accounts whose own valid PE role covers this project are assignable.
export async function ownerOptions(db:Client,keys:string[]){
  const accounts=await db.query<Bound>(`select a.binding ref,a.id account,a.person,d.name,d.external_id as external,
    right(a.phone,4) masked from auth_account a join directory_person d on a.person=d.person_id
    where a.enabled and not d.inactive and a.valid_until is null order by d.name,a.binding`)
  const permitted=new Map<string,{add:boolean,edit:boolean}>()
  const byRef=new Map(accounts.rows.map(a=>[a.ref,a]))
  for(const row of (await db.query("select body from role_template where body->>'profile'='pe'")).rows){
    const role=configuredRole.parse(row.body)
    for(const m of role.members){
      const g={...role,limit:m.limit,until:m.until}
      const seat=byRef.get(m.binding)
      if(!seat||seat.person!==m.person||seat.account!==m.account)continue
      const prior=permitted.get(m.binding)
      const add=peScope(g,keys,'add'),edit=peScope(g,keys,'edit')
      if(add||edit)permitted.set(m.binding,{add:add||!!prior?.add,edit:edit||!!prior?.edit})
    }
  }
  return accounts.rows.filter(a=>permitted.has(a.ref)).map(({ref,name,external,masked})=>
    ({ref,name,label:name+' · '+external+' · 尾号 '+masked,...permitted.get(ref)!}))
}

export function personalState(state:MeasureState,ref:string):MeasureState{
  return {assigned:state.assigned?.ref===ref?state.assigned:null,category:state.category,
    reasons:state.reasons.filter(r=>r.ref===ref),items:active(state).filter(a=>a.owner?.ref===ref)}
}

export async function personalTasks(db:Client,ctx:Context,roles:Source[],projects:Project[]){
  const ref=ctx.binding?.ref
  const scopes=projects.map(p=>({p,keys:ctx.keys(p)}))
  const visible=()=>scopes.filter(({keys})=>ref&&roles.some(g=>peScope(g,keys,'view')))
  const ids=visible().map(({p})=>p.id)
  if(!ids.length)return []
  const {rows}=await db.query(`select i.project,i.id as issue,i.number,i.version,i.occurrence as ordinal,
    stage.phase,entry.snapshot,measures.body from qe_effective_issue i
    join qe_occurrence stage on stage.issue=i.id and stage.ordinal=i.occurrence
    join lateral (select snapshot from qe_issue_event e where e.issue=i.id and e.ordinal=i.occurrence
      and e.action in ('create','edit','repeat') order by version desc limit 1) entry on true
    join lateral (select body from qe_measure_event e where e.issue=i.id and e.ordinal=i.occurrence
      and e.version is not null order by version desc limit 1) measures on true
    where i.closed_at is null and i.project=any($1::uuid[]) order by i.project,i.number`,[ids])
  return visible().flatMap(({p,keys})=>rows.filter(r=>r.project===p.id&&owns(r.body,ref)).map(r=>{
    const state=personalState(r.body,ref)
    return {id:p.id,project:p.name+' · '+p.spec,projectVersion:p.version,issue:r.issue,ordinal:r.ordinal,number:r.number,
    phase:p.phases.find(s=>s.id===r.phase)!.name,description:r.snapshot.description,images:r.snapshot.images,
    category:r.snapshot.category,grade:r.snapshot.grade,expected:r.version,state,timing:summary(state),
    add:roles.some(g=>peScope(g,keys,'add')),edit:roles.some(g=>peScope(g,keys,'edit'))
  }}))
}

export async function resolveOwner(db:Client,keys:string[],value:{ref:string}|{name:string}|null|undefined,
  previous:Owner|null,op:'add'|'edit'):Promise<Owner|null>{
  if(value===undefined)return previous
  if(value===null)return null
  if('name' in value)return {ref:null,name:value.name}
  if(previous?.ref===value.ref)return previous
  const option=(await ownerOptions(db,keys)).find(o=>o.ref===value.ref&&o[op])
  if(!option)deny(409)
  return {ref:option.ref,name:option.name}
}
