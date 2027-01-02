import test from 'node:test'
import assert from 'node:assert/strict'
import {validateTarget} from '../../tools/acceptance/activate.mjs'
import {generateKeyPairSync,randomUUID} from 'node:crypto'
import {cpSync,readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {park,reopen} from '../../tools/acceptance/onDemand.mjs'
import {writable} from '../../tools/acceptance/fence.mjs'
import {digest,json} from '../../tools/acceptance/release.mjs'
import {convertLegacy} from '../../tools/acceptance/convert.mjs'
import {bindAuthority} from '../../tools/acceptance/approval.mjs'
import {reviewer} from './reviewAuthority.js'
import {inspectRelease,writeNew} from '../../tools/acceptance/release.mjs'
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

function scenario(t,options={}){
  const base=mkdtempSync(join(realpathSync(tmpdir()),'gs-qms-switch-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  const approval=reviewer(base,'trial',base+'-authority')
  t.after(()=>rmSync(approval.vault,{recursive:true,force:true}))
  t.after(()=>rmSync(base+'-authority',{recursive:true,force:true}))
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
    const review=inspectRelease(home,label)
    return options.convert&&label==='device-a'
      ?approval.trust(label,review,options.fields,options.mutate)
      :approval.trust(label,review)
  }
  const old=install('device-a'),next=install('device-b')
  const point='e'.repeat(64)
  const flat={label:old.label,meta:old.meta}
  if(options.convert){
    cpSync(join(old.root,'backend',old.label),join(base,'backend',old.label),{recursive:true})
    approval.permit(flat,old,point,options.operation)
  }else approval.permit(old,next,point,options.operation)
  const start=options.convert?flat:old
  approval.bind(start,options.anchor)
  writeNew(join(base,'acceptance-active.json'),start)
  const service=({label,digest})=>({label,digest,pid:1,boot:randomUUID()})
  const state={epoch:randomUUID(),database:'trial',schema:old.schema,data:'a'.repeat(64),protection:'c'.repeat(64),
    idle:true,frozen:true,service:service(old)}
  if(options.convert)state.service.digest=old.meta.digest
  const events=[]
  const adapter={
    async identify(){return state},
    async restorePoint(){return {state:{...state,service:null},verified:true,digest:point}},
    async freeze(lease){state.lease=lease;return lease},
    async observe(){return state},
    async stop(p){assert.deepEqual(p,state.service);events.push('stop '+p.label);state.service=null},
    async start(pointer){events.push('start '+pointer.label);state.service={...service(pointer),lease:state.lease}},
    async verify(){return true},
    async prepareRelease(lease){events.push('release');return lease},
    async allowRestore(){events.push('allow');return true}
  }
  const run=options.convert?()=>convertLegacy(base,1,adapter):()=>switchRelease(base,next.label,1,adapter,()=>{})
  return {base,approval,run,adapter,state,events,flat,old,locked:()=>existsSync(join(base,'acceptance-transition.json')),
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
  assert.throws(x.label,/指针与独立记录/)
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

test('ENV-DEP-03 同版首次转换保留原指针，重放及旧指针替换均被拒绝',async t=>{
  const x=scenario(t,{convert:true})
  const p=join(x.base,'acceptance-active.json'),raw=readFileSync(p)
  const service=await x.run()
  assert.equal(service.digest,x.old.digest)
  assert.deepEqual(selected(x.base).pointer,x.old)
  assert(readFileSync(join(x.base,'conversion-'+service.lease)).equals(raw))
  await assert.rejects(x.run(),/非原始/)
  writeFileSync(p,raw)
  assert.throws(x.label,/独立记录/)
  await assert.rejects(x.run())
  assert.deepEqual(x.events,['stop device-a','start device-a','release'])
})

for(const [name,patch] of [
  ['过期',{fields:{until:1}}],
  ['尚未生效',{fields:{from:Date.now()+86400000}}],
  ['目标错误',{fields:{root:'wrong'}}],
  ['签发来源错误',{anchor:{publicKey:generateKeyPairSync('ed25519').publicKey}}],
  ['代次替换',{fields:{generation:randomUUID()}}],
  ['数据库不符',{fields:{database:'other'}}],
  ['签名不匹配',{mutate:proof=>{proof.record.digest='b'.repeat(64)}}],
  ['没有转换资格',{anchor:{manage:false}}],
  ['恢复点不符',{operation:{restorePoint:'0'.repeat(64)}}],
  ['转换授权过期',{operation:{until:1}}]
]){
  test('ENV-DEP-03 拒绝不可信核准 '+name,async t=>{
    const x=scenario(t,{convert:true,...patch})
    await assert.rejects(x.run())
    assert(!x.events.includes('stop device-a'))
    assert.deepEqual(JSON.parse(readFileSync(join(x.base,'acceptance-active.json'))),x.flat)
    assert.throws(()=>bindAuthority(x.base,{}),/禁止替换/)
  })
}

for(const fault of ['occupied','missing','replace','generation','old-package','conflict','during-stop','after-start']){
  test('ENV-DEP-03 保护原件与中断证据 '+fault,async t=>{
    const x=scenario(t,{convert:true})
    const grant=join(x.approval.vault,'device-a.json')
    const pointer=join(x.base,'acceptance-active.json')
    if(fault==='occupied')x.state.idle=false
    if(fault==='missing')rmSync(grant)
    if(fault==='replace')writeFileSync(grant,JSON.stringify({record:{},signature:'bad'}))
    if(fault==='generation')writeFileSync(join(x.base+'-authority','current.json'),'{}')
    if(fault==='old-package')writeFileSync(join(x.base,'backend','device-a','backend','dist','main.js'),'edited')
    if(fault==='conflict')x.adapter.stop=async()=>{x.state.service=null;writeFileSync(pointer,'{}')}
    if(fault==='during-stop')x.adapter.stop=async()=>{x.state.service=null;throw Error('interrupted')}
    if(fault==='after-start')x.adapter.verify=async()=>{x.state.data='d'.repeat(64);return false}
    await assert.rejects(x.run())
    if(['during-stop','after-start','conflict'].includes(fault)){
      assert(x.locked())
      assert.equal(x.state.service,null)
      assert(!x.events.includes('release'))
      await assert.rejects(x.run(),{code:'EEXIST'})
    }else assert(!x.events.includes('stop device-a'))
    const current=JSON.parse(readFileSync(pointer))
    assert.deepEqual(current,fault==='conflict'?{}:fault==='after-start'?x.old:x.flat)
  })
}

test('ENV-DEP-03 签发方禁止回退优先于宿主允许',async t=>{
  const x=scenario(t,{operation:{restore:false}})
  x.adapter.verify=async()=>false
  await assert.rejects(x.run(),/未授权回退/)
  assert.equal(x.label(),'device-b')
  assert(x.locked()&&!x.events.includes('release'))
  assert.equal(x.state.service,null)
})

for(const fault of ['convert','switch','record','healthy','verify']){
  test('ENV-DEP-03 中途撤换必须保留指针与独占 '+fault,async t=>{
    const convert=['convert','record','healthy'].includes(fault)
    const x=scenario(t,{convert})
    const tamper=()=>{
      const file=convert?'device-a.convert.json':'device-b.switch.json'
      writeFileSync(['record','healthy'].includes(fault)
        ?join(x.base,'conversion-'+x.state.lease):join(x.approval.vault,file),'{}')
    }
    const late=['healthy','verify'].includes(fault)
    if(late)x.adapter.verify=async()=>{tamper();return true}
    else x.adapter.stop=async()=>{x.state.service=null;tamper()}
    await assert.rejects(x.run(),/留存原件|核准记录/)
    assert(x.locked()&&!x.events.includes('release'))
    assert.equal(x.state.service,null)
    if(convert&&!late)assert.deepEqual(JSON.parse(readFileSync(join(x.base,'acceptance-active.json'))),x.flat)
    else assert.equal(x.label(),fault==='verify'?'device-b':'device-a')
  })
}

for(const phase of ['convert','switch','restore','thaw']){
  test('ENV-DEP-04 异步观察期间授权到期 '+phase,async t=>{
    const now=Date.now()
    t.mock.timers.enable({apis:['Date'],now})
    const x=scenario(t,{convert:phase==='convert',operation:{until:now+1000}})
    const initial=x.adapter.observe
    const launch=phase==='switch'?'device-b':'device-a'
    let expired=false
    x.adapter.observe=async()=>{
      const state=await initial()
      const current=JSON.parse(readFileSync(join(x.base,'acceptance-active.json')))
      if(phase!=='thaw'&&(phase!=='restore'||x.events.includes('allow'))&&
        !expired&&current.root&&current.label===launch&&!state.service){
        expired=true
        t.mock.timers.tick(1000)
      }
      return state
    }
    x.adapter.verify=async()=>{
      if(phase==='thaw'){expired=true;t.mock.timers.tick(1000)}
      return phase!=='restore'
    }
    await assert.rejects(x.run(),error=>{
      if(phase==='restore')assert(error instanceof AggregateError)
      assert.match((phase==='restore'?error.errors[1]:error).message,/过期/)
      return true
    })
    assert(expired&&x.locked()&&!x.events.includes('release'))
    assert.equal(x.state.service,null)
    assert.deepEqual(x.events.filter(e=>e.startsWith('start')),
      ['restore','thaw'].includes(phase)?['start device-b']:[])
  })
}

for(const phase of ['unknown','increment','release','generation','delete-lock','retire']){
  test('ENV-DEP-04 首次不确定或退役失败持续封闭 '+phase,async t=>{
    const x=scenario(t)
    const original=x.adapter.observe
    let n=0
    x.adapter.observe=async()=>{
      if(++n===2){
        if(phase==='unknown')throw Error('unobserved')
        if(phase==='increment')x.state.data='f'.repeat(64)
      }
      return original()
    }
    x.adapter.prepareRelease=async lease=>{
      assert(!writable(x.base))
      if(phase==='release')throw Error('release failed')
      if(phase==='generation')x.state.epoch=randomUUID()
      if(phase==='delete-lock')rmSync(join(x.base,'acceptance-transition.json'))
      if(phase==='retire')writeNew(join(x.base+'-authority','pause.json.closed-'+lease),{})
      return lease
    }
    await assert.rejects(x.run())
    assert(!writable(x.base))
    assert(!x.events.includes('release'))
    assert.equal(x.events.includes('stop device-a'),!['unknown','increment'].includes(phase))
  })
}

function recover(x,fault){
  const {state,approval,base}=x
  const ledger=base+'-authority',lease=state.lease,epoch=randomUUID()
  const record=json(join(ledger,'target-'+lease+'-'+digest(selected(base).pointer)))
  const {vault,generation,records,publicKey}=approval
  const policy={ledger,vault,generation,records,database:'trial',manage:true,
    publicKey:publicKey.export({format:'pem',type:'spki'})}
  const readyFile=join(ledger,'frozen-service-'+lease)
  function invoke(action,state){
    const operation={lease,epoch,action}
    const args={policy,base,state,operation,priorEpoch:record.priorEpoch,point:record.point,fault}
    return JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,'recoveryProbe.js')],
      {windowsHide:true,input:JSON.stringify(args),stdio:'pipe'}))
  }
  function issue(action,ready=null){
    approval.issue(action+'-'+lease,action,{lease,evidence:digest({record,epoch,ready})})
  }
  const initial={...state,epoch}
  if(fault==='changed')initial.data='a'.repeat(63)+'b'
  if(fault==='unknown')delete initial.service
  if(fault==='unapproved')return invoke('resume',initial)
  issue('resume')
  const resumed=invoke('resume',initial)
  if(!resumed.ok)return resumed
  assert.equal(resumed.calls,1)
  assert(!resumed.open&&!resumed.prepared)
  const repeat=invoke('resume',initial)
  assert(!repeat.ok&&!repeat.open&&!repeat.calls)
  const ready=json(readyFile)
  if(fault==='pid')resumed.state.service.pid++
  if(fault==='receipt')rmSync(join(ledger,'used-'+ready.approval))
  if(fault!=='missing')issue('unfreeze',ready)
  const decision=invoke('unfreeze',resumed.state)
  if(decision.ok)assert(!invoke('unfreeze',resumed.state).ok)
  return decision
}

