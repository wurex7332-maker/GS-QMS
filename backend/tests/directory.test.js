import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../src/service.ts'
import { classify, previewInput } from '../src/directory.ts'
const row=(external,name,path='品质部/检验组')=>({org:'ORG-DEMO',external,name,path})
const existing=[{...row('0001','员工甲'),inactive:false}]

test('AUTH-01 validates four text columns and distinguishes duplicate relationships',()=>{
  const rows=[row('0003','员工丙'),row('0001','员工甲'),row('0004','员工丁','品质部//检验组')]
  assert.deepEqual(classify(rows,existing).map(x=>x.status),['new','duplicate','invalid'])
  assert.equal(previewInput.parse({rows}).rows[0].external,'0003')
  for(const bad of [{role:'admin'},{enabled:true},{password:'hidden'},{external:3}]){
    assert.throws(()=>previewInput.parse({rows:[{...rows[0],...bad}]}))
  }
  const many=[rows[0],rows[0],row('0003','员工丙','工程部')]
  assert.deepEqual(classify(many,[]).map(x=>x.status),['new','duplicate','new'])
})

test('AUTH-01 no implicit identity matching, changes, rehires or malformed hierarchy',()=>{
  const items=[row('2','员工甲'),row('0001','改名'),row('0001','员工甲','生产部'),
    row('','缺标识'),row('4','','部门'),row('5','循环','A/B/A'),row('6','断链','/B'),
    row('7','同名'),row('8','同名'),row('9','冲突一'),row('9','冲突二')]
  assert.deepEqual(classify(items,existing).map(x=>x.status),
    ['review','invalid','invalid','invalid','invalid','invalid','invalid','review','review','invalid','invalid'])
  assert.equal(classify([row('0001','员工甲')],[{...existing[0],inactive:true}])[0].status,'invalid')
})

test('AUTH-01 no configured identity means no directory access even with forged headers',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  for(const path of ['persons','imports/preview','imports/confirm','imports/lookup','imports/void']){
    const r=await app.inject({url:'/api/v1/directory/'+path,method:path==='persons'?'GET':'POST',
      headers:{'x-user':'admin'},...(path==='persons'?{}:{payload:{}})})
    assert.equal(r.statusCode,403)
    assert.equal(r.json().code,'FORBIDDEN')
  }
})

test('AUTH-01 an overlong field identifies its Excel row without blocking the other rows',()=>{
  const {rows}=previewInput.parse({rows:[row('001','可用'),row('002','甲'.repeat(129))]})
  const [ok,bad]=classify(rows,[])
  assert.equal(ok.status,'new')
  assert.equal(bad.line,3)
  assert.equal(bad.status,'invalid')
  assert.match(bad.reason,/姓名.*128/)
  assert.doesNotMatch(bad.reason,/甲/)
})
