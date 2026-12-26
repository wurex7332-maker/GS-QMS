import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

test('AUTH-02 only a peer handles own reset, backup must explain, HR and quality have separate times',async()=>{
  const {checkAction}=await import('../src/accountPolicy.ts')
  assert.equal(typeof checkAction,'function')
  const person=randomUUID(), admin={person:randomUUID(),duty:'backup'}
  const reset={action:'reset',person,basis:'callback',cover:'absent'}
  checkAction(admin,reset,false)
  const own='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
  assert.throws(()=>checkAction({...admin,person:own},{...reset,person:own.toUpperCase()},false))
  for(const patch of [{cover:undefined},{person:admin.person},{basis:'risk'},{cover:'peer'}])
    assert.throws(()=>checkAction(admin,{...reset,...patch},false))
  checkAction(admin,{...reset,cover:'peer'},true)
  assert.throws(()=>checkAction({...admin,duty:null},reset,false))
  const stop={action:'disable',person,basis:'departure',confirmedBy:randomUUID(),
    effectiveAt:new Date(0).toISOString(),cover:'absent'}
  checkAction(admin,stop,false)
  assert.throws(()=>checkAction(admin,{...stop,action:'enable'},false))
  assert.throws(()=>checkAction(admin,{...stop,effectiveAt:'2099-01-01T00:00:00.000Z'},false))
  checkAction(admin,{action:'disable',person,basis:'risk',cover:'risk'},false)
  assert.throws(()=>checkAction(admin,{...reset,action:'changePhone'},false))
})

test('AUTH-02 salted independent passwords and expiring single-use reset credentials',async()=>{
  const lib=await import('../src/accountPolicy.ts')
  assert.equal(typeof lib.protect,'function')
  const password=randomUUID(), encoded=await lib.protect(password)
  assert.notEqual(encoded,await lib.protect(password))
  assert.ok(await lib.matches(password,encoded))
  assert.ok(!await lib.matches(password+'!',encoded))
  for(const state of [{enabled:false},{consumed:true},{until:0}])
    assert.equal(lib.canLogin({enabled:true,until:Date.now()+3000,consumed:false,...state}),false)
  assert.equal(lib.canLogin({enabled:true,until:null,consumed:false}),true)
})
