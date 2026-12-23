import {issues,clone,newVisual} from './iqc.js'
import {progress} from './disposition.js'

// 以本批检验点 ID 分组。同名或同图纸点号可以是不同测量项目。
export function groupedPoints(records){
  const items=new Map()
  for(const record of records)for(const point of record.points){
    if(!items.has(point.id))items.set(point.id,[])
    items.get(point.id).push({record,point})
  }
  return [...items.values()]
}
export function addRetest(record,p,qty,auto=false){
  if(record.points.some(v=>v.id===p.id))return false
  record.points.push({...clone(p),recommended:auto,values:Array(5).fill('')})
  if(p.kind==='外观'&&!record.visual)record.visual=newVisual(qty)
  return true
}
export function restoreAbnormal(record,previous,qty){
  for(const p of previous.points)if(issues(p))addRetest(record,p,qty,true)
  if(previous.visual?.decision==='不合格'&&!record.visual)
    record.visual=newVisual(qty,!!previous.visual.special)
}
export function fullRows(history,current){
  const currentById=new Map(current.points.map(p=>[p.id,p]))
  const rows=[]
  for(const group of groupedPoints(history)){
    const id=group[0].point.id
    for(const {record,point} of group)rows.push({...point,prior:true,round:record.type,sourceId:record.id,
      latest:group.at(-1).record===record,included:currentById.has(id)})
    if(currentById.has(id))rows.push(currentById.get(id))
    currentById.delete(id)
  }
  return rows.concat([...currentById.values()])
}
export function batchConclusion(batch){
  const first=batch.records[0],latest=batch.records.at(-1)
  const flow=progress(latest)
  const result=batch.records.flatMap(r=>r.actions||[]).findLast(e=>e.effective)?.effective
  return {first:first?.decision,latest:latest?.decision,result:result||'—',
    label:flow.label?(flow.marked?'已贴':flow.label.startsWith('待')?'待贴标 · ':'待贴')+flow.label:'尚无生效标签',
    pending:batch.records.some(r=>progress(r).application)}
}
export const inspector=r=>r.inspector||'历史未记录'
export function roundNotes(record,initial){
  const flow=progress(record),notes=[]
  if(record.basis!==initial.basis)notes.push('依据 '+record.basis)
  if(record.note)notes.push('判定说明 '+record.note)
  if(record.engineering)notes.push(['历史工程补录',record.engineering.result,record.engineering.note,record.engineering.time].filter(Boolean).join(' '))
  const names={self:'自主处置',request:'提交异常',sign:'建议',apply:'采购特别申请',approve:'复核批准',reject:'复核不批准',early:'提前结案',label:'贴标'}
  for(const e of flow.history){
    notes.push([e.person,e.time,names[e.type],e.result||e.label,e.note,e.rule].filter(Boolean).join(' '))
  }
  if(flow.request){
    for(const role of ['engineering','qe'])if(!flow.opinions.some(e=>e.actor===role))
      notes.push(flow.decision?(role==='engineering'?'工程':'QE')+'未签（提前结案）':role==='engineering'?'待工程判定':'待 QE 判定')
  }else if(!record.engineering)notes.push(record.decision==='待工程判定'&&!flow.decision?'待工程判定':'无需工程判定')
  if(flow.application)notes.push('采购申请待复核，原判定流程继续')
  return notes
}
