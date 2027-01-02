import assert from 'node:assert/strict'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {renameSync} from 'node:fs'
import {claim,requireCurrent,authorizeNow} from './approval.mjs'
import {approved,directory,json,plain,writeNew} from './release.mjs'

import {checkpoint,noteRisk} from './checkpoint.mjs'
import {checkLease,exclusive,prepareRelease} from './fence.mjs'
export {checkLease,exclusive}

const path=base=>join(directory(base),'acceptance-active.json')
const sha=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)

export function selected(base){
  const current=json(plain(path(base)))
  requireCurrent(base,current)
  const checked=approved(base,current.label)
  assert.deepEqual(current,checked.pointer,'生效版本与独立记录不一致')
  return checked
}

export function compatible(pointer,state){
  assert(state&&state.database===pointer.database&&state.schema===pointer.schema,'数据库身份或迁移不匹配')
}

function stable(state){
  return state?.idle===true&&state.frozen===true&&typeof state.database==='string'&&
    !!state.database.trim()&&sha(state.schema)&&sha(state.data)&&sha(state.protection)
}
export function sameData(previous,current){
  return stable(previous)&&stable(current)&&['database','schema','data','protection','epoch'].every(k=>previous[k]===current[k])
}

function instance(pointer,processInfo){
  assert(processInfo&&Number.isSafeInteger(processInfo.pid)&&processInfo.pid>0&&
    typeof processInfo.boot==='string'&&processInfo.boot.length>0&&
    processInfo.digest===pointer.digest&&processInfo.label===pointer.label,'服务归属不明')
  return processInfo
}

function replace(base,lease,from,to,advance){
  checkLease(base,lease)
  assert.deepEqual(selected(base).pointer,from)
  assert.deepEqual(approved(base,to.label).pointer,to)
  const tmp=path(base)+'.'+lease
  writeNew(tmp,to)
  advance.commit(from,to,()=>renameSync(tmp,path(base)))
  assert.deepEqual(selected(base).pointer,to)
}

// Only a conclusive negative health result permits a recovery attempt.
// The host may explicitly return false for a known pre-listen startup failure.
// Exceptions (including database identification failure) are never treated as proof.
class Unhealthy extends Error{}

// The host holds a write fence across service restarts. It must independently
// attest the listener's owner, including the lease that launched it. A null
// service means verified absence, not an inconclusive health check.
export function monitor(base,lease,host){
  let baseline,uncertain=false,stopping=false,verifiedService
  function taint(){
    uncertain=true
    noteRisk(base,lease)
  }
  async function observe(){
    try{
      checkLease(base,lease)
      const state=structuredClone(await host.observe(lease))
      assert(state?.lease===lease&&state.frozen===true,'未确认独占停写')
      if(baseline&&(stopping?!sameData(baseline,state):!isDeepStrictEqual(baseline,state)))taint()
      baseline??=state
      return state
    }catch(error){
      // A later apparently clean observation cannot erase an earlier gap.
      taint()
      throw error
    }
  }
  async function stopped(){
    const now=await observe()
    assert.equal(now.service,null,'无法确认实际停机')
    assert(!uncertain,'存在数据风险，保持停写')
  }
  function owned(pointer,state){
    const current=instance(pointer,state.service)
    assert(current.lease===lease&&current.boot!==baseline.service?.boot,'不是本轮启动的服务')
    return current
  }
  async function launch(pointer,authorize){
    stopping=true
    await stopped()
    assert.deepEqual(selected(base).pointer,pointer)
    checkLease(base,lease)
    authorize()
    const started=await host.start(pointer,lease)
    if(started===false)throw new Unhealthy('候选启动失败')
    const state=await observe()
    try{
      owned(pointer,state)
      assert(!uncertain,'重启状态不符')
    }catch(error){
      taint()
      throw error
    }
    const healthy=await host.verify(pointer,state.service,lease)
    if(healthy===false)throw new Unhealthy('服务健康检查失败')
    assert.equal(healthy,true,'服务状态未知')
    const verified=await observe()
    if(!isDeepStrictEqual(verified,state))taint()
    assert(!uncertain,'验证期间状态变化')
    assert.deepEqual(selected(base).pointer,pointer)
    verifiedService=structuredClone(state.service)
    return state.service
  }
  async function quiesce(pointer){
    const now=await observe()
    if(now.service!==null)await host.stop(owned(pointer,now),lease)
    await stopped()
  }
  return {observe,stopped,launch,quiesce,uncertain:()=>uncertain,
    stopping:()=>{stopping=true},
    confirmOwner(service){
      if(!isDeepStrictEqual(verifiedService??baseline?.service,service))taint()
      assert(!uncertain,'解除停写前进程或数据变化')
    }
  }
}

