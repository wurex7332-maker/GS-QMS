import {categories} from './qeIssueContract.ts'
import type {Field} from './qeIssueContract.ts'
import type {Project} from './qeContract.ts'
import type {Source} from './qeImportContract.ts'
import type {Sheet} from './qeImportParser.ts'
import {deny} from './authRoutes.ts'

const standard='no title grade phase cause plan owner due actual note verifier type models part number resp pictures causeImages images noteImages proofImages method verification'.split(' ')
const free=new Set(['title','cause','plan','owner','note'])
const pictures=new Set(standard.slice(16,21))
const editHeader=/^(原因分析|原因|根因|真因分析|原因说明|不良原因|对策|改善措施|纠正措施|解决方案|措施|最新对策|改善对策|负责人|责任人|改善负责人|责任担当|原因图|对策图|改善图|完成图|跟进记录|进展说明)/
// Preserve source identifiers and stage evidence even when columns are remapped.
const protectedKeys:Record<string,RegExp>={
  no:/^(no\.?|编号|序号|问题编号|项次|原表no|原编号)$/,
  phase:/^(阶段|项目阶段|发现阶段|试产阶段|发生阶段)$/,
  verification:/^(验证阶段|计划验证阶段|原验证阶段)$/,
  type:/^(类别|问题类别)$/,
  method:/^(对策类型|措施类型|改善措施类型)$/,
  verifier:/^(验证人|确认人|验证人员|验证者|效果验证人|原表验证人|原验证人)$/,
  actual:/^(实际完成日期|实际完成|实际完成时间|实际完成日|完成情况|实际完成情况|原表实际完成|实际完成原文|完成原文)$/
}
const norm=(s='')=>s.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
function headerName(label:string){
  return norm(label).replace(/:/g,'').replace(/[＊*:：]+$/,'').replace(/\(.*?\)/g,'')
    .replace(/\/?(附图|图示|图片)$/,'').replace(/[＊*:：]+$/,'')
}
type Mapping=Source['mapping']
type Line=Sheet['rows'][number]

