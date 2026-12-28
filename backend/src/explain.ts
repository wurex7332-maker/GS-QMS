import {operations,project,applicable,needsReview,type Facts,type Grant,type Op} from './permission.ts'

import {authority} from './inspectionScope.ts'
type ObjectRow={facts:Facts}
type Source=Grant & {name:string,until:string|null}
export function scopeNames(rows:ObjectRow[]){
  const labels=new Map<string,string>()
  const owners=new Map<string,string>()
  const conflicts=new Set<string>()
  for(const {facts:f} of rows){
    if(!f.formal)continue
    for(const key of f.keys){
      const name=f.names?.[key]
      if(!name)continue
      const label=key.split(':')[0]+':'+name.trim().normalize('NFKC').toLowerCase()
      const existing=owners.get(label)
      if(existing&&existing!==key){
        conflicts.add(existing)
        conflicts.add(key)
      }
      owners.set(label,key)
      const old=labels.get(key)
      labels.set(key,old===undefined||old===name?name:'')
    }
  }
  return new Map([...labels].filter(([key,name])=>name&&!conflicts.has(key)))
}
export function explain(person:string,active:Source[],rows:ObjectRow[]){
  const labels=scopeNames(rows)
  function scopeText(keys:string[]){
    const groups=new Map<string,string[]>()
    for(const key of keys){
      const d=key.split(':')[0]
      if(!groups.has(d))groups.set(d,[])
      groups.get(d)!.push(labels.get(key)??'名称待核对')
    }
    return [...groups.values()].map(list=>list.join(' 或 ')).join(' 且 ')
  }
  return active.flatMap(g=>g.features.map(({area,ops})=>{
    const all=rows.filter(r=>r.facts.area===area)
    const expired=g.until!==null&&Date.parse(g.until)<=Date.now()
    const held=needsReview(g.defaults,g.limit)
    const matching=expired||held?[]:all.filter(r=>project(person,[g],r.facts,'view'))
    const reasons:string[]=[]
    const permitted:Op[]=[]
    if(expired)reasons.push('授权已过期')
    else if(held)reasons.push('旧混合范围待核对，授权暂未生效')
    else if(!all.length)reasons.push('暂无接入记录')
    else if(!matching.length)reasons.push('无符合职责与范围的记录')
    for(const op of held?[]:ops){
      if(!applicable(g,area,op)){
        reasons.push(operations[op]+'不适用于本岗位或功能')
      }else if(matching.some(r=>project(person,[g],r.facts,op))){
        permitted.push(op)
      }else if(op!=='view')reasons.push(operations[op]+'未满足办理条件')
    }
    const defaults=scopeText(g.defaults??[])
    const personal=scopeText(g.limit)
    const range=[defaults,personal].filter(Boolean).join('，同时限定 ')||
      (g.profile==='manager'?'全公司品质记录':'本人职责范围')
    const templates=authority(!expired&&!held&&area==='ledger'?[g]:[])
    const hint=templates.write?' · 可维护共用模板'+(templates.lead?'及核实来源歧义':''):
      templates.read?' · 共用模板只读':''
    return {name:g.name,profile:g.profile,area,until:g.until,range:range+hint,ops:permitted,reasons,count:matching.length}
  }))
}