async function preflight(base,old,next,expectedPid,guard){
  const initial=await guard.observe()
  assert.equal(instance(old,initial.service).pid,expectedPid,'原进程已变化')
  assert(stable(initial),'不满足停录条件')
  compatible(old,initial)
  compatible(next,initial)
  assert.deepEqual(selected(base).pointer,old)
  assert.deepEqual(approved(base,next.label).pointer,next)
  assert.deepEqual(await guard.observe(),initial,'切换前状态变化')
  return initial
}

export async function switchRelease(base,nextLabel,expectedPid,host,validate){
  for(const name of ['freeze','observe','stop','start','verify','allowRestore','restorePoint','prepareRelease','identify']){
    assert.equal(typeof host?.[name],'function','缺少值守适配器方法 '+name)
  }
  return exclusive(base,async(lease,hold,clear)=>{
    const old=selected(base).pointer
    const next=approved(base,nextLabel).pointer
    assert.notEqual(next.label,old.label)
    validate(old.meta,next.meta)
    assert.equal(old.schema,next.schema,'迁移变化须专项升级')
    const guard=monitor(base,lease,host)
    hold()
    assert.equal(await host.freeze(lease),lease,'未取得本次维护锁')
    const release=async(authorize=()=>()=>checkOld())=>{
      await prepareRelease(base,lease,host,authorize,guard)
      clear(authorize)
    }
    const checkOld=()=>authorizeNow(base,old)
    let initial,advance,point
    try{
      initial=await preflight(base,old,next,expectedPid,guard)
      point=structuredClone(await host.restorePoint(lease))
      assert(point?.verified===true&&sha(point.digest)&&sameData(initial,point.state),'恢复点与冻结基线不符')
      assert.deepEqual(await guard.observe(),initial,'核验恢复点时状态变化')
      advance=claim(base,'switch',old,next,lease,point.digest)
    }catch(error){
      if(!guard.uncertain())await release()
      throw error
    }

    // No unconditional unlock: after requesting a stop, retain the durable
    // fence until one of the two complete installations is proven healthy.
    guard.stopping()
    await host.stop(initial.service,lease)
    await guard.stopped()
    replace(base,lease,old,next,advance)
    const authorize=pointer=>()=>authorizeNow(base,pointer,advance)
    async function launchAuthorized(pointer){
      advance.check(pointer)
      assert.deepEqual(await host.restorePoint(lease),point)
      checkpoint(base,lease,pointer,initial,advance,point.digest)
      const service=await guard.launch(pointer,authorize(pointer))
      checkLease(base,lease)
      advance.check(pointer)
      return service
    }
    let actual
    try{
      actual=await launchAuthorized(next)
    }catch(error){
      await guard.quiesce(next)
      if(!(error instanceof Unhealthy))throw error
      assert.equal(await host.allowRestore(old,initial,lease),true,'未授权恢复旧程序')
      await guard.stopped()
      replace(base,lease,next,old,advance)
      try{
        await launchAuthorized(old)
      }catch(recovery){
        await guard.quiesce(old)
        throw new AggregateError([error,recovery],'旧服务未通过复核，保持停写')
      }
      await release(authorize(old))
      throw new Error('候选启动失败，原服务及数据已复核',{cause:error})
    }
    await release(authorize(next))
    return actual
  })
}
