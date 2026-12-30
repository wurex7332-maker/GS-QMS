import test from 'node:test'
import assert from 'node:assert/strict'
import {crc32,deflateSync} from 'node:zlib'
import {qeExamples} from '../preview/qeExamples.js'
import {measureFixture,form,image} from './qeMeasureFixture.js'

function samplePhoto(){
  const header=Buffer.from(image.split(',')[1],'base64').subarray(16,29)
  header.writeUInt32BE(100,0);header.writeUInt32BE(100,4)
  const chunk=(name,data)=>{
    const raw=Buffer.concat([Buffer.alloc(4),Buffer.from(name),data,Buffer.alloc(4)])
    raw.writeUInt32BE(data.length,0)
    raw.writeUInt32BE(crc32(raw.subarray(4,-4)),raw.length-4)
    return raw
  }
  const raw=Buffer.alloc(20100)
  for(let i=0;i<raw.length;i++)if(i%201!==0)raw[i]=(i*53)%256
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))])
  assert.ok(png.length>4096)
  return 'data:image/png;base64,'+png.toString('base64')
}

test('QE-03 preassignment, delegated entry, PE ownership, replay and controlled pictures',async t=>{
  const {post,read,send,cmd,id,issue,b,boss,manager,other,one,two,tasks,save,peRole,key,add,member,sample}=await measureFixture(t)
  const pe=one.session,next=two.session
  assert.deepEqual((await post('measureOwners',{id},b)).items.map(x=>x.ref).sort(),[one.ref,two.ref].sort())
  const cancelled={id,issue,role:'qe',key:key(),ordinal:0}
  assert.equal((await post('measureReceipt',{...cancelled,cancel:false},b)).state,'unknown')
  assert.deepEqual(await post('measureOutcome',{key:cancelled.key},b),{settled:false})
  assert.equal((await post('measureReceipt',{...cancelled,cancel:true},b)).state,'void')
  assert.deepEqual(await post('measureOutcome',{key:cancelled.key},b),{settled:true})
  await send({...cmd(1,{action:'save',form}),key:cancelled.key},b,409)
  const assign=owner=>({action:'assign',owner})
  for(const actor of [pe,boss,manager,other])await send(cmd(1,assign({ref:one.ref})),actor,403)
  await send(cmd(1,assign({name:one.name})),b)
  assert.equal((await tasks(pe)).length,0)
  await send(cmd(2,assign({ref:one.ref})))
  assert.equal((await tasks(pe)).length,1)
  const img=(file,user,status=200)=>post('measureImage',{file,id,issue,ordinal:0,role:'pe'},user,status)
  const alias=await add(one.person,'10000000031')
  const aliasSeat=await member(one.person,'0031')
  await save({...sample(aliasSeat),profile:'pe',features:peRole.features})
  assert.equal((await tasks(alias.session)).length,0)
  await send(cmd(3,{action:'save',form},'pe'),alias.session,403)
  const file=(await read()).events[0].entry.images[0]
  assert.equal((await img(file,pe)).data,image)
  await img(file,next,403)
  await img(file,alias.session,403)
  await send(cmd(3,{action:'cause',cause:'原因一',images:[image]},'pe'),pe)
  assert.equal((await tasks(pe))[0].state.items.length,0)
  const photo=samplePhoto()
  const create=cmd(4,{action:'save',form:{...form,images:[photo],causeImages:[image],noteImages:[image]}},'pe')
  await send(create,next,403)
  await send(cmd(4,{...create.change,owner:{ref:two.ref}},'pe'),pe,403)
  const [receipt,retry]=await Promise.all([send(create,pe),send(create,pe)])
  assert.deepEqual(receipt,retry)
  const lookup={id,issue,role:'pe',key:create.key,ordinal:0,cancel:false}
  assert.deepEqual(await post('measureReceipt',lookup,pe),receipt)
  const m=(await tasks(pe))[0].state.items[0]
  assert.equal(m.id,receipt.target)
  assert.equal(m.owner.ref,one.ref)
  assert.equal((await img(m.images[0],pe)).data,photo)
  await post('issueImage',{id,file:m.images[0]},pe,403)
  await send(cmd(5,{action:'save',target:m.id,form:{...form,images:m.images},owner:{ref:two.ref},reason:'改派'}),b)
  await send(create,pe,403)
  await post('measureReceipt',lookup,pe,403)
  assert.deepEqual(await post('measureOutcome',{key:create.key},pe),{settled:true})
  assert.deepEqual(await post('measureOutcome',{key:create.key},next),{settled:false})
  assert.deepEqual(await post('measureOutcome',{key:cmd(6,create.change).key},pe),{settled:false})
  assert.equal((await tasks(pe)).length,0)
  await img(m.images[0],pe,403)
  assert.equal((await img(m.images[0],next)).data,photo)
  const prior=await read()
  assert.equal(prior.measures.at(-1).after.items[0].owner.ref,two.ref)
  assert.equal(prior.measures.at(-1).reason,'改派')
  assert.equal(prior.measures.at(-2).author,one.name)
  await save({...peRole,version:1,members:[one.seat]})
  await img(m.images[0],next,403)
  await send(cmd(6,{action:'save',target:m.id,form},'pe'),next,403)
  const missing=cmd(6,{action:'save',target:m.id,form},'pe')
  assert.deepEqual(await post('measureOutcome',{key:missing.key},next),{settled:false})
  assert.deepEqual(await post('measureOutcome',{key:missing.key,cancel:true},next),{settled:true})
  await save({...peRole,version:2})
  await send(missing,next,409)
  assert.equal((await read()).measures.at(-1).version,6)
  const concurrent=cmd(6,{action:'save',target:m.id,form},'pe')
  const [end,write]=await Promise.allSettled([post('measureOutcome',{key:concurrent.key,cancel:true},next),send(concurrent,next)])
  assert.deepEqual(end.value,{settled:true})
  if(write.status==='rejected')assert.equal(write.reason.actual,409)
  const final=await read()
  assert.equal(final.measures.at(-1).version,write.status==='fulfilled'?7:6)
  await send(concurrent,next,write.status==='fulfilled'?200:409)
})
test('QE-03 same occurrence, races, schedule history, replacement and rollback',async t=>{
  const {read,send,cmd,b,one,two,query,tasks,issueSave,entry,issue,a:lead,key,post,id,draft}=await measureFixture(t)
  const add=(ref,due)=>({action:'save',owner:{ref},form:{...form,due}})
  const first=cmd(1,{...add(one.ref,'2026-12-16'),category:'设计'})
  const other=cmd(1,{...add(two.ref,'2026-12-20'),category:'设计'})
  const writes=await Promise.allSettled([send(first),send(other,b)])
  assert.equal(writes.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(writes.find(r=>r.status==='rejected').reason.actual,409)
  const done=(await read()).measures[0].after.items[0]
  const rest=done.owner.ref===one.ref?other.change:first.change
  await send(cmd(2,rest))
  await send(cmd(3,add(two.ref,'2026-12-30')))
  let [a,c,d]=(await read()).measures.at(-1).after.items
  if(a.due>c.due)[a,c]=[c,a]
  await send(cmd(4,{action:'cancel',target:d.id,reason:'无需修模'}))
  const update={action:'save',target:c.id,form:{...form,due:'2026-12-26'}}
  await send(cmd(5,update),b,422)
  await send(cmd(5,{...update,delay:'改样',form:{...form,actual:'2999-01-01'}}),b,422)
  await send(cmd(5,{...update,delay:'改样',form:{...update.form,images:[image]}}),b)
  const row=(await read()).measures.at(-1)
  const changed=row.after.items.find(x=>x.id===c.id)
  assert.equal(changed.original,'2026-12-20')
  assert.equal(changed.due,'2026-12-26')
  assert.equal(row.delay,'改样')
  assert.deepEqual(row.timing,{status:'改善中',original:'2026-12-20',latest:'2026-12-26',incomplete:false})
  await send(cmd(6,{action:'save',target:a.id,form:{...form,images:changed.images}}),b,422)
  await send(cmd(6,{action:'save',target:a.id,form:{...form,images:[image,'bad']}}),b,422)
  assert.equal((await query('select count(*)::int n from qe_measure_image')).rows[0].n,1)
  await send(cmd(6,{action:'replace',target:c.id,replacement:d.id,reason:'已停用'}),b,422)
  await send(cmd(6,{action:'replace',target:c.id,replacement:a.id,reason:'采用临时措施'}))
  assert.equal((await tasks(two.session)).length,0)
  await send(cmd(7,{action:'save',form},'pe'),two.session,403)
  await issueSave({action:'repeat',issue,expected:7,entry})
  assert.equal((await tasks(one.session)).length,0)
  await send(cmd(7,{action:'save',form},'pe'),one.session,403)
  await send(cmd(7,{action:'save',form}),b,409)
  const ledger=await read()
  assert.equal(ledger.events.length,2)
  assert.equal(ledger.measures.length,6)
  assert.equal(ledger.measures.at(-1).after.items[2].no,3)
  await send({...cmd(8,{action:'assign',owner:{ref:one.ref}}),ordinal:1})
  const carry=(await read()).measures.at(-1).after
  assert.equal(carry.category,'设计')
  assert.equal(carry.items.length,0)
  const ref=({id,version,stageVersion,membersVersion})=>({id,version,stageVersion,membersVersion,key:key()})
  const project=async()=>(await post('qeProjects',{},lead)).rows.find(x=>x.project.id===id).project
  const p=await project()
  const projectChange={...draft,name:'星海改名',models:p.models.map(({id,name})=>({id,name})),
    phases:p.phases.map(({id,name,target})=>({id,name,target}))}
  await post('qeUpdate',{...ref(p),project:projectChange},lead)
  const revise={...cmd(9,{action:'save',form},'pe'),ordinal:1}
  await send(revise,one.session,409)
  const changedProject=await project()
  await post('qeAdvanceOpen',{...ref(changedProject),confirmedOpen:1},lead)
  await send({...revise,projectVersion:changedProject.version},one.session,409)
  await send({...revise,projectVersion:(await project()).version},one.session)
  const item=(await tasks(one.session))[0]
  assert.equal(item.issue,issue)
  assert.match(item.project,/星海改名/)
  const latest=await read()
  assert.equal(latest.measures.at(-2).phase,'FOT')
  assert.equal(latest.measures.at(-1).phase,'TR')
  assert.equal(latest.measures.at(-1).ordinal,1)
})

test('QE-03 dedicated fictional PE grants and seed retry leave the same two examples',async t=>{
  const x=await measureFixture(t)
  const {one,two,admin,a,quality,people,peRole,save,epoch,post,read,tasks}=x
  await save({...peRole,version:1,members:[one.seat],features:[{area:'improvement',ops:['view','edit']}]})
  const s={epoch,people:{admin:x.a,manager:quality,pe:one.person,purchase:two.person,qe:people[0],qe2:people[1]}}
  const as=(k,fn)=>fn((api,body={})=>post(api,body,k==='qe'?a:admin))
  const old=await read()
  await qeExamples(s,as)
  const current=await read()
  assert.equal(current.events.length,old.events.length+2)
  assert.equal(current.measures.length,3)
  await qeExamples(s,as)
  assert.deepEqual(await read(),current)
  const mine=await tasks(one.session)
  assert.equal(mine.length,2)
  assert.equal(mine.every(r=>r.add&&r.edit),true)
  assert.equal((await tasks(two.session)).length,1)
  const access=await post('myAccessV4',{},two.session)
  const own=access.items.find(i=>i.area==='improvement')
  assert.equal(own.count,1)
  assert.deepEqual(own.ops.sort(),['add','edit','view'])
})
