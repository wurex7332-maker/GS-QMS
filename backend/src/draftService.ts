import {isDeepStrictEqual} from 'node:util'
import {randomUUID,hash} from 'node:crypto'
import {open,unlink} from 'node:fs/promises'
import {join,basename} from 'node:path'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {grants} from './access.ts'
import {lockRequest} from './operations.ts'
import {transaction} from './data.ts'
import {applicable} from './permission.ts'
import {png,storage,verified} from './attachments.ts'
import {handlePaper,policyFor} from './paperService.ts'
import type {Sheet} from './paperContract.ts'
import type {Revision} from './inspectionContract.ts'
import {importGrants,visiblePoint} from './inspection.ts'
import {normalize} from './inspectionScope.ts'
import {draftApi as api,draftForm,reportProgress,planUpgrade,applyUpgrade,emptyDraft,
  type Draft,type DraftAction,type SaveDraft} from './draftContract.ts'

type Roles=Awaited<ReturnType<typeof grants>>
type Plant={code:string,name:string,role_id:string}
export type Batch={id:string,start_id:string,body:Sheet,handler:string,by:string,version:number,draft:Draft|null,saved_at:Date|null}
export const batches=`select b.id,b.start_id,s.body,coalesce(e.handler,b.owner_id) handler,
 coalesce(e.handler_name,s.author) as by,coalesce(e.version,0) as version,d.body draft,d.recorded_at saved_at
 from iqc_batch b join iqc_paper_start s on s.id=b.start_id
 left join lateral (select * from iqc_draft_event where batch=b.id order by version desc limit 1) e on true
 left join lateral (select body,recorded_at from iqc_draft_event where batch=b.id and action='save' order by version desc limit 1) d on true`
function role(roles:Roles,sites:Plant[],p:Sheet,op:'edit'|'takeDraft'|'transferDraft'|'view'){
  return roles.find(g=>policyFor([g],sites).allow(op==='view'?'view':'start',p.site,p)&&
    (op==='edit'||op==='view'||applicable(g,'ledger',op)&&g.features.some(f=>f.area==='ledger'&&f.ops.includes(op))))
}
export async function revision(db:Client,p:Sheet,id:string|null){
  if(!id)return null
  const r=(await db.query(`select r.id,r.body,r.version from iqc_revision r join iqc_material m on r.material=m.id
    where m.code_key=$1 and r.id=$2`,[normalize(p.code),id])).rows[0]
  if(!r)deny(422)
  return {...r.body,id:r.id,version:r.version} as Revision
}
// The same row may lose its template reference when detached or retained.
// Restore provenance only from the locked draft or the linked template,
// never from a client replacement for an existing row.
function restoreImports(points:Draft['points'],stored:Draft|null,base:Revision|null,trace:Roles){
  const saved=new Map(stored?.points.map(p=>[p.row,p]))
  const localImports=new Set<string>()
  const standard=new Map(base?.points.map(p=>[p.id,p]))
  for(const p of points){
    const prior=saved.get(p.row)
    const linked=standard.get(p.previous??'')
    const origin=standard.get(prior?.previous??p.row)
    if(p.previous&&prior&&prior.previous!==p.previous)deny(422)
    if(linked&&origin&&linked.id!==origin.id)deny(422)
    if(!prior&&!origin&&!linked){
      if(!p.previous&&p.imported)localImports.add(p.row)
      continue
    }
    const imported=prior?.imported??origin?.imported??linked?.imported
    if(p.imported&&!isDeepStrictEqual(p.imported,visiblePoint(trace,{...p,imported}).imported))deny(422)
    if(imported)p.imported=imported
  }
  return localImports
}

