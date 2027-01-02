import type {Client} from 'pg'
import {hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {Session} from './authContract.ts'
import {grants} from './access.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import {storage,verified} from './attachments.ts'
import {projectPolicy} from './qePolicy.ts'
import {readProjects} from './qeStore.ts'
import {businessDay} from './qeDecisionView.ts'
import {importApi,type ImportAction,type Source} from './qeImportContract.ts'
import type {Sheet} from './qeImportParser.ts'
import {selection,ticket} from './qeImportPlan.ts'
import {writeBatch} from './qeImportWrite.ts'

async function scope(db:Client,a:Session,id:string){
  const p=(await readProjects(db,id))[0]
  const policy=await projectPolicy(db,a.person,a.account)
  const roles=await grants(db,a)
  if(!p||!roles.some(g=>policy.issues(g,p,'view')))deny(403)
  function writer(edit:boolean,role?:string){
    const grant=roles.find(g=>(!role||role===g.id)&&policy.issues(g,p,'add')&&(!edit||policy.issues(g,p,'edit')))
    if(!grant)deny(403)
    return grant
  }
  return {p,writer,proof:roles.some(g=>policy.decision(g,p,'view'))}
}
// Short preflight before any parser is started. The actual transaction repeats all checks.
export async function preflight(db:Client,a:Session,c:Source){
  const {p,writer}=await scope(db,a,c.id)
  writer(false)
  if(p.version!==c.version)deny(409)
}

async function history(db:Client,a:Session,id:string){
  const {proof}=await scope(db,a,id)
  const rows=await db.query(`select r.issue,r.ordinal,e.version,r.line,r.original,
    case when $2 then array(select file_id from qe_import_link l where l.batch=r.batch and l.line=r.line
      and l.purpose='proofImages' order by pos) end as images
    from qe_import_row r join qe_issue_event e on e.request_id=r.entry where r.project=$1 order by e.recorded_at`,[id,proof])
  const checked=await scope(db,a,id)
  if(proof&&!checked.proof)deny(403)
  return {items:rows.rows.map(({original:o,images,...v})=>({...v,no:o.no,actual:o.actual,phase:proof?o.phase:o.discovery,
    owner:o.owner,note:o.note,verification:proof?o.verification:'',verifier:proof?o.verifier:'',proof:images??[]}))}
}
async function originalImage(db:Client,a:Session,root:string,input:unknown){
  const {id,issue,ordinal,file}=importApi.issueImportProof.input.parse(input)
  if(!(await scope(db,a,id)).proof)deny(403)
  const image=(await db.query(`select f.* from qe_import_image f join qe_import_link l
    on l.batch=f.request_id and l.file_id=f.id and l.normalized_digest=f.digest and l.purpose='proofImages'
    join qe_import_row r on r.batch=l.batch and r.line=l.line and r.project=f.project
    where r.project=$1 and r.issue=$2 and r.ordinal=$3 and f.id=$4`,[id,issue,ordinal,file])).rows[0]
  if(!image)deny(403)
  const data=await verified(await storage(db,root),image)
  if(!(await scope(db,a,id)).proof)deny(403)
  return {data:'data:image/png;base64,'+data.toString('base64')}
}
type Access=Awaited<ReturnType<typeof scope>>
type Save=ReturnType<typeof importApi.issueImport.input.parse>
async function plan(db:Client,a:Session,access:Access,c:Source|Save,sheet:Sheet){
  const {p,writer}=access
  const config=(await db.query('select * from qe_issue_columns where project=$1',[p.id])).rows[0]
  if(p.version!==c.version||(config?.version??0)!==c.fieldsVersion)deny(409)
  const day=await businessDay(db)
  const current=await db.query(`select distinct on(e.issue,e.ordinal) e.snapshot->>'description' title
    from qe_issue_event e join qe_effective_issue i on e.issue=i.id
    where e.project=$1 and e.action in ('create','edit','repeat') order by e.issue,e.ordinal,e.version desc`,[p.id])
  const draft=selection(c,sheet,p,config?.fields??[],day,current.rows.map(r=>r.title))
  const g=writer(draft.needsEdit)
  const identity=[a.account,a.person,a.epoch,g.id,String(g.version)]
  return {draft,g,preview:ticket(c,draft,identity,'expires' in c?c.expires:undefined)}
}

async function commit(db:Client,a:Session,c:Save,access:Access,sheet:Sheet,request:string,root:string,paths:string[],digest:string){
  const {draft,g,preview}=await plan(db,a,access,c,sheet)
  if(c.expires<Date.now()||preview.digest!==c.digest||!isDeepStrictEqual(c.accepted,preview.accepted))deny(409)
  if(preview.pictures.some(i=>i.error))deny(422)
  const result=await writeBatch({db,actor:a,p:access.p,fieldsVersion:c.fieldsVersion,root,paths,
    batch:request,role:g.id,selection:draft,sheet})
  await db.query(`insert into qe_import_batch(request_id,actor,account,request_key,project,role_id,role_version,
    editing,file_digest,mapping,project_version,fields_version,preview_digest,payload_digest,receipt)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,[request,a.person,a.account,c.key,
    c.id,g.id,g.version,draft.needsEdit,c.fileHash,c.mapping,c.version,c.fieldsVersion,c.digest,digest,result])
  if(await businessDay(db)!==draft.day)deny(409)
  const fresh=await scope(db,a,c.id)
  fresh.writer(draft.needsEdit,g.id)
  return result
}
export async function handleImport(db:Client,a:Session,kind:ImportAction,input:unknown,
  request:string,root:string,paths:string[],sheet?:Sheet){
  if(kind==='issueImportProof')return originalImage(db,a,root,input)
  if(kind==='issueImportHistory')return history(db,a,importApi.issueImportHistory.input.parse(input).id)
  if(kind==='issueImportPreview'){
    const c=importApi.issueImportPreview.input.parse(input)
    return (await plan(db,a,await scope(db,a,c.id),c,sheet!)).preview
  }
  const c=kind==='issueImport'?importApi.issueImport.input.parse(input):
    kind==='issueImportOutcome'?importApi.issueImportOutcome.input.parse(input):importApi.issueImportReceipt.input.parse(input)
  if(!c.key.startsWith(a.epoch+'.'))deny(409)
  const who=[a.person,a.account,c.key]
  await lockRequest(db,['qeImport',...who])
  const prior=(await db.query('select * from qe_import_batch where actor=$1 and account=$2 and request_key=$3',who)).rows[0]
  const fence=()=>db.query('insert into qe_import_batch(request_id,actor,account,request_key,editing) values($1,$2,$3,$4,false)',[request,...who])
  if(!('id' in c)){
    if(!prior&&c.cancel)await fence()
    return {settled:!!prior||c.cancel}
  }
  const access=await scope(db,a,c.id)
  const digest='data' in c?hash('sha256',JSON.stringify({...c,data:undefined})):''
  if(prior?.receipt){
    if(prior.project!==c.id)deny(403)
    access.writer(prior.editing,prior.role_id)
    if(digest&&prior.payload_digest!==digest)deny(409)
    return prior.receipt
  }
  access.writer(false)
  if('cancel' in c){
    if(!prior&&c.cancel)await fence()
    return {state:prior||c.cancel?'void':'unknown'}
  }
  if(prior)deny(409)
  return commit(db,a,c,access,sheet!,request,root,paths,digest)
}
