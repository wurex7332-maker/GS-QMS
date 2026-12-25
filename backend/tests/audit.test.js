import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { record, trace, classification } from '../src/audit.ts'

test('audit and log contain only validated identifiers, action and outcome',async()=>{
  const values=[]
  const writer={query:async(sql,params)=>values.push(params)}
  const ctx={requestId:randomUUID(),person:randomUUID(),password:'secret',body:{value:'private'}}
  for(const outcome of ['success','denied','fault']){
    await record(writer,ctx,'submit',outcome)
    assert.deepEqual(values.at(-1),[ctx.requestId,ctx.person,'submit',outcome,null])
  }
  assert.doesNotMatch(JSON.stringify(values),/private|secret/)
  assert.equal(classification({statusCode:403}),'denied')
  assert.equal(classification(Error('sensitive SQL')),'fault')
  await assert.rejects(record(writer,ctx,'secret','success'))
  await assert.rejects(trace(writer,ctx.requestId,false),/DENIED/)
  assert.equal(values.length,3)
})

test('invalid input is denied but a corrupt stored result is an internal fault',async()=>{
  const {operate}=await import('../src/operations.ts')
  const outcomes=[]
  const epoch=randomUUID()
  const ctx=()=>({audit:{query:async(_sql,values)=>outcomes.push(values[3])},
    person:randomUUID(),requestId:randomUUID(),epoch,ttlSeconds:60,authorize:async()=>true})
  const db={query:async()=>({rows:[{state:'done',target:randomUUID(),result:{value:'private'}}]})}
  await assert.rejects(operate(db,ctx(),'lookup',{}),{statusCode:400})
  await assert.rejects(operate(db,ctx(),'lookup',{operation:'adjust',key:epoch+'.'+randomUUID()}),/INVALID_RECEIPT/)
  assert.deepEqual(outcomes,['started','denied','started','fault'])
})
