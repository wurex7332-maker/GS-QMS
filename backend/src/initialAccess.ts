import type {Client} from 'pg'
import type {grants} from './access.ts'
import {facts,project,type Facts,type Grant} from './permission.ts'
import type {Sheet} from './paperContract.ts'
import {currentRule} from './flow02Rules.ts'
import {signingGrant} from './flow01Rules.ts'
import {assignedSeats} from './flow01Duty.ts'
import {normalize} from './inspectionScope.ts'
import type {InitialHeader,InitialSnapshot} from './initialContract.ts'

type Roles=Awaited<ReturnType<typeof grants>>
type Reader={person:string,account:string}
type Relation=Reader & {role:string,seat:string}
export type RecordRow=InitialHeader & {paper:Sheet,actor:string,snapshot:InitialSnapshot,access:unknown,duties:Relation[]}
export const source=` from iqc_initial_report r left join access_object a on a.id=r.id`
export const selectReport=`select a.facts as access,
  array(select jsonb_build_object('person',l.person,'account',l.account,'seat',l.seat,'role',l.role_id)
    from iqc_flow_link l where l.report=r.id) as duties,r.id,r.batch,r.actor,r.inspector,r.submitted_at as submitted,
  r.handoff as status,r.conclusion as decision,r.snapshot->'paper' as paper,
  r.snapshot->>'number' as number,r.snapshot->>'name' as name,r.snapshot->>'siteName' as "siteName"`

// A report's matching access_object supplies relationship evidence only.
// It must not also surface as an independent generic record or export.
export const genericRecords=`access_object a where not exists (
  select 1 from iqc_initial_report r where r.id=a.id and a.facts->>'area'='reports')`

export function reportFacts({person,account}:Reader,r:RecordRow,role:Grant & {id?:string}):Facts{
  const p=r.paper
  const doc='document:'+r.id
  const external=facts.safeParse(r.access)
  const link=external.success&&external.data.area==='reports'&&external.data.formal&&
    external.data.keys.includes(doc)&&external.data.keys.every(k=>!k.startsWith('document:')||k===doc)?external.data:null
  // The immutable report is authoritative for its own identity and scope.
  const extra=link?.keys.filter(k=>!/^(item|batch|document|supplier):/.test(k))??[]
  const keys=[doc,'batch:'+r.batch,'item:'+normalize(p.code),...extra]
  if(p.supplierId)keys.push('supplier:'+p.supplierId)
  const relations={...link?.relations[person]}
  for(const k of Object.keys(relations) as (keyof typeof relations)[]){
    relations[k]=relations[k]?.filter(v=>v!=='own')
  }
  if(person===r.actor){
    for(const profile of ['iqc','leader'] as const)
      relations[profile]=[...relations[profile]??[],'own']
  }
  for(const duty of r.duties){
    if(duty.person!==person||duty.account!==account||duty.role!==role.id)continue
    if(duty.seat==='take'){
      if(!['leader','iqc'].includes(role.profile)||!role.features.some(f=>f.area==='ledger'&&
        f.ops.includes('view')&&f.ops.includes('inspect')&&f.ops.includes('takeDraft')))continue
    }else if(duty.seat!==role.profile||!role.features.some(f=>f.area==='reports'&&f.ops.includes('sign')))continue
    const profile=role.profile
    relations[profile]=[...relations[profile]??[],profile==='engineering'?'responsible':'linked']
  }
  return {area:'reports',formal:true,keys,relations:{[person]:relations},
    fields:{decision:r.decision,measure:'read',picture:'read',defect:'read'}}
}

export async function initialPreviewRows(db:Client,person:string,account:string,roles:(Grant & {id?:string,until:string|null})[]){
  const rows=await db.query<RecordRow>(selectReport+source)
  const seats=roles.some(g=>g.features.some(f=>f.area==='reports'&&f.ops.includes('sign')))?
    await assignedSeats(db,{person,account}):[]
  const pending=new Map(seats.filter(currentRule).map(s=>[[s.report,s.role,s.profile].join(':'),s]))
  const limits=new Set(roles.flatMap(r=>[...r.limit,...r.defaults??[]]).filter(k=>k.startsWith('item:')))
  return rows.rows.flatMap(row=>roles.filter(g=>g.features.some(f=>f.area==='reports')).map(g=>{
    const facts=reportFacts({person,account},row,g)
    // Only this account's still-open, named seat is a direct signing duty.
    // No external relationship or linked history can create that operation.
    const relations=facts.relations[person]
    const own=(relations[g.profile]??[]).filter(op=>op!=='sign')
    const seat=pending.get([row.id,g.id,g.profile].join(':'))
    if(seat&&signingGrant(g,seat,seat)){
      own.push('sign',g.profile==='engineering'?'responsible':'own')
    }
    relations[g.profile]=own
    for(const key of limits)if(normalize(key.slice(5))===normalize(row.paper.code))facts.keys.push(key)
    return {facts,onlyRole:g.id}
  }))
}

// Linked report access alone never confers internal opinion access.
// Reuse D1 field projection per role, adding only verified direct duties.
export function mayReadOpinions(reader:Reader,roles:Roles,r:RecordRow){
  return roles.some(g=>{
    const facts=reportFacts(reader,r,g)
    const relation=facts.relations[reader.person][g.profile]??[]
    const pinned=r.duties.some(d=>d.role===g.id&&d.person===reader.person&&d.account===reader.account&&
      (d.seat===g.profile&&g.features.some(f=>f.area==='reports'&&f.ops.includes('sign'))||
        d.seat==='take'&&['iqc','leader'].includes(g.profile)&&
        g.features.some(f=>f.area==='ledger'&&f.ops.includes('inspect')&&f.ops.includes('takeDraft'))))
    const local=pinned||relation.includes('own')||g.profile==='manager'||
      (g.profile==='leader'||g.profile==='supervisor')&&relation.includes('team')||
      g.profile==='supervisor'&&relation.includes('project')
    if(local)facts.relations[reader.person][g.profile]=[...relation,'opinion',...(pinned?['own']:[])]
    facts.fields.opinion='read'
    return !!project(reader.person,[canonicalRole(g)],facts,'view')?.opinion
  })
}

function canonicalRole(g:Roles[number]){
  const keys=(limits:string[])=>limits.map(k=>k.startsWith('item:')?'item:'+normalize(k.slice(5)):k)
  return {...g,limit:keys(g.limit),defaults:keys(g.defaults??[])}
}

export function readable(roles:Roles,reader:Reader,r:RecordRow){
  // Neither template access on another role nor report summary access
  // entitles the viewer to the source of a measurement in this report.
  const measurementRoles:Roles=[]
  let visible=false,picture=false,defect=false
  for(const g of roles){
    const scoped=canonicalRole(g)
    const fields=project(reader.person,[scoped],reportFacts(reader,r,g),'view')
    if(!fields)continue
    visible=true
    if(fields.measure)measurementRoles.push(g)
    if(fields.picture)picture=true
    if(fields.defect)defect=true
  }
  return visible?{measurementRoles,picture,defect}:null
}
