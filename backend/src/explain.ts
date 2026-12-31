import {operations,project,applicable,needsReview,type Facts,type Grant,type Op} from './permission.ts'

import {paperRight} from './paperContract.ts'
import {draftOnly,paperOnly} from './permission.ts'
import {authority} from './inspectionScope.ts'
type ObjectRow={facts:Facts,onlyRole?:string}
type Source=Grant & {id?:string,name:string,until:string|null}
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
export function explain(person:string,active:Source[],rows:ObjectRow[],materials:string[]=[],sites?:{role_id:string,name:string}[],extraNames?:Map<string,string>){
  const labels=new Map([...scopeNames(rows),...extraNames??[]])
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
    const all=rows.filter(r=>r.facts.area===area&&(!r.onlyRole||r.onlyRole===g.id))
    const expired=g.until!==null&&Date.parse(g.until)<=Date.now()
    const held=needsReview(g.defaults,g.limit)
    const matching=expired||held?[]:all.filter(r=>project(person,[g],r.facts,'view'))
    const reasons:string[]=[]
    const permitted:Op[]=[]
    if(expired)reasons.push('授权已过期')
    else if(held)reasons.push('旧混合范围待核对，授权暂未生效')
    if(area==='templates'){
      const access=authority(expired||held?[]:[g])
      if(!access.read&&!reasons.length)reasons.push('需具备模板查看权限，范围仅支持料号或不限料号')
      if(access.read)permitted.push('view')
      if(access.write)permitted.push('maintain')
      if(access.raise)permitted.push('raise')
      if(access.lead)permitted.push('resolve')
      const range=[scopeText(g.defaults??[]),scopeText(g.limit)].filter(Boolean).join('，同时限定 ')||'全部料号'
      const count=access.read?materials.filter(code=>authority([g],code).read).length:0
      return {name:g.name,profile:g.profile,area,until:g.until,range,ops:permitted,reasons,count}
    }
    const plants=sites?.filter(r=>r.role_id===g.id).map(r=>r.name)
    const paper=!!sites&&area==='ledger'&&!expired&&!held&&paperRight(g,'view')
    const siteAllowed=paper&&!!plants?.length&&[...(g.defaults??[]),...g.limit].every(k=>/^(item|supplier):/.test(k))
    if(paper){
      if(siteAllowed){
        permitted.push('view')
        if(ops.includes('inspect')&&applicable(g,'ledger','inspect'))permitted.push('inspect')
      }
      if(siteAllowed&&paperRight(g,'start')){
        if(authority([g]).read){
          permitted.push('paperStart')
          for(const op of ops)if(draftOnly(op)&&applicable(g,area,op))permitted.push(op)
        }
        else reasons.push('起检须在同一角色具有模板查看权限和适用范围')
      }
      if(siteAllowed&&paperRight(g,'paperResolve'))permitted.push('paperResolve')
      if(paperRight(g,'calendar'))permitted.push('calendar')
      if(!siteAllowed)reasons.push('未配置可用收货厂区或纸单范围不适用')
    }
    if(!expired&&!held&&!all.length)reasons.push('暂无接入记录')
    else if(!expired&&!held&&!matching.length)reasons.push('无符合职责与范围的记录')
    for(const op of held?[]:ops){
      if(paperOnly(op))continue
      if(!applicable(g,area,op)){
        reasons.push(operations[op]+'不适用于本岗位或功能')
      }else if(matching.some(r=>project(person,[g],r.facts,op))){
        permitted.push(op)
      }else if(op!=='view'&&!(paper&&op==='inspect'))reasons.push(operations[op]+'未满足办理条件')
    }
    const defaults=scopeText(g.defaults??[])
    const personal=scopeText(g.limit)
    const range=[defaults,personal].filter(Boolean).join('，同时限定 ')||
      (g.profile==='manager'?'全公司品质记录':'本人职责范围')
    return {name:g.name,profile:g.profile,area,until:g.until,range:siteAllowed?range+' · 收货厂区 '+plants!.join('、'):range,
      ops:[...new Set(permitted)],reasons,count:matching.length}
  }))
}
