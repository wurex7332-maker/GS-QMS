import {hash} from 'node:crypto'
import type {Session} from './authContract.ts'
import {eligibleOperator,type Roles,type Sites} from './flow01Rules.ts'
import {readable,type RecordRow} from './initialAccess.ts'
import type {Label,LabelCommand,Outcome,Stage} from './flow04Contract.ts'

const standards:Record<Outcome,Label>={'合格':'合格标','接受入库':'合格标','特采':'特采标',
  '加工':'待加工标签','挑选':'待挑选标','退货':'不合格标'}

export function labelPlan(outcome:Outcome|null){
  if(!outcome||!Object.hasOwn(standards,outcome))return null
  return {label:standards[outcome],final:outcome!=='加工'&&outcome!=='挑选'}
}

export type LabelRow=RecordRow & {handler:string,origin:string|null,outcome:Outcome|null,progress:Stage,
  marked:Label|null,final:boolean|null,version:number}

export function labelGrant(roles:Roles,sites:Sites,actor:Session,r:LabelRow,from:LabelCommand['from']){
  if(!r.handler||actor.person!==r.handler)return
  return roles.find(g=>eligibleOperator([g],sites,r.paper,'self')&&
    (from==='desk'||readable([g],actor,r)))
}

export function labelState(row:LabelRow){
  const {outcome,origin,progress,marked}=row
  const plan=labelPlan(outcome)
  let stage:Stage=progress
  if(progress==='待贴标'){
    if(!origin||!row.handler||!plan||marked!==null&&(marked!==plan.label||plan.final!==row.final))
      stage='待人工核对'
    else if(marked)stage=plan.final?'已完成':'待复检'
  }
  return {stage,outcome,label:plan?.label??null}
}

export function targetFor(row:LabelRow,grant:Roles[number]|undefined,actor:Session,from:LabelCommand['from']){
  const {stage,label}=labelState(row)
  if(!grant||stage!=='待贴标'||!label||!row.origin)return null
  const expected=hash('sha256',JSON.stringify([row.id,row.batch,row.origin,row.outcome,label,row.version,from,
    actor.person,actor.account,grant.id,grant.version]))
  return {batch:row.batch,label,expected,report:row.id,decision:row.origin,version:row.version}
}
