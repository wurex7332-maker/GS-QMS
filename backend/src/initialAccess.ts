import type {Client} from 'pg'
import type {grants} from './access.ts'
import {facts,project,type Facts,type Grant} from './permission.ts'
import type {Sheet} from './paperContract.ts'
import {normalize} from './inspectionScope.ts'
import type {InitialHeader,InitialSnapshot} from './initialContract.ts'

type Roles=Awaited<ReturnType<typeof grants>>
export type RecordRow=InitialHeader & {paper:Sheet,actor:string,snapshot:InitialSnapshot,access:unknown}
export const source=` from iqc_initial_report r left join access_object a on a.id=r.id`
export const selectReport=`select a.facts as access,r.id,r.batch,r.actor,r.inspector,r.submitted_at as submitted,
  r.handoff as status,r.conclusion as decision,r.snapshot->'paper' as paper,
  r.snapshot->>'number' as number,r.snapshot->>'name' as name,r.snapshot->>'siteName' as "siteName"`

// A report's matching access_object supplies relationship evidence only.
// It must not also surface as an independent generic record or export.
export const genericRecords=`(select a.id,a.version,a.facts from access_object a
  where not exists (select 1 from iqc_initial_report r where r.id=a.id and a.facts->>'area'='reports')) generic_records`

function reportFacts(person:string,r:RecordRow):Facts{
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
  return {area:'reports',formal:true,keys,relations:{[person]:relations},
    fields:{decision:r.decision,measure:'read',picture:'read',defect:'read'}}
}

export async function initialPreviewRows(db:Client,person:string,roles:Grant[]){
  const rows=await db.query<RecordRow>(selectReport+source)
  const limits=new Set(roles.flatMap(r=>[...r.limit,...r.defaults??[]]).filter(k=>k.startsWith('item:')))
  return rows.rows.map(row=>{
    const facts=reportFacts(person,row)
    for(const key of limits)if(normalize(key.slice(5))===normalize(row.paper.code))facts.keys.push(key)
    return {facts}
  })
}

export function readable(roles:Roles,person:string,r:RecordRow){
  const record=reportFacts(person,r)
  const canonical=(limits:string[])=>limits.map(k=>k.startsWith('item:')?'item:'+normalize(k.slice(5)):k)
  // Neither template access on another role nor report summary access
  // entitles the viewer to the source of a measurement in this report.
  const measurementRoles:Roles=[]
  let visible=false,picture=false,defect=false
  for(const g of roles){
    const scoped={...g,limit:canonical(g.limit),defaults:canonical(g.defaults??[])}
    const fields=project(person,[scoped],record,'view')
    if(!fields)continue
    visible=true
    if(fields.measure)measurementRoles.push(g)
    if(fields.picture)picture=true
    if(fields.defect)defect=true
  }
  return visible?{measurementRoles,picture,defect}:null
}
