import {appendReview,isReview} from './qeReviewService.ts'
import type {ReviewWrite} from './qeIssueContract.ts'
import type {Client} from 'pg'
import {hash,randomUUID} from 'node:crypto'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import type {Project} from './qeContract.ts'
import {decisionApi,type DecisionAction,type DecisionWrite,type DecisionEvent} from './qeIssueContract.ts'
import {readProjects} from './qeStore.ts'
import {lockRequest} from './operations.ts'
import {saveImages} from './qeIssueImages.ts'
import {verified,storage} from './attachments.ts'
import {historyOf} from './qeMeasureService.ts'
import {decisionOf,type SignedEvent} from './qeDecisionRules.ts'
import {queue,decisions,decisionRights,businessDay,type Rights} from './qeDecisionView.ts'

type Lookup=ReturnType<typeof decisionApi.verifyReceipt.input.parse>
type Write=DecisionWrite|ReviewWrite|Lookup
type Source=NonNullable<ReturnType<Rights['grant']>>
type Context={db:Client,root:string,paths:string[],actor:Session,request:string}
type Head={version:number,occurrence:number,closed_at:Date|null,round_no:number}
export type DecisionContext=Context & {digest:string}
export type DecisionGrant=Source
export type DecisionHead=Head
type Body=DecisionEvent['body']
function phaseOf(p:Project,id:string){
  const i=p.phases.findIndex(s=>s.id===id)
  if(i<=p.current)deny(422)
  return {phase:id,phaseName:p.phases[i].name}
}

