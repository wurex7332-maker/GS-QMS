import type {Client} from 'pg'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import type {Project} from './qeContract.ts'
import type {MeasureEvent} from './qeIssueContract.ts'
import {active} from './qeMeasureRules.ts'
import {decisionOf,type SignedEvent} from './qeDecisionRules.ts'
import {readProjects} from './qeStore.ts'
import {projectPolicy} from './qePolicy.ts'
import {historyOf} from './qeMeasureService.ts'
import {grants} from './access.ts'

export async function decisionRights(db:Client,actor:Session){
  const policy=await projectPolicy(db,actor.person,actor.account)
  const sources=await grants(db,actor)
  function grant(p:Project,op:'view'|'verify'|'close',role?:string){
    return sources.find(g=>(!role||g.id===role)&&policy.decision(g,p,op))
  }
  return {grant,policy,canBrowse:sources.some(g=>g.features.some(f=>f.area==='verify'&&f.ops.includes('view')))}
}
export type Rights=Awaited<ReturnType<typeof decisionRights>>
export async function businessDay(db:Client):Promise<string>{
  return (await db.query("select to_char(clock_timestamp() at time zone 'Asia/Shanghai','YYYY-MM-DD') as day")).rows[0].day
}
export async function decisions(db:Client,p:Project,issue?:string,ordinal?:number){
  const {rows}=await db.query(`select e.issue,e.ordinal,e.round_no as round,e.id,e.version,e.phase,e.author,e.recorded_at,e.action,e.target,e.revision,e.body,e.actor,
    case when r.actor=e.actor and r.account=e.account and r.role_id=e.role_id and r.role_version=e.role_version
      and r.receipt->>'state'='done' and r.receipt->>'requestId'=e.request_id::text and r.receipt->>'id'=e.issue::text
      and (r.receipt->'events') ? e.id::text then e.account end account
    from qe_decision_event e join qe_decision_request r using(request_id)
    where e.project=$1 and ($2::uuid is null or e.issue=$2) and ($3::int is null or e.ordinal=$3)
    order by e.issue,e.version`,[p.id,issue,ordinal])
  return rows.map(({phase,recorded_at,...event})=>({...event,stage:p.phases.find(s=>s.id===phase)!.name,
    at:recorded_at.toISOString()})) as (SignedEvent&{issue:string,ordinal:number})[]
}
function groupBy<T extends {issue:string,ordinal:number}>(rows:T[]){
  const groups=new Map<string,T[]>()
  for(const r of rows){
    const k=r.issue+':'+r.ordinal
    if(!groups.has(k))groups.set(k,[])
    groups.get(k)!.push(r)
  }
  return (issue:string,n:number)=>groups.get(issue+':'+n)??[]
}
type Slot={issue:string,ordinal:number,version:number}
const phases=(p:Project)=>p.phases.slice(p.current+1).map(({id,name})=>({id,name}))
export async function projectDecisions(db:Client,actor:Session,p:Project,history:MeasureEvent[],entries:Slot[],withReviews=false,voided=new Set<string>()){
  const rights=await decisionRights(db,actor)
  const today=await businessDay(db)
  const byMeasure=groupBy(history),byCheck=groupBy(await decisions(db,p))
  const rows=new Map<string,Slot>()
  for(const r of entries)rows.set(r.issue+':'+r.ordinal,r)
  const read=!!rights.grant(p,'view'),canVerify=!!rights.grant(p,'verify'),canClose=!!rights.grant(p,'close')
  const items=Array.from(rows.values(),({issue,ordinal,version:v})=>{
    const actions=byCheck(issue,ordinal)
    const measures=byMeasure(issue,ordinal)
    const {closed,steps,block,status,group,schedule,reasonReady,plannedBy}=decisionOf(measures,actions,p,today)
    const version=Math.max(v,measures.at(-1)?.version??0,actions.at(-1)?.version??0)
    const all=actions.map(({actor:_,account:__,issue:___,ordinal:____,...e})=>e)
    const events=withReviews?all:all.filter(e=>!e.action.startsWith('review')&&e.action!=='reopen')
      .map(({round:_,...e})=>e)
    const phase=read&&schedule?actions.find(e=>e.id===schedule)?.body.phase:null
    const plannedName=phase?p.phases.find(s=>s.id===phase)?.name??'':''
    const common={issue,ordinal,version,closed,read,reasonReady,canVerify:canVerify&&!voided.has(issue),canClose:canClose&&!voided.has(issue),status,...withReviews?{plannedName}:{}}
    return read?{...common,block,steps,group,schedule,events,plannedBy:plannedBy??''}:
      {...common,block:'',steps:[],group:'',schedule:null,events:[],plannedBy:''}
  })
  return {decisions:items,day:today,future:phases(p),
    testers:canVerify?rights.policy.names([p.lead,...p.assist]).map(x=>x.name):[]}
}

