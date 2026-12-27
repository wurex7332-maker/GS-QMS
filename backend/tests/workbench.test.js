import {test} from 'node:test'
import assert from 'node:assert/strict'
import {service} from '../src/service.ts'

test('AUTH-04 session required for personal desk',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const r=await app.inject({method:'POST',url:'/api/v1/auth/workbench',payload:{},headers:{
    host:'localhost',origin:'https://localhost','x-qms-client':'web'}})
  assert.equal(r.statusCode,503)
})
test('AUTH-04 two sources, one menu; only an assigned and permitted action counts',async()=>{
  const {desk}=await import('../src/workbench.ts')
  const role={name:'单岗',profile:'iqc',features:[{area:'reports',ops:['view','sign']}],limit:[],until:null}
  const record={id:'1',version:1,facts:{formal:true,area:'reports',keys:[],fields:{progress:'在办'},
    relations:{a:{iqc:['own','sign','todo:sign']}}}}
  const data=desk('a',[role,{...role,name:'兼岗'}],[record])
  assert.deepEqual(data.menu,['reports'])
  assert.equal(data.rights.length,2)
  assert.equal(data.tasks.length,1)
  assert.deepEqual(desk('b',[role],[record]).tasks,[])
  assert.deepEqual(desk('a',[role],[{...record,facts:{...record.facts,signed:['a']}}]).tasks,[])
  assert.deepEqual(desk('a',[],[record]),{menu:[],rights:[],tasks:[]})
})
test('AUTH-04 desk excludes intrinsically unavailable combinations without hiding empty allowed areas',async()=>{
  const {desk}=await import('../src/workbench.ts')
  const role=(profile,area,ops)=>({profile,features:[{area,ops}],limit:[],until:null,name:profile})
  const data=desk('a',[role('qe','reports',['view','inspect']),role('iqc','ledger',['view','close']),
    role('pe','reports',['view']),role('pe','improvement',['view','edit'])],[])
  assert.deepEqual(data.menu,['reports','ledger','improvement'])
  assert.deepEqual(data.rights.map(r=>r.ops),[['view'],['view'],['view','edit']])
})
test('AUTH-04 routes by the current account grants, never by person, label or a board alone',async()=>{
  const {homeFor}=await import('../../frontend/formal/home.js')
  const role=(profile,area)=>({profile,area,ops:['view'],source:'自定义岗位'})
  const iqc=role('iqc','reports'),qe=role('qe','projects')
  assert.equal(homeFor([iqc,role('iqc','ledger')]),'iqc')
  assert.equal(homeFor([qe,role('qe','reports')]),'qe')
  assert.equal(homeFor([iqc,qe]),'combined')
  assert.equal(homeFor([qe,iqc]),'combined')
  assert.equal(homeFor([role('supervisor','projects')]),'qe')
  assert.equal(homeFor([role('leader','ledger')]),'iqc')
  assert.equal(homeFor([role('manager','projects'),role('manager','ledger')]),'manager')
  assert.equal(homeFor([role('pe','improvement')]),'pe')
  assert.equal(homeFor([role('viewer','qeBoard')]),'other')
  assert.equal(homeFor([]),'other')
})

test('AUTH-04 incoming search keeps the visible conclusion on an assigned batch without duplicating it',async()=>{
  const {incomingRows}=await import('../../frontend/formal/home.js')
  const batch={area:'ledger',id:'1',progress:'已提交',result:'合格'}
  const task={area:'ledger',id:'1',op:'inspect',progress:'已提交'}
  const items=incomingRows([task],[batch,{...batch,id:'2'}])
  assert.deepEqual(items,[{...batch,...task},{...batch,id:'2'}])
  assert.deepEqual(incomingRows([task],[]),[task])
})
