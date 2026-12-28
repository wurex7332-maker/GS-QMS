// Run only in an agreed maintenance window. Neither mode provisions a DB,
// changes a schema or creates accounts. The local supervisor owns the workspace.
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync as read,writeFileSync as write,renameSync,realpathSync,cpSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {checkBundle,checksum} from './build.mjs'

export function validateTarget(previous,next,git){
  assert.equal(next.helper,git('rev-parse','HEAD'),'辅助版本不符')
  assert.equal(next.prototype,previous.prototype,'注册原型已变化，须另行核对')
  git('merge-base','--is-ancestor',previous.business,next.business)
  git('merge-base','--is-ancestor',previous.helper,next.helper)
  assert.equal(git('diff','--name-only',previous.business,next.business,'--','backend/migrations','backend/package-lock.json'),
    '','涉及数据库迁移或服务依赖，请单独核对')
}
function writePointer(path,value){
  const tmp=path+'.'+randomUUID()
  write(tmp,JSON.stringify(value),{flag:'wx',flush:true})
  renameSync(tmp,path)
}
function windows(expression){
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';"+expression],
    {encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim()
}
async function deploy(){
  const [directory,tag,mode,expected]=process.argv.slice(2)
  assert.equal(process.platform,'win32')
  assert.notEqual(process.env.NODE_ENV,'production')
  assert.ok(['--stage','--switch'].includes(mode))
  assert.match(tag,/^[a-z0-9][a-z0-9-]{0,35}$/)
  const repo=resolve(import.meta.dirname,'../..')
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',windowsHide:true}).trim()
  const base=realpathSync(directory)
  assert.equal(base,realpathSync(join(git('rev-parse','--path-format=absolute','--git-common-dir'),'../tmp/phase2-acceptance')))
  const state=join(base,'runtime-local/state.dpapi')
  const sealed=checksum(state)
  const pointer=join(base,'acceptance-active.json')
  const old=JSON.parse(read(pointer))
  assert.match(old.label,/^device-[a-z0-9-]+$/)
  const prior=checkBundle(join(base,'backend',old.label))
  assert.deepEqual(prior,old.meta)
  const source=join(repo,'tmp','accept-'+tag,'backend/tmp/acceptance')
  assert.equal(git('status','--porcelain','--','backend','frontend','tools/acceptance'),'')
  const meta=checkBundle(source)
  validateTarget(prior,meta,git)
  const label='device-'+tag
  const target=join(base,'backend',label)
  if(mode==='--stage'){
    assert.ok(!existsSync(target),'请勿覆盖已有验收包')
    cpSync(source,target,{recursive:true,force:false,errorOnExist:true})
    assert.deepEqual(checkBundle(target),meta)
    console.log('候选包已校验，服务未切换',label)
    return
  }
  assert.deepEqual(checkBundle(target),meta)
  assert.match(expected,/^[1-9][0-9]{0,8}$/)
  const load=file=>import(pathToFileURL(join(base,'environment.mjs')).href+'?'+file)
  const env=await load('before')
  assert.equal(env.origin,'https://127.0.0.1:49270')
  const previous=env.readState()
  await env.verify(previous)
  const pid=windows(`
    $c=Get-NetTCPConnection -State Listen -LocalPort 49270 -LocalAddress 127.0.0.1
    $p=Get-CimInstance Win32_Process -Filter ("ProcessId="+$c.OwningProcess)
    if($p.Name -ne 'node.exe' -or $p.CommandLine -notmatch 'serve\\.mjs'){throw 'owner'}
    $p.ProcessId`)
  assert.equal(pid,expected,'运行进程变化')
  assert.deepEqual(JSON.parse(read(pointer)),old)
  const launch=async key=>{
    assert.equal(checksum(state),sealed)
    const next=await load(key)
    assert.equal(next.readState().run,previous.run)
    await next.ensure()
    await next.verify(previous)
  }
  write(join(base,'runtime-local','stop-'+pid),'',{flag:'wx'})
  windows('if(Get-Process -Id '+pid+' -ErrorAction SilentlyContinue){Wait-Process -Id '+pid+' -Timeout 65}')
  try{
    writePointer(pointer,{label,meta})
    await launch('after')
  }catch{
    writePointer(pointer,old)
    if(!windows('Get-NetTCPConnection -LocalPort 49270 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess;exit 0')){
      await launch('restore')
      throw Error('新版本启动失败，原版本已恢复')
    }
    throw Error('端口被占用，已还原指针，请核对实际进程')
  }
  console.log('验收版本已更新，请核对登录和业务摘要',label)
}
if(import.meta.main)deploy().catch(e=>{
  console.error('未完成验收切换',e.name,e.code||'',e.stack?.split('\n').find(l=>l.includes('activate.mjs:'))?.trim())
  process.exitCode=1
})
