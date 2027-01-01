import {hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import type {Project} from './qeContract.ts'
import {deny} from './authRoutes.ts'
import {grants} from './access.ts'
import {readProjects} from './qeStore.ts'
import {projectPolicy} from './qePolicy.ts'
import {lockRequest} from './operations.ts'
import {active} from './qeMeasureRules.ts'
import {historyOf} from './qeMeasureService.ts'
import {businessDay,decisions} from './qeDecisionView.ts'
import {decisionOf} from './qeDecisionRules.ts'
import {voidApi,type VoidKind,type VoidCheck,type VoidSave,type VoidImpact} from './qeVoidContract.ts'

async function authority(db:Client,actor:Session,p:Project,role?:string){
  const policy=await projectPolicy(db,actor.person,actor.account)
  return (await grants(db,actor)).find(g=>(!role||role===g.id)&&policy.issues(g,p,'voidIssue'))
}

export async function voidInfoFor(db:Client,actor:Session,p:Project){
  const rows=await db.query(`select issue,version,effective_at,phase,author,reason,impact
    from qe_issue_void where project=$1 and issue is not null order by effective_at,issue`,[p.id])
  return {canVoid:!!await authority(db,actor,p),
    voids:rows.rows.map(({effective_at,phase,...v})=>({...v,phase:p.phases.find(s=>s.id===phase)!.name,at:effective_at.toISOString()}))}
}

// The original occurrence histories stay intact. Count all measures for disclosure,
// and only live measures of the latest occurrence for the pending work warning.
async function preview(db:Client,p:Project,c:VoidCheck):Promise<VoidImpact>{
  const head=(await db.query('select * from qe_effective_issue where project=$1 and id=$2',[p.id,c.issue])).rows[0]
  if(!head||head.version!==c.expected||head.occurrence!==c.ordinal||p.version!==c.projectVersion)deny(409)
  const history=await historyOf(db,p,c.issue)
  const current=history.filter(e=>e.ordinal===c.ordinal)
  const latest=current.at(-1)?.after
  const events=await decisions(db,p,c.issue,c.ordinal)
  const status=decisionOf(current,events,p,await businessDay(db))
  return {occurrences:c.ordinal+1,measures:new Set(history.flatMap(e=>e.after.items.map(m=>m.id))).size,
    current:latest&&!head.closed_at?active(latest).length:0,closed:!!head.closed_at,
    assigned:!!latest?.assigned&&!head.closed_at,
    planned:status.group==='待确认结案'?'确认结案':status.group?status.closed?'复查':'验证':'无'}
}

type Source=NonNullable<Awaited<ReturnType<typeof authority>>>
async function apply(db:Client,actor:Session,p:Project,c:VoidSave,request:string,g:Source){
  const impact=await preview(db,p,c)
  if(!isDeepStrictEqual(impact,c.impact))deny(409)
  const version=c.expected+1
  if(!(await db.query('update qe_issue set version=$3 where project=$1 and id=$2 and version=$4',
    [p.id,c.issue,version,c.expected])).rowCount)deny(409)
  await db.query(`insert into qe_issue_void(request_id,actor,account,request_key,digest,project,issue,ordinal,
    project_version,version,phase,role_id,role_version,author,reason,impact)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [request,actor.person,actor.account,c.key,hash('sha256',JSON.stringify(c)),p.id,c.issue,c.ordinal,
      p.version,version,p.phases[p.current].id,g.id,g.version,actor.name,c.reason,impact])
  await db.query('delete from qe_decision_reservation where project=$1 and issue=$2',[p.id,c.issue])
  if(!await authority(db,actor,p,g.id))deny(403)
  return {state:'done',id:c.issue,version,requestId:request}
}

export async function handleVoid(db:Client,actor:Session,kind:VoidKind,input:unknown,request:string){
  if(kind==='issueVoidPreview'){
    const c=voidApi.issueVoidPreview.input.parse(input)
    const p=(await readProjects(db,c.id))[0]
    if(!p||!await authority(db,actor,p))deny(403)
    return preview(db,p,c)
  }
  const payload=voidApi[kind].input.parse(input)
  if(!payload.key.startsWith(actor.epoch+'.')||actor.restricted)deny(403)
  const who=[actor.person,actor.account,payload.key]
  await lockRequest(db,['qeVoid',...who])
  const known=(await db.query('select * from qe_issue_void where actor=$1 and account=$2 and request_key=$3',who)).rows[0]
  const fence=()=>db.query(`insert into qe_issue_void(request_id,actor,account,request_key,digest) values($1,$2,$3,$4,'')`,[request,...who])
  if(kind==='issueVoidOutcome'){
    const c=voidApi.issueVoidOutcome.input.parse(input)
    if(!known&&c.cancel)await fence()
    return {settled:!!known||c.cancel}
  }
  const c=voidApi[kind].input.parse(input)
  const p=(await readProjects(db,c.id))[0]
  if(!p)deny(403)
  const grant=await authority(db,actor,p,known?.role_id)
  if(!grant)deny(403)
  if(known){
    if(!known.issue){
      if('reason' in c)deny(409)
      return {state:'void'}
    }
    if(known.project!==p.id||known.issue!==c.issue||known.ordinal!==c.ordinal)deny(403)
    if('reason' in c&&known.digest!==hash('sha256',JSON.stringify(c)))deny(409)
    return {state:'done',id:c.issue,version:known.version,requestId:known.request_id}
  }
  if('cancel' in c){
    if(!c.cancel)return {state:'unknown'}
    await fence()
    return {state:'void'}
  }
  return apply(db,actor,p,c,request,grant)
}
