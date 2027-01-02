import {hash,randomUUID} from 'node:crypto'
import type {Client} from 'pg'
import {purchaseDetail} from './flow03Read.ts'
import {grants} from './access.ts'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {lockRequest} from './operations.ts'
import {live,type Sites} from './flow01Rules.ts'
import {labelApi,type Confirmation,type LabelAction,type LabelCommand} from './flow04Contract.ts'
import {labelGrant,labelPlan,targetFor,type LabelRow} from './flow04Rules.ts'
import {labelRead,labelRows,receiptRows,type LabelContext} from './flow04Read.ts'

type Prior={request_id:string,digest:string,source:LabelCommand['from']|'void'}
const done=(requestId:string,items:Confirmation[])=>({state:'done' as const,requestId,items,count:items.length,
  waiting:items.filter(i=>i.next==='待复检').length})

// Share the FLOW-01/02/03 report locks in one canonical order. Every target
// is re-read and checked before the first group row can become visible.
async function confirm(ctx:LabelContext,cmd:LabelCommand,requestId:string,digest:string){
  const {db,actor,roles,sites}=ctx
  if(cmd.from==='report'&&cmd.targets.length!==1)deny(400)
  const ids=cmd.targets.map(t=>t.batch)
  const reports=await db.query('select id from iqc_initial_report where batch=any($1::uuid[]) order by id',[ids])
  if(reports.rows.length!==ids.length)deny(403)
  for(const {id} of reports.rows)await lockRequest(db,['iqc-flow',id])
  const {rows}=await db.query<LabelRow>(labelRows+' where r.batch=any($1::uuid[])',[ids])
  const map=new Map(rows.map(r=>[r.batch,r]))
  const plans=cmd.targets.map(item=>{
    const r=map.get(item.batch)
    if(!r)deny(403)
    const grant=labelGrant(roles,sites,actor,r,cmd.from)
    if(!grant)deny(403)
    const next=targetFor(r,grant,actor,cmd.from)
    const plan=labelPlan(r.outcome)
    if(!next||!plan||next.label!==item.label||next.expected!==item.expected||
       next.report!==item.report||next.decision!==item.decision||next.version!==item.version)deny(409)
    return {r,grant,plan}
  })
  await db.query(`insert into iqc_label_request(actor,account,request_key,digest,request_id,source)
    values($1,$2,$3,$4,$5,$6)`,[actor.person,actor.account,cmd.key,digest,requestId,cmd.from])
  const items:Confirmation[]=[]
  for(const {r,grant,plan} of plans){
    const execution=randomUUID(),version=r.version+1
    await db.query(`insert into iqc_label_event(id,request_id,batch,report,decision,outcome,label,final,actor,account,
      author,note,role_id,role_version,version,ordinal) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [execution,requestId,r.batch,r.id,r.origin,r.outcome,plan.label,plan.final,
        actor.person,actor.account,actor.name,cmd.note,grant.id,grant.version,version,items.length+1])
    items.push({batch:r.batch,execution,version,next:plan.final?'已完成':'待复检'})
  }
  return done(requestId,items)
}

async function recover(ctx:LabelContext,prior:Prior,digest:string){
  const {db,actor,roles,sites}=ctx
  if(prior.source==='void'){
    if(digest)deny(409)
    return {state:'void'} as const
  }
  const {rows}=await db.query<LabelRow & {role:string,wasFinal:boolean,wasVersion:number,wasId:string}>(receiptRows+
    ' where old.actor=$2 and old.account=$3 order by old.ordinal',[prior.request_id,actor.person,actor.account])
  if(!rows.length||rows.some(r=>!labelGrant(roles.filter(g=>g.id===r.role),sites,actor,r,prior.source as LabelCommand['from'])))deny(403)
  if(digest&&digest!==prior.digest)deny(409)
  return done(prior.request_id,rows.map(r=>({batch:r.batch,execution:r.wasId,version:r.wasVersion,
    next:r.wasFinal?'已完成':'待复检'})))
}

async function write(ctx:LabelContext,kind:'labelConfirm'|'labelReceipt'|'labelOutcome',input:unknown,id:string){
  const {db,actor}=ctx
  const cmd=labelApi[kind].input.parse(input)
  if(!cmd.key.startsWith(actor.epoch+'.'))deny(403)
  const ref=[actor.person,actor.account,cmd.key]
  await lockRequest(db,['iqc-label',...ref])
  const {rows:[prior]}=await db.query<Prior>(`select request_id,source,digest from iqc_label_request
    where actor=$1 and account=$2 and request_key=$3`,ref)
  if(!prior&&'cancel' in cmd&&cmd.cancel)
    await db.query(`insert into iqc_label_request(actor,account,request_key,digest,request_id,source)
      values($1,$2,$3,'',$4,'void')`,[...ref,id])
  if(kind==='labelOutcome')return {settled:!!prior||'cancel' in cmd&&cmd.cancel}
  const digest='targets' in cmd?hash('sha256',JSON.stringify(cmd)):''
  if(prior)return recover(ctx,prior,digest)
  if('cancel' in cmd)return {state:cmd.cancel?'void':'unknown'} as const
  return confirm(ctx,cmd,id,digest)
}

export async function handleLabels(db:Client,actor:Session,kind:LabelAction,input:unknown,id:string,root:string){
  if(actor.restricted)deny(403)
  const roles=await grants(db,actor)
  if(kind==='purchaseReadV2')return purchaseDetail(db,actor,roles,input,root,true)
  const sites=(await db.query<Sites[number]>('select r.role_id,s.code,s.name from iqc_site_role r join iqc_site s on s.code=r.site')).rows
  const ctx={db,actor,roles,sites}
  const result=kind==='labelConfirm'||kind==='labelReceipt'||kind==='labelOutcome'?
    await write(ctx,kind,input,id):await labelRead(ctx,kind,input)
  if(roles.some(g=>!live(g)))deny(403)
  return result
}
