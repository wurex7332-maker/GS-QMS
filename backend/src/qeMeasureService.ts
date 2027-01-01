import {decisionOf} from './qeDecisionRules.ts'
import {decisions,businessDay,personalProgress} from './qeDecisionView.ts'
import {hash} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import type {Project} from './qeContract.ts'
import {measureApi,type MeasureAction,type MeasureChange,type MeasureWrite,type MeasureState,type MeasureEvent,type Owner} from './qeIssueContract.ts'
import {measureContext,ownerOptions,personalState,personalTasks,resolveOwner} from './qeMeasureAccess.ts'
import {prepareImages,readMeasureFile} from './qeMeasureImages.ts'
import {applyMeasure,emptyState,owns,peScope,summary} from './qeMeasureRules.ts'
import {projectPolicy} from './qePolicy.ts'
import {readProjects} from './qeStore.ts'

export async function historyOf(db:Client,p:Project,issue?:string,ordinal?:number):Promise<MeasureEvent[]>{
  const {rows}=await db.query(`select issue,ordinal,version,recorded_at,phase,author,label,target,delay,reason,body
    from qe_measure_event where project=$1 and version is not null
      and ($2::uuid is null or issue=$2) and ($3::int is null or ordinal=$3) order by issue,version`,[p.id,issue,ordinal])
  return rows.map(({recorded_at,phase,body,...event})=>({...event,after:body,timing:summary(body),
    phase:p.phases.find(s=>s.id===phase)!.name,at:recorded_at.toISOString()}))
}

function labelFor(c:MeasureChange,old:Owner|null,owner:Owner|null){
  if(c.action==='assign')return old?'改派负责人':'指派负责人'
  if(c.action==='cause')return '补充原因'
  if(c.action==='cancel')return '取消措施'
  if(c.action==='replace')return '标记替代'
  if(!c.target)return '新增措施'
  return old?.ref!==owner?.ref||old?.name!==owner?.name?'改派负责人':'更新措施'
}

type Permission='add'|'edit'|'view'
type Lookup=ReturnType<typeof measureApi.measureReceipt.input.parse>
type Command=MeasureWrite|Lookup
function accessFor(c:Command){
  if(!('change' in c))return 'view'
  if(c.role==='qe')return 'edit'
  const op=c.change
  if(op.action!=='cause'&&op.action!=='save'||'owner' in op||'category' in op||'reason' in op)deny(403)
  return op.action==='save'&&op.target?'edit':'add'
}
async function frame(db:Client,actor:Session,p:Project,issue:string,ordinal:number,channel:'qe'|'pe'){
  const head=(await db.query('select version,occurrence,closed_at,exists(select from qe_issue_void where issue=$2) as voided from qe_issue where project=$1 and id=$2 for update',[p.id,issue])).rows[0]
  if(!head||ordinal>head.occurrence)deny(403)
  const {rows}=await db.query(`select body from qe_measure_event where issue=$1 and ordinal=$2 and version is not null
    order by version desc limit 1`,[issue,ordinal])
  const state:MeasureState=rows[0]?.body??emptyState()
  // Inherit only the category known before this occurrence, never earlier ownership.
  if(!rows.length&&ordinal>0){
    const last=await db.query(`select body->>'category' as value from qe_measure_event
      where issue=$1 and ordinal<$2 and version is not null order by version desc limit 1`,[issue,ordinal])
    state.category=last.rows[0]?.value??state.category
  }
  const ctx=await measureContext(db,actor)
  const keys=ctx.keys(p),pe=channel==='pe',binding=ctx.binding
  const policy=await projectPolicy(db,actor.person,actor.account)
  async function authorized(op:Permission,target?:string|null,role?:string){
    const source=(await grants(db,actor)).find(g=>(!role||g.id===role)&&(pe?
      !head.voided&&!head.closed_at&&binding&&ordinal===head.occurrence&&peScope(g,keys,op)&&owns(state,binding.ref,target):
      policy.issues(g,p,op)))
    if(!source)deny(403)
    return source
  }
  return {state,keys,head,authorized,engineer:pe?{ref:binding?.ref,name:actor.name}:null}
}
type Frame=Awaited<ReturnType<typeof frame>>

async function prepare(db:Client,root:string,paths:string[],request:string,cmd:MeasureWrite,f:Frame,actor:Session){
  const c=cmd.change
  const prior='target' in c?f.state.items.find(m=>m.id===c.target):undefined
  const original=prior?.owner??(c.action==='assign'?f.state.assigned:null)
  const owner=f.engineer??await resolveOwner(db,f.keys,'owner' in c?c.owner:undefined,original,c.action==='assign'?'add':'edit')
  const day=(await db.query("select to_char(clock_timestamp() at time zone 'Asia/Shanghai','YYYY-MM-DD') as day")).rows[0].day
  await prepareImages(db,root,paths,cmd.id,request,f.state,c)
  const state=applyMeasure(f.state,c,owner,day,actor.name,f.engineer?.ref??null)
  const target=c.action==='save'?c.target??state.items.at(-1)!.id:'target' in c?c.target:null
  const delayed=c.action==='save'&&prior?.lastPlan&&c.form.due>prior.lastPlan
  return {state,target,label:labelFor(c,original,owner),delay:delayed?c.delay!.trim():'',
    reason:'reason' in c?c.reason?.trim()??'':''}
}

