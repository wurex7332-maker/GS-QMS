import {hash,randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {grants} from './access.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import {inspectionApi as api,changed,pointIssue,needsMatch,
  type Standard,type Revision,type InspectionAction} from './inspectionContract.ts'

import {normalize,authority} from './inspectionScope.ts'

type Active=Awaited<ReturnType<typeof grants>>
async function list(db:Client,active:Active){
  const access=authority(active)
  if(!access.read)deny(403)
  const rows=await db.query(`
    with pending as (
      select c.code_key,c.code from iqc_source_check c
      where c.issue is null and not exists(select 1 from iqc_source_check r where r.issue=c.id)
    )
    select coalesce(m.code,p.code) as code,coalesce(r.body->>'name','') as name,
      coalesce(r.version,0) as version,p.code is not null as pending
    from iqc_material m full join pending p using(code_key)
    left join lateral (select body,version from iqc_revision where material=m.id order by version desc limit 1) r on true
    order by pending desc,code`)
  return {create:access.write,lead:access.lead,items:rows.rows.flatMap(item=>{
    const {read,write,lead}=authority(active,item.code)
    return read?[{...item,write,lead}]:[]
  })}
}
async function read(db:Client,active:Active,code:string,version?:number){
  const {read,write,lead}=authority(active,code)
  if(!read)deny(403)
  const key=normalize(code)
  const rows=await db.query(`
    select r.body,r.id,r.version,r.material,r.request_id as "requestId",r.author as by,r.recorded_at as time
    from iqc_material m join iqc_revision r on m.id=r.material
    where m.code_key=$1 and ($2::integer is null or r.version <= $2)
    order by r.version desc limit 2`,[key,version])
  if(version&&rows.rows[0]?.version!==version)deny(409)
  const [record=null,prior=null]=rows.rows.map(({body,time,...meta}):Revision=>({
    ...body,...meta,time:time.toISOString()
  }))
  const checks=(await db.query(`
    select id,code,issue,note,request_id as "requestId",author as by,recorded_at as time
    from iqc_source_check where code_key=$1 order by seq desc`,[key])).rows.map(row=>({...row,time:row.time.toISOString()}))
  // A resolution belongs only to the first publication after that check.
  // Keep it in the timeline, never describe it as approval of a later drawing.
  const resolved=checks[0]?.issue?checks[0].id:null
  const used=resolved&&record&&(await db.query(`select 1 from iqc_revision
    where material=$1 and body->>'confirmation'=$2 limit 1`,[record.material,resolved])).rowCount
  return {record,prior,checks,write,lead,confirmation:used?null:resolved}
}

// Keep stored provenance intact. Project BOTH snapshots under today's rights.
// A workbook without a source-code header can still reveal its original material
// in the sheet name. Follow the immutable copy links, including indirect copies
// and later revisions that no longer carry a direct copy field.
async function importGrants(db:Client,active:Active,material:string){
  const ancestors=await db.query(`
    with recursive lineage(material) as (
      select $1::uuid
      union
      select source.material from lineage l
        join iqc_revision first_version on first_version.material=l.material and first_version.version=1
        join iqc_revision source on source.id=first_version.copied_from
    )
    select m.code from lineage l join iqc_material m on m.id=l.material`,[material])
  const codes=ancestors.rows.map(r=>r.code)
  return active.filter(grant=>authority([grant],undefined,codes).read)
}

function visible(active:Active,row:Revision|null,trace:Active){
  if(!row)return null
  const copy=row.copy&&authority(active,row.code,[row.copy.code]).read?row.copy:null
  const points=row.points.map(p=>{
    if(!p.imported||trace.length&&(!p.imported.sourceCode||authority(trace,p.imported.sourceCode).read))return p
    const {imported:_,...rest}=p
    return rest
  })
  return {...row,copy,points}
}

function revision(data:Standard,current:Revision|null){
  const updating=data.mode==='edit'||data.mode==='sync'
  if(updating!==!!current||data.version!==(current?.version??0)||
      current&&data.code!==current.code)deny(409)
  if((data.mode==='copy')!==!!data.copy)deny(422)
  if(current&&!changed(current,data))deny(422)
  const available=new Map(current?.points.map(p=>[p.id,p]))
  // The client can refer only to a point in the locked source revision, once.
  const points=data.points.map(p=>{
    if(pointIssue(p))deny(422)
    const old=p.previous?available.get(p.previous):undefined
    if(p.previous&&!old)deny(409)
    if(!old&&p.match!=='new'||old&&(p.match==='new'||needsMatch(old,p)&&p.match==='keep'))deny(422)
    // jsonb key order is not part of the workbook provenance.
    if(old&&p.imported&&!isDeepStrictEqual(p.imported,old.imported))deny(422)
    if(old)available.delete(old.id)
    const imported=old?.imported??p.imported
    return {...p,imported,id:randomUUID(),feature:old&&p.match!=='separate'?old.feature:randomUUID()}
  })
  return {...data,points}
}

