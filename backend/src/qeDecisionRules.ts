import {currentReview} from './qeReviewRules.ts'
import {active,complete,emptyState} from './qeMeasureRules.ts'
import type {Measure,MeasureEvent,DecisionEvent} from './qeIssueContract.ts'
import type {Project} from './qeContract.ts'

export type SignedEvent=DecisionEvent & {actor:string,account:string}
type Stage=Pick<Project,'phases'|'current'>
export function validReason(text:string){
  const s=text.trim()
  return !!s&&!/^(待分析|待确认|待查|待定|未知|不明|未查明|暂无|无|[-—/]+|N\/?A)$/i.test(s)
}
export function materialChanged(a:Measure,b:Measure){
  return a.kind!==b.kind||a.cause.trim()!==b.cause.trim()||a.plan.trim()!==b.plan.trim()||a.actual!==b.actual
}
// Never compare only the final values: editing and then restoring the text
// cannot resurrect a signature on an earlier revision.
function revisions(history:MeasureEvent[]){
  const prior=new Map<string,Measure>(),result=new Map<string,number>()
  for(const e of history){
    for(const item of e.after.items){
      const old=prior.get(item.id)
      if(!old||materialChanged(old,item))result.set(item.id,e.version)
      prior.set(item.id,item)
    }
  }
  return result
}
function latestBooking(events:SignedEvent[]):SignedEvent|null{
  let plan:SignedEvent|null=null
  for(const event of events){
    if(event.body.phase||event.body.resume)plan=event
    else if(event.action!=='verify'||!plan?.target||plan.target===event.target)plan=null
  }
  return plan
}
export function decisionOf(history:MeasureEvent[],events:SignedEvent[],p:Stage,today:string){
  const state=history.at(-1)?.after??emptyState()
  const items=active(state),versions=revisions(history)
  const signers=new Map<string,SignedEvent>(),seen=new Map<string,number>()
  for(const e of events){
    seen.set(e.id,(seen.get(e.id)??0)+1)
    if(e.action==='verify'&&e.target)signers.set(e.target,e)
  }
  const required=items.some(m=>validReason(m.cause))||state.reasons.some(c=>validReason(c.cause))
  const steps=items.map(m=>{
    const revision=versions.get(m.id)!
    const last=signers.get(m.id),ok=complete(m)&&m.actual<=today
    const valid=ok&&last?.revision===revision&&last.version>revision&&last.actor&&last.account&&last.author.trim()&&
      last.body.verifier?.trim()&&last.body.evidence?.trim()&&last.body.result&&
      seen.get(last.id)===1
    const status=!ok?'改善中':valid?last.body.result!:'待验证'
    return {target:m.id,status,revision,check:valid?last.id:null,stale:!!last&&!valid}
  })
  const basis=steps.flatMap(x=>x.status==='有效控制'&&x.check?
    [{target:x.target,revision:x.revision,verification:x.check}]:[])
  const gaps=steps.flatMap((x,i)=>x.status==='有效控制'?[]:[String(items[i].no).padStart(2,'0')])
  const block=!items.length?'请先添加改善措施':gaps.length?'措施 '+gaps.join('、')+' 尚未有效控制，请逐条处理':
    !required?'结案前请补充至少一条明确原因':''
  const closed=events.some(e=>e.action==='close')
  if(closed){
    const review=currentReview(events)
    return {steps,basis,block,status:'已结案',closed,group:review?'已结案待复查':'',
      schedule:review?.id??null,reasonReady:required,plannedBy:undefined}
  }
  const status=!items.length?'待分析':steps.some(s=>s.status==='待验证')?'待验证':
    steps.some(s=>s.status==='改善中'||s.status==='改善无效')?'改善中':
    steps.some(s=>s.status==='暂时控制')?'暂时控制':block?'待分析':'待结案'
  // One booking per issue. A later explicit booking supersedes it. For a
  // next stage chosen on verification, another row's result is not a cancellation.
  let plan=latestBooking(events)
  if(plan?.target&&!steps.some(s=>s.target===plan?.target&&s.check===plan?.id))plan=null
  // A booking cannot outlive the work it covered. Once an intervening
  // revision removed the final outstanding item, later additions start fresh.
  if(plan){
    const previous=new Map<string,Measure>(),rev=new Map<string,number>()
    for(const e of history){
      let outstanding=false
      for(const m of active(e.after)){
        const prior=previous.get(m.id)
        if(!prior||materialChanged(prior,m))rev.set(m.id,e.version)
        previous.set(m.id,m)
        const signed=signers.get(m.id)
        if(complete(m)&&m.actual<=today&&(!signed||signed.revision!==rev.get(m.id)||
          signed.body.result!=='有效控制'||!signed.body.evidence?.trim()))outstanding=true
      }
      if(e.version>plan.version&&!outstanding){plan=null;break}
    }
  }
  const scheduled=plan?.body
  const future=scheduled?.phase&&p.phases.findIndex(s=>s.id===scheduled.phase)>p.current
  const later=scheduled?.resume&&scheduled.resume>today
  const possible=steps.some(s=>s.status!=='有效控制'&&s.status!=='改善中')
  const group=!block?'待确认结案':!possible?'':later?'延期验证':future?'后续阶段验证':
    status==='待验证'||plan?.body.resume||plan?.body.phase?'当前待验证':''
  const schedule=possible&&(later||future)?plan!.id:null
  return {steps,basis,block,status,closed,group,schedule,reasonReady:required,plannedBy:plan?.body.verifier}
}
export function returnedGroup(result:ReturnType<typeof decisionOf>){
  return result.status==='待验证'?'当前待验证':'问题台账'
}
