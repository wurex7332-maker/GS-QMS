import {hash} from 'node:crypto'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {grants} from './access.ts'
import {lockRequest} from './operations.ts'
import {normalize} from './inspectionScope.ts'
import {readable,selectReport,source,type RecordRow} from './initialAccess.ts'
import {signingSeats} from './flow01Contract.ts'
import {live,type Nomination,type Roles} from './flow01Rules.ts'
import {flow02Api,signedReceipt,type Flow02Action,type Task,type SignInput} from './flow02Contract.ts'
import {currentRule,checkReplay,planSignature,requireSigner,type Duty,type Vote} from './flow02Rules.ts'
import {signProjection} from './flow02Projection.ts'
import {signReading} from './flow02Reading.ts'

type Round=RecordRow & {rule:string,active:string,ended:boolean}
type Saved=Vote & {requestId:string,author:string,note:string,at:Date,effective:Vote['result']|null,basis:string|null}
type Prior=Task & {requestId:string|null,digest:string,effective:Saved['effective']}
const other=(seat:Task['seat'])=>seat==='qe'?'engineering':'qe'

// The caller holds the auth administration/session locks and transaction.
// Serialize on the immutable report, not on a name, seat or browser version.
async function authorize(db:Client,actor:Session,task:Task,roles:Roles){
  await lockRequest(db,['iqc-flow',task.report])
  const {rows:[r]}=await db.query<Round>(selectReport+`,s.rule,
    exists(select 1 from iqc_purchase_event h where h.report=r.id and h.action='early') ended,
    (select rule from iqc_sign_rule where valid_from<=clock_timestamp() order by valid_from desc limit 1) active`+
    source+' join iqc_sign_round s on s.report=r.id where r.id=$1 and s.source=$2',[task.report,task.source])
  if(!r||r.decision!=='不合格')deny(403)
  const pins=await db.query<Nomination>(`select duty as assignment,seat as profile,person,account,binding,role_id as role
    from iqc_flow_task where report=$1 and source=$2`,[task.report,task.source])
  // Count conflicts before filtering ineligible persons. iqc_flow_link also
  // verifies the original account binding, employment, site and vendor.
  const current=await db.query<Duty>(`select id as assignment,seat as profile,person,account,binding,role_id as role,
    valid_until as expires from iqc_flow_duty where seat=$1 and site=$2 and code_key=$3
    and (vendor is null or vendor=$4) and active and valid_from<=clock_timestamp()
    and (valid_until is null or valid_until>clock_timestamp())`,
    [task.seat,r.paper.site,normalize(r.paper.code),r.paper.supplierId])
  const {pin,grant}=requireSigner(actor,task,{report:r.id,batch:r.batch,paper:r.paper},pins.rows,current.rows,roles)
  if(!r.duties.some(d=>d.role===pin.role&&d.person===actor.person&&d.account===actor.account&&d.seat===task.seat)
    ||!readable([grant],actor,r)?.defect)deny(403)
  const valid=()=>{
    const expiry=current.rows[0].expires
    if(!live(grant)||expiry&&expiry.getTime()<=Date.now())deny(403)
  }
  return {r,pin,grant,valid}
}

async function opinions(db:Client,source:string){
  return (await db.query<Saved>(`select seat,person,rule,result,note,author,recorded_at as at,
    request_id as "requestId",effective,basis from iqc_sign_vote where source=$1 order by first_id nulls first`,[source])).rows
}

