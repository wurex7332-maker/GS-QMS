import type { Client } from 'pg'
import { hash,randomBytes } from 'node:crypto'
import type { Command,Result,Session } from './authContract.ts'
import { checkAction,protect } from './accountPolicy.ts'
import { deny } from './authRoutes.ts'

export async function roster(db:Client){
  const rows=await db.query(`select d.person_id as person,d.name,d.org,d.external_id as external,
    a.id as account,coalesce(a.version,0) as version,coalesce(a.enabled,false) as enabled,
    a.duty is not null as admin,left(a.phone,3)||'****'||right(a.phone,4) as masked
    from directory_person d left join auth_account a on a.person=d.person_id
    where not d.inactive or a.id is not null order by d.org,d.external_id,a.id`)
  const officers=await db.query(`select person,name,kind from auth_officer
    join directory_person on person_id=person where not inactive`)
  return {rows:rows.rows,officers:officers.rows}
}

type State={id:string,person:string,version:number,enabled:boolean,masked:string,admin:boolean,temporary:boolean}
const columns=`id,person,version,enabled,left(phone,3)||'****'||right(phone,4) as masked,
  duty is not null as admin,valid_until is not null as temporary`
export async function issue(){
  const temporary=randomBytes(24).toString('base64url')
  return {temporary,secret:await protect(temporary)}
}

// Caller holds the logical request lock and has revalidated the current session.
export async function management(db:Client,admin:Session,id:string,key:string,cancel:boolean,
  cmd?:Command,credential?:Awaited<ReturnType<typeof issue>>){
  if(!admin.duty) deny(403)
  if(key.split('.')[0]!==admin.epoch) deny(409)
  const fingerprint=cmd?hash('sha256',JSON.stringify(cmd)):null
  const saved=(await db.query(`select account,action,request_id as "requestId",version,fingerprint,
    operator_account from auth_change where actor=$1 and request_key=$2`,[admin.person,key])).rows[0]
  if(saved){
    if(saved.operator_account!==admin.account) deny(403)
    if(cmd && saved.fingerprint!==fingerprint) deny(409)
    const {account,action,requestId,version}=saved
    return {account,action,requestId,version}
  }
  const ref=[admin.person,'account',key]
  const voided=await db.query(`select 1 from operation_receipt
    where person=$1 and operation=$2 and request_key=$3 and state='void'`,ref)
  if(voided.rowCount){
    if(cmd) deny(409)
    return {void:true}
  }
  if(cancel){
    await db.query(`insert into operation_receipt(person,operation,request_key,state)
      values($1,$2,$3,'void')`,ref)
    return {void:true}
  }
  if(!cmd) return {unknown:true}
  const {person,account,version,action,basis,phone,confirmedBy,effectiveAt,cover}=cmd
  let before:State|null=null
  if(action==='create'){
    if(account!==null || version!==0) deny(400)
  }else{
    before=(await db.query<State>('select '+columns+' from auth_account where id=$1 for update',[account])).rows[0]
    if(!before || before.person!==person || before.version!==version) deny(409)
  }
  checkAction(admin,cmd,!!before?.admin)
  if(confirmedBy && !(await db.query(`select 1 from auth_officer join directory_person on person_id=person
    where person=$1 and kind=$2 and not inactive`,[confirmedBy,basis])).rowCount) deny(403)
  if(action==='create'||action==='enable'){
    if(!(await db.query('select 1 from directory_person where person_id=$1 and not inactive',[person])).rowCount) deny(403)
  }
  if(phone && (await db.query('select 1 from auth_account where phone=$1',[phone])).rowCount) deny(409)
  let after:State
  let issued:Partial<Result>={}
  if(action==='create'||action==='reset'){
    if(!credential) deny(500)
    const sql=action==='create'
      ? 'insert into auth_account(person,phone,secret,valid_until) values($1,$2,$3,$4)'
      : 'update auth_account set secret=$1,valid_until=$2,consumed=false,version=version+1 where id=$3'
    const expires=new Date(Date.now()+30*60000).toISOString()
    const values=action==='create'?[person,phone,credential.secret,expires]:[credential.secret,expires,account]
    after=(await db.query<State>(sql+' returning '+columns,values)).rows[0]
    issued={temporary:credential.temporary,expires}
  }else{
    if(action!=='changePhone' && before?.enabled===(action==='enable')) deny(409)
    const field=action==='changePhone'?'phone':'enabled'
    after=(await db.query<State>('update auth_account set '+field+'=$1,version=version+1 where id=$2 returning '+columns,
      [phone??(action==='enable'),account])).rows[0]
  }
  await db.query('delete from auth_session where account=$1',[after.id])
  await db.query(`insert into auth_change(request_id,actor,operator_account,request_key,fingerprint,
    person,account,action,version,basis,confirmed_by,effective_at,cover,before_state,after_state)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [id,admin.person,admin.account,key,fingerprint,person,after.id,action,after.version,basis,
      confirmedBy,effectiveAt,cover,before,after])
  return {account:after.id,action,requestId:id,version:after.version,...issued}
}
