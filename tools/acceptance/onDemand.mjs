// Explicit end of a reviewed round, never a background service. A parked
// installation stays fenced until a single authorized restart is verified.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {authorizeNow,custody,ledgerOf,writeEvidence} from './approval.mjs'
import {checkLease,exclusive,finish,prepareRelease} from './fence.mjs'
import {selected,monitor,sameData,compatible} from './switch.mjs'
import {digest,plain,json} from './release.mjs'

function requireEpoch(value){
  assert(typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value),'缺少可核实的恢复代次')
}

function checked(facts){
  assert(facts.saved===true&&facts.paused===true&&facts.pending===0&&
    facts.edits===0&&facts.connections===0&&facts.inflight===0,'未确认保存或仍有未决、编辑或在途操作')
  const {origin,receipts,devices,history}=facts
  assert(/^https:\/\/127\.0\.0\.1:\d+$/.test(origin)&&new URL(origin).origin===origin)
  for(const v of [receipts,devices,history])assert(/^[0-9a-f]{64}$/.test(v))
  return {origin,receipts,devices,history}
}

async function cold(host){
  const state=await host.offline()
  assert(state.application===null&&state.databaseProcess===null&&/^[0-9a-f]{64}$/.test(state.seal),
    '未核实应用、数据库退出或保全摘要')
  return state.seal
}

export async function park(base,expectedPid,host){
  assert.notEqual(process.env.NODE_ENV,'production')
  checkLease(base)
  const facts=checked(await host.endOfRound())
  return exclusive(base,async(lease,hold)=>{
    const pointer=selected(base).pointer
    const guard=monitor(base,lease,host)
    hold()
    assert.equal(await host.freeze(lease),lease)
    const before=await guard.observe()
    requireEpoch(before.epoch)
    compatible(pointer,before)
    const owner=before.service
    assert(sameData(before,before)&&Number.isSafeInteger(expectedPid)&&expectedPid>0&&owner?.pid===expectedPid&&
      owner.label===pointer.label&&owner.digest===pointer.digest&&typeof owner.boot==='string'&&owner.boot)
    assert.equal(await host.verify(pointer,structuredClone(owner),lease),true)
    assert.deepEqual(checked(await host.endOfRound()),facts)
    assert.deepEqual(await guard.observe(),before)
    checkLease(base,lease)
    authorizeNow(base,pointer)
    await host.stop(owner,lease)
    const seal=await cold(host)
    const {database,schema,data,protection,epoch}=before
    const record={lease,target:digest(pointer),seal,facts,boot:owner.boot,database,schema,data,protection,epoch}
    const ledger=custody(base,true)
    checkLease(base,lease)
    writeEvidence(base,join(ledger,'parked-'+lease),record)
    return lease
  })
}

export function opening(base,lease,pointer){
  checkLease(base,lease)
  const ledger=ledgerOf(base)
  const record=json(plain(join(ledger,'parked-'+lease)))
  const start=json(plain(join(ledger,'opening-'+lease)))
  requireEpoch(record.epoch)
  assert(record.lease===lease&&record.target===digest(pointer)&&start.record===digest(record))
  return record
}

export async function reopen(base,lease,host){
  assert.notEqual(process.env.NODE_ENV,'production')
  assert.match(lease,/^[a-f0-9-]{36}$/)
  const ledger=custody(base,true)
  checkLease(base,lease)
  const pointer=selected(base).pointer
  const record=json(plain(join(ledger,'parked-'+lease)))
  requireEpoch(record.epoch)
  assert(record.lease===lease&&record.target===digest(pointer),'版本变化')
  writeEvidence(base,join(ledger,'opening-'+lease),{record:digest(record)})
  assert.equal(await cold(host),record.seal,'离线资料变化')
  const authorize=()=>{
    assert.deepEqual(selected(base).pointer,pointer)
    assert.deepEqual(opening(base,lease,pointer),record)
    return authorizeNow(base,pointer)
  }
  authorize()
  await host.start(pointer,lease)
  const guard=monitor(base,lease,host)
  const state=await guard.observe(),owner=state.service
  assert(owner?.lease===lease&&Number.isSafeInteger(owner.pid)&&owner.pid>0&&owner.boot&&owner.boot!==record.boot&&
    owner.digest===pointer.digest&&owner.label===pointer.label,'新进程归属不符')
  assert(sameData({...record,frozen:true,idle:true},state),'重开数据不符')
  assert.equal(await host.verify(pointer,structuredClone(owner),lease),true)
  assert.deepEqual(checked(await host.endOfRound()),record.facts)
  assert.deepEqual(await guard.observe(),state)
  await prepareRelease(base,lease,host,authorize,guard)
  finish(base,lease,authorize)
  return owner
}
