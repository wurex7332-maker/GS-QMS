import {hash,randomUUID} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import {readable,source,selectReport,type RecordRow} from './initialAccess.ts'
import {handlePaper,policyFor} from './paperService.ts'
import type {DraftAction,DraftPoint} from './draftContract.ts'
import {needsMatch,type ActivePoint,type Revision} from './inspectionContract.ts'
import {batches,handleDraft,images,recoverDraftFiles,revision,validate,type Batch} from './draftService.ts'
import {importGrants,visiblePoint} from './inspection.ts'
import {currentPaper,historyRoles,readingList,readingPhotos,samePart,summary} from './partReading.ts'
import {initialReview} from './initialReview.ts'
import {initialApi,initialSnapshot,type InitialAction} from './initialContract.ts'

type Roles=Awaited<ReturnType<typeof grants>>
type Site={code:string,name:string,role_id:string}
type Started=Batch & {started:Date,due:Date,calendar:number,author:string,siteName:string}

export function recoverInitialFiles(db:Client,root:string,created:string[]){
  return recoverDraftFiles(db,root,created,true)
}

async function closed(db:Client,id:string){
  return (await db.query('select id,handoff from iqc_initial_report where batch=$1',[id])).rows[0]
}

// All draft and submission requests share the auth transaction, then the
// same batch lock. A completed draft remains in history, never in edit mode.
async function openDraft(db:Client,actor:Session,kind:DraftAction,input:unknown,requestId:string,root:string,created:string[]){
  const result=await handleDraft(db,actor,kind,input,requestId,root,created,async batch=>{
    if(await closed(db,batch))deny(409)
  })
  if(kind==='draftDesk'&&'items' in result&&result.items){
    const done=new Set((await db.query('select batch from iqc_initial_report')).rows.map(r=>r.batch))
    for(const row of result.items)if('id' in row&&done.has(row.id)){
      Object.assign(row,{canTake:false,canEdit:false,canTransfer:false,saved:null,filled:0,total:0})
    }
  }
  return result
}

async function queryReport(db:Client,actor:Session,action:Exclude<InitialAction,'initialSubmit'|'initialReceipt'>,
  input:unknown,root:string,active:Roles,policy:ReturnType<typeof policyFor>){
  if(action==='initialQueue'){
    initialApi.initialQueue.input.parse(input)
    if(!policy.allow('view'))return {items:[]}
    const rows=await db.query<RecordRow>(selectReport+source)
    return {items:rows.rows.filter(r=>policy.allow('view',r.paper.site,r.paper)).map(r=>({
      batch:r.batch,id:readable(active,actor,r)?r.id:null,status:r.status,decision:r.decision
    }))}
  }
  if(action==='partLookup'||action==='partPhotos'){
    const {startId}=initialApi[action].input.parse(input)
    const paper=await currentPaper(db,actor,startId,policy)
    return action==='partPhotos'?readingPhotos(db,root,actor,active,paper,initialApi.partPhotos.input.parse(input)):
      readingList(db,actor,active,paper)
  }
  if(!historyRoles(active).length)deny(403)
  if(action==='initialList'){
    initialApi.initialList.input.parse(input)
    const rows=await db.query<RecordRow>(selectReport+source+' order by r.submitted_at desc,r.id')
    return {items:rows.rows.filter(r=>readable(active,actor,r)).map(summary)}
  }
  const {id}=initialApi[action].input.parse(input)
  const context=action==='partReport'?await currentPaper(db,actor,initialApi.partReport.input.parse(input).startId,policy):null
  return reportDetail(db,actor,id,root,active,context)
}

export async function reportDetail(db:Client,actor:Session,id:string,root:string,active:Roles,context:RecordRow['paper']|null=null){
  const r=(await db.query<RecordRow>(selectReport+',r.snapshot'+source+' where r.id=$1',[id])).rows[0]
  const access=r&&(!context||samePart(context,r))&&readable(active,actor,r)
  if(!access)deny(403)
  const {body,system,links,creator,started,due,calendar,templateVersion,rules}=r.snapshot
  const snapshot=initialSnapshot.parse({body,system,links,creator,started,due,calendar,templateVersion,rules})
  if(!access.measurementRoles.length){
    const visual=snapshot.body.visual
    if(!access.picture)visual.photos=[]
    else await images(db,root,r.batch,{report:id},snapshot.body,null)
    return {...summary(r),limited:true,defect:access.defect?visual.note:null,photos:visual.photos}
  }
  const trace=await importGrants(db,access.measurementRoles,r.paper.code)
  snapshot.body.points=snapshot.body.points.map(p=>visiblePoint(trace,p))
  await images(db,root,r.batch,{report:id},snapshot.body,null)
  return {...summary(r),...snapshot}
}

// When an upgrade kept the local standard, the new template can have a
// different name or point number. Only the server-replayed upgrade chain
// can justify keeping that identity without a fresh manual confirmation.
async function verifyCarried(db:Client,batch:string,pending:Map<string,ActivePoint>){
  const upgrades=await db.query<{prior:ActivePoint[],before:DraftPoint[],after:DraftPoint[]}>(`
    select r.body->'points' as prior,e.upgrade->'before'->'points' as before,e.body->'points' as after
    from iqc_draft_event e join iqc_revision r on r.id=(e.upgrade->>'from')::uuid
    where e.batch=$1 and e.upgrade is not null order by e.version desc`,[batch])
  for(const event of upgrades.rows){
    const prior=new Map(event.prior.map(p=>[p.feature,p]))
    const before=new Map(event.before.map(p=>[p.row,p]))
    const after=new Map(event.after.map(p=>[p.row,p]))
    for(const [row,target] of pending){
      const old=prior.get(target.feature),local=before.get(row),saved=after.get(row)
      if(!old||!local||!saved||local.previous!==old.id||saved.previous!==target.id||
        needsMatch(target,saved)||needsMatch(target,local)||!['keep','same'].includes(local.match))deny(422)
      if(local.match==='same'||!needsMatch(old,local))pending.delete(row)
      else pending.set(row,{...old,...local})
    }
    if(!pending.size)return
  }
  deny(422)
}

