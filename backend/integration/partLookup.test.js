import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {initialSetup} from './initialSetup.js'
import {setup,narrowToSummary} from './partSetup.js'

const status=n=>({authStatus:n})
test('IN-05 only active work exposes lookup; unavailable sources are distinct from empty results',async t=>{
  const x=await initialSetup(t)
  const startId=await x.start(x.a,'EMPTY-1')
  const input={startId}
  const result=await x.call(x.a,'partLookup',input)
  assert.deepEqual(result,{history:[],entries:[],feeds:[],alerts:[],canRead:true,canDetails:true})
  await x.call(x.a,'paperDiscard',{startId,key:x.key()})
  await assert.rejects(x.call(x.a,'partLookup',input),{authStatus:403})
})

test('IN-05 same material, authorized scope, vendor identity, published hints, attachments and revocation',async t=>{
  const {a,b,startId,history,hidden,call,query,configure,start}=await setup(t)
  const lookup=()=>call(a,'partLookup',{startId})
  const view=await lookup()
  assert.equal(view.history.length,2)
  assert.equal(view.history.filter(r=>r.sameSupplier).length,1)
  assert.equal(view.history.some(r=>r.id===hidden.id),false)
  assert.ok(view.alerts.some(r=>r.specific))
  assert.deepEqual(new Set(view.entries.map(e=>e.kind)),new Set(['part','complaint','process','advice','concession']))
  const manual=await start(a,'READ-02',history.supplier,'IN-100')
  const textOnly=await call(a,'partLookup',{startId:manual})
  assert.ok(textOnly.history.every(r=>!r.sameSupplier))
  assert.ok(textOnly.alerts.every(r=>!r.specific))
  const different=await start(a,'READ-03','另一个供应商','NO-HISTORY')
  const empty=await call(a,'partLookup',{startId:different})
  assert.deepEqual([empty.alerts,empty.history,empty.entries],[[],[],[]])
  const item=view.entries.find(r=>r.kind==='complaint'&&r.images>1)
  const image=(id=item.id,s=startId)=>call(a,'partPhotos',{startId:s,id})
  const photos=(await image()).photos
  assert.equal(photos.length,item.images)
  assert.deepEqual((await call(a,'partPhotos',{startId,id:item.id,thumbnail:true})).photos,photos.slice(0,1))
  await assert.rejects(image(item.id,different),status(403))
  await assert.rejects(image(randomUUID()),status(403))
  await query("update iqc_reading_feed set enabled=false where kind='complaint'")
  await assert.rejects(image(),status(403))
  const paused=await lookup()
  assert.ok(!paused.feeds.some(f=>f.kind==='complaint'))
  assert.ok(!paused.entries.some(e=>e.kind==='complaint'))
  assert.ok(!paused.alerts.some(e=>e.kind==='complaint'))
  await query("update iqc_reading_feed set enabled=true where kind='complaint'")
  const read=id=>call(a,'partReport',{startId,id})
  assert.equal((await read(item.report)).id,item.report)
  await assert.rejects(read(hidden.id),status(403))
  await assert.rejects(call(a,'partReport',{startId:different,id:item.report}),status(403))
  await assert.rejects(call(b,'partLookup',{startId}),status(403))
  await assert.rejects(call(a,'partLookup',{startId,code:'IN-100'}),status(400))
  await query('update iqc_reading_note set published=false where id=$1',[item.id])
  await assert.rejects(image(),status(403))
  await query('update iqc_reading_note set published=true where id=$1',[item.id])
  await configure({...a.role,features:a.role.features.filter(f=>f.area!=='reports')})
  const limited=await lookup()
  assert.equal(limited.canRead,false)
  assert.deepEqual([limited.history,limited.entries],[[],[]])
  assert.ok(limited.alerts.length)
  for(const hint of limited.alerts)assert.deepEqual(Object.keys(hint).sort(),['kind','specific','text'])
  await assert.rejects(read(item.report),status(403))
  await assert.rejects(image(),status(403))
})

