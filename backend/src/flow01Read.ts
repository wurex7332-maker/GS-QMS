import type {Client} from 'pg'
import {grants} from './access.ts'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {handleInitial} from './initialService.ts'
import {isDeepStrictEqual} from 'node:util'
import {currentPaper,samePart} from './partReading.ts'
import {policyFor} from './paperService.ts'
import {mayReadOpinions,readable,selectReport,source,type RecordRow} from './initialAccess.ts'
import {flowApi,type FlowAction} from './flow01Contract.ts'
import {eligibleOperator,live,type Roles,type Sites} from './flow01Rules.ts'
import {designated,pendingSeats,rosterKey,takeoverDuty} from './flow01Duty.ts'
import {handleFlow01,lockedReport} from './flow01Service.ts'

type Row=RecordRow & {report:string,handler:string,version:number,by:string,
  settled:boolean,effective:string|null,progress:string,signed:boolean,reviewed:string|null}
const reports=selectReport+`,r.id as report,coalesce(last.actor,r.actor) as handler,
  coalesce(last.version,0) as version,coalesce(last.author,r.inspector) as by,
  coalesce(last.action in ('self','request'),false) as settled,p.effective,p.progress,p.signed,p.reviewed`+
  source+` join iqc_purchase_progress p on p.report=r.id left join lateral (select * from iqc_flow_event where report=r.id order by version desc limit 1) last on true`

export async function history(db:Client,actor:Session,roles:Roles,report:string){
  const {rows:[row]}=await db.query<Row>(reports+' where r.id=$1',[report])
  const access=row&&readable(roles,actor,row)
  if(!access)deny(403)
  const history=access.defect?(await db.query(`select e.action,e.author,e.recorded_at as at,
    coalesce(prev.author,r.inspector) as "from",e.result,e.note from iqc_flow_event e
    join iqc_initial_report r on r.id=e.report left join iqc_flow_event prev
    on prev.report=e.report and prev.version=e.version-1 where e.report=$1 order by e.version`,[report])).rows:[]
  const assigned=mayReadOpinions(actor,roles,row)?(await db.query('select seat,name from iqc_flow_task where report=$1 order by seat',[report])).rows:[]
  return {status:row.progress,effective:row.effective,version:row.version,by:access.defect?row.by:'',
    history:history.map(e=>({...e,at:e.at.toISOString()})),assigned}
}

export async function queue(db:Client,actor:Session,roles:Roles,sites:Sites,withSignatures=false,withReviews=false){
  const policy=policyFor(roles,sites)
  const {rows}=await db.query<Row>(reports+" where r.conclusion='不合格'")
  const items=[]
  for(const r of rows){
    if(!policy.allow('view',r.paper.site,r.paper))continue
    const mine=r.handler===actor.person
    const canAct=mine&&!r.settled&&!!eligibleOperator(roles,sites,r.paper,'self')
    let canTake=false
    if(!mine&&!r.settled){
      const candidates=roles.filter(g=>eligibleOperator([g],sites,r.paper,'take'))
      if(candidates.length)try{
        await takeoverDuty(db,actor,r,candidates)
        canTake=true
      }catch(e){if((e as {authStatus?:number}).authStatus!==403)throw e}
    }
    items.push({batch:r.batch,version:r.version,by:r.by,mine,canAct,canTake,status:r.progress,
      ...withSignatures?{labelDue:mine&&r.signed}:{},
      ...withReviews?{reviewed:mine&&!!r.reviewed}:{},
      effective:r.effective,report:canAct||canTake||readable(roles,actor,r)?r.id:null})
  }
  return {items}
}

export async function signatureTasks(db:Client,actor:Session,roles:Roles){
  const seats=await pendingSeats(db,actor,roles)
  if(!seats.length)return {items:[],ruleConflict:false}
  const {rows}=await db.query<Row>(reports+' where r.id=any($1::uuid[])',[seats.map(s=>s.report)])
  const byReport=new Map(rows.map(r=>[r.id,r]))
  let ruleConflict=false
  const items=seats.flatMap(({paused,...s})=>{
    const r=byReport.get(s.report)
    if(!r||r.progress!=='待签核'||!readable(roles,actor,r))return []
    if(paused){ruleConflict=true;return []}
    return [{...s,number:r.number,paper:r.paper.number,site:r.siteName,code:r.paper.code}]
  })
  return {items,ruleConflict}
}