function columns(sheet:Sheet,m:Mapping,fields:Field[]){
  const header=sheet.rows.find(r=>r.line===m.header)
  if(!header||header.bad.length||m.start<=m.header)deny(422)
  const allowed=new Set([...standard,...fields.filter(f=>f.active).map(f=>'extra:'+f.id)])
  const seen=new Set<string>()
  const cols=header.values.flatMap((label,n)=>{
    if(!label)return []
    const key=m.keys[n]??''
    const many=free.has(key)||key.startsWith('extra:')
    if(key&&(!allowed.has(key)||seen.has(key)&&key!=='method'&&!pictures.has(key)&&!(many&&m.combine)))deny(422)
    seen.add(key)
    return [{n,end:header.ends[n]??n,key,label:headerName(label),many}]
  })
  if(!seen.has('title')||Object.keys(m.keys).some(n=>!cols.some(c=>String(c.n)===n)))deny(422)
  return cols
}
function unpack(line:Line,cols:ReturnType<typeof columns>){
  const raw:Record<string,string>=Object.create(null),original:Record<string,string[]>=Object.create(null)
  const errors:string[]=line.bad.length?['含公式或错误值，请先粘贴为值']:[]
  let edit=false,inherited=0,ownTitle=false
  for(const c of cols){
    const {key,n,end}=c
    const parts=line.values.slice(n,end+1).filter((v):v is string=>!!v)
    if(parts.length&&editHeader.test(c.label))edit=true
    // Dropping a recognized old-number column must not turn details into independent issues.
    if(parts.length&&Object.entries(protectedKeys).some(([k,re])=>k!==key&&re.test(c.label)))deny(422)
    if(!key||pictures.has(key))continue
    if(key==='title'&&line.values.slice(n,end+1).some((v,i)=>v&&!line.inherited[n+i]))ownTitle=true
    if((key==='no'||key==='title')&&line.inherited[n])inherited=line.inherited[n]
    const distinct=new Set([raw[key],...parts].filter(Boolean))
    if(key!=='method'&&!c.many&&distinct.size>1)errors.push('合并列多值冲突')
    raw[key]=[...distinct].join('\n')
    const strings=original[key]??=[]
    for(let i=n;i<=end;i++)if(line.original[i])strings.push(line.original[i])
  }
  for(const [key,value] of Object.entries(raw)){
    const max=key.startsWith('extra:')?1000:key==='owner'?100:['part','number'].includes(key)?200:4000
    if(value.length>max)errors.push('单元格内容过长')
  }
  return {errors,raw,original,ownTitle,edit:edit||!!(raw.plan||raw.cause||raw.owner||raw.resp),inherited}
}
function when(value:string,actual:boolean,day:string,errors:string[],warnings:string[]){
  if(!value)return ''
  const m=/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(value)
  if(!m&&actual&&!/^\d{1,4}[-./年]\d/.test(value)){
    warnings.push('完成原文仅供核对，不作日期')
    return ''
  }
  const date=m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):''
  const d=new Date(date+'T00:00:00Z')
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)errors.push(actual?'实际完成日期无效':'预计完成日期无效')
  else if(actual&&date>day)errors.push('实际完成晚于业务当天')
  return date
}
function models(p:Project,value:string,errors:string[]){
  if(!value)return p.models.map(m=>m.id)
  const labels=p.models.some(m=>m.name===value)?[value]:value.split(/[、,，;；/\n]/).filter(s=>s.trim())
  const ids=new Set<string>()
  for(const name of labels){
    const matches=p.models.filter(m=>norm(name)===norm(m.name))
    if(matches.length===1)ids.add(matches[0].id)
    else errors.push('型号不属于项目或重名')
  }
  if(!ids.size)errors.push('未确定适用型号')
  return [...ids]
}
function stages(p:Project,value:string,verify:string,choice:Mapping['choices'][string]|undefined,problems:Set<string>){
  const source=(value||'').normalize('NFKC').trim()
  const exact=p.phases.filter(s=>norm(s.name)===norm(source))
  const first=choice?.discovery?p.phases.find(s=>s.id===choice.discovery):
    !source?p.phases[p.current]:exact.length===1?exact[0]:undefined
  const match=verify?p.phases.filter(s=>norm(s.name)===norm(verify)):[]
  const second=choice?.verification?p.phases.find(s=>s.id===choice.verification):match.length===1?match[0]:undefined
  const dual=exact.length!==1&&source.split(/[、,/;|+&\s→\-~至与和及]+/).filter(Boolean).length>1
  if(!first||p.phases.indexOf(first)>p.current)problems.add('发现阶段待核')
  if(dual&&(!choice?.discovery||!second))problems.add('双阶段须分别确认')
  if((choice?.verification||verify)&&!second)problems.add('验证阶段待核')
  if(second&&first&&p.phases.indexOf(second)<p.phases.indexOf(first))problems.add('验证阶段早于发现阶段')
  return {first,second}
}

