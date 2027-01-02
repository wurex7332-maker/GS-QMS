// Local supervisor library. Install beside environment.mjs. The Windows
// account store and the untracked account adapter never enter a candidate.
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {bindAuthority} from './approval.mjs'
import {selected,compatible,checkLease} from './switch.mjs'
import {loadRuntime} from './loading.mjs'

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
    compatible(checked.pointer,await adapter.identify({...config},lease))
    assert.deepEqual(selected(base).pointer,checked.pointer)
    checkLease(base,lease)
    return loaded.startBrowserAcceptance(config,options)
  }
  return {...loaded,startBrowserAcceptance}
}

if(import.meta.main){
  try{
    const base=import.meta.dirname
    const {runtime,acceptanceAuthority}=await import('./environment.mjs')
    bindAuthority(base,acceptanceAuthority)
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
