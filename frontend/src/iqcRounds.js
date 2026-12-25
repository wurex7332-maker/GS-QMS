import {clone} from './iqc.js'
import {progress,currentReport,effectiveResult} from './disposition.js'

// 以本批检验点 ID 分组。同名或同图纸点号可以是不同测量项目。
export function groupedPoints(records){
  const items=new Map()
  for(const record of records)for(const point of record.points){
    if(!items.has(point.id))items.set(point.id,[])
    items.get(point.id).push({record,point})
  }
  return [...items.values()]
}
export function addRetest(record,p){
  if(record.points.some(v=>v.id===p.id))return false
  const {remark,recommended,...standard}=clone(p)
  record.points.push({...standard,values:Array(5).fill('')})
  return true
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
  const flow=progress(currentReport(batch))
  const result=effectiveResult(batch)
  return {first:first?.decision,latest:latest?.decision,result:result||'—',
    label:batch.reviewUnclear?'待人工核对':flow.label?(flow.marked?'已贴':flow.label.startsWith('待')?'待贴标 · ':'待贴')+flow.label:'尚无生效标签',
    pending:!batch.reviewUnclear&&batch.records.some(r=>progress(r).application)}
}
export const inspector=r=>r.inspector||'历史未记录'
export function roundNotes(record,initial){
  const flow=progress(record),notes=[]
  if(record.basis!==initial.basis)notes.push('依据 '+record.basis)
  if(record.note)notes.push('判定说明 '+record.note)
  if(record.engineering)notes.push(['历史工程补录',record.engineering.result,record.engineering.note,record.engineering.time].filter(Boolean).join(' '))
  const names={self:'处置结果',sign:'建议',approve:'复核批准',reject:'复核不批准',early:'提前结案判定',terminate:'采购申请已终止'}
  for(const e of flow.history){
    if(!Object.hasOwn(names,e.type))continue
    notes.push([e.person||'历史未记录',e.time,names[e.type],e.result||e.effective,e.note,e.rule].filter(Boolean).join(' '))
  }
  if(flow.request){
    for(const [id,title] of [['engineering','工程'],['qe','QE']]){
      if(!flow.opinions.some(e=>e.actor===id))notes.push(flow.terminated?title+'未签（本轮失效）':flow.decision?title+'未签（提前结案）':'待'+title+'判定')
    }
  }else if(!record.engineering&&record.time){
    notes.push(record.decision==='待工程判定'&&!flow.decision?'待工程判定':'无需工程判定')
  }
  return notes
}
