import { hash,randomUUID } from 'node:crypto'
import type { FastifyRequest,FastifyReply } from 'fastify'
import type { Client } from 'pg'
import { z } from 'zod'
import { transaction,identity } from './data.ts'
import { classification,record } from './audit.ts'
import { lockRequest } from './operations.ts'
import { classify,directoryApi as api,directoryError,identityKey,type Stored } from './directory.ts'

type Actor={person:string,epoch:string,account?:string}
type Connections={db:Client,audit:Client,release:()=>void}
export interface DirectoryAccess {
  identify:(req:FastifyRequest)=>Promise<Actor|null>|Actor|null
  acquire:()=>Promise<Connections>
  // Must read current authority inside this transaction. The prototype is never trusted.
  authorize:(db:Client,actor:Actor,purpose:keyof typeof api,batchId:string|null,req:FastifyRequest)=>Promise<boolean>
}

const digest=(data:unknown)=>hash('sha256',JSON.stringify(data))
class DirectoryError extends Error {
  statusCode:number
  constructor(code:number,message:string){
    super(message)
    this.statusCode=code
  }
}
function fail(statusCode:number,message:string):never{
  throw new DirectoryError(statusCode,message)
}
function parse<T>(schema:z.ZodType<T>,data:unknown){
  const r=schema.safeParse(data)
  if(!r.success) fail(400,'名单或请求格式不正确，请检查四列文本')
  return r.data
}

async function people(db:Client){
  const result=await db.query<Stored>(`select p.person_id as "personId",p.org,p.external_id as external,
    p.name,p.inactive,m.path from directory_person p join directory_membership m using(org,person_id)
    order by p.org,p.external_id,m.path`)
  return result.rows
}

