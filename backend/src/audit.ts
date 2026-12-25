import type { Client } from 'pg'
import { z } from 'zod'

type Actor={requestId:string,person:string}
const method=z.enum(['submit','lookup','void'])
const outcome=z.enum(['started','success','denied','fault'])
const uuid=z.uuid()
export function classification(error:unknown){
  if(error instanceof z.ZodError) return 'denied'
  const code=(error as {statusCode?:number}|null)?.statusCode
  return code && code>=400 && code<500?'denied':'fault'
}

// Separate connection, no free text or raw payloads. Both records or neither.
export async function record(writer:Client,actor:Actor,mode:z.infer<typeof method>,
  state:z.infer<typeof outcome>,factId:string|null=null){
  const values=[uuid.parse(actor.requestId),uuid.parse(actor.person),
    method.parse(mode),outcome.parse(state),uuid.nullable().parse(factId)]
  await writer.query(`with attempt as (
    insert into request_audit(request_id,person,mode,outcome,fact_id) values($1,$2,$3,$4,$5)
  ) insert into runtime_log(request_id,outcome) values($1,$4)`,values)
}

export async function authorizationChange(writer:Client,actor:Actor,subject:string,change:'grant'|'revoke'){
  await writer.query(`insert into authorization_audit(request_id,person,subject,change_type)
    values($1,$2,$3,$4)`,[uuid.parse(actor.requestId),uuid.parse(actor.person),uuid.parse(subject),
    z.enum(['grant','revoke']).parse(change)])
}

export async function trace(reader:Client,id:string,allowed:boolean){
  if(allowed!==true) throw Error('DENIED')
  const args=[uuid.parse(id)]
  const query=async (sql:string)=>(await reader.query(sql,args)).rows
  return {
    audit:await query("select * from request_audit where request_id=$1 order by (outcome='started') desc"),
    log:await query("select * from runtime_log where request_id=$1 order by (outcome='started') desc"),
    changes:await query('select * from authorization_audit where request_id=$1 order by recorded_at'),
    events:await query('select * from operation_event where request_id=$1 order by target,event_no')
  }
}
