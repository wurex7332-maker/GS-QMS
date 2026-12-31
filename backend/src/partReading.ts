import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {readable,selectReport,source,type RecordRow} from './initialAccess.ts'
import {readingDetails,type InitialHeader} from './initialContract.ts'
import {matchesScope,reportDetailFields} from './permission.ts'
import {normalize} from './inspectionScope.ts'
import type {grants} from './access.ts'
import type {Sheet} from './paperContract.ts'
import type {policyFor} from './paperService.ts'
import {png,storage,verified} from './attachments.ts'

type Roles=Awaited<ReturnType<typeof grants>>
type BatchContext={paper:Sheet,handler:string}
type Note={id:string,report:string,kind:string,reference:string,occurred:string,details:unknown,images:number}

export function summary(r:RecordRow):InitialHeader{
  const {template:_,supplierId:__,...paper}=r.paper
  return {id:r.id,batch:r.batch,number:r.number,paper,inspector:r.inspector,
    submitted:new Date(r.submitted).toISOString(),decision:r.decision,status:r.status,name:r.name,siteName:r.siteName}
}

// Never accept the material, vendor or handler from the browser. The same
// start survives first save, but access follows the latest handoff.
export async function currentPaper(db:Client,actor:Session,startId:string,policy:ReturnType<typeof policyFor>){
  const {rows:[current]}=await db.query<BatchContext>(`
    select s.body as paper,coalesce((select handler from iqc_draft_event
      where batch=b.id order by version desc limit 1),b.owner_id,s.actor) as handler
    from iqc_paper_start s left join iqc_batch b on b.start_id=s.id
    where s.id=$1 and (s.closed is null or s.closed='saved' and b.id is not null)
      and not exists(select from iqc_initial_report where batch=b.id)`,[startId])
  if(!current||current.handler!==actor.person)deny(403)
  policy.requireRight('start',current.paper.site,current.paper)
  return current.paper
}

export function samePart(paper:Sheet,r:RecordRow){
  return normalize(r.paper.code)===normalize(paper.code)&&
    (paper.site!==r.paper.site||paper.number!==r.paper.number)
}

export function historyRoles(active:Roles){
  return active.filter(g=>g.features.some(f=>f.area==='reports'&&f.ops.includes('view')))
}

export async function readingList(db:Client,actor:Session,active:Roles,paper:Sheet){
  const code=normalize(paper.code)
  const feeds=(await db.query('select kind,sample from iqc_reading_feed where enabled order by kind')).rows
  const alerts=(await db.query(`select distinct kind,message as text,vendor is not null as specific
    from iqc_reading_alert join iqc_reading_feed using(kind)
    where enabled and published and published_at<=now() and code_key=$1 and (vendor is null or vendor=$2)
    order by specific desc,kind,text`,[code,paper.supplierId])).rows
  // At this stage only the material is known. Supplier, document and duty
  // restrictions stay on individual records; never infer them from the batch.
  const inMaterial=(limits:string[])=>matchesScope(
    limits.filter(k=>k.startsWith('item:')).map(k=>'item:'+normalize(k.slice(5))),['item:'+code])
  const roles=historyRoles(active).filter(g=>inMaterial(g.defaults??[])&&inMaterial(g.limit))
  const canRead=roles.length>0
  if(!canRead)return {alerts,feeds,canRead,canDetails:false,history:[],entries:[]}
  const rows=await db.query<RecordRow>(selectReport+source+`
    where lower(btrim(r.snapshot->'paper'->>'code'))=$1 order by r.submitted_at desc,r.id`,[code])
  const details=new Set<string>(),pictures=new Set<string>()
  const history=rows.rows.flatMap(r=>{
    if(!samePart(paper,r))return []
    const access=readable(roles,actor.person,r)
    if(!access)return []
    if(access.defect)details.add(r.id)
    if(access.picture)pictures.add(r.id)
    return [{...summary(r),details:access.defect,measurements:access.measurementRoles.length>0,sameSupplier:!!paper.supplierId&&r.paper.supplierId===paper.supplierId}]
  })
  const notes=details.size?(await db.query<Note>(`select n.id,n.report,n.kind,n.reference,
    to_char(n.occurred,'YYYY-MM-DD') as occurred,n.details,
    (select count(*)::int from iqc_reading_photo p where p.note=n.id) as images
    from iqc_reading_note n join iqc_reading_feed using(kind)
    where enabled and published and n.report=any($1::uuid[]) order by n.occurred desc,n.id`,[[...details]])).rows:[]
  const entries=notes.map(({details,images,...note})=>({...note,...readingDetails.parse(details),
    images:pictures.has(note.report)?images:0}))
  // Decide from authorized field access, never from hidden complaint counts.
  const canDetails=history.length?details.size>0:roles.some(g=>reportDetailFields(g.profile))
  return {alerts,feeds,canRead,canDetails,history,entries}
}

export async function readingPhotos(db:Client,root:string,actor:Session,roles:Roles,paper:Sheet,{id,thumbnail}:{id:string,thumbnail?:boolean}){
  const {rows:[row]}=await db.query<RecordRow>(selectReport+source+`
    join iqc_reading_note n on n.report=r.id join iqc_reading_feed f on f.kind=n.kind
    where n.id=$1 and n.published and f.enabled`,[id])
  if(!row||!samePart(paper,row)||!readable(roles,actor.person,row)?.picture)deny(403)
  const {rows}=await db.query('select id,bytes,digest from iqc_reading_photo where note=$1 order by ordinal limit $2',[id,thumbnail?1:10])
  const dir=await storage(db,root)
  const photos=[]
  for(const file of rows){
    const encoded=(await verified(dir,file)).toString('base64')
    png(encoded)
    photos.push('data:image/png;base64,'+encoded)
  }
  return {photos}
}
