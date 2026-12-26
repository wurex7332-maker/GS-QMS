import {desk} from './workbench.ts'
import type {Client} from 'pg'
import {hash} from 'node:crypto'
import {deny} from './authRoutes.ts'
import type {Session} from './authContract.ts'
import {permissionApi as api,role,facts,project,type Role,type Area,type Op} from './permission.ts'

async function templates(db:Client){
  return (await db.query('select body from role_template order by id')).rows.map(r=>role.parse(r.body))
}
async function eligible(db:Client){
  return (await db.query(`select a.id as account,a.person,a.binding,d.name,d.org,d.external_id as external,
    left(phone,3)||'****'||right(phone,4) as masked from auth_account a join directory_person d
    on d.person_id=a.person where enabled and not inactive order by d.org,d.external_id,a.id`)).rows
}
export async function grants(db:Client,who:Session){
  const account=(await db.query(`select binding from auth_account a join directory_person d on person=person_id
    where a.id=$1 and person=$2 and enabled and not inactive`,[who.account,who.person])).rows[0]
  if(!account || who.restricted) deny(403)
  const roles=await templates(db)
  return roles.flatMap(({id,name,profile,features,version,members})=>members.filter(m=>
    m.account===who.account && m.person===who.person && m.binding===account.binding &&
    live(m)).map(({limit,until})=>({id,name,profile,features,version,limit,until})))
}
export async function objects(db:Client,id?:string){
  const rows=await db.query('select id,version,facts from access_object'+(id?' where id=$1':'')+' order by id',id?[id]:[])
  return rows.rows.map(r=>({id:r.id as string,version:r.version as number,facts:facts.parse(r.facts)}))
}
export async function visibleRecords(db:Client,actor:Session,op:Op,area?:Area,id?:string){
  const records=await objects(db,id)
  const active=await grants(db,actor)
  return records.flatMap(row=>{
    if(area && row.facts.area!==area) return []
    const fields=project(actor.person,active,row.facts,op)
    return fields?[{id:row.id,version:row.version,area:row.facts.area,fields}]:[]
  })
}
const unique=(values:string[])=>new Set(values).size===values.length
function validate(next:Role){
  if(!unique(next.members.map(m=>m.account))||!unique(next.features.map(f=>f.area))||
    next.features.some(f=>!f.ops.includes('view')||!unique(f.ops))||
    next.members.some(m=>m.until && Date.parse(m.until)<=Date.now())) deny(400)
}
function live(m:Role['members'][number]){
  return m.until===null||Date.parse(m.until)>Date.now()
}
async function directory(db:Client){
  const people=await eligible(db)
  const active=new Set(people.map(p=>p.binding))
  const roles=(await templates(db)).map(r=>({...r,members:r.members.filter(m=>live(m)&&active.has(m.binding))}))
  const managers=(await db.query(`select person,name from auth_officer join directory_person
    on person_id=person where kind='quality' and not inactive`)).rows
  const history=(await db.query(`select actor,account,confirmed_by as "confirmedBy",cover,
    recorded_at as at,prior as before,updated as after,request_id as "requestId"
    from role_history order by recorded_at desc`)).rows.map(r=>({...r,at:r.at.toISOString()}))
  return {people,roles,managers,history}
}
export async function access(db:Client,actor:Session,kind:keyof typeof api,input:unknown,requestId:string){
  if(kind==='workbench'){
    const rows=await objects(db)
    return desk(actor.person,await grants(db,actor),rows)
  }
  if(kind==='records'){
    const {area}=api.records.input.parse(input)
    return {rows:await visibleRecords(db,actor,'view',area)}
  }
  if(kind==='record'){
    const {id,op}=api.record.input.parse(input)
    const rows=await visibleRecords(db,actor,op,undefined,id)
    if(!rows.length) deny(403)
    return rows[0]
  }
  if(!actor.duty) deny(403)
  if(kind==='roles') return directory(db)
  const cmd=kind==='saveRole'?api.saveRole.input.parse(input):null
  const ref=cmd??api.roleReceipt.input.parse(input)
  if(ref.key.split('.')[0]!==actor.epoch) deny(409)
  const digest=hash('sha256',JSON.stringify(cmd))
  const tuple=[actor.person,ref.key]
  const old=(await db.query(`select * from role_history where actor=$1 and request_key=$2`,tuple)).rows[0]
  if(old){
    if(old.account!==actor.account) deny(403)
    if(cmd && digest!==old.digest) deny(409)
    return {id:old.updated.id,version:old.updated.version,requestId:old.request_id}
  }
  if((await db.query("select 1 from operation_receipt where person=$1 and operation='role' and request_key=$2",tuple)).rowCount){
    if(cmd) deny(409)
    return {state:'void'}
  }
  if(!cmd){
    if(!('cancel' in ref && ref.cancel)) return {state:'unknown'}
    await db.query("insert into operation_receipt(person,operation,request_key,state) values($1,'role',$2,'void')",tuple)
    return {state:'void'}
  }
  const {confirmedBy,cover,role:next}=cmd
  if(!(await db.query(`select 1 from auth_officer join directory_person on person_id=person
    where person=$1 and kind='quality' and not inactive`,[confirmedBy])).rowCount) deny(403)
  const current=await templates(db)
  const prior=current.find(r=>r.id===next.id)
  if((prior?.version??0)!==next.version) deny(409)
  const users=await eligible(db)
  const previous=prior?.members.filter(m=>live(m)&&users.some(p=>p.binding===m.binding))??[]
  if([...next.members,...previous].some(m=>m.person===actor.person)) deny(403)
  if(actor.duty==='backup'){
    if(!cover) deny(403)
    if(cover==='peer' && !(await db.query("select 1 from auth_account where duty='primary' and person=any($1::uuid[])",
      [[...previous,...next.members].map(m=>m.person)])).rowCount) deny(403)
  }else if(cover) deny(400)
  validate(next)
  if(next.members.some(m=>!users.some(p=>m.person===p.person && m.account===p.account && m.binding===p.binding))) deny(409)
  if(current.some(r=>r.id!==next.id&&r.name.toLowerCase()===next.name.toLowerCase())) deny(409)
  const updated={...next,version:next.version+1}
  await db.query('insert into role_template values($1,$2) on conflict(id) do update set body=excluded.body',[next.id,updated])
  await db.query(`insert into role_history(request_id,actor,account,request_key,digest,confirmed_by,cover,prior,updated)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[requestId,actor.person,actor.account,ref.key,digest,confirmedBy,cover,prior,updated])
  return {id:next.id,version:updated.version,requestId}
}
