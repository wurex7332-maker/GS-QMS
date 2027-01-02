// Re-open only the already selected installation. This is not a restore of
// the database, a rollback, or an automatic retry of a failed transition.
import assert from 'node:assert/strict'
import {lstatSync} from 'node:fs'
import {join} from 'node:path'
import {checksum} from './bundle.mjs'
import {digest,json,plain} from './release.mjs'
import {authorizeNow,custody,recoveryGrant,writeEvidence} from './approval.mjs'
import {frozenRecord,noteRisk} from './checkpoint.mjs'
import {checkLease,finish,prepareRelease} from './fence.mjs'
import {selected,sameData,monitor} from './switch.mjs'

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/

function match(base,record,observed,epoch){
  const reference={...record,epoch,idle:true,frozen:true}
  assert(sameData(reference,observed)&&observed.epoch===epoch,'恢复代次或数据不符')
  if(record.original){
    const copy=plain(join(base,'conversion-'+record.lease))
    assert.equal(checksum(copy),record.original,'原始指针不符')
  }
}

function evidence(base,lease,epoch,action,ledger){
  assert(uuid.test(lease)&&uuid.test(epoch)&&['resume','unfreeze'].includes(action))
  const pointer=selected(base).pointer
  const record=frozenRecord(base,lease,pointer)
  assert(uuid.test(record.priorEpoch)&&record.priorEpoch!==epoch,'缺少独立恢复代次')
  const file=join(ledger,'frozen-service-'+lease)
  if(action==='resume')assert(!lstatSync(file,{throwIfNoEntry:false}),'服务已恢复')
  const ready=action==='resume'?null:json(plain(file))
  if(action==='unfreeze'){
    assert(ready?.service&&ready.service.boot&&typeof ready.service.boot==='string','缺少真实进程证据')
    assert(uuid.test(ready.approval))
    const consumed=json(plain(join(ledger,'used-'+ready.approval)))
    assert(consumed.lease===lease&&digest(consumed)===ready.consumed,'恢复回执不符')
    assert(ready.service.lease===lease&&ready.service.digest===pointer.digest&&
      ready.service.label===pointer.label&&Number.isSafeInteger(ready.service.pid)&&ready.service.pid>0)
  }
  return {pointer,record,file,ready,epoch}
}

async function inspect(host,lease,guard,ctx,base){
  const {record,ready,epoch}=ctx
  const before=await guard.observe()
  match(base,record,before,epoch)
  const point=await host.restorePoint(lease)
  assert(point?.verified===true&&point.digest===record.point&&sameData({...before,epoch:record.priorEpoch},point.state),'恢复点未核实')
  assert.deepEqual(await guard.observe(),before,'恢复核验期间状态变化')
  if(!ready)assert.equal(before.service,null,'未确认原服务已停止')
  else{
    assert(ready.epoch===epoch&&ready.lease===lease&&ready.service.boot!==record.boot)
    assert.deepEqual(before.service,ready.service,'服务归属变化')
  }
  return before
}

// Each phase uses a fresh reviewer-pinned record bound to its exact evidence.
// The second grant cannot be prepared before the recovered boot is known.
export async function recoverFrozen(base,{lease,epoch,action},host){
  const ledger=custody(base,true)
  const ctx=evidence(base,lease,epoch,action,ledger)
  const {pointer,record,ready,file}=ctx
  const grant=recoveryGrant(base,action,lease,{record,epoch,ready})
  const guard=monitor(base,lease,host)
  const authorize=()=>{
    checkLease(base,lease)
    assert.deepEqual(evidence(base,lease,epoch,action,ledger),ctx)
    return authorizeNow(base,pointer,grant)
  }
  // Exclusive phase reservation survives a process exit, even with a newly
  // issued grant. Never repeat an operation whose outcome is unknown.
  writeEvidence(base,join(ledger,action+'-'+lease),{lease,approval:grant.id})
  try{
    const initial=await inspect(host,lease,guard,ctx,base)
    if(!ready){
      const service=await guard.launch(pointer,authorize)
      assert.notEqual(service.boot,record.boot)
      const after=await guard.observe()
      match(base,record,after,epoch)
      assert.deepEqual(after.service,service)
      authorize()
      writeEvidence(base,file,{lease,epoch,service,approval:grant.id,
        consumed:digest(json(plain(join(ledger,'used-'+grant.id))))})
      return {frozen:true,service}
    }
    assert.equal(await host.verify(pointer,structuredClone(ready.service),lease),true)
    assert.deepEqual(await guard.observe(),initial)
    await prepareRelease(base,lease,host,authorize,guard)
    finish(base,lease,authorize)
    return {frozen:false,service:ready.service}
  }catch(error){
    noteRisk(base,lease)
    throw error
  }
}
