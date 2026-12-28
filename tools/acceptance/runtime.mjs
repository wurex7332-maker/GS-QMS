// Local supervisor library. Install beside environment.mjs. The Windows
// account store and the untracked account adapter never enter a candidate.
import {join} from 'node:path'
import {readFileSync as read} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {checkBundle} from './build.mjs'

export function active(base){
  const {label,meta}=JSON.parse(read(join(base,'acceptance-active.json')))
  assert.match(label,/^device-[a-z0-9-]+$/)
  const root=join(base,'backend',label)
  assert.deepEqual(checkBundle(root),meta)
  return root
}
export async function modules(base){
  const root=active(base)
  const get=name=>import(pathToFileURL(join(root,'backend/integration',name+'.js')).href)
  const {windowsDevices}=await get('windowsDevices')
  const {startBrowserAcceptance}=await get('browserAcceptance')
  const {localApproval,confirmFromConsole}=await get('browserApproval')
  return {windowsDevices,startBrowserAcceptance,localApproval,confirmFromConsole}
}
if(import.meta.main){
  try{
    const base=import.meta.dirname
    const {runtime}=await import('./environment.mjs')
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
