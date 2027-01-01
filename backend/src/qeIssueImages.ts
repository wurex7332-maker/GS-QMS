import type {Client} from 'pg'
import {hash,randomUUID} from 'node:crypto'
import {open,unlink} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {png,storage,verified} from './attachments.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import {transaction} from './data.ts'

// A client can retain an existing picture only from the precise draft or
// occurrence being revised. Re-store draft pictures on formal submission:
// a private draft's file ID never becomes a route to a public record.
export async function saveImages(db:Client,root:string,created:string[],project:string,request:string,
  inputs:string[],previous:string[],publishDraft:boolean,measure:boolean|'verification'|'import'=false){
  const table=measure==='import'?'qe_import_image':measure==='verification'?'qe_decision_image':measure?'qe_measure_image':'qe_issue_image'
  const ids:string[]=[]
  if(!inputs.length)return ids
  await lockRequest(db,['file_store'])
  const dir=await storage(db,root)
  for(const src of inputs){
    let bytes:Buffer
    if(previous.includes(src)){
      const file=(await db.query(`select * from ${table} where project=$1 and id=$2 ${measure?'':'and retired_at is null'}`,[project,src])).rows[0]
      if(!file||previous.filter(id=>id===src).length!==1||inputs.indexOf(src)!==inputs.lastIndexOf(src))deny(409)
      bytes=await verified(dir,file)
      if(!publishDraft){ids.push(src);continue}
    }else{
      const prefix='data:image/png;base64,'
      if(!src.startsWith(prefix))deny(422)
      bytes=png(src.slice(prefix.length))
    }
    const id=randomUUID(),path=join(dir,id)
    const file=await open(path,'wx',0o600)
    created.push(path)
    try{await file.writeFile(bytes);await file.sync()}finally{await file.close()}
    const digest=hash('sha256',bytes)
    await verified(dir,{id,digest,bytes:bytes.length})
    await db.query(`insert into ${table}(id,project,request_id,digest,bytes) values($1,$2,$3,$4,$5)`,
      [id,project,request,digest,bytes.length])
    ids.push(id)
  }
  return ids
}

export async function previewImage(db:Client,root:string,project:string,id:string,person:string,account:string,add:boolean){
  const file=(await db.query(`select f.* from qe_issue_image f join qe_issue_event e on e.request_id=f.request_id
    where f.project=$1 and f.id=$2 and f.retired_at is null and e.project=f.project and
      (e.issue is not null or ($5 and exists(select 1 from qe_issue_draft d where d.project=f.project
         and d.person=$3 and d.account=$4 and (d.body->'images') ? f.id::text)))`,[project,id,person,account,add])).rows[0]
  if(!file)deny(403)
  return {data:'data:image/png;base64,'+(await verified(await storage(db,root),file)).toString('base64')}
}

// Only after a committed change. A private file can never be re-attached
// once absent from its draft, and a published image always has a new ID.
// Leave the digest and retirement timestamp for reconciliation.
export async function collectDraftImages(db:Client,root:string){
  await transaction(db,async()=>{
    await lockRequest(db,['file_store'])
    const orphans=await db.query(`select f.* from qe_issue_image f
      join qe_issue_event e on e.request_id=f.request_id and e.action='draft'
      where f.retired_at is null and not exists(select from qe_issue_draft d
        where d.project=f.project and (d.body->'images') ? f.id::text) limit 30`)
    if(!orphans.rowCount)return
    const dir=await storage(db,root)
    for(const file of orphans.rows){
      try{
        await verified(dir,file)
        await unlink(join(dir,file.id))
      }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
      await db.query('update qe_issue_image set retired_at=clock_timestamp() where id=$1',[file.id])
    }
  })
}

export async function recoverIssueFiles(db:Client,root:string,paths:string[]){
  await transaction(db,async()=>{
    await lockRequest(db,['file_store'])
    const dir=await storage(db,root)
    for(const path of paths){
      const id=basename(path)
      if(join(dir,id)!==path)deny(409)
      if(!(await db.query('select 1 from qe_issue_image where id=$1 union all select 1 from qe_measure_image where id=$1 union all select 1 from qe_decision_image where id=$1 union all select 1 from qe_import_image where id=$1',[id])).rowCount)await unlink(path)
    }
  })
}
