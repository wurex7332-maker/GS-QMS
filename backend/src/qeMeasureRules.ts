import {randomUUID} from 'node:crypto'
import {applicable,matchesScope,needsReview,type Grant} from './permission.ts'
import type {Measure,MeasureState,MeasureChange,Owner} from './qeIssueContract.ts'
import {deny} from './authRoutes.ts'

export const emptyState=():MeasureState=>({category:'待判定',assigned:null,items:[],reasons:[]})
export const active=(s:MeasureState)=>s.items.filter(x=>!x.disposition)
export const complete=(m:Measure)=>!!(m.owner&&m.actual&&m.plan.trim())
export function summary(s:MeasureState){
  const live=active(s)
  const latest=(key:'original'|'due')=>live.map(m=>m[key]).sort().at(-1)||''
  return {status:live.some(complete)?'待验证':live.length?'改善中':'待分析',
    incomplete:!live.length||live.some(m=>!m.due),original:latest('original'),latest:latest('due')}
}
export function peScope(g:Grant & {until:string|null},keys:string[],op:'view'|'add'|'edit'){
  if(g.profile!=='pe'||(g.until&&Date.parse(g.until)<=Date.now())||needsReview(g.defaults,g.limit))return false
  const ops=g.features.find(f=>f.area==='improvement')?.ops
  return !!ops?.includes('view')&&ops.includes(op)&&applicable(g,'improvement',op)&&
    matchesScope(g.defaults??[],keys)&&matchesScope(g.limit,keys)
}
export function owns(s:MeasureState,ref:string,target?:string|null){
  const live=active(s)
  return live.length?live.some(m=>(!target||target===m.id)&&m.owner?.ref===ref):!target&&s.assigned?.ref===ref
}
export function applyMeasure(previous:MeasureState,c:MeasureChange,owner:Owner|null,today:string,author='',actorRef:string|null=null){
  const next=structuredClone(previous)
  if('category' in c&&c.category)next.category=c.category
  if(c.action==='assign'){
    if(!owner||active(next).length)deny(409)
    next.assigned=owner
    return next
  }
  if(c.action==='cause'){
    next.reasons.push({id:randomUUID(),cause:c.cause,images:c.images,author,ref:actorRef})
    return next
  }
  const current=active(next)
  const old=current.find(a=>a.id===c.target)
  if(c.target&&!old)deny(409)
  if(c.action!=='save'){
    const replacement=c.action==='cancel'?null:c.replacement
    if(!old||replacement===c.target||replacement&&!current.some(a=>a.id===replacement))deny(422)
    old.disposition={reason:c.reason,replacement}
    return next
  }
  const {actual,due}=c.form
  const last=old?.lastPlan||''
  if(actual>today||last&&due>last&&!c.delay?.trim())deny(422)
  const item:Measure={...c.form,id:old?.id??randomUUID(),no:old?.no??next.items.length+1,
    owner,disposition:null,original:old?.original||due,lastPlan:due||last}
  if(old)next.items[old.no-1]=item
  else next.items.push(item)
  next.assigned=null
  return next
}
