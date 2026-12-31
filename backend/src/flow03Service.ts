import {hash} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {lockRequest} from './operations.ts'
import {signProjection} from './flow02Projection.ts'
import {live,type Roles} from './flow01Rules.ts'
import {purchaseApi,purchaseRule,type Command,type PurchaseAction} from './flow03Contract.ts'
import {purchaseGrant} from './flow03Rules.ts'
import {purchaseDetail,purchaseQueue,purchaseHistory,purchaseRow,offer} from './flow03Read.ts'

async function apply(db:Client,actor:Session,cmd:Command,roles:Roles,id:string){
  const {report,expected,action,note}=cmd
  await lockRequest(db,['iqc-flow',report])
  const row=await purchaseRow(db,report)
  const purpose=action==='apply'?'apply':'review'
  const grant=purchaseGrant(roles,actor,row,purpose)
  if(!grant)deny(403)
  const item=offer(row,purpose,actor,grant)
  if(expected!==item.expected||!item.choices.includes(action))deny(409)
  await db.query(`insert into iqc_purchase_event(report,version,request_id,application,action,rule,expected,
    prior_decision,prior_result,flow_version,signatures,note,result,actor,account,author,role_id,role_version)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [report,row.sequence+1,id,row.pending?row.last:null,action,purchaseRule,expected,
      row.origin,row.effective,row.flowVersion,row.signatures,note,'result' in cmd?cmd.result:null,
      actor.person,actor.account,actor.name,grant.id,grant.version])
  return {state:'done' as const,report,action,requestId:id}
}

type Prior={digest:string,request_id:string|null,report:string,action:Command['action'],role_id:string}
async function purchaseWrite(db:Client,actor:Session,kind:'purchaseSubmit'|'purchaseReceipt'|'purchaseOutcome',
  input:unknown,id:string){
  const cmd=purchaseApi[kind].input.parse(input)
  if(!cmd.key.startsWith(actor.epoch+'.'))deny(403)
  const ref=[actor.person,actor.account,cmd.key]
  await lockRequest(db,['iqc-purchase',...ref])
  const {rows:[prior]}=await db.query<Prior>(`select k.digest,k.request_id,e.report,e.action,e.role_id
    from iqc_purchase_receipt k left join iqc_purchase_event e using(request_id)
    where k.actor=$1 and k.account=$2 and k.request_key=$3`,ref)
  if(kind==='purchaseOutcome'){
    // No receipt details after loss of duty. Seal a request that has not arrived under this same lock.
    if(!prior&&'cancel' in cmd&&cmd.cancel)
      await db.query("insert into iqc_purchase_receipt values ($1,$2,$3,'',null)",ref)
    return {settled:!!prior||'cancel' in cmd&&cmd.cancel}
  }
  const roles=await grants(db,actor)
  if(!roles.some(g=>live(g)&&['purchase','manager'].includes(g.profile)&&
    g.features.some(f=>f.area==='purchase'&&f.ops.includes('view'))))deny(403)
  const digest='action' in cmd?hash('sha256',JSON.stringify(cmd)):''
  if(prior){
    if(!prior.request_id){
      if(digest)deny(409)
      return {state:'void'} as const
    }
    const row=await purchaseRow(db,prior.report)
    const grant=purchaseGrant(roles.filter(g=>g.id===prior.role_id),actor,row,prior.action==='apply'?'apply':'review')
    if(!grant)deny(403)
    if(digest&&digest!==prior.digest)deny(409)
    return {state:'done',report:prior.report,action:prior.action,requestId:prior.request_id} as const
  }
  if('cancel' in cmd&&!cmd.cancel)return {state:'unknown'} as const
  const result='action' in cmd?await apply(db,actor,cmd,roles,id):{state:'void'} as const
  await db.query('insert into iqc_purchase_receipt values ($1,$2,$3,$4,$5)',[...ref,digest,result.state==='done'?id:null])
  if(roles.some(g=>!live(g)))deny(403)
  return result
}

export async function handlePurchase(db:Client,actor:Session,kind:PurchaseAction,input:unknown,id:string,root:string){
  if(actor.restricted)deny(403)
  if(kind==='purchaseSubmit'||kind==='purchaseReceipt'||kind==='purchaseOutcome')
    return purchaseWrite(db,actor,kind,input,id)
  const roles=await grants(db,actor)
  const result=kind==='flowQueueV3'?await signProjection(db,actor,roles,kind,input):
    kind==='purchaseRead'?await purchaseDetail(db,actor,roles,input,root):
    kind==='purchaseQueue'?await purchaseQueue(db,actor,roles):
    await purchaseHistory(db,actor,roles,await purchaseRow(db,purchaseApi.purchaseTrace.input.parse(input).report))
  if(roles.some(g=>!live(g)))deny(403)
  return result
}
