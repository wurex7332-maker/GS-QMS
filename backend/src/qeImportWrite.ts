import {randomUUID} from 'node:crypto'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import type {Project} from './qeContract.ts'
import {issueApi,measureApi} from './qeIssueContract.ts'
import {handleIssue} from './qeIssueService.ts'
import {handleMeasure} from './qeMeasureService.ts'
import {saveImages} from './qeIssueImages.ts'
import {deny} from './authRoutes.ts'
import type {Selection} from './qeImportPlan.ts'
import type {Candidate} from './qeImportRows.ts'
import type {Sheet} from './qeImportParser.ts'

type Batch={db:Client,actor:Session,p:Project,fieldsVersion:number,root:string,paths:string[],batch:string,
  role:string,selection:Selection,sheet:Sheet}
type Position={id:string,version:number,ordinal:number}
function images(b:Batch,r:Candidate){
  const links=b.selection.pictures.filter(i=>i.line===r.line&&i.field!=='skip')
  const data=(field:string)=>links.filter(i=>i.field===field).map(i=>'data:image/png;base64,'+b.sheet.images[i.index].png)
  return {links,data}
}
async function linkFiles(b:Batch,r:Candidate,entry:string,measure:string|null){
  const {db,p,root,paths,batch}=b
  const {links,data}=images(b,r)
  if(!links.length)return
  const proof=await saveImages(db,root,paths,p.id,batch,data('proofImages'),[],false,'import')
  const fields:Record<string,string[]>={proofImages:proof}
  if(data('pictures').length)fields.pictures=(await db.query('select snapshot from qe_issue_event where request_id=$1',[entry])).rows[0].snapshot.images
  if(measure){
    const state=(await db.query('select body from qe_measure_event where request_id=$1',[measure])).rows[0].body
    if(r.raw.plan){
      const item=state.items.at(-1)
      fields.images=item.images;fields.causeImages=item.causeImages;fields.noteImages=item.noteImages
    }else fields.causeImages=state.reasons.at(-1).images
  }
  for(const {index,field} of links){
    const pic=b.sheet.images[index],id=fields[field]?.shift()
    if(!id||!pic.digest||!pic.source)deny(422)
    await db.query('insert into qe_import_link values($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [batch,index,r.line,field,id,pic.source,pic.digest,pic.line,pic.col])
  }
}

async function append(b:Batch,r:Candidate,prior?:Position){
  const {actor,db,root,paths,p,role,fieldsVersion,batch}=b
  const key=()=>actor.epoch+'.'+randomUUID()
  const source={role,phase:r.first!.id},raw=r.raw
  const {data}=images(b,r)
  const values=Object.fromEntries(Object.entries(raw).filter(([k])=>k.startsWith('extra:')).map(([k,v])=>[k.slice(6),v]))
  const entry={description:raw.title,grade:r.grade,category:r.type,models:r.ids,part:raw.part||'',code:raw.number||'',
    values,images:data('pictures')}
  const change=r.kind==='create'?{action:'create',entry}:{
    action:r.kind,issue:prior!.id,expected:prior!.version,...r.kind==='progress'?
      {description:raw.title||raw.plan||raw.cause,images:entry.images}:{entry}}
  const input={id:p.id,key:key(),version:p.version,membersVersion:p.membersVersion,stageVersion:p.stageVersion,fieldsVersion,change}
  const event=randomUUID()
  const receipt=issueApi.issueSave.output.parse(await handleIssue(db,actor,'issueSave',input,event,root,paths,source))
  const {id,ordinal=0}=receipt
  let version=receipt.version
  const measure=raw.plan||raw.cause?randomUUID():null
  if(measure){
    const change=raw.plan?{action:'save',owner:raw.owner?{name:raw.owner}:null,form:{
      kind:r.method,cause:raw.cause||'',plan:raw.plan,note:raw.note||'',due:r.due,actual:r.actual,
      images:data('images'),causeImages:data('causeImages'),noteImages:data('noteImages')}}:
      {action:'cause',cause:raw.cause,images:data('causeImages')}
    const cmd={id:p.id,key:key(),projectVersion:p.version,issue:id,ordinal,role:'qe',expected:version,
      change:{...change,category:raw.resp||undefined}}
    const saved=measureApi.measureSave.output.parse(await handleMeasure(db,actor,'measureSave',cmd,measure,root,paths,source))
    version=saved.version
  }
  const original={no:raw.no||'',actual:r.original.actual?.join('、')||'',verifier:raw.verifier||'',
    discovery:r.first!.name,phase:raw.phase||'',verification:r.second?.name||'',owner:raw.owner||'',note:raw.note||'',cells:r.original}
  await db.query('insert into qe_import_row values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [batch,p.id,r.line,id,ordinal,event,measure,r.first!.id,r.second?.id??null,original])
  await linkFiles(b,r,event,measure)
  return {id,ordinal,version,number:receipt.number!}
}
export async function writeBatch(b:Batch){
  const numbers:number[]=[],groups=new Map<number,Position>()
  for(const r of b.selection.accepted){
    const index=r.parent??r.line
    const next=await append(b,r,groups.get(index))
    groups.set(index,next)
    if(!r.parent)numbers.push(next.number)
  }
  return {state:'done',requestId:b.batch,numbers,accepted:b.selection.accepted.map(r=>r.line),
    skipped:b.selection.report.filter(r=>r.errors.length).map(r=>({line:r.line,reasons:r.errors})),
    ignoredImages:b.selection.pictures.filter(p=>p.field==='skip').map(p=>p.index)}
}
