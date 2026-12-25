import test from 'node:test'
import assert from 'node:assert/strict'
import { pending, checkTarget, identity, snapshot } from '../src/data.ts'

test('reject unsafe targets, unordered files, truncation and checksum changes',()=>{
  const target={env:'test',host:'127.0.0.1',name:'qms_test_'+'a'.repeat(32)}
  checkTarget(target)
  for(const unsafe of [{env:'production'},{name:'postgres'},{host:'outside'}])
    assert.throws(()=>checkTarget({...target,...unsafe}))
  const one={name:'001_first.sql',sql:'SELECT 1'},two={name:'002_next.sql',sql:'SELECT 2'}
  const [applied]=pending([one],[])
  assert.deepEqual(pending([one,two],[applied]).map(v=>v.name),['002_next.sql'])
  assert.throws(()=>pending([two,one],[]))
  assert.throws(()=>pending([one,one],[]))
  assert.throws(()=>pending([],[applied]))
  assert.throws(()=>pending([{...one,sql:'SELECT 9'}],[applied]))
})

test('identity differs for identical names and original text stays fixed',()=>{
  const a=identity('同名'),b=identity('同名')
  const history=snapshot(a,'paper','S01')
  a.name='新名'
  assert.notEqual(a.id,b.id)
  assert.deepEqual(history,{id:a.id,original:'同名',source:'paper',code:'S01'})
})

test('cleanup rejects non-fixture paths',async()=>{
  const {checkCleanup}=await import('../integration/resources.js')
  assert.throws(()=>checkCleanup(process.cwd()))
  assert.throws(()=>checkCleanup('gs-qms-test-abcdef'))
})

test('cleanup attempts shutdown even if connection cleanup fails',async()=>{
  const {shutdown}=await import('../integration/resources.js')
  let stopped=false
  await assert.rejects(shutdown(async()=>{throw Error('disconnect')},async()=>{stopped=true}),/disconnect/)
  assert.equal(stopped,true)
})