test('IN-05 the current handler alone can consult during inspection; lookup does not write or release the batch',async t=>{
  const {a,b,call,startId,history,key,query}=await setup(t)
  const context={startId}
  const before=await call(a,'partLookup',context)
  const body=structuredClone(history.body)
  body.decision=''
  body.points[0].values[0]='0.0100'
  const saved=await call(a,'draftSave',{...context,key:key(),expected:0,body})
  assert.deepEqual(await call(a,'partLookup',context),before)
  const old=await call(a,'draftRead',{id:saved.id})
  await call(a,'partReport',{...context,id:before.history[0].id})
  assert.deepEqual(await call(a,'draftRead',{id:saved.id}),old)
  assert.equal(old.body.decision,'')
  const {rows:[link]}=await query('select count(*)::int as count from iqc_initial_report where batch=$1',[saved.id])
  assert.equal(link.count,0)
  await call(b,'draftTake',{id:saved.id,expected:1,key:key()})
  await assert.rejects(call(a,'partLookup',context),status(403))
  await assert.rejects(call(a,'partReport',{...context,id:before.history[0].id}),status(403))
  await assert.rejects(call(a,'partPhotos',{...context,id:before.entries.find(e=>e.images).id}),status(403))
  const current=await call(b,'partLookup',context)
  assert.equal(current.history.length,1)
  assert.equal(current.entries.length,0)
  assert.equal((await call(b,'draftRead',{id:saved.id})).body.points[0].values[0],'0.0100')
  await call(b,'initialSubmit',{...context,key:key(),expected:2,body:history.body})
  await assert.rejects(call(b,'partLookup',context),status(403))
  assert.equal((await query('select count(*) from iqc_draft_event where batch=$1',[saved.id])).rows[0].count,'2')
})

test('IN-05 report summary alone never grants complaint content or images',async t=>{
  const x=await setup(t)
  const {a,call,startId}=x
  const input={startId}
  const earlier=await call(a,'partLookup',input)
  const id=earlier.entries.find(n=>n.images).id
  await narrowToSummary(x)
  const scope=await call(a,'partLookup',input)
  assert.ok(scope.canRead&&!scope.canDetails)
  assert.equal(scope.history.length,2)
  assert.ok(scope.history.every(h=>!h.details))
  assert.deepEqual(scope.entries,[])
  for(const thumbnail of [true,false])
    await assert.rejects(call(a,'partPhotos',{startId,id,thumbnail}),status(403))
  const limited=await call(a,'partReport',{startId,id:x.history.second})
  assert.ok(limited.limited&&limited.defect===null&&!limited.photos.length)
})

test('IN-05 explicit report item limits are not an authorized empty result',async t=>{
  const x=await initialSetup(t)
  const startId=await x.start(x.a,'SCOPE-1','虚构甲','IN-100')
  const lookup=()=>x.call(x.a,'partLookup',{startId})
  for(const code of ['IN-100','IN-200'])await x.object({}, {keys:['item:'+code],names:{['item:'+code]:code}})
  await x.configure({...x.a.role,features:x.a.role.features.filter(f=>f.area!=='reports')})
  const member=x.a.role.members[0]
  const reading={...x.a.role,name:'限定查阅',id:randomUUID(),version:0,
    features:[{area:'reports',ops:['view']}],defaults:['item:IN-200']}
  const first=await x.configure(reading)
  const denied=await lookup()
  assert.equal(denied.canRead,false)
  assert.equal(denied.canDetails,false)
  const limited={...reading,defaults:[],version:first.version,members:[{...member,limit:['item:IN-200']}]}
  const second=await x.configure(limited)
  assert.equal((await lookup()).canRead,false)
  await x.configure({...limited,version:second.version,members:[{...member,limit:['item:IN-100']}]})
  const empty=await lookup()
  assert.ok(empty.canRead&&empty.canDetails&&!empty.history.length)
})