async function reportLinks(db:Client,batch:string,points:DraftPoint[],base:Revision|null){
  const byId=new Map(base?.points.map(p=>[p.id,p]))
  const pending=new Map<string,ActivePoint>()
  const links=points.map(p=>{
    const old=p.previous?byId.get(p.previous):null
    if(!old){
      if(p.previous||p.match!=='new')deny(422)
      return {row:p.row,point:null,feature:null}
    }
    if(p.match!=='same'&&p.match!=='keep')deny(422)
    if(p.match==='keep'&&needsMatch(old,p))pending.set(p.row,{...old,...p})
    return {row:p.row,point:old.id,feature:old.feature}
  })
  if(pending.size)await verifyCarried(db,batch,pending)
  return links
}

// Caller owns the QMS session, administration lock, transaction and commit audit.
export async function handleInitial(db:Client,actor:Session,kind:InitialAction|DraftAction,input:unknown,requestId:string,root:string,created:string[]){
  if(actor.restricted)deny(403)
  if(!Object.hasOwn(initialApi,kind))return openDraft(db,actor,kind as DraftAction,input,requestId,root,created)
  const active=await grants(db,actor)
  const sites=(await db.query<Site>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code')).rows
  const policy=policyFor(active,sites)
  async function execute(action:InitialAction){
    if(action!=='initialSubmit'&&action!=='initialReceipt')
      return queryReport(db,actor,action,input,root,active,policy)
    const cmd=initialApi[action].input.parse(input)
    if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
    const ref=[actor.person,actor.account,cmd.key]
    await lockRequest(db,['initial',...ref])
    const digest=hash('sha256',JSON.stringify(cmd))
    const previous=(await db.query(`select k.digest,k.report as id,k.request_id as "requestId",r.batch,
      r.snapshot->'paper' as paper,b.start_id as "startId",r.handoff as status from iqc_initial_receipt k
      left join iqc_initial_report r on r.id=k.report left join iqc_batch b on b.id=r.batch where k.actor=$1 and k.account=$2 and k.request_key=$3`,ref)).rows[0]
    if(previous){
      if(!previous.id){
        if(!policy.allow('start'))deny(403)
        if('cancel' in cmd)return {state:'void'}
        deny(409)
      }
      const {id,batch,startId,requestId:original,status,paper}=previous
      policy.requireRight('start',paper.site,paper)
      if(!('cancel' in cmd)&&previous.digest!==digest)deny(409)
      return {state:'done',action:'initialSubmit',id,batch,startId,requestId:original,status}
    }
    const receipt=(report:string|null)=>db.query(`insert into iqc_initial_receipt
      (actor,account,request_key,request_id,digest,report) values($1,$2,$3,$4,$5,$6)`,[...ref,requestId,digest,report])
    if('cancel' in cmd){
      if(!policy.allow('start'))deny(403)
      if(cmd.cancel)await receipt(null)
      return {state:cmd.cancel?'void':'unknown'}
    }
    let batch=(await db.query('select id from iqc_batch where start_id=$1',[cmd.startId])).rows[0]?.id
    if(!batch){
      if(cmd.expected!==0)deny(409)
      const made=await handlePaper(db,actor,'paperSave',{startId:cmd.startId,key:cmd.key},requestId)
      if(!('id' in made)||typeof made.id!=='string')deny(409)
      batch=made.id
    }
    await lockRequest(db,['draft-batch',batch])
    const b=(await db.query<Started>(`select x.*,s.started,s.due,s.author,s.calendar,f.name as "siteName"
      from (${batches}) x join iqc_paper_start s on s.id=x.start_id join iqc_site f on f.code=s.site where x.id=$1`,[batch])).rows[0]
    if(!b||b.handler!==actor.person)deny(403)
    const p=b.body
    const role=policy.requireRight('start',p.site,p)
    if(b.version!==cmd.expected||await closed(db,batch))deny(409)
    const body=cmd.body
    const review=initialReview(body,p.quantity)
    if(review.issue||!body.decision)deny(422)
    await validate(db,b,cmd,active)
    const base=await revision(db,p,body.template)
    const links=await reportLinks(db,batch,body.points,base)
    const id=randomUUID()
    const status=body.decision==='合格'?'待贴标':'待处置'
    if(body.visual.special){body.visual.actual='';body.visual.defects=''}
    else body.visual.amount=''
    await images(db,root,batch,{report:id},body,created)
    const snapshot={...initialSnapshot.parse({body,system:review.system,links,creator:b.author,
      templateVersion:base?.version??null,started:b.started.toISOString(),due:b.due.toISOString(),
      calendar:b.calendar,rules:'IN-04/v1'}),paper:p,number:p.lot+'-1',name:base?.name??p.code,siteName:b.siteName}
    await db.query(`insert into iqc_initial_report(id,batch,draft_version,template,snapshot,conclusion,handoff,
      actor,account,inspector,role_id,role_version,request_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id,batch,b.version,body.template,snapshot,body.decision,status,actor.person,actor.account,actor.name,role.id,role.version,requestId])
    await receipt(id)
    return {state:'done',action:'initialSubmit',id,batch,startId:cmd.startId,requestId,status}
  }
  const result=await execute(kind as InitialAction)
  if(active.some(g=>g.until&&Date.parse(g.until)<=Date.now()))deny(403)
  return result
}
