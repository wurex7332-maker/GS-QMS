import { hash,randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { z } from 'zod'
import { transaction } from './data.ts'
import { classification, record } from './audit.ts'

const reference=z.strictObject({operation:z.string().regex(/^[a-z][a-z0-9_]{0,62}$/),
  key:z.string().regex(/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/)})
const action=reference.extend({target:z.uuid(),version:z.int().nonnegative(),
  related:z.int().nonnegative(),value:z.string().min(1).max(2048)})
const result=z.strictObject({state:z.literal('done'),factId:z.uuid(),version:z.int()})
type Action=z.infer<typeof action>
type Ref=z.infer<typeof reference>
type Receipt={state:'done'|'void',expired:boolean,digest:string,result:unknown,target:string|null}
export type Context={
  audit:Client,
  person:string,epoch:string,requestId:string,ttlSeconds:number,
  authorize:(client:Client,mode:Mode,operation:string,target:string|null)=>Promise<boolean>
}
type Mode='submit'|'lookup'|'void'
function reject(code:string,statusCode=409):never {
  throw Object.assign(Error(code),{statusCode})
}

export function fingerprint(input:Action){
  const {target,version,related,value}=action.parse(input)
  return hash('sha256',JSON.stringify([target,version,related,value]))
}
export function decide(epoch:string,ref:Ref,row?:Receipt,digest?:string){
  if(ref.key.split('.')[0]!==epoch) reject('GENERATION')
  if(!row) return 'unknown'
  if(row.state==='void' && digest) reject('VOID')
  if(row.expired) reject('EXPIRED')
  if(digest && row.digest!==digest) reject('PAYLOAD')
  return row.state
}
export function validateVersion(input:Action,row:{version:number,related:number,frozen:boolean}){
  if(row.frozen) reject('FROZEN')
  if(row.version!==input.version || row.related!==input.related) reject('VERSION')
}

// The caller supplies authenticated identity and the external recovery generation.
// Single-object fixture. Order: logical request, authorization, object version.
export async function lockRequest(client:Client,tuple:string[]){
  await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(tuple)])
}

export async function operate(db:Client,ctx:Context,mode:Mode,input:unknown){
  if(db===ctx.audit) throw Error('需要独立审计连接')
  await record(ctx.audit,ctx,mode,'started')
  let response
  try {
    response=await execute(db,ctx,mode,input)
  } catch(error) {
    await record(ctx.audit,ctx,mode,classification(error))
    throw error
  }
  // A logging failure after commit must not be reported as a business rollback.
  await record(ctx.audit,ctx,mode,'success',response.state==='done'?response.factId:null)
  return response
}

function request<T>(schema:z.ZodType<T>,input:unknown){
  const parsed=schema.safeParse(input)
  if(!parsed.success) reject('INVALID_REQUEST',400)
  return parsed.data
}

async function execute(db:Client,ctx:Context,mode:Mode,input:unknown){
  z.enum(['submit','lookup','void']).parse(mode)
  const person=z.uuid().parse(ctx.person).toLowerCase()
  const epoch=z.uuid().parse(ctx.epoch)
  const requestId=z.uuid().parse(ctx.requestId)
  const ttl=z.int().positive().max(2147483647).parse(ctx.ttlSeconds)
  const command=mode==='submit'?request(action,input):undefined
  const ref=command??request(reference,input)
  const tuple=[person,ref.operation,ref.key]
  const digest=command?fingerprint(command):undefined
  const response=await transaction(db,async client=>{
    await lockRequest(client,tuple)
    const stored=await client.query<Receipt>(`select state,target,result,digest,
      expires_at<=clock_timestamp() as expired from operation_receipt
      where person=$1 and operation=$2 and request_key=$3`,tuple)
    const row=stored.rows[0]
    const target=row?.target??command?.target??null
    if(await ctx.authorize(client,mode,ref.operation,target)!==true) reject('DENIED',403)
    if(row?.state==='done' && mode!=='lookup' &&
      await ctx.authorize(client,'lookup',ref.operation,row.target)!==true) reject('DENIED',403)
    if(ref.key.split('.')[0]!==epoch) reject('GENERATION')
    if(row?.expired){
      await client.query('update operation_receipt set result=null where person=$1 and operation=$2 and request_key=$3',tuple)
      return {state:'expired'} as const
    }
    const state=decide(epoch,ref,row,digest)
    if(state==='done'){
      const saved=result.safeParse(row.result)
      if(!saved.success) reject('INVALID_RECEIPT',500)
      return saved.data
    }
    if(state==='void'||mode==='lookup') return {state} as const
    if(!command){
      await client.query(`insert into operation_receipt(person,operation,request_key,state)
        values($1,$2,$3,'void')`,tuple)
      return {state:'void'} as const
    }
    const locked=await client.query('select version,related,frozen from object_version where id=$1 for update',[target])
    if(!locked.rowCount) reject('DENIED',403)
    validateVersion(command,locked.rows[0])
    const receipt=result.parse({state:'done',factId:randomUUID(),version:command.version+1})
    await client.query('update object_version set version=$2 where id=$1',[target,receipt.version])
    await client.query('insert into operation_fact(fact_id,target,version,value) values($1,$2,$3,$4)',
      [receipt.factId,target,receipt.version,command.value])
    const tail=await client.query('select event_id,event_no from operation_event where target=$1 order by event_no desc limit 1',[target])
    let previous=tail.rows[0]?.event_id??null
    let sequence=tail.rows[0]?.event_no??0
    for(const kind of ['fact','version']){
      const eventId=randomUUID()
      await client.query(`insert into operation_event(event_id,request_id,fact_id,target,version,kind,event_no,previous_id)
        values($1,$2,$3,$4,$5,$6,$7,$8)`,
        [eventId,requestId,receipt.factId,target,receipt.version,kind,++sequence,previous])
      previous=eventId
    }
    await client.query(`insert into operation_receipt(person,operation,request_key,state,target,digest,result_ref,result,expires_at)
      values($1,$2,$3,'done',$4,$5,$6,$7,clock_timestamp()+make_interval(secs=>$8))`,
      [...tuple,target,digest,receipt.factId,receipt,ttl])
    return receipt
  })
  if(response.state==='expired') reject('EXPIRED')
  return response
}
