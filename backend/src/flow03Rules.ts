import type {Session} from './authContract.ts'
import {applicable,type Grant} from './permission.ts'
import {readable,type RecordRow} from './initialAccess.ts'
import type {Roles} from './flow01Rules.ts'
import {live} from './flow01Rules.ts'
import type {Purpose,Item} from './flow03Contract.ts'

export function purchaseRole(g:Grant & {until:string|null},purpose:Purpose){
  const op=purpose==='apply'?'add':'edit'
  return live(g)&&g.profile===(purpose==='apply'?'purchase':'manager')&&applicable(g,'purchase',op)&&
    g.features.some(f=>f.area==='purchase'&&f.ops.includes('view')&&f.ops.includes(op))
}

export function purchaseGrant(roles:Roles,actor:Session,r:RecordRow,purpose:Purpose){
  return roles.find(g=>purchaseRole(g,purpose)&&readable([g],actor,r)?.defect)
}

type State={decision:string,pending:boolean,effective:string|null,signing:boolean,compatible:boolean}
export function purchasePlan(s:State,purpose:Purpose):Item['choices']{
  if(s.decision!=='不合格'||!s.compatible)return []
  if(purpose==='apply')return s.pending?[]:['apply']
  if(!s.pending)return []
  if(s.effective)return ['approve','reject']
  return s.signing?['early']:[]
}
