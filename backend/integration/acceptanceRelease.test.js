import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {get,request} from 'node:https'
import {readFileSync,mkdirSync,copyFileSync,cpSync,readdirSync,renameSync,appendFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {reviewer} from '../tests/reviewAuthority.js'
import {fixture} from './authSession.js'
import {checkBundle,digestFiles} from '../../tools/acceptance/build.mjs'
import {digest,inspectRelease,packageRelease,stageRelease,writeNew} from '../../tools/acceptance/release.mjs'
import {writable} from '../../tools/acceptance/fence.mjs'
import {selected} from '../../tools/acceptance/switch.mjs'
import {active,modules} from '../../tools/acceptance/runtime.mjs'
import {activate} from '../../tools/acceptance/activate.mjs'

const backend=resolve(import.meta.dirname,'..')
const helpers=['browserAcceptance','browserApproval','browserPasses','browserUi','devices','loginPicker','windowsDevices']
const old='device-first',next='device-second',retryLabel='device-retry',third='device-third'

// Build two independently installed copies from the CI job's actual compiled
// service and lock. No repository installation or live runtime is a switch target.
function prepare(base,label){
  const root=join(base,'build-'+label),source=join(root,'backend'),dir=join(source,'tmp/acceptance')
  mkdirSync(join(dir,'backend/integration'),{recursive:true})
  for(const name of ['package.json','package-lock.json','migrations'])cpSync(join(backend,name),join(source,name),{recursive:true})
  cpSync(join(backend,'dist'),join(dir,'backend/dist'),{recursive:true})
  cpSync(join(backend,'../frontend/formal/dist'),join(dir,'frontend/formal/dist'),{recursive:true})
  copyFileSync(join(source,'package.json'),join(dir,'backend/package.json'))
  for(const f of helpers)copyFileSync(join(backend,'integration',f+'.js'),join(dir,'backend/integration',f+'.js'))
  const files=readdirSync(dir,{recursive:true,withFileTypes:true}).filter(d=>d.isFile())
    .map(d=>join(d.parentPath,d.name).slice(dir.length+1).replaceAll('\\','/')).sort()
  const commit=digest(label).slice(0,40)
  writeNew(join(dir,'release.json'),{business:commit,helper:commit,assets:digest('assets').slice(0,12),
    prototype:digest('common'),digest:digestFiles(dir,files)})
  checkBundle(dir)
  const record=packageRelease(root,label,{offline:true})
  return {source:join(root,'installation'),...record}
}

test('ENV-DEP-02 isolated install, TLS service, restart, verified fallback and risky writes',async t=>{
  const finish=[]
  let env,app
  t.after(async()=>{try{await app?.close()}finally{for(const f of finish)await f()}})
  const {db,query,primary,pw}=await fixture(finish,async config=>{
    env=config
    return {close:async()=>{}}
  })
  const base=join(db.root,'supervisor')
  for(const n of ['approvals','releases'])mkdirSync(join(base,n),{recursive:true})
  const a=prepare(base,old),b=prepare(base,next)
  const {trust,permit,bind}=reviewer(base,db.target.name,join(db.root,'authority'))
  assert.throws(()=>stageRelease(base,a.source,old))
  const first=trust(old,a),second=trust(next,b)
  // Give each attempt a distinct signed action, even for the same program.
  function copy(label){
    const source=join(base,'build-'+label)
    cpSync(b.source,source,{recursive:true,errorOnExist:true,force:false})
    renameSync(join(source,'backend',next),join(source,'backend',label))
    return {source,pointer:trust(label,inspectRelease(source,label))}
  }
  const retryBuild=copy(retryLabel),last=copy(third)
  const point=digest([db.target.name,first.schema,env.QMS_EPOCH])
  permit(first,second,point)
  permit(first,retryBuild.pointer,point)
  permit(retryBuild.pointer,last.pointer,point)
  bind(first)
  const previous=stageRelease(base,a.source,old)
  writeNew(join(base,'acceptance-active.json'),previous)
  let service=null,held=null,fault='',starts=0
  const lease=()=>writable(base)?null:held
  const identify=async config=>{
    assert.equal(config.QMS_DATABASE,env.QMS_DATABASE)
    const rows=(await query('select name,digest from migration_log order by name')).rows
    return {database:db.target.name,schema:digest(rows)}
  }
  const probe=()=>new Promise((ok,fail)=>{
    const r=get('https://127.0.0.1:'+env.QMS_PORT+'/api/v1/ready',{
      ca:readFileSync(env.QMS_CERT),servername:'localhost',agent:false,timeout:8000
    },res=>{res.on('error',fail);res.on('end',()=>ok(res.statusCode));res.resume()})
    r.on('timeout',()=>r.destroy(Error('timeout')))
    r.on('error',fail)
  })
  const writeProbe=()=>new Promise((ok,fail)=>{
    const r=request('https://127.0.0.1:'+env.QMS_PORT+'/__fence_probe__',{
      method:'POST',agent:false,servername:'localhost',ca:readFileSync(env.QMS_CERT)
    },res=>{res.resume();res.on('end',()=>ok(res.statusCode));res.on('error',fail)})
    r.on('error',fail);r.end()
  })
  const host={
    identify,
    async restorePoint(){return {verified:true,digest:point,state:{...await host.observe(),service:null}}},
    async freeze(key){
      if(held!==null){
        const name='acceptance-transition.json.closed-'+held
        assert.deepEqual(JSON.parse(readFileSync(join(base,name))),{lease:held})
        held=null
      }
      assert.equal(held,null)
      held=key
      return key
    },
    async prepareRelease(key){assert.equal(key,held);assert.equal(await writeProbe(),503);return held},
    async observe(){
      const data=digest((await query('select id,version from auth_account order by id')).rows)
      return {...await identify(env),protection:digest(env.QMS_EPOCH),idle:fault!=='busy',frozen:!!lease(),lease:lease(),service,data}
    },
    async start(pointer,key){
      assert.equal(app,undefined)
      const m=await modules(base,{control:host,lease:key})
      assert.equal(m.provenance.digest,pointer.digest)
      assert(m.provenance.loaded.some(f=>f.includes('node_modules')))
      app=await m.startBrowserAcceptance(env,{phones:{admin:primary},credential:()=>({phone:primary,pw})})
      service={lease:key,pid:process.pid,boot:randomUUID(),label:pointer.label,digest:m.provenance.digest}
      starts++
      if(pointer.label===third&&fault==='write')await query('update auth_account set version=version+1')
    },
    async verify(pointer,actual){
      assert.deepEqual(actual,service)
      assert.equal(app.server.address().port,Number(env.QMS_PORT))
      assert.equal(await probe(),200)
      return !(fault&&pointer.label!==old)
    },
    async stop(p){
      assert.deepEqual(p,service)
      await app.close()
      app=undefined;service=null
    },
    async allowRestore(){return true}
  }
  const git=op=>op==='rev-parse'?b.receipt.meta.helper:''
  const invoke=mode=>activate({mode,host,git,base,label:next,source:b.source,expected:String(process.pid)})
  const original=active(base)
  await host.start(previous)
  assert(await host.verify(previous,service))
  const pkg=join(b.source,'backend/node_modules/pg')
  const path=join(pkg,'package.json'),backup=path+'.old'
  renameSync(path,backup)
  await assert.rejects(invoke('--stage'))
  assert.equal(active(base),original)
  assert(await host.verify(previous,service))
  renameSync(backup,path)
  const target=await invoke('--stage')
  await assert.rejects(activate({base,mode:'--switch',label:next,expected:String(process.pid),git,
    host:{...host,start:undefined}}),/适配器/)
  assert.equal(service.label,old)
  assert.equal(lease(),null)
  const candidate=join(target.root,'backend/node_modules/pg')
  appendFileSync(join(candidate,'package.json'),'\n')
  await assert.rejects(invoke('--switch'))
  assert.equal(starts,1)
  copyFileSync(path,join(candidate,'package.json'))
  fault='busy'
  await assert.rejects(invoke('--switch'))
  assert.equal(starts,1)
  fault='unhealthy'
  await assert.rejects(invoke('--switch'),/原服务及数据已复核/)
  assert.equal(selected(base).pointer.label,old)
  assert.equal(service.label,old)
  assert.equal(starts,3)
  fault=''
  assert(await host.verify(previous,service))
  await host.stop(service)
  const pg=join(previous.root,'backend/node_modules/pg')
  cpSync(pg,join(base,'node_modules/pg'),{recursive:true})
  renameSync(pg,pg+'-missing')
  await assert.rejects(modules(base,{control:host}))
  renameSync(pg+'-missing',pg)
  await host.start(previous)
  assert(await host.verify(previous,service))
  await assert.rejects(invoke('--switch'),{code:'EEXIST'})
  assert.equal(service.label,old)
  const attempt=mode=>activate({mode,base,label:retryLabel,expected:String(process.pid),git,host,source:retryBuild.source})
  const staged=await attempt('--stage')
  const success=await attempt('--switch')
  assert.equal(success.label,retryLabel)
  assert.equal(await writeProbe(),404)
  assert.equal(lease(),null)
  await host.stop(success)
  await host.start(staged)
  assert(await host.verify(staged,service))

  // A separately reviewed deployment of the same build encounters an
  // unexpected committed write before the health check fails.
  const retry=mode=>activate({mode,base,label:third,expected:String(process.pid),git,host,source:last.source})
  await retry('--stage')
  fault='write'
  await assert.rejects(retry('--switch'),/数据风险/)
  assert.equal(service,null)
  assert.equal(selected(base).pointer.label,third)
  assert(lease())
  assert.equal((await query('select count(*)::int n from auth_account where version=2')).rows[0].n,2)
  await assert.rejects(modules(base,{control:host}),/切换或恢复未完成/)
  await assert.rejects(invoke('--switch'),{code:'EEXIST'})
})
