import {draftApi,type DraftAction} from './draftContract.ts'
import {labelApi,type LabelAction} from './flow04Contract.ts'
import {handleLabels} from './flow04Service.ts'
import {purchaseApi,type PurchaseAction} from './flow03Contract.ts'
import {handlePurchase} from './flow03Service.ts'
import {flow02Api,type Flow02Action} from './flow02Contract.ts'
import {handleFlow02} from './flow02Service.ts'
import {flowApi,type FlowAction} from './flow01Contract.ts'
import {handleFlow} from './flow01Read.ts'
import {initialApi,type InitialAction} from './initialContract.ts'
import {handleInitial,recoverInitialFiles} from './initialService.ts'
import {recoverDraftFiles} from './draftService.ts'
import {qeApi,type QeAction} from './qeContract.ts'
import {issueApi,type IssueAction} from './qeIssueContract.ts'
import {outputApi,type OutputAction} from './qeOutputContract.ts'
import {handleOutput,renderExcel,restoreOutput} from './qeOutputService.ts'
import {importApi,type ImportAction} from './qeImportContract.ts'
import {parseSheet} from './qeImportParser.ts'
import {preflight,handleImport} from './qeImportService.ts'
import {handleIssue} from './qeIssueService.ts'
import {recoverIssueFiles,collectDraftImages} from './qeIssueImages.ts'
import {handleQe} from './qeService.ts'
import {paperApi,type PaperAction} from './paperContract.ts'
import {handlePaper} from './paperService.ts'
import {snapshotQuery} from './snapshot.ts'
import {inspectionApi,type InspectionAction} from './inspectionContract.ts'
import {inspectTemplates} from './inspection.ts'
import {snapshotApi} from './snapshotContract.ts'
import {attachment,recoverUpload} from './attachments.ts'
import {fileApi} from './fileContract.ts'
import { access } from './access.ts'
import { permissionApi } from './permission.ts'
import { hash,randomUUID } from 'node:crypto'
import type { Client,Pool } from 'pg'
import { z } from 'zod'
import { authApi,type Kind,type Session,type Command } from './authContract.ts'
import { deny,type AuthProvider,type Context } from './authRoutes.ts'
import { issue,management,roster } from './accountStore.ts'
import { canLogin,matches,protect } from './accountPolicy.ts'
import { transaction } from './data.ts'
import { lockRequest } from './operations.ts'
import {context} from './authRoutes.ts'
import type {DirectoryAccess} from './directoryService.ts'

const digest=(token?:string)=>hash('sha256',token??'')
const uuid=(value:unknown)=>z.uuid().safeParse(value).data??null
const sessionSql=`select a.person,a.id as account,d.name,s.csrf,s.epoch,s.restricted,
  case when not s.restricted then a.duty end as duty from auth_session s
  join auth_account a on a.id=s.account join directory_person d on a.person=d.person_id
  where s.digest=$1 and s.epoch=$2 and a.enabled and s.expires>clock_timestamp()
    and s.restricted=(a.valid_until is not null)`

// Acquire inside the write transaction, after any queue or logical request lock.
// Re-read after locking so a waited-on logout/disable can never pass on a stale snapshot.
export async function current(db:Client,ctx:Context,epoch:string,kind:Kind){
  const values=[digest(ctx.cookie),epoch]
  const lock=await db.query(sessionSql+' for update of a',values)
  if(!lock.rowCount) deny(401)
  const actor=(await db.query<Session>(sessionSql,values)).rows[0]
  if(!actor) deny(401)
  if(kind!=='session' && ctx.csrf!==actor.csrf) deny(403)
  if(actor.restricted && !['session','logout','password'].includes(kind)) deny(403)
  return actor
}
async function login(db:Client,ctx:Context,epoch:string,phone:string,verified:string){
  const row=(await db.query(`select id,secret,enabled,consumed,valid_until from auth_account
    where phone=$1 for update`,[phone])).rows[0]
  if(!row || row.secret!==verified || !canLogin({...row,until:row.valid_until?.getTime()??null})) deny(401)
  const cookie=randomUUID()
  if(row.valid_until) await db.query('update auth_account set consumed=true where id=$1',[row.id])
  await db.query('delete from auth_session where digest=$1 or expires<=clock_timestamp()',[digest(ctx.cookie)])
  await db.query(`insert into auth_session(digest,account,epoch,restricted,expires)
    values($1,$2,$3,$4,coalesce($5::timestamptz,clock_timestamp()+interval '8 hours'))`,
    [digest(cookie),row.id,epoch,!!row.valid_until,row.valid_until])
  return {data:await current(db,{...ctx,cookie},epoch,'session'),cookie}
}

