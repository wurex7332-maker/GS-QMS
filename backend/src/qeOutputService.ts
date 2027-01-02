import {Worker} from 'node:worker_threads'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {grants} from './access.ts'
import {readProjects} from './qeStore.ts'
import {projectPolicy} from './qePolicy.ts'
import {issueApi} from './qeIssueContract.ts'
import {handleIssue} from './qeIssueService.ts'
import {outputApi,outputStamp,tables,type OutputAction,type OutputRequest} from './qeOutputContract.ts'
import {digest,projectRows,stampOf} from './qeOutputRows.ts'
import {history,template} from './qeOutputHistory.ts'

const projection=z.strictObject({verification:z.boolean(),body:tables})
const record=z.strictObject({type:z.literal('qe-ledger-v1'),stamp:outputStamp,request:outputApi.issueOutputOpen.input,
  projections:z.strictObject({print:projection.optional(),export:projection.optional()})})
const binding=(actor:Session)=>digest([actor.epoch,actor.csrf])
async function access(db:Client,a:Session,id:string){
  const p=(await readProjects(db,id))[0]
  const policy=await projectPolicy(db,a.person,a.account)
  const roles=await grants(db,a)
  if(!p||!roles.some(r=>policy.issues(r,p,'view')))deny(403)
  const allowed=(op:'print'|'export')=>roles.filter(r=>policy.issues(r,p,op))
  function permission(op:'print'|'export'){
    const list=allowed(op)
    if(!list.length)deny(403)
    // Verification fields require a single qualifying grant for both operations.
    const selected=list.find(g=>policy.decision(g,p,'view'))??list[0]
    const verification=policy.decision(selected,p,'view')
    return {verification,auth:digest([roles,p.id,p.lead,p.assist,allowed('export').map(g=>g.id),allowed('print').map(g=>g.id)])}
  }
  return {p,permission,options:{export:!!allowed('export').length,print:!!allowed('print').length}}
}
async function create(db:Client,a:Session,c:OutputRequest,request:string){
  if(c.template&&c.operation!=='export')deny(403)
  const {p,permission,options}=await access(db,a,c.id)
  const {verification,auth}=permission(c.operation)
  // Under the same administrative and project locks as issue writes.
  // Use only the authorized records; never materialize drafts or picture bytes.
  const b=issueApi.issueReadV5.output.parse(await handleIssue(db,a,'issueReadV5',{id:p.id},request,'',[]))
  if(stampOf(b)!==c.source)deny(409)
  const {cutoff}= (await db.query('select statement_timestamp() as cutoff')).rows[0]
  const snapshotId=randomUUID()
  const project=p.name+' · '+p.spec
  const common={id:c.id,snapshotId,operation:c.operation,template:c.template,project,verification,
    cutoff:cutoff.toISOString(),expires:new Date(cutoff.getTime()+900000).toISOString()}
  const projections:z.infer<typeof record>['projections']={}
  for(const op of ['print','export'] as const){
    if(!options[op]||c.template&&op==='print')continue
    const check=permission(op).verification
    if(c.template){projections.export={verification:check,body:template(p,b,check)};continue}
    // Match against this output grant only. A result filtered on protected
    // fields may be available to one mode but not the other.
    let hits
    try{hits=projectRows(b,c,check)}
    catch(error){
      if(op===c.operation||![403,409].includes((error as {authStatus:number}).authStatus))throw error
      continue
    }
    const {ledger,matched}=hits
    const body=op==='export'?{ledger,history:await history(db,matched,c.id,check)}:{ledger}
    projections[op]={verification:check,body}
  }
  const count=projections[c.operation]!.body.ledger.values.length
  const stamp={...common,count,dataVersion:digest([c,projections])}
  const payload=record.parse({type:'qe-ledger-v1',stamp,request:c,projections})
  if((await access(db,a,c.id)).permission(c.operation).auth!==auth)deny(409)
  await db.query('select expire_queries()')
  await db.query('insert into query_snapshot values($1,$2,$3,$4,$5,$6,$7,$8)',
    [snapshotId,a.person,a.account,binding(a),auth,payload,digest(payload),stamp.expires])
  return stamp
}
export async function restoreOutput(db:Client,a:Session,input:unknown){
  const c=outputApi.issueOutputRead.input.parse(input)
  const {auth,verification}=(await access(db,a,c.id)).permission(c.operation)
  const row=(await db.query(`select *,expires<=clock_timestamp() stale from query_snapshot
    where id=$1 and person=$2 and account=$3 and session_binding=$4`,[c.snapshotId,a.person,a.account,binding(a)])).rows[0]
  if(!row)deny(403)
  const result=record.safeParse(row.payload)
  if(row.stale||!result.success||auth!==row.auth_digest)deny(409)
  const {stamp,request:original,projections}=result.data
  const projection=projections[c.operation]
  if(stamp.id!==c.id||stamp.snapshotId!==c.snapshotId||!projection||verification!==projection.verification)deny(403)
  if(stamp.expires!==row.expires.toISOString()||Date.parse(stamp.expires)<=Date.now()||
    digest(result.data)!==row.integrity||digest([original,projections])!==stamp.dataVersion)deny(409)
  return {stamp:{...stamp,operation:c.operation,verification},body:projection.body}
}

// Do not retain a session, transaction or project lock during workbook rendering.
let rendering=0
export async function renderExcel(data:Awaited<ReturnType<typeof restoreOutput>>){
  if(rendering>=2)deny(429)
  if(data.stamp.operation!=='export'||!data.body.history)deny(403)
  // Bound structured clone and formula-free worksheet assembly before
  // allocating the worker heap. Refuse the entire output instead of truncating.
  const sheets=[data.body.ledger,data.body.history]
  if(sheets.reduce((n,t)=>n+t.titles.length*(2+t.values.length),0)>200000||
    sheets.some(t=>t.values.some(row=>row.some(v=>v.length>32767)))||
    Buffer.byteLength(JSON.stringify(data.body))>24*1024*1024)deny(422)
  rendering++
  try{
    const excel=await new Promise<string>((resolve,reject)=>{
      const worker=new Worker(new URL('./qeWorkbook.js',import.meta.url),{
        workerData:data,env:{},resourceLimits:{maxOldGenerationSizeMb:192}})
      let bytes:string|undefined,failed=false
      const timer=setTimeout(()=>{failed=true;void worker.terminate()},10000)
      worker.once('message',payload=>{if(typeof payload==='string')bytes=payload})
      worker.once('error',()=>{failed=true})
      worker.once('exit',code=>{
        clearTimeout(timer)
        if(failed||code||!bytes)reject(Error('output'))
        else resolve(bytes)
      })
    })
    return {excel,version:data.stamp.dataVersion}
  }catch{deny(422)}
  finally{rendering--}
}
export async function handleOutput(db:Client,a:Session,kind:OutputAction,input:unknown,request:string,
  rendered?:Awaited<ReturnType<typeof renderExcel>>){
  if(kind==='issueOutputOptions')return (await access(db,a,outputApi.issueOutputOptions.input.parse(input).id)).options
  if(kind==='issueOutputOpen')return create(db,a,outputApi.issueOutputOpen.input.parse(input),request)
  const {stamp,body}=await restoreOutput(db,a,input)
  if(kind==='issueOutputCheck')return stamp
  if(stamp.operation==='print')return body
  if(!rendered||rendered.version!==stamp.dataVersion)deny(409)
  return {excel:rendered.excel}
}
