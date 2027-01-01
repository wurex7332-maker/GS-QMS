import {hash} from 'node:crypto'
import {issueApi,builtins,type Measure,type MeasureEvent,type MeasureState} from './qeIssueContract.ts'
import {active,complete} from './qeMeasureRules.ts'
import type {OutputRequest,Table} from './qeOutputContract.ts'
import {deny} from './authRoutes.ts'

export type Book=ReturnType<typeof issueApi.issueReadV5.output.parse>
type Event=Book['events'][number]
type Decision=Book['decisions'][number]
type Entry=Extract<Event['entry'],{grade:string}>
type Occurrence={first:Event,entry:Entry,events:Event[],changes:MeasureEvent[],decision:Decision,latest:boolean}
// JSONB may reorder dictionary keys. Array order (including sort and columns) is significant.
export const serialize=(v:unknown)=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)
export const digest=(v:unknown)=>hash('sha256',serialize(v))
export const stampOf=(b:Book)=>digest([b.id,b.version,b.fieldsVersion,b.layoutVersion,b.day,
  b.decisions.map(d=>[d.issue,d.ordinal,d.version]).sort(),b.voids.map(v=>[v.issue,v.version]).sort()])
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'')
const captions:Record<(typeof builtins)[number],string>={
  description:'问题点说明',grade:'等级',phase:'阶段',category:'类别',models:'涉及型号',part:'零件名称',
  code:'料号',author:'登记人',time:'登记时间',cause:'原因分析',plan:'对策',owner:'负责人',due:'预计完成',
  actual:'实际完成日期',note:'完成备注',verifier:'验证人',status:'措施状态',responsibility:'责任类别'
}
const fields=['cause','plan','owner','due','actual','note','verifier','status','responsibility']
const sequence=(n:number)=>String(n).padStart(2,'0')
export const local=(time:string)=>new Date(time).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai',hour12:false}).slice(0,16)
const matches=(item:Record<string,string>,serial:string,search:string[],q:OutputRequest['filter'])=>{
  if(!Object.entries(q.filters).every(([key,c])=>Object.hasOwn(item,key)&&
    (!c.search||norm(item[key]).includes(norm(c.search)))&&(!c.values.length||c.values.includes(item[key]))))return false
  const text=q.query.trim()
  if(/^\d+(?:\.\d+)?$/.test(text))return text===serial
  const all=norm([...search,...fields.map(key=>item[key])].join('|'))
  return text.split(/\s+/).every(w=>all.includes(norm(w)))
}
const key=(e:{issue:string,ordinal:number})=>e.issue+':'+e.ordinal
function occurrences(b:Book){
  const decisions=new Map(b.decisions.map(d=>[key(d),d]))
  const list=new Map<string,Occurrence>(),last=new Map<string,Occurrence>()
  for(const e of b.events){
    if(e.action==='repeat'||e.action==='create'){
      const previous=last.get(e.issue)
      if(previous)previous.latest=false
      const decision=decisions.get(key(e))
      if(!decision||!('grade' in e.entry))deny(409)
      const row={first:e,entry:e.entry,events:[e],changes:[],decision,latest:true}
      list.set(key(e),row);last.set(e.issue,row)
    }else{
      const row=list.get(key(e))
      if(!row)deny(409)
      row.events.push(e)
      if(e.action==='edit'&&'grade' in e.entry)row.entry=e.entry
    }
  }
  for(const m of b.measures)list.get(key(m))?.changes.push(m)
  return [...list.values()]
}
function include(r:Occurrence,voided:boolean,mode:OutputRequest['filter']['mode']){
  if(mode==='records')return true
  if(mode==='voided')return voided
  if(voided)return false
  if(mode==='all')return true
  if(!r.latest)return false
  if(mode==='open'||mode==='closed')return r.decision.closed===(mode==='closed')
  return mode==='current'?r.decision.group==='当前待验证':r.decision.status==='暂时控制'
}
function measureValues(m:Measure|null,state:MeasureState|undefined,decision:Decision,check:boolean,category:string){
  const step=check&&m?decision.steps.find(s=>s.target===m.id):undefined
  const verifier=step?.check?decision.events.find(e=>e.id===step.check)?.body.verifier:''
  return {cause:m?m.cause:state?.reasons.at(-1)?.cause??'',plan:m?.plan??'',owner:(m?.owner??state?.assigned)?.name??'',
    due:m?.due??'',actual:m?.actual??'',note:m?.note??'',verifier:verifier??'',responsibility:category,
    status:!check?'':step?.status??(!m?'待分析':complete(m)?'待验证':'改善中')}
}
export type Match={row:Occurrence,serial:string,targets:Set<string>,voided?:Book['voids'][number]}
function checkedColumns(b:Book,c:OutputRequest,check:boolean){
  const known=new Map<string,string>(builtins.map(k=>[k,captions[k]]))
  for(const f of b.fields)if(f.active)known.set(f.id,f.label)
  for(const col of b.layout)if(!col.visible&&col.name!=='description')known.delete(col.name)
  const visible=c.columns.map(col=>col.name)
  if(!visible.includes('description')||new Set(visible).size!==visible.length||
    visible.length!==known.size||c.columns.some(col=>known.get(col.name)!==col.label)||
    Object.keys(c.filter.filters).some(name=>!visible.includes(name)))deny(409)
  if(!check&&(c.filter.filters.verifier||c.filter.filters.status||c.filter.mode==='current'||c.filter.mode==='temp'))deny(403)
  const other=c.columns.filter(col=>col.name!=='description'&&(check||!['verifier','status'].includes(col.name)))
  return [{name:'description',label:'问题点说明',width:220},...other]
}

