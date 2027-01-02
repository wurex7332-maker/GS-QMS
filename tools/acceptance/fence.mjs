// Only the supervisor may create or retire the two matching fences. Loss
// of one copy is a fault, never evidence of a successful transition.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {lstatSync,renameSync} from 'node:fs'
import {custody,ledgerOf,writeEvidence} from './approval.mjs'
import {directory,json,plain,writeNew} from './release.mjs'

function paths(base){
  return [join(directory(base),'acceptance-transition.json'),join(ledgerOf(base),'pause.json')]
}

const latch=base=>join(ledgerOf(base),'admission.json')

// The transport checks this for every write. Missing, unreadable and partial
// states are closed. Preparing a release never opens a service.
export function writable(base){
  try{checkLease(base);return true}catch{return false}
}

export function checkLease(base,lease){
  for(const file of paths(base)){
    if(lease===undefined)assert(!lstatSync(file,{throwIfNoEntry:false}),'切换或恢复未完成')
    else assert.deepEqual(json(plain(file)),{lease},'维护归属已变化')
  }
  const expected=lease===undefined?{open:true}:{open:false,lease}
  assert.deepEqual(json(plain(latch(base))),expected,'停写条件不符')
}

export async function prepareRelease(base,lease,host,authorize,guard){
  checkLease(base,lease)
  const observe=guard.observe
  const before=structuredClone(await observe())
  assert(before?.lease===lease&&before.frozen===true)
  guard.confirmOwner(before.service)
  authorize()
  assert.equal(await host.prepareRelease(lease),lease,'未确认持续停写')
  assert.deepEqual(await observe(),before,'解除停写前状态变化')
  assert(!guard.uncertain(),'解冻期间证据不明')
  checkLease(base,lease)
  authorize()
}

export function finish(base,lease,authorize){
  assert.match(lease,/^[a-f0-9-]{36}$/)
  checkLease(base,lease)
  const files=paths(base)
  const target=files.map(file=>file+'.closed-'+lease)
  for(const file of target)assert(!lstatSync(file,{throwIfNoEntry:false}))
  const pending=latch(base)+'.open-'+lease
  writeEvidence(base,pending,{open:true})
  const last=authorize()
  // Even after BOTH retirements a crash leaves admission closed.
  files.forEach((file,i)=>renameSync(file,target[i]))
  for(const path of target)assert.deepEqual(json(plain(path)),{lease})
  assert.deepEqual(json(plain(latch(base))),{open:false,lease})
  assert.deepEqual(json(plain(pending)),{open:true})
  last()
  renameSync(pending,latch(base))
}

export async function exclusive(base,action){
  const lease=randomUUID()
  custody(base,true)
  const [local,protectedFile]=paths(base)
  const pending=latch(base)+'.close-'+lease
  writeEvidence(base,protectedFile,{lease})
  assert.deepEqual(json(plain(latch(base))),{open:true})
  writeEvidence(base,pending,{open:false,lease})
  renameSync(pending,latch(base))
  writeNew(local,{lease})
  let close=()=>()=>custody(base,true)
  try{
    return await action(lease,()=>{close=null},authorize=>{
      close=authorize??(()=>()=>custody(base,true))
    })
  }finally{
    if(close)finish(base,lease,close)
  }
}
