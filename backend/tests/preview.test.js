import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {location,uniquePorts,onlyLocal,checkModule} from '../preview/paths.js'
import {disposableVault,checkState} from '../preview/vault.js'
import {seats,grantFor,validateSeats} from '../preview/template.js'
import {labels} from '../integration/loginPicker.js'

test('ENV-01 preview allowlist, workspace and port guard',()=>{
  for(const k of ['uat','production','../iqc','5173','49270',''])assert.throws(()=>checkModule(k))
  const a=location('iqc'),b=location('qe')
  for(const p of [0,5173,49270,65536,-1,'45312',4000]){
    assert.throws(()=>uniquePorts(p,4000))
    assert.throws(()=>uniquePorts(4000,p))
  }
  assert.throws(()=>location('iqc','../manual'))
  const state={module:'iqc',owner:a.dir,trial:'',db:'qms_test_'+randomUUID().replaceAll('-',''),
    instance:randomUUID(),port:4000,pgPort:4001}
  assert.equal(checkState(a,state),state)
  assert.throws(()=>checkState(b,state))
  assert.throws(()=>checkState(a,{...state,db:'production'}))
  assert.throws(()=>checkState(a,{...state,trial:'test-'+randomUUID()}))
  const prev=process.env.QMS_DATABASE
  try{process.env.QMS_DATABASE='external';assert.throws(onlyLocal)}
  finally{if(prev===undefined)delete process.env.QMS_DATABASE;else process.env.QMS_DATABASE=prev}
})
test('ENV-01 eleven stable fictional identities, no credentials, distinct per-role grants',()=>{
  validateSeats(seats)
  assert.throws(()=>validateSeats(seats.map(s=>s.key==='qe'?{...s,profile:'manager'}:s)))
  validateSeats([...seats].reverse())
  const subset=seats.filter(s=>s.key!=='iqc')
  validateSeats(subset)
  assert.equal(subset.find(s=>s.key==='qe').phone,seats.find(s=>s.key==='qe').phone)
  assert.throws(()=>validateSeats([...seats,{...seats[0],key:'unexpected'}]))
  assert.throws(()=>validateSeats([...seats,{...seats[1],phone:seats[0].phone}]))
  assert.deepEqual(seats.map(s=>s.key).sort(),Object.keys(labels).sort())
  assert.equal(new Set(seats.map(s=>s.phone)).size,11)
  assert.equal(new Set(seats.map(s=>s.external)).size,11)
  assert.ok(!/password|credential|secret|"pw"/i.test(JSON.stringify(seats)))
  for(const row of seats.filter(r=>r.profile)){
    const role=grantFor(row,{},randomUUID())
    assert.equal(role.members.length,1)
    if(row.profile==='iqc')assert.ok(role.features.some(f=>f.area==='ledger'&&f.ops.includes('inspect')))
    if(row.profile==='qe')assert.ok(role.features.some(f=>f.area==='issues'&&f.ops.includes('add')))
  }
})
test('ENV-01 disposable storage is independent and fails closed after tampering',()=>{
  const a=disposableVault(),b=disposableVault()
  const data=Buffer.from(randomUUID()),cipher=a.seal(data)
  assert.ok(a.open(cipher).equals(data)&&!cipher.includes(data))
  assert.throws(()=>b.open(cipher))
  cipher[13]^=1
  assert.throws(()=>a.open(cipher))
})

test('ENV-01 shutdown retires only untouched preconnects',async()=>{
  const {EventEmitter}=await import('node:events')
  const {trackPreconnects}=await import('../preview/instance.js')
  const server=new EventEmitter()
  const retire=trackPreconnects(server)
  function connect(){
    const s=Object.assign(new EventEmitter(),{destroy(){this.destroyed=true}})
    server.emit('secureConnection',s)
    return s
  }
  const idle=connect(),partial=connect(),active=connect()
  partial.emit('data',Buffer.from('GE'))
  server.emit('request',{socket:active})
  retire()
  assert.ok(idle.destroyed&&connect().destroyed)
  assert.ok(!partial.destroyed&&!active.destroyed)
})