export async function validate(db:Client,b:Batch,cmd:SaveDraft,active:Roles){
  const body=cmd.body
  const from=b.draft?b.draft.template:b.body.template
  const current=await revision(db,b.body,body.template)
  const ids=new Set<string>()
  for(const point of body.points){
    if(point.previous){
      if(point.retained||ids.has(point.previous)||!current?.points.some(p=>p.id===point.previous))deny(422)
      ids.add(point.previous)
    }
    if(point.kind==='尺寸'){
      const num=/^[-+]?(?:\d+\.?\d*|\.\d+)$/
      if([point.low,point.high].some(v=>v&&!num.test(v)))deny(422)
    }
  }
  const trace=await importGrants(db,active,b.body.code)
  if(body.template===from){
    if(cmd.upgrade)deny(409)
    restoreImports(body.points,b.draft,current,trace)
    return null
  }
  if(!current||!cmd.upgrade||cmd.upgrade.from!==from)deny(409)
  const latest=await db.query(`select id from iqc_revision where material=(select material from iqc_revision where id=$1)
    order by version desc limit 1`,[current.id])
  if(latest.rows[0].id!==current.id)deny(409)
  const original=await revision(db,b.body,from)
  // Replay the comparison against the local edits the inspector actually saw.
  const input=draftForm.safeParse({...emptyDraft(original),...cmd.upgrade.before})
  if(!input.success)deny(422)
  const refs=new Set<string>()
  for(const p of input.data.points)if(p.previous){
    if(p.retained||refs.has(p.previous)||!original?.points.some(v=>v.id===p.previous))deny(422)
    refs.add(p.previous)
  }
  const localImports=restoreImports(input.data.points,b.draft,original,trace)
  const plan=planUpgrade(original,input.data,current)
  const answers=cmd.upgrade.choices
  const required=plan.conflicts.map(c=>c.key)
  if(plan.basisConflict)required.push('basis')
  if(!isDeepStrictEqual(Object.keys(answers).sort(),required.sort()))deny(422)
  const expected=applyUpgrade(plan,answers)
  // A new batch-only row still has the inspector's own workbook fields.
  // Compare it exactly as captured before adoption. Stored and template rows
  // must match the server's projection for the current inspector.
  const expectedView=expected.points.map(p=>
    !p.previous&&localImports.has(p.row)?p:visiblePoint(trace,p))
  if(!isDeepStrictEqual(expectedView,body.points)||body.decision!==''||
    body.basis!==expected.basis||body.revision!==expected.revision||body.drawing!==expected.drawing)deny(422)
  body.points=expected.points
  return {...cmd.upgrade,before:{...cmd.upgrade.before,points:input.data.points},to:current.id,fromVersion:original?.version??0,toVersion:current.version,previous:plan.changes.map(c=>({feature:c.key,
    from:c.base.id,to:c.latest?.id??null})),added:current.points.filter(p=>!original?.points.some(o=>o.feature===p.feature)).map(p=>p.feature)}
}

// AUTH-05 PNG validation, private namespace, durable exclusive writes, digest
// verification and rollback. Links belong to a batch revision, never to an
// unrelated access_object. No client-supplied file IDs or paths are accepted.
const prefix='data:image/png;base64,'
export async function images(db:Client,root:string,batch:string,version:number|{report:string},body:Draft,created:string[]|null){
  // Keep immutable report images separate from drafts, including a direct first submission.
  const report=typeof version==='number'?null:version.report
  if(!body.visual.photos.length)return
  await lockRequest(db,['file_store'])
  const dir=await storage(db,root)
  for(const image of body.visual.photos){
    if(created){
      if(!image.src.startsWith(prefix))deny(422)
      const bytes=png(image.src.slice(prefix.length)),digest=hash('sha256',bytes)
      let file=(report?
        await db.query('select * from iqc_initial_photo where batch=$1 and report=$2 and digest=$3',[batch,report,digest]):
        await db.query('select * from iqc_draft_photo where batch=$1 and digest=$2',[batch,digest])).rows[0]
      if(!file){
        file={id:randomUUID(),bytes:bytes.length,digest}
        const path=join(dir,file.id)
        const fd=await open(path,'wx',0o600)
        created.push(path)
        try{await fd.writeFile(bytes);await fd.sync()}finally{await fd.close()}
        await db.query(report?
          'insert into iqc_initial_photo(id,batch,report,bytes,digest) values($1,$2,$3,$4,$5)':
          'insert into iqc_draft_photo(id,batch,version,bytes,digest) values($1,$2,$3,$4,$5)',
          [file.id,batch,report??version,bytes.length,digest])
      }
      await verified(dir,file)
      image.src=file.id
    }else{
      const file=(report?
        await db.query('select * from iqc_initial_photo where batch=$1 and report=$2 and id=$3',[batch,report,image.src]):
        await db.query('select * from iqc_draft_photo where batch=$1 and id=$2',[batch,image.src])).rows[0]
      if(!file)deny(409)
      image.src=prefix+(await verified(dir,file)).toString('base64')
    }
  }
}
export async function recoverDraftFiles(db:Client,root:string,created:string[],report=false){
  if(!created.length)return
  await transaction(db,async()=>{
    await lockRequest(db,['file_store'])
    const dir=await storage(db,root)
    for(const path of created){
      const file=basename(path)
      if(join(dir,file)!==path)deny(409)
      if(!(await db.query(report?'select 1 from iqc_initial_photo where id=$1':'select 1 from iqc_draft_photo where id=$1',[file])).rowCount)await unlink(path)
    }
  })
}

