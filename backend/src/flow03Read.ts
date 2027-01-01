import {hash} from 'node:crypto'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {project,type Grant,type Facts} from './permission.ts'
import {deny} from './authRoutes.ts'
import {reportFacts,readable,mayReadOpinions,selectReport,source,type RecordRow} from './initialAccess.ts'
import {labelRead} from './flow04Read.ts'
import {reportDetail} from './initialService.ts'
import {history} from './flow01Read.ts'
import {trace} from './flow02Projection.ts'
import {live,type Roles} from './flow01Rules.ts'
import {purchaseApi,purchaseRule,type Purpose,type Item} from './flow03Contract.ts'
import {purchasePlan,purchaseGrant,purchaseRole} from './flow03Rules.ts'

export type PurchaseRow=RecordRow & {
  stage:Item['stage'],effective:Item['effective'],origin:string|null,ended:boolean,reviewed:string|null,
  labelVersion:number,sequence:number,last:string|null,applicant:string|null,pending:boolean,signatures:number,
  lastRule:string|null,active:string|null,flowVersion:number,signing:boolean,compatible:boolean
}
const rows=selectReport+`,p.progress stage,p.effective,p.origin,p.ended,p.reviewed,l.version as "labelVersion",
  coalesce(h.version,0) as sequence,h.request_id as last,h.actor applicant,h.rule as "lastRule",
  coalesce(h.action='apply',false) pending,coalesce(f.version,0) as "flowVersion",
  coalesce(f.action='request',false) signing,
  (select count(*)::int from iqc_sign_vote v where v.source=f.request_id) signatures,
  (select rule from iqc_purchase_rule where valid_from<=clock_timestamp() order by valid_from desc limit 1) active`+
  source+` join iqc_purchase_progress p on p.report=r.id join iqc_label_state l on l.report=r.id
  left join lateral (select * from iqc_flow_event where report=r.id order by version desc limit 1) f on true
  left join lateral (select * from iqc_purchase_event where report=r.id order by version desc limit 1) h on true
  where r.conclusion='不合格'`

export async function purchaseRows(db:Client,report?:string){
  const data=await db.query<PurchaseRow>(rows+(report?' and r.id=$1':' order by h.recorded_at asc nulls last,r.submitted_at desc,r.id'),
    report?[report]:[])
  return data.rows.map(r=>({...r,compatible:r.active===purchaseRule&&(!r.pending||r.lastRule===r.active)}))
}
export async function purchaseRow(db:Client,report:string){
  const [r]=await purchaseRows(db,report)
  if(!r)deny(403)
  return r
}

export function offer(r:PurchaseRow,purpose:Purpose,actor:Session,role:Roles[number]):Item{
  // An applicant's own review is not an approved path, even via another account.
  const conflict=!r.compatible||purpose==='review'&&r.applicant===actor.person
  const expected=hash('sha256',JSON.stringify([r.id,r.labelVersion,r.flowVersion,r.signatures,r.origin,r.sequence,r.last,
    r.active,actor.person,actor.account,role.id,role.version,purpose]))
  return {report:r.id,number:r.number,paper:r.paper.number,site:r.siteName,code:r.paper.code,
    name:r.name,supplier:r.paper.supplier,purpose,stage:r.stage,effective:r.effective,pending:r.pending,
    expected,conflict,choices:conflict?[]:purchasePlan(r,purpose)}
}

// Role preview receives just the projected capability, never the report data.
export async function purchasePreview(db:Client,person:string,account:string,
  roles:(Grant & {id?:string,until:string|null})[]){
  const out:{onlyRole:string,facts:Facts}[]=[]
  for(const r of await purchaseRows(db)){
    for(const role of roles){
      const buyer=role.profile==='purchase'
      if(!role.id||!purchaseRole(role,buyer?'apply':'review')||!buyer&&!r.pending)continue
      const facts=reportFacts({person,account},r,role)
      for(const k of [...role.defaults??[],...role.limit]){
        if(k.startsWith('item:')&&k.slice(5).trim().toLowerCase()===r.paper.code.trim().toLowerCase())facts.keys.push(k)
      }
      if(!project(person,[role],facts,'view')?.defect)continue
      const actions=purchasePlan(r,buyer?'apply':'review')
      const can=actions.length>0&&(buyer||r.applicant!==person)
      out.push({onlyRole:role.id,facts:{...facts,area:'purchase',fields:{},relations:{[person]:{
        [role.profile]:[...buyer?['responsible']:[],...can?[buyer?'add':'edit']:[]]
      }}}})
    }
  }
  return out
}

export async function purchaseQueue(db:Client,actor:Session,roles:Roles){
  const items:Item[]=[]
  for(const r of await purchaseRows(db)){
    for(const purpose of ['review','apply'] as const){
      if(purpose==='review'&&!r.pending)continue
      const role=purchaseGrant(roles,actor,r,purpose)
      if(role)items.push(offer(r,purpose,actor,role))
    }
  }
  return {items}
}

export async function purchaseHistory(db:Client,actor:Session,roles:Roles,r:PurchaseRow){
  if(!readable(roles,actor,r))deny(403)
  const internal=mayReadOpinions(actor,roles,r)
  const buyer=purchaseGrant(roles,actor,r,'apply')
  const events=internal||buyer?(await db.query(`select action,author,note,result,prior_result as prior,recorded_at as at
    from iqc_purchase_event where report=$1 order by version`,[r.id])).rows:[]
  return {history:events.map(e=>({...e,at:e.at.toISOString(),note:internal||e.action==='apply'?e.note:''})),
    signing:r.signing,pending:r.pending,ended:r.ended,effective:r.effective,reviewed:!!r.reviewed}
}

export async function purchaseDetail(db:Client,actor:Session,roles:Roles,input:unknown,root:string,includeLabels=false){
  const {report,purpose,expected}=purchaseApi.purchaseRead.input.parse(input)
  const r=await purchaseRow(db,report)
  const role=purchaseGrant(roles,actor,r,purpose)
  if(!role||purpose==='review'&&!r.pending)deny(403)
  const item=offer(r,purpose,actor,role)
  if(expected!==item.expected)deny(409)
  const only=[role]
  const detail=await reportDetail(db,actor,report,root,only)
  const timeline=await purchaseHistory(db,actor,only,r)
  const original=await history(db,actor,only,report)
  const signing=r.signing?await trace(db,actor,only,report):null
  const labeling=includeLabels?await labelRead({db,actor,roles:only,sites:[]},'labelTrace',{report}):null
  if(!live(role))deny(403)
  return {...labeling?{labeling}:{},report:detail,item,trace:timeline,flow:{...original,effective:r.effective==='特采'?null:r.effective},signing}
}
