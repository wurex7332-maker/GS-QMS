import {hash,randomUUID} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import {facts,project,type Facts} from './permission.ts'
import type {Sheet} from './paperContract.ts'
import {handlePaper,policyFor} from './paperService.ts'
import type {DraftAction} from './draftContract.ts'
import {batches,handleDraft,images,recoverDraftFiles,revision,validate,type Batch} from './draftService.ts'
import {importGrants,visiblePoint} from './inspection.ts'
import {normalize} from './inspectionScope.ts'
import {initialReview} from './initialReview.ts'
import {initialApi,initialSnapshot,type InitialAction,type InitialHeader,type InitialSnapshot} from './initialContract.ts'

type Roles=Awaited<ReturnType<typeof grants>>
type Site={code:string,name:string,role_id:string}
type RecordRow=InitialHeader & {paper:Sheet,actor:string,snapshot:InitialSnapshot,access:unknown}
type Started=Batch & {started:Date,due:Date,calendar:number,author:string,siteName:string}
const source=` from iqc_initial_report r left join access_object a on a.id=r.id`
const selectReport=`select a.facts as access,r.id,r.batch,r.actor,r.inspector,r.submitted_at as submitted,
  r.handoff as status,r.conclusion as decision,r.snapshot->'paper' as paper,
  r.snapshot->>'number' as number,r.snapshot->>'name' as name,r.snapshot->>'siteName' as "siteName"`
const summary=(r:RecordRow):InitialHeader=>{
  const {template:_,supplierId:__,...paper}=r.paper
  return {id:r.id,batch:r.batch,number:r.number,paper,inspector:r.inspector,
    submitted:new Date(r.submitted).toISOString(),decision:r.decision,status:r.status,name:r.name,siteName:r.siteName}
}

// A team queue is not a report grant. Only infer relationships with direct
// evidence. Do not manufacture cross-department links from matching text.
function readable(roles:Roles,actor:Session,r:RecordRow){
  const p=r.paper
  const doc='document:'+r.id
  const external=facts.safeParse(r.access)
  const link=external.success&&external.data.area==='reports'&&external.data.formal&&
    external.data.keys.includes(doc)?external.data:null
  const keys=[doc,'batch:'+r.batch,'item:'+normalize(p.code),...link?.keys??[]]
  if(p.supplierId)keys.push('supplier:'+p.supplierId)
  const relations={...link?.relations[actor.person]}
  if(actor.person===r.actor){
    for(const profile of ['iqc','leader'] as const)
      relations[profile]=[...relations[profile]??[],'own']
  }
  const record:Facts={area:'reports',formal:true,keys,relations:{[actor.person]:relations},
    fields:{decision:r.decision,measure:'read',picture:'read',defect:'read'}}
  const canonical=(limits:string[])=>limits.map(k=>k.startsWith('item:')?'item:'+normalize(k.slice(5)):k)
  // Neither template access on another role nor report summary access
  // entitles the viewer to the source of a measurement in this report.
  const measurementRoles:Roles=[]
  let visible=false,picture=false,defect=false
  for(const g of roles){
    const scoped={...g,limit:canonical(g.limit),defaults:canonical(g.defaults??[])}
    const fields=project(actor.person,[scoped],record,'view')
    if(!fields)continue
    visible=true
    if(fields.measure)measurementRoles.push(g)
    if(fields.picture)picture=true
    if(fields.defect)defect=true
  }
  return visible?{measurementRoles,picture,defect}:null
}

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

// Caller owns the QMS session, administration lock, transaction and commit audit.
export async function handleInitial(db:Client,actor:Session,kind:InitialAction|DraftAction,input:unknown,requestId:string,root:string,created:string[]){
  if(actor.restricted)deny(403)
  if(!Object.hasOwn(initialApi,kind))return openDraft(db,actor,kind as DraftAction,input,requestId,root,created)
  const active=await grants(db,actor)
  const sites=(await db.query<Site>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code')).rows
  const policy=policyFor(active,sites)
  async function execute(action:InitialAction){
    if(action==='initialQueue'){
      initialApi.initialQueue.input.parse(input)
      policy.requireRight('view')
      const rows=await db.query<RecordRow>(selectReport+source)
      return {items:rows.rows.filter(r=>policy.allow('view',r.paper.site,r.paper)).map(r=>({
        batch:r.batch,id:readable(active,actor,r)?r.id:null,status:r.status,decision:r.decision
      }))}
    }
    if(action==='initialList'||action==='initialRead'){
      if(!active.some(g=>g.features.some(f=>f.area==='reports'&&f.ops.includes('view'))))deny(403)
      if(action==='initialList'){
        initialApi.initialList.input.parse(input)
        const rows=await db.query<RecordRow>(selectReport+source+' order by r.submitted_at desc,r.id')
        return {items:rows.rows.filter(r=>readable(active,actor,r)).map(summary)}
      }
      const {id}=initialApi.initialRead.input.parse(input)
      const r=(await db.query<RecordRow>(selectReport+',r.snapshot'+source+' where r.id=$1',[id])).rows[0]
      const access=r&&readable(active,actor,r)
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
    const byPoint=new Map(base?.points.map(v=>[v.id,v.feature]))
    const links=body.points.map(v=>({row:v.row,point:v.previous,feature:v.previous?byPoint.get(v.previous)??null:null}))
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
