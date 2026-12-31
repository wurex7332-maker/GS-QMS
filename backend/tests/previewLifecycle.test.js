import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import * as cluster from '../preview/cluster.js'

const loc={pg:resolve('fixture')}
const marker=(status='ready',pid=123,dir=loc.pg,port=51112,host='127.0.0.1')=>
  [pid,dir,123456,port,'',host,'',status+'  ',''].join('\n')

test('ENV-01 log readiness alone cannot release startup or change cluster identity',async()=>{
  const s={pgPort:51112},events=[]
  const states=['starting','ready','ready']
  const stop=await cluster.adoptCluster(s,()=>{
    const status=states.shift()
    events.push(status)
    return cluster.postmaster(loc,s,marker(status),123)
  },async()=>events.push('stop'),async()=>events.push('init'))
  assert.deepEqual(events,['starting','ready','init'])
  assert.equal(s.pgPid,123)
  await stop()
  assert.deepEqual(events,['starting','ready','init','ready','stop'])
  assert.equal(s.pgPid,undefined)
})

test('ENV-01 foreign PID, path, port, address or unknown status never authorize stopping',async()=>{
  for(const text of [marker('ready',456),marker('ready',123,resolve('other')),
    marker('ready',123,loc.pg,51113),marker('ready',123,loc.pg,51112,'0.0.0.0'),marker('stopping'),'']){
    const s={pgPort:51112},events=[]
    await assert.rejects(cluster.adoptCluster(s,()=>cluster.postmaster(loc,s,text,123),
      async()=>events.push('stop'),async()=>events.push('init')))
    assert.deepEqual(events,[])
  }
})

test('ENV-01 PID substitution during the ready transition refuses init and stop',async()=>{
  const s={pgPort:51112},events=[]
  let first=true
  await assert.rejects(cluster.adoptCluster(s,()=>{
    const text=first?marker('starting'):marker('ready',456)
    first=false
    return cluster.postmaster(loc,s,text)
  },async()=>events.push('stop'),async()=>events.push('init')))
  assert.deepEqual(events,[])
  assert.equal(s.pgPid,123)
})

test('ENV-01 failed first probe only cleans up after fresh ownership check',async()=>{
  let probes=0,stops=0
  const first=Error('first probe'),s={pgPort:51112}
  await assert.rejects(cluster.adoptCluster(s,()=>{
    if(!probes++)throw first
    return cluster.postmaster(loc,s,marker(),123)
  },async()=>{stops++},async()=>assert.fail()),e=>e===first)
  assert.equal(probes,2)
  assert.equal(stops,1)
  assert.equal(s.pgPid,undefined)
})

test('ENV-01 startup and shutdown errors remain distinguishable',async()=>{
  const first=Error('owner query'),second=Error('shutdown'),s={pgPort:51112}
  await assert.rejects(cluster.adoptCluster(s,()=>cluster.postmaster(loc,s,marker(),123),
    async()=>{throw second},async()=>{throw first}),e=>{
    assert.deepEqual(e.errors,[first,second])
    return true
  })
  assert.equal(s.pgPid,123)
})

test('ENV-01 failing cleanup still drains peer and keeps the original failure',async()=>{
  const {cleanup}=await import('../preview/cleanup.js')
  const first=Error('original'),second=Error('first service'),last=Error('disposal')
  const order=[]
  await assert.rejects(cleanup([async()=>{order.push(1);throw second},async()=>order.push(2),
    ()=>{order.push(3);throw last}],first),e=>{
    assert.deepEqual(e.errors,[first,second,last])
    return true
  })
  assert.deepEqual(order,[1,2,3])
})

test('ENV-01 diagnostic keeps first and cleanup locations without messages, paths or values',async()=>{
  const {diagnostic}=await import('../integration/previewFailure.js')
  const first=Object.assign(Error('sensitive'),{code:'secret',stack:'Error: sensitive\n    at work (/private/previewCopy.js:12:23)'})
  const second=Object.assign(Error('hidden'),{stack:'Error: hidden\n    at stop (/private/cluster.js:34:45)'})
  const info=diagnostic(new AggregateError([first,second]))
  assert.match(info,/previewCopy\.js:12:23.*cluster\.js:34:45/)
  assert.doesNotMatch(info,/sensitive|secret|hidden|private/)
  assert.ok(diagnostic(undefined))
})

test('ENV-01 normal stop still requires ready after successful adoption',async()=>{
  const s={pgPort:51112}
  let status='ready',stopped=false
  const stop=await cluster.adoptCluster(s,()=>cluster.postmaster(loc,s,marker(status),123),
    async()=>{stopped=true},async()=>{})
  status='starting'
  await assert.rejects(stop)
  assert.equal(stopped,false)
  assert.equal(s.pgPid,123)
})

test('ENV-01 no shutdown after failed first probe without a child handle or pinned PID',async()=>{
  const s={pgPort:51112}
  let probes=0,stopped=false
  await assert.rejects(cluster.adoptCluster(s,()=>{
    if(!probes++)throw Error('unidentified')
    return cluster.postmaster(loc,s,marker())
  },async()=>{stopped=true},async()=>assert.fail()))
  assert.equal(stopped,false)
})
