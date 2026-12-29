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
    const name=stageLane(row.project.phases[row.project.current].name)
    if(name==='量产'){production.push(row);continue}
    if(!map.has(name))map.set(name,[])
    map.get(name).push(row)
  }
  map.set('量产',production)
  return [...map].map(([name,items])=>({name,items}))
}
