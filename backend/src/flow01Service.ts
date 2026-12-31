import {hash} from 'node:crypto'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {grants} from './access.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import {handleInitial} from './initialService.ts'
import {flowDone,flowInput,flowReceiptInput,type FlowDone,type FlowInput} from './flow01Contract.ts'
import {eligibleOperator,live,planAction,type CaseState,type Roles,type Sites} from './flow01Rules.ts'
import {ruleId} from './flow02Contract.ts'
import {designated,rosterKey,takeoverDuty} from './flow01Duty.ts'

type Context={db:Client,actor:Session,active:Roles,sites:Sites,requestId:string}
type Prior={digest:string,requestId:string|null,report:string,action:FlowDone['action'],version:number}

export async function lockedReport(db:Client,id:string){
  await lockRequest(db,['iqc-flow',id])
  const {rows:[state]}=await db.query<CaseState & {startId:string}>(`select r.id as report,r.batch,b.start_id as "startId",r.conclusion as decision,
    r.snapshot->'paper' as paper,coalesce(e.actor,r.actor) as handler,coalesce(e.version,0) as version,
    coalesce(e.action in ('self','request'),false) as settled
    from iqc_initial_report r join iqc_batch b on b.id=r.batch left join lateral
      (select version,action,actor from iqc_flow_event where report=r.id order by version desc limit 1) e on true
    where r.id=$1`,[id])
  if(!state)deny(403)
  return state
}

function done(state:CaseState & {startId:string},event:Pick<Prior,'action'|'version'|'requestId'>){
  return flowDone.parse({...event,state:'done',startId:state.startId,report:state.report,batch:state.batch,
    status:event.action==='take'?'待处置':event.action==='self'?'待贴标':'待签核'})
}

function canCheckReceipt({active,sites}:Context){
  return active.some(g=>live(g)&&sites.some(s=>s.role_id===g.id)&&['leader','iqc'].includes(g.profile)&&
    g.features.some(f=>f.area==='ledger'&&f.ops.includes('view')&&f.ops.includes('inspect')))
}

async function replay(ctx:Context,prior:Prior,digest:string|null){
  if(!prior.requestId){
    if(!canCheckReceipt(ctx))deny(403)
    if(digest!==null)deny(409)
    return {state:'void'} as const
  }
  const {db,active,sites}=ctx
  const state=await lockedReport(db,prior.report)
  if(!eligibleOperator(active,sites,state.paper,prior.action))deny(403)
  if(digest!==null&&prior.digest!==digest)deny(409)
  // Only the immutable receipt for this person's account and request.
  return done(state,{action:prior.action,version:prior.version,requestId:prior.requestId})
}

async function apply(ctx:Context,cmd:FlowInput,root:string,created:string[]){
  const {db,actor,active,sites,requestId}=ctx
  const {intent}=cmd
  let report:string,expected:number
  if('initial' in cmd){
    if(cmd.initial.body.decision!=='不合格')deny(422)
    const initial=await handleInitial(db,actor,'initialSubmit',{...cmd.initial,key:cmd.key},requestId,root,created)
    if(!('state' in initial)||initial.state!=='done'||initial.requestId!==requestId||
        initial.action!=='initialSubmit')deny(409)
    report=initial.id
    expected=0
  }else{
    report=cmd.report
    expected=cmd.expected
  }
  const state=await lockedReport(db,report)
  const candidates=active.filter(g=>eligibleOperator([g],sites,state.paper,intent.kind,'initial' in cmd))
  if(!candidates.length)deny(403)
  const take=intent.kind==='take'?await takeoverDuty(db,actor,state,candidates):null
  const role=take?candidates.find(g=>g.id===take.role):candidates[0]
  if(!role)deny(403)
  const plan=planAction(state,actor.person,expected,intent)
  const seats=intent.kind==='request'?await designated(db,actor,state):[]
  if(intent.kind==='request'&&intent.roster!==rosterKey(seats))deny(409)
  const note=intent.kind==='request'?intent.reason:intent.kind==='self'?intent.note:''
  await db.query(`insert into iqc_flow_event
    (report,version,action,prior,actor,account,author,role_id,role_version,takeover,result,note,request_id)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [report,plan.version,intent.kind,state.handler,plan.handler,actor.account,actor.name,role.id,
      role.version,take?.assignment??null,plan.effective,note,requestId])
  if(intent.kind==='request'){
    const round=await db.query(`insert into iqc_sign_round(source,report,rule)
      select $1,$2,rule from (select rule from iqc_sign_rule where valid_from<=clock_timestamp()
        order by valid_from desc limit 1) current_rule where rule=$3`,[requestId,report,ruleId])
    if(round.rowCount!==1)deny(409)
  }
  for(const s of seats){
    await db.query(`insert into iqc_flow_task
      (report,source,seat,duty,person,account,binding,name,role_id,role_version)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [report,requestId,s.profile,s.assignment,s.person,s.account,s.binding,s.name,s.role,s.grant.version])
  }
  if(!live(role)||take?.expires&&take.expires.getTime()<=Date.now())deny(403)
  if(seats.some(s=>!live(s.grant)))deny(409)
  return done(state,{requestId,action:intent.kind,version:plan.version})
}

// The caller owns the authenticated transaction, administration/session locks,
// commit audit and the existing IN-04 file recovery list. No independent commit.
export async function handleFlow01(db:Client,actor:Session,kind:'flowApply'|'flowReceipt',input:unknown,
  requestId:string,root:string,created:string[]){
  if(actor.restricted)deny(403)
  const cmd=kind==='flowApply'?flowInput.parse(input):flowReceiptInput.parse(input)
  if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
  const ref=[actor.person,actor.account,cmd.key]
  await lockRequest(db,['flow01',...ref])
  const active=await grants(db,actor)
  const {rows:sites}=await db.query<Sites[number]>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code')
  const ctx={db,actor,active,sites,requestId}
  const digest='intent' in cmd?hash('sha256',JSON.stringify(cmd)):null
  const {rows:[prior]}=await db.query<Prior>(`select k.digest,k.request_id as "requestId",e.report,e.version,e.action
    from iqc_flow_receipt k left join iqc_flow_event e using(request_id)
    where k.actor=$1 and k.account=$2 and k.request_key=$3`,ref)
  if(prior)return replay(ctx,prior,digest)
  if('cancel' in cmd){
    if(!canCheckReceipt(ctx))deny(403)
    if(!cmd.cancel)return {state:'unknown'} as const
  }
  const value='intent' in cmd?await apply(ctx,cmd,root,created):{state:'void'} as const
  await db.query(`insert into iqc_flow_receipt(actor,account,request_key,digest,request_id)
    values($1,$2,$3,$4,$5)`,[...ref,digest??'',value.state==='done'?requestId:null])
  return value
}
