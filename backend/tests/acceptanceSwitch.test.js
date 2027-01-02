import test from 'node:test'
import assert from 'node:assert/strict'
import {validateTarget} from '../../tools/acceptance/activate.mjs'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {inspectRelease,writeNew,approved} from '../../tools/acceptance/release.mjs'
import {build,checkBundle,checksum,digestFiles} from '../../tools/acceptance/build.mjs'
import {sameData,selected,switchRelease} from '../../tools/acceptance/switch.mjs'

const prior={business:'a',helper:'x',prototype:'p'},candidate={business:'b',helper:'y',prototype:'p'}
test('ENV-DEP-02 普通换包拒绝迁移、生产声明或锁变动',()=>{
  for(const file of ['backend/migrations','backend/package-lock.json','backend/package.json']){
    const git=(command,...args)=>command==='rev-parse'?'y':command==='diff'&&args.includes(file)?file:''
    assert.throws(()=>validateTarget(prior,candidate,git),/数据库迁移或服务依赖/)
  }
})

test('ENV-DEP-02 状态不明、迁移或增量均不允许自动回退',()=>{
  const before={database:'test-1',schema:'a'.repeat(64),data:'b'.repeat(64),protection:'c'.repeat(64),idle:true,frozen:true}
  assert(sameData(before,{...before}))
  for(const patch of [{data:''},{protection:undefined},{data:'c'.repeat(64)},{database:'test-2'},{schema:'d'.repeat(64)},{idle:false},{frozen:undefined}]){
    assert(!sameData(before,{...before,...patch}))
  }
  assert(!sameData({},{}))
  assert(!sameData(before,null))
})

