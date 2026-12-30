import {annotate,isMeasure,measureColumns,linesOf,valueOf} from './measureRows.js'
export const defaults=[
  ['description','问题点说明',220],['grade','等级',66],['phase','阶段',70],...measureColumns,['category','类别',118],['models','涉及型号',161],
  ['part','零件名称',116],['code','料号',98],['author','登记人',86],['time','登记时间',143]
]
export function columns(book){
  const fields=[...defaults,...book.fields.filter(f=>f.active).map(f=>[f.id,f.label,130])]
  const keys=new Map(fields.map(([name,label,width])=>[name,{name,label,width,visible:true}]))
  const result=[]
  for(const col of book.layout){
    if(!keys.has(col.name))continue
    result.push({...keys.get(col.name),...col})
    keys.delete(col.name)
  }
  return result.concat([...keys.values()])
}
export function rowsOf(events,measures,decisions){
  const rows=[],last=new Map()
  for(const e of events){
    const prior=last.get(e.issue)
    if(e.action==='progress'||e.action==='edit'){
      if(e.action==='edit')prior.entry=e.entry
      prior.version=e.version
      continue
    }
    if(prior)prior.old=true
    const serial=e.number+(e.ordinal?'.'+e.ordinal:'')
    const row={...e,serial,old:false}
    rows.push(row)
    last.set(e.issue,row)
  }
  return annotate(rows,measures,decisions)
}
export const timestamp=value=>new Date(value).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai',hour12:false}).slice(0,16)
export function display(r,k){
  if(isMeasure(k))return valueOf(r,k)
  if(k==='models')return r.entry.models.map(m=>m.name).join(' / ')
  if(k==='time')return timestamp(r.at)
  if(k==='phase'||k==='author')return r[k]
  return r.entry.values[k]??r.entry[k]??''
}
export const criteria=()=>({query:'',grade:'',model:'',phase:'',category:'',extra:false,filters:{},mode:'all',desc:false})
const norm=s=>String(s).normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'')
// Project drill-down includes the original occurrence, independently of the main table filters.
export function repeatedRows(rows){
  const ids=new Set(rows.filter(r=>r.ordinal>0).map(r=>r.issue))
  return rows.filter(r=>ids.has(r.issue))
}
export function filterRows(rows,q,labels){
  const query=q.query.trim()
  const exact=/^\d+(?:\.\d+)?$/.test(query)
  const words=query.split(/\s+/).map(norm)
  return rows.filter(r=>{
    const e=r.entry
    if(q.grade&&e.grade!==q.grade||q.category&&e.category!==q.category||
      q.phase&&r.phase!==q.phase||q.model&&!e.models.some(m=>m.id===q.model))return false
    return linesOf(r).some(line=>{
    if(!Object.entries(q.filters).every(([k,v])=>{
      const text=display(line,k)
      return (!v.search||norm(text).includes(norm(v.search)))&&(!v.values.length||v.values.includes(text))
    }))return false
    if(exact)return r.serial===query
    const haystack=norm([e.description,r.author,r.phase,e.grade,e.category,e.part,e.code,...e.models.flatMap(m=>[m.name,labels.get(m.id)??'']),...Object.values(e.values),...measureColumns.map(([key])=>valueOf(line,key))].join('|'))
    return words.every(w=>haystack.includes(w))
    })
  }).sort((a,b)=>(q.desc?-1:1)*(a.number-b.number)||a.ordinal-b.ordinal)
}
export function newEntry(book,category){
  return {description:'',grade:'B',category:category||book.categories[0],part:'',code:'',
    models:book.models.map(m=>m.id),images:[],values:{}}
}
