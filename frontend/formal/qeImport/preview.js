import {fieldsFor,mappingFor,normalize,valuesOf} from './mapping.js'
import {photoTargets,imageColumns} from './fields.js'

function dateValue(value){
  const parts=/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(value??'')
  if(!parts)return ''
  const day=parts[1]+'-'+parts[2].padStart(2,'0')+'-'+parts[3].padStart(2,'0')
  const parsed=new Date(day+'T00:00:00Z')
  return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===day?day:''
}

function checkDates(raw,day,errors,warnings){
  const due=dateValue(raw.due),actual=dateValue(raw.actual)
  if(raw.due&&!due)errors.push('预计完成日期无效')
  if(raw.actual&&!actual){
    if(/^\d{1,4}[-./年]\d/.test(raw.actual))errors.push('实际完成日期无效')
    else warnings.push('完成原文仅供核对，不作日期')
  }
  if(actual>day)errors.push('实际完成晚于业务当天')
  if(raw.verifier)warnings.push('原验证人仅留原文，不作为签核')
  return {actual,due}
}

function resolveStage(raw,project,options,errors){
  const choices=project.phases.slice(0,project.current+1)
  if(!raw)return choices.at(-1).id
  const exact=choices.filter(p=>normalize(p.name)===normalize(raw))
  if(exact.length===1)return exact[0].id
  // A multi-stage cell has no confirmed business meaning. It cannot be
  // converted into a repeat or a booking by mapping one of its fragments.
  const words=raw.normalize('NFKC').split(/[、,/;|+&\s→\-~至与和及]+/).filter(Boolean)
  if(exact.length>1||words.length>1||project.phases.some(p=>normalize(p.name)===normalize(raw))){
    errors.push('阶段歧义或尚未开始，请核对来源')
    return null
  }
  const mapped=choices.find(p=>p.id===options.stages?.get(raw))
  if(mapped)return mapped.id
  errors.push('未知阶段，请指定当前或已开始的阶段')
  return null
}

function modelIds(raw,project,errors){
  if(!raw)return project.models.map(m=>m.id)
  const names=project.models.some(m=>m.name===raw)?[raw]:raw.split(/[、,，;；/\n]/).map(n=>n.trim()).filter(Boolean)
  const ids=new Set()
  for(const name of names){
    const matches=project.models.filter(m=>normalize(m.name)===normalize(name))
    if(matches.length!==1)errors.push('型号不属于项目或重名')
    else ids.add(matches[0].id)
  }
  if(!ids.size)errors.push('未确定适用型号')
  return [...ids]
}

function checkRows(rows,map,project,options){
  const seen=new Set(project.descriptions.map(normalize)),numbers=new Set()
  let category=''
  const results=[]
  const covered=new Set(map.flatMap(m=>Array.from({length:m.end-m.n+1},(_,i)=>m.n+i)))
  for(const row of rows){
    if(row.line<options.start)continue
    const {raw,original,errors}=valuesOf(row,map)
    const values=row.values.filter(Boolean),warnings=[]
    if(values.length===1&&!row.bad.length&&!raw.title&&values[0].endsWith('问题点')){
      category=values[0].slice(0,-3)
      if(category==='可靠性'&&project.categories.includes('可靠性测试'))category='可靠性测试'
      continue
    }
    if(!raw.title&&/^(approvedby|备注|保存单位|保管单位)$/.test(normalize(raw.no)))errors.push('表尾说明行，请核对')
    if(row.values.some((v,n)=>v&&!covered.has(n)))warnings.push('存在无表头的内容')
    const no=normalize(raw.no),type=raw.type||category||project.categories[0]
    const grade=(raw.grade||'B').replace(/\s*级$/,'').toUpperCase()
    const inherited=map.some(m=>['no','title'].includes(m.key)&&row.inherited[m.n])
    const legacy=inherited||!!(no&&!/^\d+$/.test(no))
    if(legacy)errors.push('旧编号或合并明细待核对，不推断跟进或再次发生')
    if(!raw.title)errors.push('缺少问题点说明')
    if(!project.categories.includes(type))errors.push('类别不属于本项目')
    if(!['A','B','C'].includes(grade))errors.push('等级无效')
    if(raw.resp&&!project.responsibilities.includes(raw.resp))errors.push('责任类别无效')
    if(!raw.plan||!raw.cause)warnings.push('原因或对策缺失')
    if(Object.keys(row.inherited).length)warnings.push('合并行带入')
    const dates=checkDates(raw,project.day,errors,warnings)
    const phaseId=resolveStage(raw.phase,project,options,errors)
    const models=modelIds(raw.models,project,errors)
    if(no&&!legacy){
      const key=JSON.stringify([type,no])
      if(numbers.has(key))errors.push('同类别主编号重复')
      numbers.add(key)
    }
    if(raw.title&&seen.has(normalize(raw.title)))errors.push('相同问题描述，已跳过')
    if(!errors.length)seen.add(normalize(raw.title))
    results.push({line:row.line,raw,original,grade,type,phaseId,models,legacy,...dates,errors,warnings})
    if(results.length>500)throw Error('每次最多 500 行数据，请分批处理')
  }
  if(!results.length)throw Error('没有问题数据，请检查表头与数据起始行')
  return results
}
function pictureLinks(sheet,map,options,rows){
  const valid=new Set(rows.filter(r=>!r.errors.length).map(r=>r.line))
  return sheet.images.map((pic,index)=>{
    const key=map.find(m=>m.n<=pic.col&&pic.col<=m.end)?.key
    const override=options.links?.[index]
    const field=override?.field??(Object.hasOwn(photoTargets,key)?key:imageColumns[key]||'')
    const line=override?.line??pic.line
    const state=field==='skip'?'跳过':pic.thumbnail&&valid.has(line)&&Object.hasOwn(photoTargets,field)?'已关联':'待核对'
    return {index,line,field,state}
  })
}

export function preview(sheet,options,project){
  if(!project?.phases[project.current]||!project.models.length||!project.categories.length||
     !project.day||dateValue(project.day)!==project.day)throw Error('缺少项目或业务日期，请重新读取')
  const map=mappingFor(sheet,options,fieldsFor(project.fields))
  const rows=checkRows(sheet.rows,map,project,options)
  const links=pictureLinks(sheet,map,options,rows)
  const eligible=rows.filter(r=>!r.errors.length).length
  return {map,rows,links,eligible,skipped:rows.length-eligible,unresolved:links.filter(l=>l.state==='待核对').length}
}

// A local invalidation key only. It is not a server receipt or permission.
export async function previewDigest(fileHash,sheetIndex,options,project,result){
  const text=JSON.stringify({fileHash,sheetIndex,header:options.header,start:options.start,
    combine:!!options.combine,stages:[...options.stages??[]].sort(([a],[b])=>a.localeCompare(b)),
    project:project.id,version:project.version,members:project.membersVersion,stage:project.stageVersion,
    fields:project.fieldsVersion,day:project.day,result})
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
