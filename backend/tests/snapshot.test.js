import {test} from 'node:test'
import assert from 'node:assert/strict'
import {service} from '../src/service.ts'
test('STAT-01 query does not trust the caller for identity or fields',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const submit=payload=>app.inject({method:'POST',url:'/api/v1/auth/snapshotOpen',
    headers:{host:'t.local',origin:'https://t.local','x-qms-client':'web'},payload})
  const valid={area:'reports',size:10,order:'progress'}
  assert.equal((await submit(valid)).statusCode,503)
  assert.equal((await submit({...valid,fields:['opinion']})).statusCode,400)
})
test('M03 order and pagination use a unique tiebreaker, including empty and final pages',async()=>{
  const {ordered,segment}=await import('../src/snapshot.ts')
  const rows=['c','a','d','b'].map(id=>({id,fields:{progress:id==='b'?'B':'A'}}))
  const sorted=ordered(rows,'progress')
  assert.deepEqual(sorted.map(r=>r.id),['a','c','d','b'])
  assert.deepEqual(segment(sorted,2,3).map(r=>r.id),['b'])
  assert.deepEqual(segment([],1,3),[])
  assert.throws(()=>segment(sorted,3,2))
})
test('R06 repeated and dispersed readings, zeros, and chunk boundaries match exhaustive enumeration',async()=>{
  const {frequencyTotals}=await import('../src/snapshot.ts')
  for(const [a,b] of [[[1,1,3,4,5],[1,2,4,4]],[[1,2,3],[1,2,3]],[[],[1]],[[0,0],[0,0]]]){
    const all=a.flatMap(x=>b.map(y=>x-y))
    for(const chunk of [1,2,5])assert.deepEqual(frequencyTotals(a,b,chunk),{
      total:all.length,positive:all.filter(v=>v>0).length,negative:all.filter(v=>v<0).length,zero:all.filter(v=>v===0).length})
  }
})
