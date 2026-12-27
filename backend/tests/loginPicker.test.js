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

test('AUTH-02 only explicitly configured local test roles appear, never credential data',async()=>{
  const calls=[]
  let settings,binding
  const frame={url:()=>origin+'/#/auth'}
  const page={mainFrame:()=>frame,
    exposeBinding:async(_,fn)=>{binding=fn},
    addInitScript:async(_,args)=>{settings=args}
  }
  const opt={origin,environment:'test',credential:key=>{calls.push(key);throw Error('unavailable')}}
  await installLoginPicker(page,opt)
  assert.deepEqual(settings.choices.map(([id])=>id),['admin','iqc','qe'])
  await binding({frame},settings.token,'leader','probe')
  assert.deepEqual(calls,[])
  for(const keys of [['backup'],['manager','manager'],['admin'],['toString'],['__proto__'],[{pw:randomUUID()}]]){
    await assert.rejects(installLoginPicker(page,{...opt,additionalRoles:keys}))
  }
  await installLoginPicker(page,{...opt,additionalRoles:['leader','purchase']})
  assert.deepEqual(settings.choices.slice(3),[['leader','IQC 组长'],['purchase','采购']])
  await binding({frame},settings.token,'manager','probe')
  assert.deepEqual(calls,[])
})