for(const fault of ['none','unapproved','unknown','changed','point','drift','pid','receipt','missing','release','pointer']){
  test('ENV-DEP-04 重开后另核服务与写入 '+fault,async t=>{
    const x=scenario(t,{convert:true})
    x.adapter.start=async()=>{throw Error('interrupted')}
    await assert.rejects(x.run(),/interrupted/)
    assert(!writable(x.base))
    const result=recover(x,fault)
    assert.equal(result.ok,fault==='none')
    assert.equal(result.open,result.ok)
    assert.equal(result.calls,0)
    assert.equal(writable(x.base),result.ok)
  })
}

test('ENV-DEP-04 解除前已被其他进程替代，仍拒写',async t=>{
  const x=scenario(t)
  const observe=x.adapter.observe
  let calls=0
  x.adapter.observe=async()=>{
    if(x.state.service?.label==='device-b'&&++calls===3)x.state.service.pid++
    return observe()
  }
  await assert.rejects(x.run(),/进程或数据/)
  assert(!writable(x.base)&&x.locked())
})

test('ENV-DEP-04 异步准备解冻期间过期仍拒写',async t=>{
  const now=Date.now()
  t.mock.timers.enable({apis:['Date'],now})
  const x=scenario(t,{operation:{until:now+1000}})
  x.adapter.prepareRelease=async lease=>{
    t.mock.timers.tick(1000)
    assert(!writable(x.base))
    return lease
  }
  await assert.rejects(x.run(),/过期/)
  assert(!writable(x.base))
})