export async function handleDraft(db:Client,actor:Session,kind:DraftAction,input:unknown,requestId:string,root:string,created:string[],
  ensureOpen:(batch:string)=>Promise<void>){
  const active=await grants(db,actor)
  const sites=(await db.query<Plant>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code')).rows
  const allowed=(p:Sheet,op:Parameters<typeof role>[3])=>role(active,sites,p,op)
  const expired=(list:Roles)=>list.some(r=>r.until&&Date.parse(r.until)<=Date.now())
  const identity=[actor.person,actor.account]
  async function read(id:string){
    const b=(await db.query<Batch>(batches+' where b.id=$1',[id])).rows[0]
    if(!b||!allowed(b.body,'view'))deny(403)
    return b
  }
  async function eligible(b:Batch){
    const people=await db.query(`select p.person_id as person,p.name,a.id as account from directory_person p
      join auth_account a on p.person_id=a.person where a.enabled and not p.inactive and a.valid_until is null and p.person_id<>$1`,[b.handler])
    const valid=new Map<string,{name:string,person:string,roles:Roles}>()
    for(const {person,name,account} of people.rows){
      const roles=await grants(db,{...actor,person,account})
      if(role(roles,sites,b.body,'takeDraft')&&!expired(roles))valid.set(person,{name,person,roles})
    }
    return valid
  }
  async function desk(){
    if(!active.some(g=>['leader','iqc'].includes(g.profile)&&g.features.some(f=>f.area==='ledger'&&f.ops.includes('view'))))deny(403)
    const visible=(await db.query<Batch>(batches)).rows.filter(r=>allowed(r.body,'view'))
    return visible.map(r=>{
      const mine=r.handler===actor.person
      return {id:r.id,startId:r.start_id,version:r.version,by:r.by,mine,
        canEdit:mine&&!!allowed(r.body,'edit'),canTake:!mine&&!!allowed(r.body,'takeDraft'),
        canTransfer:!!allowed(r.body,'transferDraft'),saved:r.saved_at?.toISOString()??null,
        template:r.draft?r.draft.template:r.body.template,...(r.draft?reportProgress(r.draft):{filled:0,total:0})}
    })
  }
  let recipient:Roles=[]
  async function execute(){
    if(kind==='draftDesk')return {items:await desk()}
    if(kind==='draftRead'||kind==='draftTargets'){
      const batch=await read(api[kind].input.parse(input).id)
      if(kind==='draftTargets'){
        if(!allowed(batch.body,'transferDraft'))deny(403)
        await ensureOpen(batch.id)
        const people=await eligible(batch)
        const visible=(await db.query<Batch>(`select b.body,coalesce(f.actor,r.actor,b.handler) handler
          from (${batches}) b left join iqc_initial_report r on r.batch=b.id
          left join lateral (select actor from iqc_flow_event where report=r.id order by version desc limit 1) f on true`))
          .rows.filter(r=>allowed(r.body,'view'))
        return {version:batch.version,items:[...people.values()].map(({person,name})=>({person,name,load:visible.filter(r=>r.handler===person).length}))}
      }
      if(batch.handler!==actor.person||!allowed(batch.body,'edit'))deny(403)
      await ensureOpen(batch.id)
      const history=(await db.query(`select version,action,author as by,previous_name as "from",handler_name as "to",
        recorded_at,reason,upgrade is not null as upgrade from iqc_draft_event where batch=$1 order by version`,[batch.id])).rows
      const body=batch.draft?draftForm.parse(batch.draft):null
      if(body){
        const trace=await importGrants(db,active,batch.body.code)
        body.points=body.points.map(p=>visiblePoint(trace,p))
        await images(db,root,batch.id,batch.version,body,null)
      }
      return {version:batch.version,body,history:history.map(({recorded_at,...event})=>({...event,time:recorded_at.toISOString()}))}
    }
    const cmd=api[kind].input.parse(input)
    if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
    const ref=[...identity,cmd.key]
    await lockRequest(db,['draft',...ref])
    const digest=hash('sha256',JSON.stringify([kind,cmd]))
    const old=(await db.query(`select r.digest,e.batch as id,e.version,e.action,e.request_id as "requestId"
      from iqc_draft_receipt r left join iqc_draft_event e on e.request_id=r.request_id
      where r.actor=$1 and r.account=$2 and r.request_key=$3`,ref)).rows[0]
    if(old){
      if(!old.id){
        if(!('cancel' in cmd))deny(409)
        return {state:'void'}
      }
      const b=await read(old.id)
      if(!allowed(b.body,old.action==='save'?'edit':old.action==='take'?'takeDraft':'transferDraft'))deny(403)
      if(!('cancel' in cmd)&&digest!==old.digest)deny(409)
      return {state:'done',id:old.id,version:old.version,action:old.action,requestId:old.requestId}
    }
    const commit=(id:string|null)=>db.query('insert into iqc_draft_receipt(actor,account,request_key,digest,request_id) values($1,$2,$3,$4,$5)',[...ref,digest,id])
    if('cancel' in cmd){
      if(!policyFor(active,sites).allow('view'))deny(403)
      if(cmd.cancel)await commit(null)
      return {state:cmd.cancel?'void':'unknown'}
    }
    let id:string
    if('startId' in cmd){
      const existing=(await db.query('select id from iqc_batch where start_id=$1',[cmd.startId])).rows[0]
      if(existing)id=existing.id
      else{
        if(cmd.expected!==0)deny(409)
        const r=await handlePaper(db,actor,'paperSave',{startId:cmd.startId,key:cmd.key},requestId)
        if(!('id' in r)||typeof r.id!=='string')deny(409)
        id=r.id
      }
    }else id=cmd.id
    await lockRequest(db,['draft-batch',id])
    const b=await read(id)
    const action='body' in cmd?'save':'to' in cmd?'transfer':'take'
    const g=allowed(b.body,action==='save'?'edit':action==='take'?'takeDraft':'transferDraft')
    if(!g)deny(403)
    await ensureOpen(b.id)
    if(b.version!==cmd.expected)deny(409)
    let next=actor.person,name=actor.name,reason='',upgrade=null
    if('body' in cmd){
      if(b.handler!==actor.person)deny(403)
      upgrade=await validate(db,b,cmd,active)
      await images(db,root,id,b.version+1,cmd.body,created)
    }else if('to' in cmd){
      const transfer=api.draftTransfer.input.parse(cmd)
      const person=(await eligible(b)).get(transfer.to)
      if(!person)deny(403)
      next=person.person;name=person.name;reason=transfer.reason
      recipient=person.roles
    }else if(b.handler===actor.person)deny(409)
    await db.query(`insert into iqc_draft_event
      (batch,version,action,actor,account,role_id,role_version,author,prior,handler,previous_name,handler_name,reason,upgrade,body,request_id)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [id,b.version+1,action,...identity,g.id,g.version,actor.name,b.handler,next,b.by,name,reason,upgrade,'body' in cmd?cmd.body:null,requestId])
    await commit(requestId)
    return {state:'done',id,action,version:b.version+1,requestId}
  }
  const result=await execute()
  if(expired(active)||expired(recipient))deny(403)
  return result
}