type Group={type:string,grade:string,root:number,position:number,keys:Set<string>,problems:Set<string>}
export type Candidate=ReturnType<typeof resolveRows>['rows'][number]
export function resolveRows(sheet:Sheet,m:Mapping,p:Project,fields:Field[],day:string,titles:string[]){
  const cols=columns(sheet,m,fields)
  const groups=new Map<string,Group>(),origins=new Map<number,string>()
  const seen=new Set(titles.map(s=>norm(s)))
  let category='',editing=false
  const rows=[]
  for(const line of sheet.rows){
    if(line.line<m.start)continue
    const {raw,original,errors,edit,inherited,ownTitle}=unpack(line,cols)
    const values=line.values.filter(Boolean)
    if(values.length===1&&!line.bad.length&&!raw.title&&values[0]?.endsWith('问题点')){
      category=values[0].slice(0,-3)
      if(category==='可靠性'&&p.categories.includes('可靠性测试'))category='可靠性测试'
      continue
    }
    const warnings:string[]=[],type=raw.type||category||p.categories[0]
    const no=norm(raw.no),match=/^(\d+)(?:[.*](\d+))?$/.exec(no)
    const child=!!(inherited||match?.[2])
    editing||=edit||child
    const groupKey=match?JSON.stringify([type,match[1]]):origins.get(inherited)??JSON.stringify([type,'@'+line.line])
    const group:Group=groups.get(groupKey)??{type,grade:'B',root:0,position:-1,keys:new Set(),problems:new Set()}
    groups.set(groupKey,group)
    const {problems,keys}=group
    const choice=m.choices[line.line],kind=child?choice?.kind:'create'
    if(no&&!match)problems.add('旧编号无法识别')
    if(inherited&&(origins.get(inherited)!==groupKey||group.type!==type)){
      problems.add('合并主从不一致')
      groups.get(origins.get(inherited)??'')?.problems.add('合并主从不一致')
    }
    origins.set(line.line,groupKey)
    if(child){
      if(!group.root)problems.add('缺少在先的同类主问题')
      if(!kind)problems.add('明细性质待核')
      if(kind==='repeat'&&!ownTitle)problems.add('再次发生须有本行独立说明')
      if(match?.[2]&&keys.has(match[2]))problems.add('明细编号重复')
      if(match?.[2])keys.add(match[2])
      if(!raw.title&&!(kind==='progress'&&(raw.plan||raw.cause)))problems.add('明细缺少说明')
    }else{
      if(group.root||choice?.kind)problems.add('主问题重复或误标')
      group.root=line.line
      if(!raw.title)errors.push('缺少问题点说明')
    }
    const {first,second}=stages(p,raw.phase,raw.verification,choice,problems)
    if(first){
      const position=p.phases.indexOf(first)
      if(position<group.position)problems.add('跟进阶段倒序')
      group.position=position
    }
    const grade=(raw.grade||group.grade).replace(/\s*级$/,'').toUpperCase()
    if(!child)group.grade=grade
    if(!['A','B','C'].includes(grade))errors.push('等级无效')
    if(!p.categories.includes(type))errors.push('类别不属于本项目')
    if(raw.resp&&!categories.some(c=>c===raw.resp))errors.push('责任类别无效')
    if(raw.verifier)warnings.push('原验证人仅留原文，不作为签核')
    const method=choice?.method||raw.method||''
    if(raw.plan&&method!=='临时'&&method!=='永久'){
      errors.push('对策类型待核')
      group.problems.add('未核定对策类型')
    }
    if(!raw.plan)warnings.push('无对策，不生成措施')
    const actual=when(raw.actual,true,day,errors,warnings)
    const due=when(raw.due,false,day,errors,warnings)
    const ids=models(p,raw.models,errors)
    if(!child&&errors.length)problems.add('主问题异常')
    if(child&&errors.length&&kind==='repeat')problems.add('再次发生异常，无法确定后续归属')
    rows.push({raw,original,kind:kind??'',parent:child&&group.root?group.root:null,line:line.line,group,first,second,
      type,grade,actual,due,ids,method,errors,warnings})
    if(rows.length>500)deny(422)
  }
  if(!rows.length||Object.keys(m.choices).some(k=>!origins.has(Number(k))))deny(422)
  for(const r of rows)if(r.kind==='create'&&!r.group.problems.size){
    if(seen.has(norm(r.raw.title)))r.group.problems.add('相同问题描述，已跳过')
    else seen.add(norm(r.raw.title))
  }
  for(const r of rows)if(r.group.problems.size)r.errors.push('整组排除：'+[...r.group.problems].join('、'))
  return {rows,editing,cols}
}