for(const fault of ['none','pending','edits','paused','saved','inflight','connections','receipt','offline','version','last-pointer']){
  test('ENV-DEP-04 按需停机与同入口重开 '+fault,async t=>{
    const x=scenario(t)
    const evidence={saved:true,paused:true,edits:0,pending:0,inflight:0,connections:0,origin:'https://127.0.0.1:49164',
      receipts:'b'.repeat(64),history:'a'.repeat(64),devices:'d'.repeat(64)}
    const offline={application:null,databaseProcess:null,seal:'e'.repeat(64)}
    x.adapter.endOfRound=async()=>evidence
    x.adapter.offline=async()=>offline
    if(Object.hasOwn(evidence,fault)){
      evidence[fault]=['paused','saved'].includes(fault)?false:1
      await assert.rejects(park(x.base,1,x.adapter),/未确认保存/)
      assert(writable(x.base)&&x.events.length===0)
      return
    }
    const lease=await park(x.base,1,x.adapter)
    assert(!writable(x.base)&&x.state.service===null)
    if(fault==='offline')offline.seal='0'.repeat(64)
    if(fault==='receipt')evidence.receipts='0'.repeat(64)
    if(fault==='version')writeFileSync(join(x.base,'acceptance-active.json'),'{}')
    if(fault==='last-pointer')x.adapter.prepareRelease=async lease=>{writeFileSync(join(x.base,'acceptance-active.json'),'{}');return lease}
    const run=()=>reopen(x.base,lease,x.adapter)
    if(fault==='none')await run()
    else await assert.rejects(run())
    assert.equal(writable(x.base),fault==='none')
    await assert.rejects(run())
    assert.equal(x.events.filter(e=>e.startsWith('start')).length,['none','receipt','last-pointer'].includes(fault)?1:0)
  })
}