async function execute(db:Client,active:Active,actor:Session,kind:InspectionAction,input:unknown,requestId:string){
  if(kind==='templateAccess'){
    const {read,write,lead}=authority(active)
    return {read,write,lead}
  }
  if(kind==='templateList'||kind==='templateListV2'){
    const data=await list(db,active)
    return kind==='templateList'?data:{...data,raise:authority(active).raise}
  }
  if(kind==='templateHistory'){
    if(!authority(active).read)deny(403)
    const rows=await db.query(`
      select m.code,r.id,r.version,r.body->>'name' as name,r.request_id as "requestId",
        r.author as by,r.recorded_at as time
      from iqc_revision r join iqc_material m on m.id=r.material
      order by r.recorded_at desc,r.version desc,r.id`)
    return {items:rows.rows.filter(r=>authority(active,r.code).read).map(r=>({...r,time:r.time.toISOString()}))}
  }
  if(kind==='templateRead'||kind==='templateReadV2'){
    const {code,version,copyFrom}=api.templateRead.input.parse(input)
    const data=await read(db,active,code,version)
    const trace=data.record?await importGrants(db,active,data.record.material):[]
    const {canCopy,write,lead,raise}=authority(active,code,copyFrom?[copyFrom]:[])
    return {...data,...(kind==='templateReadV2'?{raise}:{}),canCopy,write,lead,record:visible(active,data.record,trace),prior:visible(active,data.prior,trace)}
  }
  const command=api[kind].input.parse(input)
  const {key}=command
  if(!key.startsWith(actor.epoch+'.'))deny(409)
  const who=[actor.person,actor.account,key]
  await lockRequest(db,['iqc-template',...who])
  // Recheck the persisted copy pair on replay and receipt lookup, even when
  // the caller only supplies the idempotency key.
  const saved=(await db.query(`select q.digest,q.result,r.id as revision,r.body->'copy'->>'code' as source
    from iqc_request q left join iqc_revision r on r.request_id=q.request_id
    where q.actor=$1 and q.account=$2 and q.request_key=$3`,who)).rows[0]
  if(saved?.result?.action==='publish'&&saved.revision!==saved.result.id)deny(403)
  const lookup='cancel' in command
  const code=lookup?saved?.result?.code:command.code
  // Never trust a retry's operation to choose the permission for a stored receipt.
  const actionRequired=saved?.result?.action??(lookup?'unknown':
    'issue' in command?(command.issue?'resolve':'raise'):'publish')
  const source='copy' in command?command.copy:null
  const fromCode=saved?saved.source:source?.code
  const access=authority(active,code,fromCode?[fromCode]:[])
  const writer=actionRequired==='resolve'?access.resolvers[0]:
    actionRequired==='raise'?access.raisers[0]:actionRequired==='publish'?access.writers[0]:
    access.writers[0]??access.raisers[0]??access.resolvers[0]
  if(!writer)deny(403)
  const fingerprint=hash('sha256',JSON.stringify([kind,command]))
  if(saved){
    if(!lookup&&saved.digest!==fingerprint)deny(409)
    return saved.result??{state:'void'}
  }
  if(lookup){
    if(!command.cancel)return {state:'unknown'}
    await db.query('insert into iqc_request(actor,account,request_key,request_id) values($1,$2,$3,$4)',[...who,requestId])
    return {state:'void'}
  }
  const materialKey=normalize(command.code)
  const keys=[materialKey]
  if(source)keys.push(normalize(source.code))
  for(const k of keys.sort())await lockRequest(db,['iqc-material',k])
  const {record,checks,confirmation}=await read(db,active,command.code)
  const pending=checks[0]?.issue===null?checks[0].id:null
  const id=randomUUID()
  const audit=[requestId,actor.person,actor.account,writer.id,writer.version,actor.name]
  let version=record?.version??0
  let action:string
  if('issue' in command){
    if(command.issue!==pending)deny(409)
    await db.query(`insert into iqc_source_check(id,code_key,code,issue,note,request_id,actor,account,role_id,role_version,author)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[id,materialKey,command.code,command.issue,command.note,...audit])
    action=command.issue?'resolve':'raise'
  }else{
    if(pending||(command.confirmation??null)!==confirmation)deny(409)
    let copied=null
    if(source){
      const from=await read(db,active,source.code)
      if(!from.record||from.record.version!==source.version||from.checks[0]?.issue===null)deny(409)
      copied=from.record.id
    }
    const {key:_,...data}=command
    const body=revision(data,record)
    const material=record?.material??(await db.query(
      'insert into iqc_material(code,code_key) values($1,$2) returning id',[code,materialKey])).rows[0].id
    version++
    await db.query(`insert into iqc_revision(id,material,version,previous_id,copied_from,body,request_id,actor,account,role_id,role_version,author)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[id,material,version,record?.id??null,copied,body,...audit])
    action='publish'
  }
  const result={state:'done',id,version,code,requestId,action}
  await db.query(`insert into iqc_request(actor,account,request_key,request_id,digest,result)
    values($1,$2,$3,$4,$5,$6)`,[...who,requestId,fingerprint,result])
  return result
}

// Caller owns the transaction and the authorization lock. A grant can still
// expire while waiting for I/O. Recheck before returning data or committing.
export async function inspectTemplates(db:Client,actor:Session,kind:InspectionAction,input:unknown,requestId:string){
  const active=await grants(db,actor)
  const result=await execute(db,active,actor,kind,input,requestId)
  if(active.some(g=>g.until&&Date.parse(g.until)<=Date.now()))deny(403)
  return result
}
