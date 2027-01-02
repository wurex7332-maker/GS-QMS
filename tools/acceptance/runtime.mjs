// Local supervisor library. Install beside environment.mjs. The Windows
// account store and the untracked account adapter never enter a candidate.
import {lstatSync} from 'node:fs'
import {opening} from './onDemand.mjs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {writable} from './fence.mjs'
import {windowsAuthority} from './custody.mjs'
import {frozenRecord} from './checkpoint.mjs'
import {ledgerOf,authorizeNow,bindAuthority,launchGrant} from './approval.mjs'
import {selected,compatible,checkLease} from './switch.mjs'
import {loadRuntime} from './loading.mjs'

// The same gate protects the running listener during handover, startup
// probes and recovery. Install on this server only, before yielding control.
function gateRequests(base,server){
  const emit=server.emit
  server.emit=function(event,...args){
    if(['request','checkContinue','checkExpectation'].includes(event)&&!writable(base)){
      const [request,response]=args
      if(request.method!=='GET'||!/^\/(?:api\/v1\/ready|assets\/[\w.-]+)?$/.test(request.url)){
        response.writeHead(503,{'Cache-Control':'no-store','Connection':'close'})
        response.end()
        return true
      }
    }
    return emit.call(this,event,...args)
  }
}

export const active=base=>selected(base).pkg

export async function modules(base,{control,lease}={}){
  assert.notEqual(process.env.NODE_ENV,'production')
  checkLease(base,lease)
  const checked=selected(base)
  const loaded=await loadRuntime(checked)
  const startBrowserAcceptance=async(env,options)=>{
    const adapter=control??(await import('./environment.mjs')).acceptanceControl
    assert(adapter?.identify,'缺少数据库兼容性核验')
    checkLease(base,lease)
    const config={...env}
    const identity=await adapter.identify({...config},lease)
    compatible(checked.pointer,identity)
    assert.deepEqual(selected(base).pointer,checked.pointer)
    checkLease(base,lease)
    let proof
    if(lease!==undefined){
      if(lstatSync(join(ledgerOf(base),'parked-'+lease),{throwIfNoEntry:false})){
        const prior=opening(base,lease,checked.pointer)
        assert.equal(prior.epoch,identity.epoch)
      }else proof=launchGrant(base,lease,checked.pointer,frozenRecord(base,lease,checked.pointer),identity.epoch)
    }
    authorizeNow(base,checked.pointer,proof)
    const app=await loaded.startBrowserAcceptance(config,options)
    try{
      gateRequests(base,app.server)
      checkLease(base,lease)
      authorizeNow(base,checked.pointer,proof)
      return app
    }catch(error){await app.close();throw error}
  }
  return {...loaded,startBrowserAcceptance}
}

if(import.meta.main){
  try{
    const base=import.meta.dirname
    const {runtime,acceptancePolicy}=await import('./environment.mjs')
    bindAuthority(base,windowsAuthority(base,{...acceptancePolicy,manage:false}))
    const {windowsDevices,confirmFromConsole}=await modules(base)
    const store=windowsDevices(runtime)
    const action=process.argv[2]
    if(action==='confirm')await confirmFromConsole(runtime)
    else if(action==='list'){
      for(const d of store.read())console.log(d.id.slice(0,8),new Date(d.used).toISOString())
    }else if(action==='revoke'){
      const who=process.argv[3]
      const rows=store.read().filter(d=>who==='all'||d.id.slice(0,8)===who)
      if(who!=='all'&&rows.length!==1)throw Error('设备不唯一')
      for(const d of rows)store.retire(d.id)
      console.log('已撤销验收设备',rows.length)
    }else throw Error('参数错误')
  }catch{console.error('本机授权操作失败，请核对当前用户、设备标识与验收目录');process.exitCode=1}
}
