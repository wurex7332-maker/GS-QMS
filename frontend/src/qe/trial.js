// 别名只用于分组，项目阶段原名、索引、目标日期不改变。
// 兼容已有项目旧名称，仅对新增的试产阶段使用 TR 编号。
const trialPattern=/^(?:TR|试产|试装|穿装)(\d*)$/i
export function nextTrial(schedule,firstEditable){
  let round=0,index=-1
  for(const [n,step] of schedule.entries()){
    const match=step.name.trim().match(trialPattern)
    if(match){
      round=Math.max(round,Number(match[1]||1))
      index=n+1
    }
  }
  if(index<0){
    const end=schedule.findIndex(s=>['销售样','量产'].includes(stageLane(s.name)))
    index=end<0?schedule.length:end
  }
  if(index<firstEditable)return null
  return {name:round?'TR'+(round+1):'TR',index}
}
export function stageLane(name=''){
  const key=name.trim().toUpperCase()
  if(/^FOT\d*$/.test(key))return 'FOT'
  if(trialPattern.test(key))return '试产'
  if(/^(SS\d*|销售样\d*)$/.test(key))return '销售样'
  if(['量产','MP'].includes(key))return '量产'
  return name
}
export function lanes(rows){
  const map=new Map(['FOT','试产','销售样'].map(k=>[k,[]]))
  const production=[]
  for(const row of rows){
    const name=stageLane(row.project.phases[row.stage])
    if(name==='量产'){production.push(row);continue}
    if(!map.has(name))map.set(name,[])
    map.get(name).push(row)
  }
  map.set('量产',production)
  return [...map].map(([name,items])=>({name,items}))
}
export function asDate(value){
  const parts=String(value||'').trim().match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/)
  if(!parts)return ''
  const iso=[parts[1],parts[2].padStart(2,'0'),parts[3].padStart(2,'0')].join('-')
  const date=new Date(iso+'T00:00:00Z')
  return Number.isFinite(+date)&&date.toISOString().startsWith(iso)?iso:''
}
export function completion(action={}){
  const raw=action.reportedActual||''
  const actual=asDate(action.finished)||asDate(raw)
  const note=action.note??(raw&&!asDate(raw)?raw:!actual?action.finished||'':'')
  return {actual,note}
}
export function verificationGroup(i,p){
  if(i.closed)return i.check==null?'':'已结案待复查'
  if(i.deferred)return '暂不具备条件'
  if(i.check!=null&&i.check>p.stage)return '后续阶段验证'
  const last=i.events.findLast(e=>e.occurrence||e.recurrence||e.kind==='措施'||e.kind==='验证')
  if(last?.control==='无效')return '验证无效待改善'
  return i.event.status==='待验证'?'待验证':i.check!=null?'本阶段安排':''
}
export function isComplete(a){
  return !!(a?.cause?.trim()&&a?.plan?.trim()&&a?.owner?.trim()&&completion(a).actual)
}