async function projectQueue(db:Client,rights:Rights,p:Project,day:string){
  const rows=await db.query(`select i.id as issue,i.version,i.number,i.occurrence as ordinal,e.snapshot
    from qe_effective_issue i join lateral (select snapshot from qe_issue_event where issue=i.id
    and ordinal=i.occurrence and action in ('create','repeat','edit') order by version desc limit 1) e on true
    where i.project=$1 order by i.number`,[p.id])
  const byMeasure=groupBy(await historyOf(db,p)),byCheck=groupBy(await decisions(db,p))
  const participants=rights.policy.names([p.lead,...p.assist]).map(x=>x.name)
  return rows.rows.flatMap(({issue,number,ordinal,version,snapshot})=>{
    const history=byMeasure(issue,ordinal)
    if(!history.length)return []
    const events=byCheck(issue,ordinal)
    const state=decisionOf(history,events,p,day)
    if(!state.group&&state.status!=='暂时控制')return []
    const items=active(history.at(-1)!.after)
    const schedule=events.find(e=>e.id===state.schedule)
    const verified=events.findLast(e=>e.action==='verify'&&state.steps.some(x=>x.check===e.id))
    return [{id:p.id,project:p.name+' · '+p.spec,projectVersion:p.version,issue,number,ordinal,version,participants,
      stage:p.phases[p.current].name,description:snapshot.description,grade:snapshot.grade,category:snapshot.category,
      owners:[...new Set(items.map(m=>m.owner?.name??''))],future:phases(p),
      remaining:items.flatMap((m,i)=>state.steps[i].status==='有效控制'?[]:[String(m.no).padStart(2,'0')+' '+m.plan]),
      status:state.status,group:state.group,actual:items.map(m=>m.actual).sort().at(-1)??'',
      verifier:state.plannedBy??verified?.body.verifier??'',reason:schedule?.body.reason??'',resume:schedule?.body.resume??'',
      planned:p.phases.find(s=>s.id===schedule?.body.phase)?.name??'',plannedId:schedule?.body.phase??null,canVerify:!!rights.grant(p,'verify'),canClose:!!rights.grant(p,'close')}]
  })
}

// Keep only the assignee's next step, without feedback, signatures or verification evidence.
export async function personalProgress(db:Client,tasks:Awaited<ReturnType<typeof import('./qeMeasureAccess.ts').personalTasks>>,projects:Project[]){
  const day=await businessDay(db)
  const rows=[]
  for(const p of projects){
    const mine=tasks.filter(t=>t.id===p.id)
    if(!mine.length)continue
    const byMeasure=groupBy(await historyOf(db,p)),byCheck=groupBy(await decisions(db,p))
    for(const t of mine){
      const ids=new Set(t.state.items.map(m=>m.id))
      const safe=byMeasure(t.issue,t.ordinal).map(e=>({...e,after:{...e.after,reasons:t.state.reasons,items:e.after.items.filter(m=>ids.has(m.id))}}))
      const {status,steps}=decisionOf(safe,byCheck(t.issue,t.ordinal),p,day)
      const progress=Object.fromEntries(steps.map(s=>[s.target,s.status==='改善无效'?'改善中':s.status==='有效控制'?'已提交':s.status]))
      rows.push({...t,timing:{...t.timing,status},progress})
    }
  }
  return rows
}

export async function queueCounts(db:Client,projects:Project[]){
  const result=new Map<string,number>(),today=await businessDay(db)
  for(const p of projects){
    const measures=groupBy(await historyOf(db,p)),checks=groupBy(await decisions(db,p))
    const {rows}=await db.query('select id,occurrence from qe_effective_issue where project=$1',[p.id])
    result.set(p.id,rows.filter(r=>decisionOf(measures(r.id,r.occurrence),checks(r.id,r.occurrence),p,today).group).length)
  }
  return result
}

export async function queue(db:Client,actor:Session){
  const rights=await decisionRights(db,actor),day=await businessDay(db)
  if(!rights.canBrowse)deny(403)
  const projects=(await readProjects(db)).filter(p=>rights.grant(p,'view'))
  const items=[]
  for(const p of projects)items.push(...await projectQueue(db,rights,p,day))
  if(projects.some(p=>!rights.grant(p,'view')))deny(403)
  return {day,items:items.filter(i=>i.group),temporary:items.filter(i=>i.status==='暂时控制').map(i=>i.issue)}
}
