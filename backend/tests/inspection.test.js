import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {service} from '../src/service.ts'
import {authApi} from '../src/authContract.ts'

const point={kind:'尺寸',no:'01',name:'跳动',original:'↗0.02',low:'',high:'0.02',unit:'mm',tool:'DG',
  readingMode:'数值测量',spec:'',previous:null,match:'new'}
const data={key:randomUUID()+'.'+randomUUID(),mode:'new',code:'TEST-01',name:'测试',
  basis:'图纸',drawing:'TEST',revision:'A',version:0,copy:null,reason:'',points:[point],verified:true}

test('IN-01 IQC-03 未接入会话时拒绝访问模板',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const r=await app.inject({method:'POST',url:'/api/v1/auth/templateList',payload:{},headers:{
    host:'localhost',origin:'https://localhost','x-qms-client':'web'}})
  assert.equal(r.statusCode,503)
})
test('IN-01 仅接纳标准字段，拒绝夹带实测、供应商、代签及跳过核实',()=>{
  const valid=d=>authApi.templatePublish?.input.safeParse(d).success
  assert.ok(valid(data))
  for(const patch of [{supplier:'A'},{actor:'X'},{verified:false},{points:[{...point,values:['1']}]}])
    assert.equal(valid({...data,...patch}),false)
})
test('IN-01 零值、单边、精确十进制、外观与螺纹',async()=>{
  assert.ok(authApi.templatePublish)
  const {pointIssue}=await import('../src/inspectionContract.ts')
  for(const patch of [{},{low:'0',high:''},{low:'-0.02',high:'0'},{low:'78',high:'',unit:'HRB'},
    ...['外观','螺纹'].map(kind=>({kind,high:'',unit:'',readingMode:''}))])
    assert.equal(pointIssue({...point,...patch}),'')
  for(const patch of [{low:'1.000000000000000001',high:'1'},{high:' '},{unit:''},{low:'NaN'},{high:'1e3'}])
    assert.ok(pointIssue({...point,...patch}))
})
test('IN-01 同一角色核对岗位、查看、检验与料号范围',async()=>{
  assert.ok(authApi.templateList)
  const {authority}=await import('../src/inspectionScope.ts')
  const grant={profile:'iqc',features:[{area:'templates',ops:['view','maintain']}],limit:[]}
  assert.ok(authority([grant],'TEST-01').write)
  assert.equal(authority([{...grant,profile:'qe'}],'TEST-01').read,false)
  assert.equal(authority([{...grant,limit:['supplier:A']}],'TEST-01').write,false)
  assert.equal(authority([{...grant,defaults:['item:TEST-02']}],'TEST-01').read,false)
  assert.equal(authority([{...grant,profile:'leader',features:[{area:'templates',ops:['view']}]},grant],'TEST-01').lead,false)
})

test('IN-01 复制来源和目标取同一角色，审计角色与排序无关',async()=>{
  const {authority}=await import('../src/inspectionScope.ts')
  const grant={profile:'iqc',features:[{area:'templates',ops:['view','maintain']}],limit:['item:B']}
  const source={...grant,limit:['item:A']}
  const shared={...grant,limit:['item:A','item:b'],defaults:['item:a','item:B']}
  assert.equal(authority([grant,source],'A').canCopy,false)
  assert.equal(authority([grant,source],'B',['A']).write,false)
  assert.equal(authority([{...shared,defaults:['item:A']}],'a').canCopy,false)
  assert.equal(authority([shared],'a').canCopy,true)
  for(const roles of [[grant,shared],[shared,grant]])
    assert.deepEqual(authority(roles,'B',['a']).writers,[shared])
})

test('IN-01 旧台账不授予模板权限，提交、核实、维护分别生效',async()=>{
  const {authority}=await import('../src/inspectionScope.ts')
  const role=(profile,ops,area='templates')=>({profile,features:[{area,ops}],limit:[]})
  const old=role('leader',['view','inspect'],'ledger')
  assert.equal(authority([old]).read,false)
  const iqc=role('iqc',['view','raise','resolve'])
  const leader=role('leader',['view','resolve'])
  const a=authority([iqc])
  assert.ok(a.raise&&!a.write&&!a.lead)
  const b=authority([leader])
  assert.ok(!b.raise&&!b.write&&b.lead)
  assert.equal(authority([old,role('leader',['view'])]).lead,false)
  assert.equal(authority([role('leader',['maintain'])]).write,false)
  assert.equal(authority([role('qe',['view','maintain'])]).read,false)
})
