import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sessionGate} from '../integration/browserUi.js'

const logout='/api/v1/auth/logout',login='/api/v1/auth/login',post={method:'POST'}
function simulate(send){
  let held=false
  const locks={async request(name,options,run){
    assert.equal(name,'qms-accept-transition')
    assert.equal(options.ifAvailable,true)
    if(held)return run(null)
    held=true
    try{return await run({name})}finally{held=false}
  }}
  return sessionGate(send,locks,()=>{})
}
test('AUTH-02-SWITCH only one confirmed local logout permits a single automatic login',async()=>{
  const calls=[]
  const gate=simulate(async url=>{calls.push(url);return Response.json({done:true})})
  const intent=gate.begin(async()=>true)
  assert.equal(intent.submit(),false)
  await gate.request(logout,post)
  assert.ok(intent.ready())
  await assert.rejects(gate.request(login,post))
  assert.ok(intent.submit())
  assert.equal(intent.submit(),false)
  await gate.request(login,post)
  assert.equal(intent.submit(),false)
  assert.deepEqual(calls,[logout,login])
})
test('AUTH-02-SWITCH no automatic login after failed, cancelled, stale or unconfirmed exit',async()=>{
  for(const response of [Response.json({done:true},{status:401}),Response.json({done:false}),new Response(''),Response.json({done:true,other:true})]){
    const gate=simulate(async()=>response)
    const choice=gate.begin(async()=>true)
    await gate.request(logout,post)
    assert.equal(choice.submit(),false)
  }
  const gate=simulate(async()=>Response.json({done:true}))
  const blocked=gate.begin(async()=>false)
  await assert.rejects(gate.request(logout,post))
  assert.equal(blocked.submit(),false)
  const cancelled=gate.begin(async()=>true)
  cancelled.cancel()
  await gate.request(logout,post)
  assert.equal(cancelled.submit(),false)
  const expired=gate.begin(async()=>true)
  await gate.request(logout,post)
  expired.until=Date.now()-1
  assert.equal(expired.submit(),false)
  expired.cancel()
})