export function projectRows(b:Book,c:OutputRequest,check:boolean){
  if(stampOf(b)!==c.source)deny(409)
  const q=c.filter,cols=checkedColumns(b,c,check)
  const voids=new Map(b.voids.map(v=>[v.issue,v]))
  const empty=Object.fromEntries(b.fields.filter(f=>f.active).map(f=>[f.id,'']))
  const labels=new Map(b.models.map(m=>[m.id,m.name]))
  const matched:Match[]=[],ids:[string,string|null][]=[],values:string[][]=[]
  const entries=occurrences(b).sort((a,b)=>(q.desc?-1:1)*(a.first.number-b.first.number)||a.first.ordinal-b.first.ordinal)
  const categories=new Map<string,string>()
  for(const row of entries){
    const {first:f,entry:e,decision}=row,voided=voids.get(f.issue)
    const state=row.changes.at(-1)?.after,category=state?.category??categories.get(f.issue)??'待判定'
    categories.set(f.issue,category)
    if(!include(row,!!voided,q.mode)||q.grade&&e.grade!==q.grade||q.phase&&f.phase!==q.phase||
      q.category&&q.category!==e.category||q.model&&!e.models.some(m=>m.id===q.model))continue
    const serial=f.number+(f.ordinal?'.'+f.ordinal:''),targets=new Set<string>()
    const search=[e.description,f.author,f.phase,e.grade,e.category,e.part,e.code,
      ...e.models.flatMap(m=>[m.name,labels.get(m.id)??'']),...Object.values(e.values)]
    const measures=state?active(state).reverse():[]
    for(const m of measures.length?measures:[null]){
      const item:Record<string,string>={...empty,...e.values,description:e.description,grade:e.grade,category:e.category,
        part:e.part,code:e.code,author:f.author,phase:f.phase,time:local(f.at),models:e.models.map(x=>x.name).join(' / '),
        ...measureValues(m,state,decision,check,category)}
      if(!matches(item,serial,search,q))continue
      if(m)targets.add(m.id)
      ids.push([serial,m?.id??null])
      values.push([serial,e.description,m?sequence(m.no):'',...cols.slice(1).map(col=>item[col.name]??''),
        ...['voided','records'].includes(q.mode)?[voided?'已作废':'有效']:[]])
    }
    if(targets.size||ids.at(-1)?.[0]===serial)matched.push({row,serial,targets,voided})
  }
  if(!ids.length||digest(ids)!==c.selection)deny(409)
  const titles=['NO','问题点说明','措施序号',...cols.slice(1).map(col=>col.label)]
  const widths=[9,32,10,...cols.slice(1).map(col=>Math.min(42,Math.max(10,Math.round(col.width/8))))]
  if(['voided','records'].includes(q.mode)){titles.push('记录状态');widths.push(11)}
  if(!ids.some(i=>i[1])){titles.splice(2,1);widths.splice(2,1);for(const line of values)line.splice(2,1)}
  const ledger:Table={titles,widths,values}
  return {matched,ledger}
}