type Attempt={actor?:string,operator?:string,person?:string|null,account?:string|null,reason?:string,confirmedBy?:string,roleId?:string|null}
function assignmentAttempt(input:unknown):Attempt{
  const data=input as {person?:unknown,account?:unknown}|null
  return {...roleAttempt(input),person:uuid(data?.person),account:uuid(data?.account)}
}
const assignmentActions=new Set<Kind>(['assignRoles','assignRolesV2','assignRolesV3','assignRolesV4','assignRolesV5'])
const roleActions=new Set<Kind>(['saveRole','configureRole','configureRoleV2','configureRoleV3','configureRoleV4','configureRoleV5'])
function roleAttempt(input:unknown):Attempt{
  const value=input as {role?:{id?:unknown},confirmedBy?:unknown,cover?:unknown}|null
  const reason=z.enum(['absent','unreachable','peer']).safeParse(value?.cover).data
  return {roleId:uuid(value?.role?.id),confirmedBy:uuid(value?.confirmedBy)??undefined,reason}
}
function metadata(input:unknown):Attempt{
  const parsed=authApi.manage.input.safeParse(input)
  if(!parsed.success){
    const candidate=input as Partial<Command>|null
    return {person:uuid(candidate?.person),account:uuid(candidate?.account)}
  }
  const {person,account,basis,cover}=parsed.data
  return {person:uuid(person),account:uuid(account),confirmedBy:parsed.data.confirmedBy,reason:[basis,cover].filter(Boolean).join('/')}
}
export function directoryAccess(pool:Pool,audit:Pool,epoch:string):DirectoryAccess{
  return {
    async identify(req){
      const ctx=context(req)
      if(!ctx.cookie)return null
      const actor=(await pool.query<Session>(sessionSql,[digest(ctx.cookie),epoch])).rows[0]
      return actor?{person:actor.person,account:actor.account,epoch}:null
    },
    async acquire(){
      const db=await pool.connect()
      try{
        const writer=await audit.connect()
        return {db,audit:writer,release(){writer.release();db.release()}}
      }catch(e){db.release();throw e}
    },
    async authorize(db,actor,_purpose,_batch,req){
      const ctx=context(req)
      if(!ctx.cookie||req.headers['x-qms-client']!=='web'||
        (req.method==='POST'&&(req.headers.origin!=='https://'+req.headers.host||
          !req.headers['content-type']?.startsWith('application/json'))))return false
      await lockRequest(db,['auth','administration'])
      await lockRequest(db,['auth_session',digest(ctx.cookie)])
      try{
        const who=await current(db,ctx,epoch,'accounts')
        return !!who.duty&&who.account===actor.account&&who.person===actor.person
      }catch(e){
        if((e as {authStatus?:number}).authStatus)return false
        throw e
      }
    }
  }
}
export function authService(pool:Pool,audit:Pool,epoch:string,root:string):AuthProvider{
  const attempts=new Map<string,{n:number,end:number}>()
  async function log(ctx:Context,operation:string,info:Attempt,outcome:string){
    await audit.query(`insert into auth_attempt(request_id,operation,actor,operator_account,
      person,account,reason,outcome,confirmed_by,role_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [ctx.id,operation,info.actor,info.operator,info.person,info.account,info.reason,outcome,info.confirmedBy,info.roleId])
  }
  async function identify(ctx:Context,info:Attempt){
    if(!ctx.cookie) return
    const row=(await pool.query(sessionSql,[digest(ctx.cookie),epoch])).rows[0]
    if(row) Object.assign(info,{actor:row.person,operator:row.account})
  }
  return {
    async rejected(ctx,input,kind){
      const info=assignmentActions.has(kind)?assignmentAttempt(input):roleActions.has(kind)?roleAttempt(input):metadata(input)
      await identify(ctx,info)
      await log(ctx,kind,info,'denied')
    },
    async run(kind,ctx,input){
      const cmd=kind==='manage'?authApi.manage.input.parse(input):undefined
      const info:Attempt=assignmentActions.has(kind)?assignmentAttempt(input):roleActions.has(kind)?roleAttempt(input):metadata(cmd)
      const operation=cmd?.action??kind
      if(kind!=='login') await identify(ctx,info)
      await log(ctx,operation,info,'started')
      let data
      try{
        data=await execute(kind,ctx,input,info,cmd)
      }catch(error){
        const status=(error as {authStatus?:number}).authStatus
        await log(ctx,operation,info,status&&status<500?'denied':'fault')
        throw error
      }
      // The transaction already committed, including its durable success marker.
      // Never discard a newly issued credential or misclassify this as a rollback.
      try{await log(ctx,operation,info,'success')}
      catch{console.error('独立审计结果待核对',ctx.id)}
      return data
    }
  }

  async function execute(kind:Kind,ctx:Context,input:unknown,info:Attempt,cmd?:Command){
    const credentials=kind==='login'?authApi.login.input.parse(input):undefined
    let verified=''
    if(credentials){
      const {phone,password}=credentials
      const now=Date.now()
      for(const [k,v] of attempts) if(v.end<=now) attempts.delete(k)
      const counter=attempts.get(phone)??{n:0,end:now+60000}
      if(counter.n>=10 || attempts.size>=5000) deny(429)
      counter.n++
      attempts.set(phone,counter)
      const row=(await pool.query('select secret from auth_account where phone=$1',[phone])).rows[0]
      if(!await matches(password,row?.secret??'')) deny(401)
      verified=row.secret
    }
    const key=cmd?.key??(kind==='receipt'||kind==='cancel'?authApi.receipt.input.parse(input).key:undefined)
    if(!credentials && !info.actor) deny(401)
    // Keep password derivation outside the lock; every action rechecks under lock below.
    const issued=cmd && (cmd.action==='create'||cmd.action==='reset')?await issue():undefined
    const password=kind==='password'?authApi.password.input.parse(input).password:undefined
    const secret=password?await protect(password):undefined
    let rendered:Awaited<ReturnType<typeof renderExcel>>|undefined
    if(kind==='issueOutputRead'&&outputApi.issueOutputRead.input.parse(input).operation==='export'){
      const client=await pool.connect()
      let frozen
      try{
        frozen=await transaction(client,async()=>{
          await lockRequest(client,['auth','administration'])
          return restoreOutput(client,await current(client,ctx,epoch,kind),input)
        })
      }finally{client.release()}
      rendered=await renderExcel(frozen)
    }
    let sheet:Awaited<ReturnType<typeof parseSheet>>|undefined
    if(kind==='issueImport'||kind==='issueImportPreview'){
      const source=importApi[kind].input.parse(input)
      const client=await pool.connect()
      try{
        await transaction(client,async()=>preflight(client,await current(client,ctx,epoch,kind),source))
      }finally{client.release()}
      sheet=await parseSheet(source)
    }
    const db=await pool.connect()
    let created:string|undefined
    const draftFiles:string[]=[],issueFiles:string[]=[]
    async function apply(){
      if(key && info.actor) await lockRequest(db,[info.actor,'account',key])
      // Serialize short administrative changes to avoid opposite-order peer locks.
      if(cmd || kind in labelApi || kind in purchaseApi || kind in flow02Api || kind in flowApi || kind in initialApi || kind in issueApi || kind in draftApi || kind in qeApi || kind in paperApi || kind in permissionApi || kind in fileApi || kind in snapshotApi || kind in inspectionApi) await lockRequest(db,['auth','administration'])
      // Login replaces the cookie's previous session. Wait for that session's
      // admitted work; queued requests must read it again after this lock.
      if(ctx.cookie) await lockRequest(db,['auth_session',digest(ctx.cookie)])
      if(credentials){
        const result=await login(db,ctx,epoch,credentials.phone,verified)
        attempts.delete(credentials.phone)
        info.actor=result.data.person
        info.operator=result.data.account
        return result
      }
      const actor=await current(db,ctx,epoch,kind)
      if(kind in labelApi){
        const data=await handleLabels(db,actor,kind as LabelAction,input,ctx.id,root)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in purchaseApi){
        const data=await handlePurchase(db,actor,kind as PurchaseAction,input,ctx.id,root)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in flow02Api){
        const data=await handleFlow02(db,actor,kind as Flow02Action,input,ctx.id,root)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in flowApi){
        const data=await handleFlow(db,actor,kind as FlowAction,input,ctx.id,root,draftFiles)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in initialApi || kind in draftApi){
        const data=await handleInitial(db,actor,kind as InitialAction|DraftAction,input,ctx.id,root,draftFiles)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in issueApi){
        const data=Object.hasOwn(outputApi,kind)?await handleOutput(db,actor,kind as OutputAction,input,ctx.id,rendered):
          Object.hasOwn(importApi,kind)?
          await handleImport(db,actor,kind as ImportAction,input,ctx.id,root,issueFiles,sheet):
          await handleIssue(db,actor,kind as Exclude<IssueAction,ImportAction|OutputAction>,input,ctx.id,root,issueFiles)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in qeApi){
        const data=await handleQe(db,actor,kind as QeAction,input,ctx.id)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in paperApi){
        const data=await handlePaper(db,actor,kind as PaperAction,input,ctx.id)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in inspectionApi){
        const data=await inspectTemplates(db,actor,kind as InspectionAction,input,ctx.id)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in snapshotApi){
        const data=await snapshotQuery(db,actor,kind as keyof typeof snapshotApi,input)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in fileApi){
        const data=await attachment(db,actor,kind as keyof typeof fileApi,input,ctx.id,root,path=>{created=path})
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind in permissionApi){
        const data=await access(db,actor,kind as keyof typeof permissionApi,input,ctx.id)
        await current(db,ctx,epoch,kind)
        return {data}
      }
      if(kind==='session') return {data:actor}
      if(kind==='logout'){
        await db.query('delete from auth_session where digest=$1',[digest(ctx.cookie)])
        return {data:{done:true},cookie:null}
      }
      if(kind==='password' && secret && password){
        if(!actor.restricted) deny(403)
        const old=(await db.query('select secret from auth_account where id=$1',[actor.account])).rows[0]
        if(await matches(password,old.secret)) deny(400)
        const changed=await db.query(`update auth_account set secret=$1,consumed=false,valid_until=null,
          version=version+1 where id=$2 and consumed and valid_until>clock_timestamp()`,[secret,actor.account])
        if(!changed.rowCount) deny(401)
        await db.query('delete from auth_session where account=$1',[actor.account])
        return {data:{done:true},cookie:null}
      }
      if(!actor.duty) deny(403)
      if(kind==='accounts') return {data:await roster(db)}
      if(!key) deny(400)
      const data=await management(db,actor,ctx.id,key,kind==='cancel',cmd,issued)
      if('account' in data) info.account=data.account
      return {data:authApi[kind].output.parse(data)}
    }
    try{
      const response=await transaction(db,async()=>{
        const result=await apply()
        authApi[kind].output.parse(result.data)
        if(key) await current(db,ctx,epoch,kind)
        await db.query(`insert into auth_commit(request_id,actor,operator_account,operation)
          values($1,$2,$3,$4)`,[ctx.id,info.actor,info.operator,cmd?.action??kind])
        return result
      })
      if(kind==='issueSave'){
        try{await collectDraftImages(db,root)}
        catch{console.error('问题草稿附件待回收',ctx.id)}
      }
      return response
    }catch(error){
      if(issueFiles.length)await recoverIssueFiles(db,root,issueFiles)
      if(draftFiles.length)await (kind==='initialSubmit'||kind==='flowApply'?recoverInitialFiles:recoverDraftFiles)(db,root,draftFiles)
      if(created) await recoverUpload(db,root,created)
      throw error
    }finally{db.release()}
  }
}
