import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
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

test('STAT-01 memory snapshot pins MVCC version, cutoff, identity and authorized totals before paging',async t=>{
  const {snapshotQuery}=await import('../src/snapshot.ts')
  const cutoff=new Date('2026-12-26T02:03:04.000Z')
  t.mock.timers.enable({apis:['Date'],now:cutoff.getTime()})
  const person=randomUUID(),account=randomUUID(),binding=randomUUID()
  const actor={person,account,epoch:randomUUID(),csrf:randomUUID(),restricted:false}
  const group={id:randomUUID(),version:1,profile:'purchase',name:'采购',features:[{area:'reports',ops:['view']}],
    members:[{account,person,binding,limit:['supplier:A'],until:null}]}
  const fact=(n,supplier)=>({id:randomUUID(),version:1,facts:{area:'reports',formal:true,keys:[supplier],
    relations:{[person]:{purchase:['responsible']}},fields:{progress:n,result:'甲',measure:'隐去'}}})
  const records=[fact('B','supplier:A'),fact('A','supplier:A'),fact('C','supplier:B')]
  const persisted=new Map()
  let mvcc='first'
  const db={async query(sql,values){
    if(sql.startsWith('select binding'))return {rows:[{binding}]}
    if(sql.startsWith('select body from role_template'))return {rows:[{body:group}]}
    if(sql.startsWith('select expire_queries'))return {rows:[]}
    if(sql.includes('pg_current_snapshot()'))return {rows:[{cutoff,mvcc,records:structuredClone(records)}]}
    if(sql.startsWith('insert into query_snapshot')){
      const [id,p,a,s,auth_digest,payload,integrity]=values
      persisted.set([id,p,a,s].join('/'),{auth_digest,payload:structuredClone(payload),integrity})
      return {rows:[]}
    }
    if(sql.includes('from query_snapshot')){
      const row=persisted.get(values.join('/'))
      return {rows:row?[row]:[]}
    }
    if(sql.startsWith('select id,version,facts from access_object'))return {rows:records}
    throw Error('unexpected query '+sql)
  }}
  const open=()=>snapshotQuery(db,actor,'snapshotOpen',{area:'reports',order:'progress',size:1})
  const first=await open()
  assert.equal(first.cutoff,'2026-12-26T02:03:04.000Z')
  assert.equal(first.total,2)
  assert.deepEqual(first.groups,[{value:'甲',count:2}])
  assert.equal(first.rows[0].id,records[1].id)
  assert.equal(first.rows[0].fields.measure,undefined)
  records[0].version=2
  records[0].facts.fields.result='乙'
  mvcc='second'
  const page=who=>snapshotQuery(db,who,'snapshotRead',{snapshotId:first.snapshotId,mode:'page',page:2})
  const old=await page(actor)
  assert.equal(old.rows[0].fields.result,'甲')
  assert.equal(old.rows[0].version,1)
  assert.equal(old.dataVersion,first.dataVersion)
  assert.notEqual((await open()).dataVersion,first.dataVersion)
  for(const field of ['person','account','csrf','epoch'])
    await assert.rejects(page({...actor,[field]:randomUUID()}),{authStatus:403})
  t.mock.timers.tick(900001)
  await assert.rejects(page(actor),{authStatus:409})
})

test('R06 pair pages reproduce exhaustive order without dropping zeros at boundaries',async()=>{
  const {differencePage}=await import('../src/snapshot.ts')
  for(const [a,b] of [[[2,2,4,8],[1,2,4]],[[0],[0]],[[4,5],[]],[[],[2]]]){
    const all=a.flatMap(x=>b.map(y=>x-y))
    for(const size of [1,2,3,5,12,20]){
      const pages=Math.max(1,Math.ceil(all.length/size))
      const values=[]
      for(let i=1;i<=pages;i++)values.push(...differencePage(a,b,i,size))
      assert.deepEqual(values,all)
      assert.throws(()=>differencePage(a,b,pages+1,size))
    }
  }
})
