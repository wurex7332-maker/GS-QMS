import {test} from 'node:test'
import assert from 'node:assert/strict'
import {service} from '../src/service.ts'
import {randomUUID} from 'node:crypto'

test('AUTH-05 no download without trusted identity',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const res=await app.inject({url:'/api/v1/auth/fileDownload',method:'POST',payload:{file:randomUUID()},
    headers:{host:'t.local',origin:'https://t.local','x-qms-client':'web'}})
  assert.equal(res.statusCode,503)
})
test('D07 real image structure, size, type and retention',async()=>{
  const {png,removable}=await import('../src/attachments.ts')
  const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  assert.equal(png(data).length,68)
  for(const malformed of [data.slice(0,-4),data+'AAAA',data.replace('mNk','mNn'),'AGhp','A'.repeat(1500000)])
    assert.throws(()=>png(malformed))
  assert.equal(removable({linked:false,held:false,expired:true}),true)
  for(const row of [{linked:true,expired:true,held:false},{linked:false,held:true,expired:true},{linked:false,held:false,expired:false}])
    assert.equal(removable(row),false)
})
