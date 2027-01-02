import type {Client} from 'pg'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {readable,selectReport,source,mayReadOpinions} from './initialAccess.ts'
import type {Roles,Sites} from './flow01Rules.ts'
import {policyFor} from './paperService.ts'
import {labelApi,type LabelAction} from './flow04Contract.ts'
import {labelState,labelGrant,targetFor,type LabelRow} from './flow04Rules.ts'

const projection=selectReport+`,l.handler,l.origin,l.outcome,l.progress,l.marked,l.final,l.version`
const sources=source+' join iqc_label_state l on l.report=r.id'
export const labelRows=projection+sources
export const receiptRows=projection+',old.role_id as role,old.final as "wasFinal",old.version as "wasVersion",old.id as "wasId"'+sources+
  ' join iqc_label_event old on old.report=r.id and old.request_id=$1'
export type LabelContext={db:Client,actor:Session,roles:Roles,sites:Sites}

export async function labelRead(ctx:LabelContext,kind:Extract<LabelAction,'labelQueue'|'labelStates'|'labelTrace'>,input:unknown){
  const {db,actor,roles,sites}=ctx
  if(kind==='labelQueue'){
    const policy=policyFor(roles,sites)
    if(!policy.allow('view'))return {items:[]}
    const {rows}=await db.query<LabelRow>(labelRows)
    return {items:rows.filter(r=>policy.allow('view',r.paper.site,r.paper)).map(r=>({
      batch:r.batch,...labelState(r),target:targetFor(r,labelGrant(roles,sites,actor,r,'desk'),actor,'desk')
    }))}
  }
  if(kind==='labelStates'){
    const {reports}=labelApi.labelStates.input.parse(input)
    const {rows}=await db.query<LabelRow>(labelRows+' where r.id=any($1::uuid[])',[reports])
    if(rows.length!==new Set(reports).size||rows.some(r=>!readable(roles,actor,r)))deny(403)
    return {items:rows.map(r=>({report:r.id,...labelState(r)}))}
  }
  const {report}=labelApi.labelTrace.input.parse(input)
  const {rows:[r]}=await db.query<LabelRow>(labelRows+' where r.id=$1',[report])
  if(!r||!readable(roles,actor,r))deny(403)
  const details=mayReadOpinions(actor,roles,r)
  const events=await db.query(`select label,outcome,final,decision,author,marked_at as at,note
    from iqc_label_event where report=$1 order by marked_at,id`,[report])
  return {batch:r.batch,...labelState(r),target:targetFor(r,labelGrant(roles,sites,actor,r,'report'),actor,'report'),
    history:events.rows.map(e=>({label:e.label,outcome:e.outcome,final:e.final,current:e.decision===r.origin,
      by:details?e.author:'',at:e.at.toISOString(),note:details?e.note:''}))}
}
