import type {Client} from 'pg'
import {hash,randomUUID} from 'node:crypto'
import {crc32,inflateSync} from 'node:zlib'
import {lstat,mkdir,open,realpath,unlink} from 'node:fs/promises'
import {basename,join} from 'node:path'
import {z} from 'zod'
import {fileApi as api} from './fileContract.ts'
import {facts,project,type Facts} from './permission.ts'
import {objects,grants} from './access.ts'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {lockRequest} from './operations.ts'
import {transaction} from './data.ts'

// Narrow D07 image contract: 8-bit, non-interlaced, lossless, no ancillary payloads.
export function png(input:string){
  const b=Buffer.from(input,'base64')
  if(b.length>1048576||b.length<57||b.toString('base64')!==input||
    b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') deny(400)
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20)
  const channels=({0:1,2:3,4:2,6:4} as Record<number,number>)[b[25]]
  if(!width||!height||width>4096||height>4096||!channels||b[24]!==8||b[26]||b[27]||b[28]) deny(400)
  const stride=1+width*channels
  if(stride*height>16777216) deny(400)
  const parts:Buffer[]=[]
  for(let i=8;i+12<=b.length;){
    const len=b.readUInt32BE(i),end=i+8+len
    if(end+4>b.length || crc32(b.subarray(i+4,end))!==b.readUInt32BE(end)) deny(400)
    const tag=b.subarray(i+4,i+8).toString('latin1')
    if(i===8){
      if(tag!=='IHDR'||len!==13) deny(400)
    }else if(tag==='IDAT'&&parts.length<512) parts.push(b.subarray(i+8,end))
    else if(tag==='IEND'&&len===0&&end+4===b.length&&parts.length){
      const compressed=Buffer.concat(parts)
      try{
        const {buffer,engine}=inflateSync(compressed,{maxOutputLength:stride*height,info:true}) as unknown as
          {buffer:Buffer,engine:{bytesWritten:number}}
        if(buffer.length!==stride*height||engine.bytesWritten!==compressed.length) deny(400)
        for(let n=0;n<buffer.length;n+=stride) if(buffer[n]>4) deny(400)
      }catch{deny(400)}
      return b
    }else deny(400)
    i=end+4
  }
  return deny(400)
}

export async function storage(db:Client,root:string){
  const space=z.uuid().parse((await db.query('select namespace from file_space')).rows[0].namespace)
  const dir=join(await realpath(root),'qms-files-'+space)
  try{await mkdir(dir,{mode:0o700})}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
  if(!(await lstat(dir)).isDirectory()||await realpath(dir)!==dir) deny(503)
  return dir
}
type Stage={id:string,target:string,revision:number,owner_person:string,owner_account:string,
  digest:string,bytes:number,held:boolean,discarded:boolean,expired:boolean,expires:Date,linked:boolean}
const meta=(s:Stage)=>({file:s.id,id:s.target,version:s.revision,digest:s.digest,bytes:s.bytes})
export async function verified(dir:string,s:Pick<Stage,'id'|'bytes'|'digest'>){
  const path=join(dir,z.uuid().parse(s.id))
  const st=await lstat(path)
  if(!st.isFile()||st.nlink!==1||st.size!==s.bytes) deny(409)
  const file=await open(path,'r')
  try{
    const data=await file.readFile()
    if(hash('sha256',data)!==s.digest) deny(409)
    return data
  }finally{await file.close()}
}
export function removable(s:Pick<Stage,'held'|'linked'|'expired'>){
  return !s.held&&!s.linked&&s.expired
}
async function stage(db:Client,id:string){
  const s=(await db.query<Stage>(`select *,expires<=clock_timestamp() as expired,
    exists(select from file_link where file=id) as linked from file_stage where id=$1 for update`,[id])).rows[0]
  if(!s)deny(403)
  return s
}

// Maintenance only. Tombstone first. A failed unlink can be retried without reviving a stage.
export async function collectExpired(db:Client,root:string){
  const ids=await transaction(db,async()=>{
    await lockRequest(db,['file_store'])
    const result=await db.query(`update file_stage s set discarded=true where not held and
      (discarded or expires<=clock_timestamp()) and not exists(select from file_link where file=s.id) returning id`)
    return result.rows.map(r=>r.id as string)
  })
  for(const id of ids)await transaction(db,async()=>{
    await lockRequest(db,['file_store'])
    const s=await stage(db,id)
    if(!s.discarded||!removable({...s,expired:s.discarded||s.expired}))return
    const path=join(await storage(db,root),z.uuid().parse(id))
    try{
      const stat=await lstat(path)
      if(!stat.isFile()||stat.nlink!==1)deny(409)
      await unlink(path)
    }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
  })
}

