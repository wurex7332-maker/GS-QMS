import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { decide, fingerprint, validateVersion } from '../src/operations.ts'
import { pendingAction } from '../../frontend/formal/pending.ts'

test('original result only for same key and payload under active generation',()=>{
  const epoch=randomUUID(), key=epoch+'.'+randomUUID()
  const ref={operation:'adjust',key}
  const action={...ref,target:randomUUID(),version:1,related:2,value:'中文'}
  const digest=fingerprint(action)
  const receipt={digest,state:'done',expired:false}
  assert.equal(decide(epoch,ref,receipt,digest),'done')
  assert.equal(fingerprint({value:action.value,...action}),digest)
  for(const diff of [{target:randomUUID()},{value:'另一值'},{version:3},{related:4}])
    assert.throws(()=>decide(epoch,ref,receipt,fingerprint({...action,...diff})),{statusCode:409})
  assert.throws(()=>decide(randomUUID(),ref,undefined,digest),/GENERATION/)
  assert.throws(()=>decide(epoch,ref,{...receipt,expired:true},digest),/EXPIRED/)
  assert.throws(()=>decide(epoch,ref,{state:'void'},digest),/VOID/)
  assert.throws(()=>validateVersion(action,{version:1,related:3}),/VERSION/)
  assert.throws(()=>validateVersion(action,{version:2,related:2}),/VERSION/)
  assert.throws(()=>validateVersion(action,{version:1,related:2,frozen:true}),/FROZEN/)
})

test('unknown outcome keeps original key, no duplicate send, no payload in storage',async()=>{
  const store=new Map()
  const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
  const person=randomUUID(),epoch=randomUUID()
  const item=pendingAction(storage,person)
  let calls=0
  async function send(){calls++; throw Error('lost')}
  await assert.rejects(item.send('adjust',epoch,{value:'secret'},send),/lost/)
  for(const state of ['processing','unknown']){
    await item.lookup(async()=>({state}))
    await assert.rejects(item.send('adjust',epoch,{},send),/待查/)
  }
  assert.equal(calls,1)
  assert.equal(pendingAction(storage,randomUUID()).read(),null)
  assert.doesNotMatch(JSON.stringify([...store]),/secret/)
  assert.deepEqual(Object.keys(item.read()).sort(),['key','operation'])
  await item.lookup(async()=>({state:'done'}))
  assert.equal(item.read(),null)
})

test('submit and void cannot return a receipt hidden from lookup',async()=>{
  const {operate}=await import('../src/operations.ts')
  const target=randomUUID(),epoch=randomUUID()
  const ref={operation:'adjust',key:epoch+'.'+randomUUID()}
  const payload={...ref,target,version:0,related:1,value:'private'}
  const ctx={audit:{query:async()=>{}},person:randomUUID(),requestId:randomUUID(),epoch,ttlSeconds:60,
    authorize:async(_db,mode,_op,id)=>mode!=='lookup'||id!==target}
  const row={target,state:'done',digest:fingerprint(payload),expired:false,
    result:{state:'done',factId:randomUUID(),version:1}}
  const db={query:async sql=>({command:sql,rows:sql.includes('from operation_receipt')?[row]:[]})}
  for(const mode of ['submit','lookup','void'])
    await assert.rejects(operate(db,ctx,mode,mode==='submit'?payload:ref),{statusCode:403})
})