function scenario(t){
  const base=mkdtempSync(join(realpathSync(tmpdir()),'gs-qms-switch-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  mkdirSync(join(base,'approvals'))
  function install(label){
    const home=join(base,'releases',label),root=join(home,'backend'),pkg=join(root,label)
    const manifest={dependencies:{}}
    const put=(path,body)=>writeNew(join(root,path),body)
    for(const name of ['node_modules','migrations',label+'/backend/dist',label+'/backend/integration']){
      mkdirSync(join(root,name),{recursive:true})
    }
    put('package.json',manifest);put('package-lock.json',{packages:{'':manifest}})
    put('node_modules/.package-lock.json',{packages:{}})
    writeFileSync(join(root,'migrations/001_setup.sql'),'select 1;')
    const files=['backend/dist/main.js','backend/integration/browserAcceptance.js','backend/package.json']
    files.forEach(n=>writeNew(join(pkg,n),manifest))
    const id='a'.repeat(40)
    writeNew(join(pkg,'release.json'),{helper:id,business:id,assets:'0'.repeat(12),digest:digestFiles(pkg,files)})
    const {digest}=inspectRelease(home,label)
    writeNew(join(base,'approvals',label+'.json'),{label,root:home,database:'trial',digest})
    return approved(base,label).pointer
  }
  const old=install('device-a'),next=install('device-b')
  writeNew(join(base,'acceptance-active.json'),old)
  const service=({label,digest})=>({label,digest,pid:1,boot:randomUUID()})
  const state={database:'trial',schema:old.schema,data:'a'.repeat(64),protection:'c'.repeat(64),
    idle:true,frozen:true,service:service(old)}
  const events=[]
  const adapter={
    async identify(){return state},
    async freeze(lease){state.lease=lease;return lease},
    async observe(){return state},
    async stop(p){assert.deepEqual(p,state.service);events.push('stop '+p.label);state.service=null},
    async start(pointer){events.push('start '+pointer.label);state.service={...service(pointer),lease:state.lease}},
    async verify(){return true},
    async release(){events.push('release')},
    async allowRestore(){events.push('allow');return true}
  }
  const run=()=>switchRelease(base,next.label,1,adapter,()=>{})
  return {base,run,adapter,state,events,locked:()=>existsSync(join(base,'acceptance-transition.json')),
    label:()=>selected(base).pointer.label}
}

test('ENV-DEP-02 切换成功，启动后复核新进程再解冻',async t=>{
  const x=scenario(t)
  assert.equal((await x.run()).label,'device-b')
  assert.equal(x.label(),'device-b')
  assert.deepEqual(x.events,['stop device-a','start device-b','release'])
  assert(!x.locked())
})

for(const fault of ['migration','unobserved','write','during-stop','foreign','lease-lost']){
  test('ENV-DEP-02 单次不确定性禁止降级 '+fault,async t=>{
    const x=scenario(t)
    let n=0
    x.adapter.verify=async()=>fault==='lease-lost'
    x.adapter.observe=async()=>{
      const state=x.state
      if(state.service?.label==='device-b'&&++n===(['during-stop','lease-lost'].includes(fault)?2:1)){
        if(fault==='lease-lost')return {...state,service:{...state.service,lease:null}}
        if(fault==='unobserved')throw Error('unknown')
        if(fault==='migration')return {...state,schema:'d'.repeat(64)}
        if(fault==='foreign')return {...state,service:{...state.service,label:'unrelated'}}
        return {...state,data:fault==='write'?'d'.repeat(64):null}
      }
      return state
    }
    await assert.rejects(x.run())
    assert(x.locked())
    assert(!x.events.includes('allow')&&!x.events.includes('release'))
    assert.equal(x.label(),'device-b')
    assert(!x.events.includes('start device-a'))
  })
}

test('ENV-DEP-02 未授权回退时保全候选，拒绝第二个切换者',async t=>{
  const x=scenario(t)
  x.adapter.verify=async()=>false
  x.adapter.allowRestore=async()=>false
  await assert.rejects(x.run(),/未授权/)
  assert.equal(x.label(),'device-b')
  assert.deepEqual(x.events,['stop device-a','start device-b','stop device-b'])
  assert(x.locked())
  await assert.rejects(x.run(),{code:'EEXIST'})
})

test('ENV-DEP-02 不停其他进程或错库，拒绝伪造生效路径',async t=>{
  const x=scenario(t)
  x.state.service.pid=2
  await assert.rejects(x.run(),/原进程/)
  x.state.service.pid=1
  x.state.database='different'
  await assert.rejects(x.run(),/数据库/)
  assert(!x.locked())
  assert(!x.events.some(e=>e.startsWith('stop')))
  const file=join(x.base,'acceptance-active.json')
  writeFileSync(file,JSON.stringify({...selected(x.base).pointer,root:x.base}))
  assert.throws(x.label,/生效版本/)
})

test('ENV-DEP-02 候选未监听，明确启动失败且数据一致时恢复旧安装',async t=>{
  const x=scenario(t)
  const start=x.adapter.start
  x.adapter.start=(pointer,lease)=>pointer.label==='device-b'?false:start(pointer,lease)
  await assert.rejects(x.run(),/原服务及数据已复核/)
  assert.equal(x.label(),'device-a')
  assert.equal(x.state.service.label,'device-a')
  assert.deepEqual(x.events,['stop device-a','allow','start device-a','release'])
  assert(!x.locked())
})

test('ENV-DEP-02 启动时数据库标识核验异常不等同于普通启动失败',async t=>{
  const x=scenario(t)
  x.adapter.start=async()=>{throw Error('数据库身份未知')}
  await assert.rejects(x.run(),/数据库身份未知/)
  assert.deepEqual(x.events,['stop device-a'])
  assert(x.locked())
  assert.equal(x.label(),'device-b')
})

test('ENV-DEP-02 原制包入口和校验接口仍可导入',()=>{
  for(const method of [build,checkBundle,checksum,digestFiles])assert.equal(typeof method,'function')
  assert.throws(()=>build({tag:'../outside'}),{name:'AssertionError'})
})
