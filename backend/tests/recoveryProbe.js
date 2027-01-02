// Simulated host in a fresh process; receives only a public key and test facts.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {createPublicKey,randomUUID} from 'node:crypto'
import {bindAuthority} from '../../tools/acceptance/approval.mjs'
import {recoverFrozen} from '../../tools/acceptance/recovery.mjs'
import {writable} from '../../tools/acceptance/fence.mjs'

const {base,policy,operation,state,priorEpoch,point,fault}=JSON.parse(readFileSync(0))
bindAuthority(base,{...policy,attest:()=>true,publicKey:createPublicKey(policy.publicKey)})
let calls=0,observations=0,prepared=false
const host={
  async observe(){
    if(++observations===3&&fault==='drift')state.epoch=randomUUID()
    return state
  },
  async restorePoint(){
    return {verified:fault!=='point',digest:point,state:{...state,epoch:priorEpoch}}
  },
  async start(pointer,lease){
    calls++
    assert(!writable(base))
    state.service={pid:process.pid,boot:randomUUID(),lease,label:pointer.label,digest:pointer.digest}
  },
  async verify(){return true},
  async prepareRelease(lease){
    prepared=true
    assert(!writable(base))
    if(fault==='pointer')writeFileSync(join(base,'acceptance-active.json'),'{}')
    if(fault==='release')throw Error('interrupted')
    return lease
  }
}
let ok=false
try{await recoverFrozen(base,operation,host);ok=true}catch{/* test asserts rejection and fence below */}
process.stdout.write(JSON.stringify({ok,calls,prepared,open:writable(base),state}))
