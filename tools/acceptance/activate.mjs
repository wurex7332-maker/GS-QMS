// Run only in an agreed maintenance window. Neither mode provisions a DB,
// changes a schema or creates accounts. The local supervisor owns the workspace.
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {realpathSync} from 'node:fs'
import assert from 'node:assert/strict'
import {windowsAuthority} from './custody.mjs'
import {bindAuthority} from './approval.mjs'
import {checksum} from './bundle.mjs'
import {approved,plain,stageRelease} from './release.mjs'
import {selected,exclusive,switchRelease} from './switch.mjs'

export function validateTarget(previous,next,git){
  assert.equal(next.helper,git('rev-parse','HEAD'),'辅助版本不符')
  assert.equal(next.prototype,previous.prototype,'注册原型已变化，须另行核对')
  git('merge-base','--is-ancestor',previous.business,next.business)
  git('merge-base','--is-ancestor',previous.helper,next.helper)
  assert.equal(git('diff','--name-only',previous.business,next.business,'--','backend/migrations','backend/package-lock.json','backend/package.json'),
    '','涉及数据库迁移或服务依赖，请单独核对')
}

export async function activate({base,source,label,mode,expected,git,host}){
  assert.notEqual(process.env.NODE_ENV,'production')
  const validate=(previous,next)=>validateTarget(previous,next,git)
  if(mode==='--stage')return exclusive(base,()=>{
    const old=selected(base).pointer
    const candidate=approved(base,label,source).pointer
    validate(old.meta,candidate.meta)
    assert.equal(candidate.database,old.database)
    assert.equal(candidate.schema,old.schema)
    const result=stageRelease(base,source,label)
    assert.deepEqual(result,candidate)
    assert.deepEqual(selected(base).pointer,old)
    return result
  })
  assert.equal(mode,'--switch')
  assert.match(expected,/^[1-9][0-9]{0,8}$/)
  assert(host,'缺少可验证的值守适配器')
  return switchRelease(base,label,Number(expected),host,validate)
}

async function deploy(){
  const [directory,tag,mode,expected]=process.argv.slice(2)
  assert.equal(process.platform,'win32')
  assert.notEqual(process.env.NODE_ENV,'production')
  assert.ok(['--stage','--switch'].includes(mode))
  assert.match(tag,/^[a-z0-9][a-z0-9-]{0,35}$/)
  const repo=resolve(import.meta.dirname,'../..')
  const git=(...args)=>execFileSync('git',args,{cwd:repo,windowsHide:true,encoding:'utf8'}).trim()
  const base=realpathSync(directory)
  assert.equal(base,realpathSync(join(git('rev-parse','--path-format=absolute','--git-common-dir'),'../tmp/phase2-acceptance')))
  assert.equal(git('status','--porcelain','--','backend','frontend','tools/acceptance'),'')
  const source=join(repo,'tmp','accept-'+tag,'installation')
  const label='device-'+tag
  const env=await import(pathToFileURL(plain(join(base,'environment.mjs'))).href)
  assert.equal(env.origin,'https://127.0.0.1:49270')
  bindAuthority(base,windowsAuthority(base,env.acceptancePolicy))
  let host
  if(mode==='--switch'){
    const state=plain(join(base,'runtime-local/state.dpapi'))
    const pin=checksum(state)
    const current=env.readState()
    assert(typeof current.run==='string'&&current.run&&typeof current.epoch==='string'&&current.epoch,'运行配置不完整')
    host=env.acceptanceControl
    assert(host&&typeof host.observe==='function','缺少现场保护证据')
    const control=host
    host=Object.fromEntries(['freeze','prepareRelease','stop','start','verify','allowRestore','restorePoint','identify']
      .map(k=>[k,control[k]?.bind(control)]))
    host.observe=async lease=>{
      const value=await control.observe(lease)
      assert.equal(checksum(plain(state)),pin,'运行配置发生变化')
      const check=env.readState()
      assert(check.run===current.run&&check.epoch===current.epoch,'数据库或恢复代次已变化')
      return value
    }
  }
  await activate({base,source,label,mode,expected,git,host})
  console.log(mode==='--stage'?'候选包及依赖已暂存':'版本及数据核验完成',label)
}
if(import.meta.main)deploy().catch(e=>{
  console.error('未完成验收切换',e.name,e.code||'',e.stack?.split('\n').find(l=>l.includes('activate.mjs:'))?.trim())
  process.exitCode=1
})