async function append(db:Client,actor:Session,cmd:SignInput,roles:Roles,requestId:string){
  const {r,pin,grant,valid}=await authorize(db,actor,cmd,roles)
  if(r.ended||!currentRule(r))deny(409)
  const prior=await opinions(db,cmd.source)
  const next=planSignature(pin,cmd,prior,r.rule)
  await db.query(`insert into iqc_sign_vote(source,seat,rule,person,account,author,role_version,
    result,note,request_id,first_id,effective,basis) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [cmd.source,cmd.seat,r.rule,actor.person,actor.account,actor.name,grant.version,cmd.result,
      cmd.note,requestId,prior[0]?.requestId??null,next.effective,next.basis])
  const value=signedReceipt.parse({state:'done',source:cmd.source,report:cmd.report,seat:cmd.seat,
    requestId,effective:next.effective,waiting:next.waiting})
  return {value,valid}
}

async function write(db:Client,actor:Session,cmd:SignInput|{key:string,cancel:boolean},requestId:string){
  if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
  const ref=[actor.person,actor.account,cmd.key]
  await lockRequest(db,['flow02',...ref])
  const roles=await grants(db,actor)
  if(!roles.some(g=>live(g)&&signingSeats.some(s=>s===g.profile)&&
    g.features.some(f=>f.area==='reports'&&f.ops.includes('view')&&f.ops.includes('sign'))))deny(403)
  const digest='seat' in cmd?hash('sha256',JSON.stringify(cmd)):null
  const {rows:[prior]}=await db.query<Prior>(`select k.digest,k.request_id as "requestId",v.seat,v.source,v.effective,s.report
    from iqc_sign_receipt k left join iqc_sign_vote v using(request_id) left join iqc_sign_round s using(source)
    where k.person=$1 and k.account=$2 and k.request_key=$3`,ref)
  if(prior){
    if(!prior.requestId)return checkReplay({state:'void'},prior.digest,digest)
    const {valid}=await authorize(db,actor,prior,roles)
    valid()
    const {source,report,seat,requestId,effective}=prior
    const value=signedReceipt.parse({state:'done',source,report,seat,requestId,effective,waiting:effective?null:other(seat)})
    return checkReplay(value,prior.digest,digest)
  }
  if('cancel' in cmd&&!cmd.cancel)return {state:'unknown'} as const
  const saved='seat' in cmd?await append(db,actor,cmd,roles,requestId):null
  await db.query('insert into iqc_sign_receipt(person,account,request_key,digest,request_id) values($1,$2,$3,$4,$5)',
    [...ref,digest??'',saved?.value.requestId??null])
  saved?.valid()
  return saved?.value??{state:'void'} as const
}

// When reassigned, never return the decision, seat, report or receipt.
// Share the exact request lock with submission; a cancellation that wins
// the race leaves a permanent void marker before the client can unlock.
async function outcome(db:Client,actor:Session,input:unknown){
  const {key,cancel}=flow02Api.flowSignOutcome.input.parse(input)
  if(!key.startsWith(actor.epoch+'.'))deny(403)
  const ref=[actor.person,actor.account,key]
  await lockRequest(db,['flow02',...ref])
  const prior=await db.query('select 1 from iqc_sign_receipt where person=$1 and account=$2 and request_key=$3',ref)
  if(prior.rowCount===1)return {settled:true}
  if(!cancel||prior.rowCount!==0)return {settled:false}
  await db.query("insert into iqc_sign_receipt(person,account,request_key,digest) values($1,$2,$3,'')",ref)
  return {settled:true}
}

export async function handleFlow02(db:Client,actor:Session,action:Flow02Action,input:unknown,requestId:string,root:string){
  if(actor.restricted)deny(403)
  if(action==='flowSignOutcome')return outcome(db,actor,input)
  if(action==='flowTasksV2'||action==='flowSignTrace'||action==='flowSummaryV2'||action==='flowQueueV2'){
    const roles=await grants(db,actor)
    const data=await signProjection(db,actor,roles,action,input)
    if(roles.some(g=>!live(g)))deny(403)
    return data
  }
  if(action==='flowSign'||action==='flowSignReceipt')return write(db,actor,flow02Api[action].input.parse(input),requestId)
  const task=flow02Api[action].input.parse(input)
  const roles=await grants(db,actor)
  const {r,valid}=await authorize(db,actor,task,roles)
  const votes=await opinions(db,task.source)
  if(r.ended||votes.some(v=>v.seat===task.seat)||!currentRule(r))deny(409)
  const value=action==='flowSignStatus'?{
    rule:r.rule,opinions:votes.map(({seat,result,note,author,at})=>({seat,result,note,author,at:at.toISOString()})),
    waiting:signingSeats.filter(s=>!votes.some(v=>v.seat===s)),effective:null,basis:null
  }:await signReading(db,actor,roles,r.paper,action,input,requestId,root)
  valid()
  return value
}