for(const convert of [false,true])test('ENV-DEP-04 恢复点读取失败且数据变化拒绝开放 '+convert,async t=>{
  const x=scenario(t,{convert})
  x.adapter.restorePoint=async()=>{x.state.data='c'.repeat(64);throw Error('point')}
  await assert.rejects(x.run())
  assert(!writable(x.base)&&x.locked()&&!x.events.includes('release'))
})

test('ENV-DEP-04 代次缺失不可停机',async t=>{
  const x=scenario(t)
  delete x.state.epoch
  x.adapter.endOfRound=async()=>({saved:true,paused:true,pending:0,inflight:0,edits:0,connections:0,
    origin:'https://127.0.0.1:49165',receipts:'f'.repeat(64),devices:'1'.repeat(64),history:'2'.repeat(64)})
  await assert.rejects(park(x.base,1,x.adapter))
  assert(!x.events.includes('stop device-a'))
})

for(const phase of ['convert','switch','restore','park','preflight']){
  test('ENV-DEP-04 最后一轮核查期间磁盘指针漂移 '+phase,async t=>{
    const x=scenario(t,{convert:phase==='convert'})
    const change=()=>writeFileSync(join(x.base,'acceptance-active.json'),'{}')
    if(phase==='restore')x.adapter.verify=async p=>p.label==='device-a'
    if(phase==='preflight')x.state.service.pid=2
    let run=x.run
    if(phase==='park'){
      x.adapter.endOfRound=async()=>({saved:true,paused:true,pending:0,inflight:0,edits:0,connections:0,
        origin:'https://127.0.0.1:49165',receipts:'f'.repeat(64),devices:'1'.repeat(64),history:'2'.repeat(64)})
      x.adapter.verify=async()=>{change();return true}
      run=()=>park(x.base,1,x.adapter)
    }else x.adapter.prepareRelease=async lease=>{change();return lease}
    await assert.rejects(run())
    if(phase==='park')assert(!x.events.includes('stop device-a'))
    assert(!writable(x.base)&&x.locked())
    assert.deepEqual(JSON.parse(readFileSync(join(x.base,'acceptance-active.json'))),{})
  })
}
