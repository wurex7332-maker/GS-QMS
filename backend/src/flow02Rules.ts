import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {signingSeats,type Seat} from './flow01Contract.ts'
import {signingGrant,type Nomination,type Roles,type SigningScope} from './flow01Rules.ts'
import {ruleId,type Advice,type SignInput,type SignReceipt,type Task} from './flow02Contract.ts'

export type Duty=Nomination & {expires:Date|null}
export type Vote={seat:Seat,person:string,rule:string,result:Advice}

// Only the seat being exercised needs a live grant. The other seat is
// immutable evidence, never a reason to swap in a different signer.
export function requireSigner(actor:Session,task:Task,scope:SigningScope,pins:Nomination[],current:Duty[],roles:Roles){
  if(actor.restricted)deny(403)
  const pin=pins.find(p=>p.profile===task.seat)
  if(!pin||pin.person!==actor.person||pin.account!==actor.account)deny(403)
  if(pins.length!==2||!signingSeats.every(s=>pins.some(p=>p.profile===s))||pins[0].person===pins[1].person)deny(409)
  const duty=current[0]
  if(current.length!==1||duty.assignment!==pin.assignment||duty.profile!==pin.profile||
     duty.person!==pin.person||duty.account!==pin.account||duty.binding!==pin.binding||
     duty.role!==pin.role||duty.expires&&duty.expires.getTime()<=Date.now())deny(403)
  const grant=roles.find(g=>signingGrant(g,pin,scope))
  if(!grant)deny(403)
  return {pin,grant}
}

export function currentRule(round:{rule:string,active:string}){
  return round.rule===ruleId&&round.active===ruleId
}

export function planSignature(signer:Nomination,cmd:SignInput,prior:Vote[],rule:string){
  if(cmd.seat!==signer.profile)deny(403)
  if(cmd.rule!==rule||rule!==ruleId||prior.length>1)deny(409)
  const first=prior[0]
  if(!first)return {effective:null,waiting:signer.profile==='qe'?'engineering' as const:'qe' as const,basis:null}
  if(first.seat===signer.profile||first.person===signer.person||first.rule!==rule)deny(409)
  return {effective:signer.profile==='qe'?cmd.result:first.result,waiting:null,
    basis:first.result===cmd.result?'双方一致':'意见分歧，按 QE 意见'}
}

// Called after fresh authorization. Replay returns the immutable original
// receipt even when a subsequent second signature has taken effect.
export function checkReplay(value:SignReceipt|{state:'void'},digest:string,attempt:string|null){
  if(attempt!==null&&(value.state==='void'||digest!==attempt))deny(409)
  return value
}
