import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {installLoginPicker,loginTarget} from '../integration/loginPicker.js'

const origin='https://127.0.0.1:41234'
test('AUTH-02 picker is opt-in for local HTTPS test instances only',()=>{
  assert.equal(loginTarget('test',origin),origin+'/#/auth')
  for(const mode of [undefined,'development','acceptance','production']){
    assert.throws(()=>loginTarget(mode,origin))
  }
  for(const site of ['http://127.0.0.1:41234','https://localhost:41234',origin+'/app',origin+'?test=1',
    origin+'@example.org','https://127.0.0.1.example.org:41234','https://127.0.0.1',origin+'/#/auth']){
    assert.throws(()=>loginTarget('test',site))
  }
})
test('AUTH-02 no secrets in picker registration, external windows and untrusted requests cannot fill',async()=>{
  const calls=[],pw=randomUUID()
  let binding,inputs
  const frame={url:()=>origin+'/#/auth'}
  const page={mainFrame:()=>frame,
    exposeBinding:async(name,fn)=>{binding=fn},
    addInitScript:async(fn,options)=>{inputs=options;assert.ok(!JSON.stringify(options).includes(pw))}
  }
  const options={origin,environment:'test',credential:key=>{calls.push(key);return {pw}}}
  await assert.rejects(installLoginPicker(page,{...options,environment:'production'}))
  assert.equal(binding,undefined)
  await installLoginPicker(page,options)
  await binding({frame},'untrusted','admin')
  await binding({frame:{...frame}},inputs.token,'iqc')
  await binding({frame},inputs.token,'unknown')
  frame.url=()=>origin+'/other'
  await binding({frame},inputs.token,'admin')
  assert.deepEqual(calls,[])
})
