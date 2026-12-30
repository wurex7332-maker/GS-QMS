import {genericRecords} from './initialAccess.ts'
import {hash,randomUUID} from 'node:crypto'
import type {Client} from 'pg'
import {z} from 'zod'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {grants,objects} from './access.ts'
import {facts,fields,project,supports,visible,type Facts} from './permission.ts'
import {snapshotApi as api,stamp,type filters} from './snapshotContract.ts'

type Filter=z.infer<typeof filters>
type Read=z.infer<typeof api.snapshotRead.input>
type Grants=Awaited<ReturnType<typeof grants>>
const stored=visible.extend({scope:z.hash('sha256'),print:fields.nullable(),export:fields.nullable()})
const payload=stamp.extend({rows:z.array(stored)})
type Payload=z.infer<typeof payload>
const digest=(value:unknown)=>hash('sha256',JSON.stringify(value))
const binding=(s:Session)=>digest([s.epoch,s.csrf])
const scope=(actor:Session,f:Facts)=>digest([f.area,f.formal,f.keys,f.relations[actor.person]??{}])
const cmp=(a:string,b:string)=>a===b?0:a<b?-1:1

export function ordered<T extends {id:string,fields:z.infer<typeof fields>}>(rows:T[],by:Filter['order']){
  return [...rows].sort((a,b)=>by==='id'?cmp(a.id,b.id):
    cmp(a.fields[by]??'',b.fields[by]??'')||cmp(a.id,b.id))
}
export function segment<T>(rows:T[],page:number,size:number){
  const offset=(page-1)*size
  if(offset<0||(page!==1&&offset>=rows.length))deny(409)
  return rows.slice(offset,offset+size)
}

// Read just the requested interval of a row-major pair set, retaining duplicates.
export function differencePage(left:number[],right:number[],page:number,size:number){
  const total=left.length*right.length,start=(page-1)*size
  if(![page,size,total,start].every(Number.isSafeInteger)||page<1||size<1||
    (page!==1&&start>=total)) deny(409)
  const result:number[]=[]
  for(let i=start;i<Math.min(total,start+size);i++){
    const a=left[Math.floor(i/right.length)],b=right[i%right.length]
    if(![a,b,a-b].every(Number.isSafeInteger))deny(400)
    result.push(a-b)
  }
  return result
}

// R06: frequencies per bounded block; counts only, never construct the Cartesian product.
export function frequencyTotals(left:number[],right:number[],block:number){
  if(!Number.isSafeInteger(block)||block<1||!Number.isSafeInteger(left.length*right.length)||
    !left.every(Number.isSafeInteger)||!right.every(Number.isSafeInteger))deny(400)
  const count=(values:number[])=>{
    const result=new Map<number,number>()
    for(const v of values)result.set(v,(result.get(v)??0)+1)
    return result
  }
  const bins=count(right)
  let positive=0,negative=0,zero=0
  for(let i=0;i<left.length;i+=block){
    for(const [a,n] of count(left.slice(i,i+block)))for(const [b,m] of bins){
      if(a>b)positive+=n*m
      else if(a<b)negative+=n*m
      else zero+=n*m
    }
  }
  return {total:left.length*right.length,positive,negative,zero}
}

function render(snapshot:Payload,request:Read,active:Grants){
  const {rows,...info}=snapshot
  const counts=new Map<string|null,number>()
  for(const r of rows){
    const v=r.fields.result??null
    counts.set(v,(counts.get(v)??0)+1)
  }
  const groups=Array.from(counts,([value,count])=>({value,count}))
  const {mode}=request
  const page=mode==='page'?request.page:1
  const selected=mode==='page'?segment(rows,page,info.filter.size):
    mode==='detail'?rows.filter(r=>r.id===request.id):rows
  if(mode==='detail'&&!selected.length)deny(403)
  const output=mode==='print'||mode==='export'
  if(output&&!active.some(g=>supports(g.profile,info.filter.area,mode)&&
    g.features.some(f=>f.area===info.filter.area&&f.ops.includes(mode)&&f.ops.includes('view')))) deny(403)
  return {...info,total:rows.length,groups,page,rows:selected.map(r=>{
    const projected=output?r[mode]:r.fields
    // No partial exports, and no union of view-only fields into output.
    if(!projected)deny(403)
    return {id:r.id,area:r.area,version:r.version,fields:projected}
  })}
}
async function create(db:Client,actor:Session,filter:Filter,active:Grants){
  if(!active.some(g=>supports(g.profile,filter.area,'view')&&
    g.features.some(f=>f.area===filter.area&&f.ops.includes('view'))))deny(403)
  await db.query('select expire_queries()')
  // One PostgreSQL statement fixes both the MVCC visibility boundary and source values.
  const {cutoff,mvcc,records}=(await db.query(`select statement_timestamp() as cutoff,
    pg_current_snapshot()::text as mvcc,coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'version',version,'facts',facts) order by id),'[]'::jsonb) as records
    from ${genericRecords} where facts->>'area'=$1`,[filter.area])).rows[0]
  const source=z.array(z.strictObject({id:z.uuid(),version:z.int().positive(),facts})).parse(records)
  const rows=source.flatMap(r=>{
    const select=(op:'view'|'export'|'print')=>project(actor.person,active,r.facts,op)
    const view=select('view')
    if(!view||(filter.result!==undefined&&view.result!==filter.result))return []
    return [{id:r.id,version:r.version,area:r.facts.area,fields:view,
      scope:scope(actor,r.facts),print:select('print'),export:select('export')}]
  })
  const frozen=payload.parse({snapshotId:randomUUID(),filter,cutoff:cutoff.toISOString(),timezone:'UTC',
    formula:'records-v1',dataVersion:digest([mvcc,rows.map(r=>[r.id,r.version])]),
    expires:new Date(cutoff.getTime()+15*60000).toISOString(),rows:ordered(rows,filter.order)})
  await db.query('insert into query_snapshot values($1,$2,$3,$4,$5,$6,$7,$8)',
    [frozen.snapshotId,actor.person,actor.account,binding(actor),digest(active),frozen,digest(frozen),frozen.expires])
  return frozen
}
async function restore(db:Client,actor:Session,id:string,active:Grants){
  const row=(await db.query(`select *,expires<=clock_timestamp() as stale from query_snapshot
    where id=$1 and person=$2 and account=$3 and session_binding=$4`,
    [id,actor.person,actor.account,binding(actor)])).rows[0]
  if(!row)deny(403)
  const result=payload.safeParse(row.payload)
  if(row.stale||!result.success||result.data.snapshotId!==id||row.integrity!==digest(result.data)||
    row.auth_digest!==digest(active))deny(409)
  const snapshot=result.data
  const current=new Map((await objects(db)).map(o=>[o.id,o]))
  for(const r of snapshot.rows){
    const now=current.get(r.id)
    if(!now||now.version<r.version||scope(actor,now.facts)!==r.scope||
      !project(actor.person,active,now.facts,'view'))deny(409)
  }
  return snapshot
}
export async function snapshotQuery(db:Client,actor:Session,kind:keyof typeof api,input:unknown){
  const active=await grants(db,actor)
  const request=kind==='snapshotRead'?api.snapshotRead.input.parse(input):undefined
  const snapshot=request?await restore(db,actor,request.snapshotId,active):
    await create(db,actor,api.snapshotOpen.input.parse(input),active)
  const out=render(snapshot,request??{mode:'page',snapshotId:snapshot.snapshotId,page:1},active)
  if(Date.parse(snapshot.expires)<=Date.now()||digest(active)!==digest(await grants(db,actor)))deny(409)
  return out
}