async function append(ctx:Context,p:Project,cmd:DecisionWrite,grant:Source,head:Head){
  const {db,actor,request}=ctx
  const {issue,ordinal,change:c}=cmd
  const history=await historyOf(db,p,issue,ordinal)
  const events=await decisions(db,p,issue,ordinal)
  const day=await businessDay(db)
  const before=decisionOf(history,events,p,day)
  if(before.closed||head.closed_at||head.occurrence!==ordinal||cmd.expected!==head.version||p.version!==cmd.projectVersion)deny(409)
  const added:SignedEvent[]=[]
  function event(action:SignedEvent['action'],body:Body,target:string|null=null,revision:number|null=null){
    const id=randomUUID(),version=cmd.expected+added.length+1
    added.push({id,version,round:head.round_no,actor:actor.person,account:actor.account,author:actor.name,stage:p.phases[p.current].name,
      target,revision,action,body,at:new Date().toISOString()})
  }
  if(c.action==='verify'){
    const step=before.steps.find(s=>s.target===c.target)
    if(!step||step.status==='改善中')deny(422)
    if(c.close&&(c.result!=='有效控制'||before.steps.length!==1)||c.next&&c.result==='有效控制')deny(422)
    const images=await saveImages(db,ctx.root,ctx.paths,p.id,request,c.images,[],false,'verification')
    event('verify',{result:c.result,evidence:c.evidence,verifier:c.verifier,images,...c.next?phaseOf(p,c.next):{}},c.target,step.revision)
  }
  if(c.action==='close'||(c.action==='verify'&&c.close)){
    if(!(await decisionRights(db,actor)).grant(p,'close',grant.id))deny(403)
    const after=decisionOf(history,[...events,...added],p,day)
    if(after.block||!after.basis.length)deny(422)
    event('close',{basis:after.basis})
  }else if(c.action!=='verify'){
    if(!['当前待验证','延期验证','后续阶段验证'].includes(before.group))deny(409)
    if(c.action==='delay'){
      if(c.resume<=day)deny(422)
      event(c.action,{verifier:c.verifier,reason:c.reason,resume:c.resume})
    }else if(c.action==='plan'){
      event(c.action,{verifier:c.verifier,reason:c.reason,...phaseOf(p,c.phase)})
    }else{
      if(before.group!==(c.action==='resume'?'延期验证':'后续阶段验证'))deny(409)
      event(c.action,{reason:c.reason})
    }
  }
  for(const e of added){
    await db.query(`insert into qe_decision_event(id,request_id,project,issue,ordinal,round_no,phase,project_version,
      version,actor,account,author,role_id,role_version,action,target,revision,body)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [e.id,request,p.id,issue,ordinal,head.round_no,p.phases[p.current].id,p.version,
      e.version,e.actor,e.account,e.author,grant.id,grant.version,e.action,e.target,e.revision,e.body])
  }
  const last=added.at(-1)!,closed=last.action==='close'
  await db.query('delete from qe_decision_reservation where issue=$1',[issue])
  const all=[...events,...added]
  const activePlan=decisionOf(history,all,p,day).schedule
  const booking=all.find(e=>e.id===activePlan)
  if(booking?.body.phase)await db.query('insert into qe_decision_reservation values($1,$2,$3,$4)',
    [issue,p.id,booking.body.phase,booking.id])
  if(!(await db.query(`update qe_issue set version=$2,closed_at=case when $3 then clock_timestamp() else null end
    where id=$1 and version=$4 and closed_at is null`,[issue,last.version,closed,head.version])).rowCount)deny(409)
  return {state:'done',requestId:request,id:issue,version:last.version,closed,events:added.map(e=>e.id)}
}

async function locked(ctx:Context,cmd:Write){
  const {db,actor,request}=ctx
  const who=[actor.person,actor.account,cmd.key]
  if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
  const p=(await readProjects(db,cmd.id))[0]
  if(!p)deny(403)
  await lockRequest(db,['qeDecision',...who])
  const old=(await db.query(`select * from qe_decision_request
    where actor=$1 and account=$2 and request_key=$3`,who)).rows[0]
  const c='change' in cmd?cmd.change:null
  const op=old?.receipt?.closed||c?.action==='close'?'close':'verify'
  const rights=await decisionRights(db,actor)
  const g=rights.grant(p,op,old?.role_id)
  if(!g)deny(403)
  const digest=hash('sha256',JSON.stringify(cmd))
  if(old){
    if(old.receipt.state==='void'){
      if(c)deny(409)
      return old.receipt
    }
    if(old.project!==p.id||old.issue!==cmd.issue||old.ordinal!==cmd.ordinal)deny(403)
    if(c&&digest!==old.digest)deny(409)
    return old.receipt
  }
  const head=(await db.query<Head>('select * from qe_issue where project=$1 and id=$2 for update',[p.id,cmd.issue])).rows[0]
  if(!head)deny(403)
  if('cancel' in cmd){
    if(!cmd.cancel)return {state:'unknown'}
    await voidRequest(ctx,who)
    return {state:'void'}
  }
  if(!(await db.query('select 1 from qe_effective_issue where id=$1',[cmd.issue])).rowCount)deny(409)
  const receipt=isReview(cmd)?await appendReview({...ctx,digest},p,cmd,g,head):await append(ctx,p,cmd,g,head)
  await db.query(`insert into qe_decision_request(actor,account,request_key,digest,request_id,role_id,role_version,
    project,issue,ordinal,receipt) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
  [...who,digest,request,g.id,g.version,p.id,cmd.issue,cmd.ordinal,receipt])
  const fresh=await decisionRights(db,actor)
  if(!fresh.grant(p,op,g.id)||receipt.closed&&!fresh.grant(p,'close',g.id))deny(403)
  return receipt
}

async function voidRequest(ctx:Context,who:string[]){
  await ctx.db.query(`insert into qe_decision_request(actor,account,request_key,digest,request_id,receipt)
    values($1,$2,$3,'',$4,$5)`,[...who,ctx.request,{state:'void'}])
}
export async function handleDecision(db:Client,actor:Session,kind:DecisionAction,input:unknown,
  request:string,root:string,paths:string[]){
  const ctx={db,actor,request,root,paths}
  if(kind==='verifyQueue')return queue(db,actor)
  if(kind==='reviewSave')return locked(ctx,decisionApi.reviewSave.input.parse(input))
  if(kind==='verifySave')return locked(ctx,decisionApi.verifySave.input.parse(input))
  if(kind==='verifyReceipt')return locked(ctx,decisionApi.verifyReceipt.input.parse(input))
  if(kind==='verifyOutcome'){
    const {key,cancel}=decisionApi.verifyOutcome.input.parse(input)
    if(!key.startsWith(actor.epoch+'.')||actor.restricted)deny(403)
    const who=[actor.person,actor.account,key]
    await lockRequest(db,['qeDecision',...who])
    const exists=await db.query('select 1 from qe_decision_request where actor=$1 and account=$2 and request_key=$3',who)
    if(exists.rowCount)return {settled:true}
    if(cancel)await voidRequest(ctx,who)
    return {settled:cancel}
  }
  const {id,issue,ordinal,file}=decisionApi.verifyImage.input.parse(input)
  const p=(await readProjects(db,id))[0]
  const rights=await decisionRights(db,actor)
  if(!p||!rights.grant(p,'view'))deny(403)
  const photo=(await db.query(`select f.* from qe_decision_image f join qe_decision_event e using(project,request_id)
    where f.project=$1 and f.id=$2 and e.issue=$3 and e.ordinal=$4 and (e.body->'images') ? f.id::text`,
    [id,file,issue,ordinal])).rows[0]
  if(!photo)deny(403)
  const bytes=await verified(await storage(db,root),photo)
  if(!rights.grant(p,'view'))deny(403)
  return {data:'data:image/png;base64,'+bytes.toString('base64')}
}