async function options(db:Client,actor:Session,roles:Roles,sites:Sites,input:unknown){
  const ref=flowApi.flowOptions.input.parse(input)
  const empty={allowed:false,ready:false,roster:'',engineering:'',qe:''}
  const state='report' in ref?await lockedReport(db,ref.report):null
  if(state&&state.handler!==actor.person)deny(403)
  if(state&&(state.decision!=='不合格'||state.settled))deny(409)
  const paper='startId' in ref?await currentPaper(db,actor,ref.startId,policyFor(roles,sites)):state!.paper
  if(!eligibleOperator(roles,sites,paper,'self',!state))return empty
  try{
    const saved='startId' in ref?(await db.query('select id from iqc_batch where start_id=$1',[ref.startId])).rows[0]:null
    const seats=await designated(db,actor,state??{paper,batch:saved?.id})
    return {allowed:true,ready:true,roster:rosterKey(seats),engineering:seats[0].name,qe:seats[1].name}
  }catch(e){
    if((e as {authStatus?:number}).authStatus!==409)throw e
    return {...empty,allowed:true}
  }
}

export async function handleFlow(db:Client,actor:Session,kind:FlowAction,input:unknown,requestId:string,
  root:string,created:string[]){
  if(kind==='flowApply'||kind==='flowReceipt')
    return handleFlow01(db,actor,kind,input,requestId,root,created)
  if(kind==='flowDraftSave'){
    const {plan,...draft}=flowApi.flowDraftSave.input.parse(input)
    if(draft.body.decision!=='不合格')deny(422)
    const saved=await handleInitial(db,actor,'draftSave',draft,requestId,root,created)
    const value=flowApi.flowDraftSave.output.parse(saved)
    if(value.requestId===requestId)
      await db.query('insert into iqc_flow_plan values ($1,$2)',[requestId,plan])
    else if(!isDeepStrictEqual((await db.query('select body from iqc_flow_plan where request_id=$1',[value.requestId])).rows[0]?.body,plan))deny(409)
    return value
  }
  if(kind==='flowDraftRead'){
    const {id}=flowApi.flowDraftRead.input.parse(input)
    const draft=await handleInitial(db,actor,'draftRead',{id},requestId,root,created)
    const row=(await db.query(`select p.body from iqc_draft_event e left join iqc_flow_plan p using(request_id)
      where e.batch=$1 and e.action='save' order by e.version desc limit 1`,[id])).rows[0]
    return {...draft,plan:row?.body??null}
  }
  const roles=await grants(db,actor)
  async function get(){
    if(kind==='flowStatus')return history(db,actor,roles,flowApi.flowStatus.input.parse(input).report)
    if(kind==='flowTasks')return {items:(await signatureTasks(db,actor,roles)).items}
    const sites=(await db.query<Sites[number]>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code')).rows
    if(kind==='flowSummary'){
      const {startId}=flowApi.flowSummary.input.parse(input)
      const paper=startId?await currentPaper(db,actor,startId,policyFor(roles,sites)):null
      const {rows}=await db.query<Row>(reports+" where r.conclusion='不合格'")
      return {items:rows.filter(r=>(!paper||samePart(paper,r))&&readable(roles,actor,r))
        .map(r=>({report:r.id,status:r.progress,effective:r.effective}))}
    }
    if(kind==='flowOptions')return options(db,actor,roles,sites,input)
    return queue(db,actor,roles,sites)
  }
  const result=await get()
  // The original closed enum has no 特采. Only V2 can represent this value.
  if('items' in result){
    for(const item of result.items)if('effective' in item&&item.effective==='特采')item.effective=null
  }else if('effective' in result&&result.effective==='特采')result.effective=null
  if(roles.some(g=>!live(g)))deny(403)
  return result
}