// The caller only supplies a path just created with exclusive create. Check uncertain commits.
export async function recoverUpload(db:Client,root:string,path:string){
  await transaction(db,async()=>{
    await lockRequest(db,['file_store'])
    const id=z.uuid().parse(basename(path))
    if(join(await storage(db,root),id)!==path) deny(409)
    if(!(await db.query('select 1 from file_stage where id=$1',[id])).rowCount) await unlink(path)
  })
}

async function authorize(db:Client,actor:Session,id:string,op:'download'|'upload',source?:Facts){
  await db.query('select hold_object($1)',[id])
  const row=(await objects(db,id))[0]
  if(!row) deny(403)
  const active=await grants(db,actor)
  // Require the same role to cover the defect image and its object at both revisions.
  if(!active.some(g=>!['plan','warehouse'].includes(g.profile)&&
    project(actor.person,[g],row.facts,op)&&(!source||project(actor.person,[g],source,op))))deny(403)
  return row
}

export async function attachment(db:Client,actor:Session,kind:keyof typeof api,input:unknown,
  requestId:string,root:string,created:(path:string)=>void){
  await lockRequest(db,['file_store'])
  const dir=await storage(db,root)
  if(kind==='fileStage'){
    const cmd=api.fileStage.input.parse(input)
    const row=await authorize(db,actor,cmd.id,'upload')
    if(row.version!==cmd.version||cmd.key.split('.')[0]!==actor.epoch)deny(409)
    const bytes=png(cmd.data),digest=hash('sha256',bytes)
    let id=(await db.query('select id from file_stage where owner_person=$1 and request_key=$2',
      [actor.person,cmd.key])).rows[0]?.id
    if(!id){
      id=randomUUID()
      const path=join(dir,id)
      const file=await open(path,'wx',0o600)
      created(path)
      try{await file.writeFile(bytes);await file.sync()}finally{await file.close()}
      await db.query(`insert into file_stage(id,owner_person,owner_account,target,revision,request_key,digest,bytes)
        values($1,$2,$3,$4,$5,$6,$7,$8)`,[id,actor.person,actor.account,cmd.id,cmd.version,cmd.key,digest,bytes.length])
    }
    const s=await stage(db,id)
    if(s.owner_account!==actor.account)deny(403)
    if(s.target!==cmd.id||s.revision!==cmd.version||s.digest!==digest||s.discarded||s.expired)deny(409)
    await verified(dir,s)
    await authorize(db,actor,s.target,'upload')
    return {...meta(s),expires:s.expires.toISOString()}
  }
  const cmd=api[kind].input.parse(input)
  const s=await stage(db,cmd.file)
  if(kind==='fileDownload'){
    if(!s.linked||s.discarded)deny(403)
    const source=facts.parse((await db.query('select source from file_link where file=$1',[s.id])).rows[0].source)
    await authorize(db,actor,s.target,'download',source)
    const data=await verified(dir,s)
    await authorize(db,actor,s.target,'download',source)
    return {...meta(s),type:'image/png',data:data.toString('base64')}
  }
  if(s.owner_person!==actor.person||s.owner_account!==actor.account)deny(403)
  const row=await authorize(db,actor,s.target,'upload')
  if(kind==='fileDiscard'){
    if(s.held||s.linked)deny(409)
    await db.query('update file_stage set discarded=true where id=$1',[s.id])
    return {discarded:true}
  }
  const link=api.fileLink.input.parse(input)
  if(s.target!==link.id||s.revision!==link.version||s.discarded||link.key.split('.')[0]!==actor.epoch)deny(409)
  const saved=(await db.query('select * from file_link where actor=$1 and request_key=$2',[actor.person,link.key])).rows[0]
  if(saved){
    if(saved.file!==s.id)deny(409)
    await authorize(db,actor,s.target,'upload',facts.parse(saved.source))
    return {...meta(s),requestId:saved.request_id}
  }
  if(s.linked||s.expired||row.version!==s.revision)deny(409)
  await verified(dir,s)
  await authorize(db,actor,s.target,'upload')
  const result=await db.query(`insert into file_link(file,actor,request_key,request_id,source)
    select id,$2,$3,$4,$5 from file_stage where id=$1 and not discarded and expires>clock_timestamp()`,
    [s.id,actor.person,link.key,requestId,{...row.facts,fields:{}}])
  if(!result.rowCount)deny(409)
  return {...meta(s),requestId}
}