type Confirmation=z.infer<typeof api.confirm.input>
async function append(db:Client,person:string,requestId:string,body:Confirmation,
  current:Stored[],fingerprint:string){
  const reviewed=classify(body.rows,current)
  const lines=new Set(body.lines)
  const selected=reviewed.filter(row=>lines.has(row.line))
  if(lines.size!==body.lines.length || selected.length!==lines.size ||
    selected.some(row=>row.status!=='new' && row.status!=='review'))
    fail(409,'仅可保存已核实的新记录，请重新预览')

  const batchId=randomUUID()
  const ids=new Map<string,string>()
  const added=new Set(selected.map(identityKey)).size
  const omitted=reviewed.length-selected.length
  await db.query(`insert into directory_import
    (batch_id,request_id,actor,request_key,digest,source_digest,added,relations,omitted)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [batchId,requestId,person,body.key,fingerprint,digest(body.rows),added,selected.length,omitted])
  const departments=new Set<string>()
  for(const row of selected){
    const source=identityKey(row)
    let id=ids.get(source)
    if(!id){
      id=identity(row.name).id
      await db.query(`insert into directory_person(person_id,org,external_id,name,batch_id)
        values($1,$2,$3,$4,$5)`,[id,row.org,row.external,row.name,batchId])
      ids.set(source,id)
    }
    let parent:string|null=null
    for(const part of row.path.split('/')){
      const path:string=parent===null?part:parent+'/'+part
      const key=JSON.stringify([row.org,path])
      if(!departments.has(key)){
        await db.query(`insert into directory_department(org,path,parent_path)
          values($1,$2,$3) on conflict(org,path) do nothing`,[row.org,path,parent])
        departments.add(key)
      }
      parent=path
    }
    await db.query(`insert into directory_membership(org,person_id,path,original_name,batch_id)
      values($1,$2,$3,$4,$5)`,[row.org,id,row.path,row.name,batchId])
  }
  return api.confirm.output.parse({state:'done',batchId,added,relations:selected.length,omitted})
}

// Previews retain only a fingerprint; losing the process requires a new preview.
// A committed result remains queryable even after a restart.
export function directoryHandler(access?:DirectoryAccess){
  const previews=new Map<string,{digest:string,expires:number}>()
  async function execute(db:Client,actor:Actor,req:FastifyRequest){
    const path=req.routeOptions.url
    const write=path===api.confirm.path
    const read=path===api.lookup.path
    const cancel=path===api.void.path
    if(write || read || cancel){
      // Take the key lock before checking authorization and reading the receipt.
      const key=parse(api.lookup.input.shape.key,(req.body as {key?:unknown}|null)?.key)
      await lockRequest(db,[actor.person,'directory_import',key])
    }
    const purpose=Object.keys(api).find(key=>api[key as keyof typeof api].path===path) as keyof typeof api|undefined
    if(!access || !purpose || await access.authorize(db,actor,purpose,null,req)!==true) fail(403,'无目录管理权限')
    if(Object.keys(req.query as object).length) fail(400,'不接受查询参数')
    if(path===api.list.path) return api.list.output.parse({
      person:actor.person,epoch:actor.epoch,people:await people(db)
    })
    if(path===api.preview.path){
      const {rows}=parse(api.preview.input,req.body)
      const current=await people(db)
      const previewId=randomUUID()
      for(const [key,value] of previews) if(value.expires<=Date.now()) previews.delete(key)
      if(previews.size>=1000) fail(503,'预览繁忙，请稍后再试')
      previews.set(previewId,{digest:digest([actor.person,actor.account,actor.epoch,rows,current]),expires:Date.now()+600000})
      return api.preview.output.parse({previewId,rows:classify(rows,current)})
    }
    const body=write?parse(api.confirm.input,req.body):undefined
    const ref=body??parse(api.lookup.input,req.body)
    if(ref.key.split('.')[0]!==actor.epoch) fail(409,'恢复代次已变更，请核对原记录')
    // The trusted account scopes the durable receipt and cancellation independently of the browser.
    if(actor.account)ref.key=actor.account+'.'+ref.key
    const saved=(await db.query(`select batch_id as "batchId",digest,added,relations,omitted
      from directory_import where actor=$1 and request_key=$2`,[actor.person,ref.key])).rows[0]
    const fingerprint=body?digest([body.previewId,body.rows,[...body.lines].sort((a,b)=>a-b)]):''
    if(saved){
      // Returning an earlier result requires current read access to that batch.
      if(await access.authorize(db,actor,'lookup',saved.batchId,req)!==true) fail(403,'无回执查阅权限')
      const {digest:stored,...summary}=saved
      if(body && fingerprint!==stored) fail(409,'请求键已对应其他内容')
      return api.confirm.output.parse({state:'done',...summary})
    }
    const tuple=[actor.person,ref.operation,ref.key]
    const canceled=await db.query(`select 1 from operation_receipt
      where person=$1 and operation=$2 and request_key=$3 and state='void'`,tuple)
    if(canceled.rowCount){
      if(body) fail(409,'原请求已作废，请重新预览')
      return {state:'void'}
    }
    if(cancel){
      await db.query(`insert into operation_receipt(person,operation,request_key,state)
        values($1,$2,$3,'void')`,tuple)
      return api.void.output.parse({state:'void'})
    }
    if(!body) return api.lookup.output.parse({state:'unknown'})
    // Serialize manual imports, including different keys and concurrent first inserts.
    await lockRequest(db,['directory_import','publish'])
    if(await access.authorize(db,actor,'confirm',null,req)!==true) fail(403,'无目录管理权限')
    const current=await people(db)
    const proof=previews.get(body.previewId)
    if(!proof || proof.expires<=Date.now() ||
      proof.digest!==digest([actor.person,actor.account,actor.epoch,body.rows,current]))
      fail(409,'预览已过期或内容、目录有变化，请重新预览')
    return append(db,actor.person,req.id,body,current,fingerprint)
  }

  return async(req:FastifyRequest,reply:FastifyReply)=>{
    let clients:Connections|undefined
    try {
      const source=await access?.identify(req)
      if(!source || !access) fail(403,'未接入授权目录，请使用隔离联调环境')
      const actor={person:z.uuid().parse(source.person).toLowerCase(),epoch:z.uuid().parse(source.epoch).toLowerCase(),
        account:z.uuid().optional().parse(source.account)}
      const id={person:actor.person,requestId:req.id}
      clients=await access.acquire()
      const {db,audit}=clients
      if(db===audit) throw Error('独立审计连接不可用')
      const mode=req.routeOptions.url===api.confirm.path?'submit':req.routeOptions.url===api.void.path?'void':'lookup'
      await record(audit,id,mode,'started')
      let data
      try {
        data=await transaction(db,async()=>{
          const result=await execute(db,actor,req)
          if(actor.account){
            const purpose=Object.keys(api).find(k=>api[k as keyof typeof api].path===req.routeOptions.url) as keyof typeof api
            if(!await access.authorize(db,actor,purpose,null,req))fail(403,'目录管理资格已失效')
            await db.query('insert into auth_commit(request_id,actor,operator_account,operation) values($1,$2,$3,$4)',
              [req.id,actor.person,actor.account,'directory.'+purpose])
          }
          return result
        })
      }catch(err){
        await record(audit,id,mode,classification(err))
        throw err
      }
      await record(audit,id,mode,'success')
      return reply.send(data)
    }catch(error){
      const status=error instanceof DirectoryError?error.statusCode:500
      const codes:Record<number,string>={400:'INVALID_REQUEST',403:'FORBIDDEN',409:'CONFLICT',503:'UNAVAILABLE'}
      const code=codes[status]??'INTERNAL_ERROR'
      const message=error instanceof Error && codes[status]?error.message:'目录服务异常，请按请求编号核对'
      return reply.code(codes[status]?status:500).send(directoryError.parse({code,message,requestId:req.id}))
    }finally{ clients?.release() }
  }
}