async function record(db:Client,p:Project,actor:Session,cmd:Command,f:Frame,request:string,root:string,paths:string[],source?:{role:string,phase:string}){
  const {issue,ordinal,role,key}=cmd
  const who=[actor.person,actor.account,key]
  if(!key.startsWith(actor.epoch+'.'))deny(409)
  await lockRequest(db,['qeMeasure',...who])
  if((await db.query('select 1 from qe_measure_void where actor=$1 and account=$2 and request_key=$3',who)).rowCount){
    if('change' in cmd)deny(409)
    await f.authorized('view')
    return {state:'void'}
  }
  const prior=(await db.query(`select * from qe_measure_event where actor=$1 and account=$2 and request_key=$3`,who)).rows[0]
  const digest=hash('sha256',JSON.stringify(cmd))
  if(prior){
    if(prior.project!==p.id||prior.issue!==issue||prior.ordinal!==ordinal||prior.channel!==role)deny(403)
    await f.authorized(prior.permission,prior.target,prior.role_id)
    if('change' in cmd&&digest!==prior.digest)deny(409)
    return prior.receipt
  }
  const op=accessFor(cmd)
  const row='change' in cmd&&'target' in cmd.change?cmd.change.target:null
  const grant=await f.authorized(op,row,source?.role)
  if('cancel' in cmd&&!cmd.cancel)return {state:'unknown'}
  let version:number|null=null,update
  if('change' in cmd){
    if(f.head.voided||f.head.closed_at||ordinal!==f.head.occurrence||cmd.expected!==f.head.version||cmd.projectVersion!==p.version)deny(409)
    update=await prepare(db,root,paths,request,cmd,f,actor)
    version=cmd.expected+1
    if(!(await db.query('update qe_issue set version=$2 where id=$1 and version=$3',[issue,version,cmd.expected])).rowCount)deny(409)
  }
  const receipt=update?{state:'done',id:issue,version,requestId:request,target:update.target}:{state:'void'}
  await db.query(`insert into qe_measure_event(actor,account,request_key,digest,request_id,author,role_id,role_version,
    channel,permission,project,project_version,phase,issue,ordinal,version,action,target,label,reason,delay,body,receipt)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
  [...who,digest,request,actor.name,grant.id,grant.version,role,op,p.id,p.version,source?.phase??p.phases[p.current].id,
    issue,ordinal,version,'change' in cmd?cmd.change.action:'void',update?.target,update?.label??'',update?.reason??'',
    update?.delay??'',update?.state,receipt])
  if(update&&(await db.query('select 1 from qe_decision_reservation where issue=$1',[issue])).rowCount){
    const current=decisionOf(await historyOf(db,p,issue,ordinal),await decisions(db,p,issue,ordinal),p,await businessDay(db))
    if(!current.schedule)await db.query('delete from qe_decision_reservation where issue=$1',[issue])
  }
  await f.authorized(op,row,grant.id)
  return receipt
}

export async function handleMeasure(db:Client,actor:Session,kind:MeasureAction,input:unknown,
  request:string,root:string,paths:string[],source?:{role:string,phase:string}){
  // A reassigned writer cannot read the original receipt. Under the same
  // request lock, only attest that this exact account's operation is final.
  if(kind==='measureOutcome'){
    const {key,cancel}=measureApi.measureOutcome.input.parse(input)
    if(actor.restricted||!key.startsWith(actor.epoch+'.'))deny(403)
    const who=[actor.person,actor.account,key]
    await lockRequest(db,['qeMeasure',...who])
    const known=await db.query(`select 1 from qe_measure_event where actor=$1 and account=$2 and request_key=$3
      and receipt->>'state' in ('done','void')
      union all select 1 from qe_measure_void where actor=$1 and account=$2 and request_key=$3`,who)
    if(known.rowCount===1)return {settled:true}
    if(!cancel||known.rowCount!==0)return {settled:false}
    // Serialize with record(): the loser of this race cannot publish later.
    await db.query('insert into qe_measure_void(actor,account,request_key,request_id) values($1,$2,$3,$4)',[...who,request])
    return {settled:true}
  }
  const cmd=measureApi[kind].input.parse(input)
  if(!('id' in cmd)){
    const roles=await grants(db,actor)
    if(!roles.some(g=>g.profile==='pe'&&g.features.some(o=>o.area==='improvement'&&o.ops.includes('view'))))deny(403)
    const projects=await readProjects(db)
    const ctx=await measureContext(db,actor)
    const tasks=await personalTasks(db,ctx,roles,projects)
    if(kind==='measureTasks')return {items:tasks}
    const items=await personalProgress(db,tasks,projects)
    if(roles.some(g=>g.until&&Date.parse(g.until)<=Date.now()))deny(403)
    return {items}
  }
  const p=(await readProjects(db,cmd.id))[0]
  if(!p)deny(403)
  if(!('ordinal' in cmd)){
    const policy=await projectPolicy(db,actor.person,actor.account)
    const check=async()=>{if(!(await grants(db,actor)).some(g=>policy.issues(g,p,'edit')))deny(403)}
    await check()
    const items=await ownerOptions(db,(await measureContext(db,actor)).keys(p))
    await check()
    return {items}
  }
  const f=await frame(db,actor,p,cmd.issue,cmd.ordinal,cmd.role)
  if('file' in cmd){
    const g=await f.authorized('view')
    const data=await readMeasureFile(db,root,p.id,cmd.issue,cmd.ordinal,cmd.file,
      f.engineer?personalState(f.state,f.engineer.ref):undefined)
    await f.authorized('view',null,g.id)
    return data
  }
  return record(db,p,actor,kind==='measureSave'?measureApi.measureSave.input.parse(input):
    measureApi.measureReceipt.input.parse(input),f,request,root,paths,source)
}
