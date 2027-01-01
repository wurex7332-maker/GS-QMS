import {createHmac,randomBytes} from 'node:crypto'
import type {Project} from './qeContract.ts'
import type {Field} from './qeIssueContract.ts'
import type {Source,Plan} from './qeImportContract.ts'
import type {Sheet} from './qeImportParser.ts'
import {resolveRows} from './qeImportRows.ts'
import {deny} from './authRoutes.ts'

const suggested:Record<string,string>={pictures:'pictures',title:'pictures',causeImages:'causeImages',cause:'causeImages',
  images:'images',plan:'images',note:'noteImages',noteImages:'noteImages',verifier:'proofImages',proofImages:'proofImages'}
export function selection(source:Source,sheet:Sheet,p:Project,fields:Field[],day:string,titles:string[]){
  const {rows,cols,editing}=resolveRows(sheet,source.mapping,p,fields,day,titles)
  const byLine=new Map(rows.map(r=>[r.line,r]))
  const links=source.mapping.links
  if(Object.keys(links).some(i=>String(Number(i))!==i||!sheet.images[Number(i)]))deny(422)
  const counts=new Map<string,number>()
  let needsEdit=editing
  const pictures=sheet.images.map((pic,index)=>{
    const choice=links[index]
    const key=cols.find(c=>c.n<=pic.col&&pic.col<=c.end)?.key
    const field=choice?.field??(key?suggested[key]:'')??''
    const line=choice?.line??pic.line
    const row=byLine.get(line)
    const group=line+':'+field
    let error=''
    if(field!=='skip'){
      if(!field||!row||row.errors.length)error='请指定有效行和图片用途，或明确跳过'
      else if(!pic.png||!pic.source||!pic.digest)error='图片格式、像素或内容异常，请替换或明确跳过'
      else if((field==='images'||field==='noteImages')&&!row.raw.plan)error='缺少对应对策，请重新指定或跳过'
      else if(field==='causeImages'&&!row.raw.cause)error='缺少对应原因，请重新指定或跳过'
      else if((counts.get(group)??0)>=10)error='同一栏位最多 10 张图'
      counts.set(group,(counts.get(group)??0)+1)
      if(field!=='pictures')needsEdit=true
    }
    return {index,line,field,error}
  })
  const accepted=rows.filter(r=>!r.errors.length)
  const report=rows.map(r=>({line:r.line,no:r.raw.no||'',grade:r.grade,description:r.raw.title||r.raw.plan||r.raw.cause||'',
    method:r.method,kind:r.kind,parent:r.parent,stage:r.first?.name||'',verification:r.second?.name||'',errors:r.errors,warnings:r.warnings}))
  return {report,accepted,pictures,needsEdit,day}
}
export type Selection=ReturnType<typeof selection>

// An admission token has no value after restart. Recheck the original workbook
// and effective scope on every submission; a committed receipt survives restart.
const secret=randomBytes(32)
export function ticket(source:Source,selection:Selection,identity:string[],expires=Date.now()+10*60*1000):Plan{
  const {mapping,id,fileHash,extension,version,fieldsVersion}=source
  const {day,report:rows,pictures}=selection
  const accepted=selection.accepted.map(r=>r.line)
  const digest=createHmac('sha256',secret).update(JSON.stringify({identity,id,version,fieldsVersion,day,
    mapping,fileHash,extension,expires,rows,pictures,accepted})).digest('hex')
  return {rows,pictures,accepted,digest,expires}
}
