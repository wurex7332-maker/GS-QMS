import {deny} from './authRoutes.ts'
import {policyFor} from './paperService.ts'
import {normalize} from './inspectionScope.ts'
import {applicable,matchesScope} from './permission.ts'
import type {Sheet} from './paperContract.ts'
import {signingSeats,type Disposition,type Seat,type FlowDone} from './flow01Contract.ts'

export type Roles=Parameters<typeof policyFor>[0]
export type Sites=Parameters<typeof policyFor>[1]
export type CaseState={report:string,batch:string,handler:string,version:number,
  decision:'合格'|'不合格',settled:boolean,paper:Sheet}
export type Nomination={assignment:string,profile:Seat,person:string,account:string,binding:string,role:string}
export type Signer=Nomination & {name:string,grant:Roles[number]}

export function live(g:Pick<Roles[number],'until'>){
  return !g.until||Date.parse(g.until)>Date.now()
}

// Paper-start alone is not disposition authority. Taking over also requires
// an explicit business assignment, checked separately in the transaction.
export function eligibleOperator(roles:Roles,sites:Sites,paper:Sheet,action:Disposition['kind'],combined=false){
  return roles.find(g=>{
    const ops=g.features.find(f=>f.area==='ledger')?.ops
    if(!live(g)||!ops?.includes('inspect')||!applicable(g,'ledger','inspect'))return false
    if(action==='take'&&(!ops.includes('takeDraft')||!applicable(g,'ledger','takeDraft')))return false
    return !!policyFor([g],sites).allow(combined?'start':'view',paper.site,paper)
  })
}

export type SigningScope=Pick<CaseState,'paper'> & Partial<Pick<CaseState,'report'|'batch'>>
type SigningRole=Pick<Roles[number],'profile'|'features'|'limit'|'until'> & Partial<Pick<Roles[number],'id'|'defaults'>>
export function signingGrant(g:SigningRole,seat:Nomination,state:SigningScope){
  const ops=g.features.find(f=>f.area==='reports')?.ops
  if(g.id!==seat.role||g.profile!==seat.profile||!live(g)||!ops?.includes('view')||
     !ops.includes('sign')||!applicable(g,'reports','sign'))return false
  const keys=['item:'+normalize(state.paper.code)]
  if(state.report)keys.push('document:'+state.report)
  if(state.batch)keys.push('batch:'+state.batch)
  if(state.paper.supplierId)keys.push('supplier:'+state.paper.supplierId)
  const allowed=(scope:string[])=>matchesScope(scope.map(k=>
    k.startsWith('item:')?'item:'+normalize(k.slice(5)):k),keys)
  return allowed(g.defaults??[])&&allowed(g.limit)
}

export function resolveSeats(candidates:(Signer|null)[]){
  if(candidates.length!==2||candidates.some(c=>!c))deny(409)
  const assigned=signingSeats.map(profile=>{
    const signer=candidates.find(c=>c?.profile===profile)
    if(!signer||!live(signer.grant))deny(409)
    return signer
  })
  if(assigned[0].person===assigned[1].person)deny(409)
  return assigned
}

export function planAction(state:CaseState,person:string,expected:number,intent:Disposition){
  if(state.version!==expected||state.settled||state.decision!=='不合格')deny(409)
  if(intent.kind==='take'){
    if(state.handler===person)deny(409)
  }else if(state.handler!==person)deny(403)
  const status:FlowDone['status']=intent.kind==='take'?'待处置':intent.kind==='self'?'待贴标':'待签核'
  return {status,version:expected+1,handler:person,effective:intent.kind==='self'?intent.result:null}
}
