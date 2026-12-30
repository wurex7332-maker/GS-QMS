import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {initialSetup} from './initialSetup.js'
import {emptyDraft} from '../dist/draftContract.js'
import {signExamples} from '../preview/signExamples.js'
import {flowExamples} from '../preview/flowExamples.js'

test('FLOW-01 isolated preview seeding scopes two signing roles to the sample item and takeover to one report',async t=>{
  const x=await initialSetup(t)
  const {a,b,c,d,db,query,key,call,post}=x
  const id=user=>user.role.members[0].person
  const s={people:{iqc:id(a),iqc2:id(b),engineering:id(d),qe:id(c),manager:x.quality},epoch:x.epoch,instance:randomUUID()}
  const owner=fn=>fn(db.owner)
  const as=async(who,fn)=>{
    assert.equal(who,'admin')
    return fn((kind,body={})=>post(kind,body,x.admin))
  }
  await query("insert into iqc_site values ('ENV-A','虚构试用厂')")
  for(const u of [a,b])await query("insert into iqc_site_role values ('ENV-A',$1)",[u.role.id])
  await post('templatePublish',{...x.create(),code:'ENV-100'},a.session)
  const {record}=await post('templateReadV2',{code:'ENV-100'},a.session)
  const {today}=await call(a,'paperHome')
  const start=async number=>(await call(a,'paperStart',{paper:{
    site:'ENV-A',number,lot:'PREVIEW',template:record.id,code:record.code,received:today,
    supplier:'虚构样本',supplierId:null,quantity:100},key:key()})).id
  const body=emptyDraft(record)
  Object.assign(body.visual,{actual:'10',defects:'1',decision:'不合格'})
  body.decision='不合格'
  body.points[0].values.fill('0.03')
  const first=await call(a,'initialSubmit',{startId:await start('REF-02'),key:key(),expected:0,body})
  await flowExamples(s,as,owner)
  await flowExamples(s,as,owner)
  assert.equal((await query('select * from iqc_flow_duty')).rowCount,3)
  const ready=await call(a,'flowOptions',{report:first.id})
  assert.ok(ready.ready)
  assert.equal((await call(b,'flowQueue')).items.find(i=>i.batch===first.batch).canTake,true)
  const unrelated=await x.start(a,'ENV-UNRELATED','虚构样本','ENV-OTHER')
  assert.equal((await call(a,'flowOptions',{startId:unrelated})).ready,false)
  const secondary=await start('NEW-TEST')
  const options=await call(a,'flowOptions',{startId:secondary})
  const receipt=await call(a,'flowApply',{initial:{startId:secondary,body,expected:0},
    key:key(),intent:{kind:'request',reason:'',roster:options.roster}})
  assert.equal((await call(b,'flowQueue')).items.find(i=>i.batch===receipt.batch).canTake,false)
  for(const u of [c,d]){
    const {items}=await call(u,'flowTasks')
    assert.equal(items.length,1)
    assert.equal(items[0].report,receipt.report)
    assert.equal(items[0].site,'虚构试用厂')
    assert.equal((await call(u,'initialRead',{id:receipt.report})).inspector,a.name)
  }
  const vendor=randomUUID()
  await query("insert into iqc_vendor values ($1,'虚构精工甲')",[vendor])
  await query("insert into iqc_reading_feed values ('complaint','虚构资料',true,true)")
  for(let n=0;n<2;n++)await signExamples(owner,(kind,data)=>call(a,kind,data),key,emptyDraft)
  const samples=(await call(c,'flowTasks')).items.filter(r=>r.paper.startsWith('SIGN-'))
  assert.equal(samples.length,2)
  const {source,seat,report}=samples.find(r=>r.paper==='SIGN-02')
  const data=await call(c,'flowSignLookup',{source,seat,report})
  assert.equal(data.hasSupplier,true)
  assert.equal(data.entries.filter(n=>n.kind==='complaint').length,1)
  assert.equal((await query('select * from iqc_sign_vote')).rowCount,0)
})
