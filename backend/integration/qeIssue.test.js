import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {qeFixture} from './qeFixture.js'

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const ref=({id,version,membersVersion,stageVersion})=>({id,version,membersVersion,stageVersion})
const form=({name,group,spec,engineer,lead,assist,categories,models,phases})=>({
  name,group,spec,engineer,lead,assist,categories,models:models.map(({id,name})=>({id,name})),
  phases:phases.map(({id,name,target})=>({id,name,target}))})

async function setup(t){
  const fixture=await qeFixture(t)
  const {accounts,post,role,save,draft,key}=fixture
  const [a,b,boss,manager,other]=accounts.map(x=>x.session)
  const writer={...role,version:1,features:[role.features[0],{area:'issues',ops:['view','add','edit']}]}
  await save(writer)
  const create=async (actor=a,patch={})=>(await post('qeCreate',{key:key(),project:{...draft,...patch}},actor)).id
  const id=await create()
  const read=(actor=a,project=id,status=200)=>post('issueRead',{id:project},actor,status)
  const initial=await read()
  const entry={description:'线轮与侧板干涉',grade:'B',category:'组装',models:initial.models.map(m=>m.id),
    part:'侧板',code:'SP-012',values:{},images:[]}
  const request=(change,book=initial)=>({...ref(book),fieldsVersion:book.fieldsVersion,key:key(),change})
  const send=(body,actor=a,status=200)=>post('issueSave',body,actor,status)
  const project=async()=>(await post('qeProjects',{},a)).rows.find(row=>row.project.id===id).project
  return {...fixture,writer,create,id,a,b,boss,manager,other,read,entry,request,send,project}
}

test('QE-02 transaction, exact receipts, cross-stage progress, repeat history, images, revocation',async t=>{
  const {a,b,boss,manager,other,id,read,query,post,entry,send,request,project,key,login,accounts}=await setup(t)
  const register=patch=>request({action:'create',entry:{...entry,...patch}})
  const first=register({images:[image]})
  for(const user of [boss,manager,other])await send(first,user,403)
  await read(manager,id,403)
  await send(register({images:[image,'data:image/png;base64,AA==']}),a,400)
  await send(register({models:[randomUUID()]}),a,422)
  await send(register({models:[entry.models[0],entry.models[0]]}),a,422)
  assert.equal((await read()).events.length,0)
  assert.equal((await query('select count(*)::int n from qe_issue_image')).rows[0].n,0)
  const [r,again]=await Promise.all([send(first),send(first)])
  assert.deepEqual(again,r)
  assert.equal(r.number,1)
  const receipt={id,key:first.key,cancel:false}
  assert.deepEqual(await post('issueReceipt',receipt,a),r)
  await send({...register({description:'冲突'}),key:first.key},a,409)
  const abort=register({})
  assert.equal((await post('issueReceipt',{id,key:abort.key,cancel:true},a)).state,'void')
  await send(abort,a,409)
  const concurrent=await Promise.all([send(register({})),send(register({}),b)])
  assert.deepEqual(concurrent.map(c=>c.number).sort(),[2,3])
  const record=(await read(b)).events[0]
  assert.deepEqual(record.entry.models.map(m=>m.id),entry.models)
  const photo={id,file:record.entry.images[0]}
  assert.equal((await post('issueImage',photo,b)).data,image)
  await post('issueImage',photo,other,403)
  const progress=(expected,book)=>request({action:'progress',issue:r.id,expected,description:'复测 '+expected,images:[]},book)
  await send(progress(1),b)
  const step={...ref(await project()),key:key()}
  await post('qeAdvance',step,a,409)
  await post('qeAdvanceOpen',{...step,confirmedOpen:2},a,409)
  await post('qeAdvanceOpen',{...step,confirmedOpen:3},a)
  await send(progress(2),a,409)
  const tr=await read()
  await send(progress(2,tr))
  const repeat=(expected,images=[])=>request({action:'repeat',issue:r.id,expected,entry:{...entry,description:'再次干涉 '+expected,images}},tr)
  await send(repeat(3,[photo.file]),b,422)
  const x=await send(repeat(3),b)
  assert.equal(x.ordinal,1)
  await send(repeat(3),a,409)
  const y=await send(repeat(4,[image]))
  assert.equal(y.ordinal,2)
  const find=async description=>(await post('issueSimilar',{id,description},a)).items.find(v=>v.issue===r.id)
  const original=await find(entry.description+'测'.repeat(3900))
  assert.equal(original.ordinal,0)
  assert.equal(original.phase,'FOT')
  const latest=await find('再次干涉 4')
  assert.equal(latest.ordinal,2)
  assert.equal(latest.phase,'TR')
  const p=await project()
  await post('qeUpdate',{...ref(p),key:key(),project:{...form(p),name:'改名后项目'}},a)
  const fresh=await login(accounts[1].phone,accounts[1].pass)
  const events=(await read(fresh)).events.filter(e=>e.issue===r.id)
  assert.deepEqual(events.map(e=>[e.action,e.ordinal,e.phase]),[
    ['create',0,'FOT'],['progress',0,'FOT'],['progress',0,'TR'],['repeat',1,'TR'],['repeat',2,'TR']])
  assert.equal(events[0].entry.description,entry.description)
  assert.notEqual(events[1].author,events[2].author)
  assert.equal((await post('issueImage',photo,fresh)).data,image)
  assert.deepEqual((await query('select ordinal,round_no from qe_occurrence where issue=$1 order by ordinal',[r.id])).rows.map(v=>v.round_no),[1,1,1])
  assert.equal((await post('issueProjects',{},a)).items[0].open,3)
  const next=await project()
  await post('qeUpdate',{...ref(next),key:key(),project:{...form(next),assist:[]}},a)
  await read(fresh,id,403)
  await post('issueImage',photo,fresh,403)
  await post('issueReceipt',{id,key:step.key,cancel:false},fresh,403)
  await send(progress(5,tr),fresh,403)
  assert.deepEqual(await send(first),r)
})

test('QE-02 field ownership, private layouts, versioned edits, drafts and visible-only matches',async t=>{
  const {a,b,boss,other,people,id,read,post,entry,send,request,create,key,writer,save,query}=await setup(t)
  const config={action:'settings',fields:[{label:'试制批次',active:true}],layoutVersion:0}
  await send(request(config),b,403)
  await send(request(config))
  const book=await read(b)
  const field=book.fields[0]
  const layout=[{name:field.id,width:123,visible:false},{name:'grade',width:87,visible:true}]
  const personal=request({action:'settings',layoutVersion:0,layout},book)
  await send(personal,b)
  assert.deepEqual((await read(b)).layout,layout)
  assert.deepEqual((await read(a)).layout,[])
  await send({...personal,key:key()},b,409)
  const data={...entry,values:{[field.id]:'T01'},images:[image]}
  const draft=await send(request({action:'draft',entry:data},book),b)
  const [privateDraft]=(await read(b)).drafts
  assert.equal((await read()).drafts.length,0)
  const file=privateDraft.entry.images[0]
  await post('issueImage',{id,file},a,403)
  assert.equal((await post('issueImage',{id,file},b)).data,image)
  const command=request({action:'create',entry:privateDraft.entry,draft:{id:draft.id,version:1}},book)
  await send(command,a,409)
  const r=await send(command,b)
  assert.equal((await read(b)).drafts.length,0)
  await post('issueImage',{id,file},b,403)
  const edit=request({action:'edit',issue:r.id,expected:1,entry:{...data,images:[],description:'侧板再次干涉'}},book)
  await send(edit)
  await send({...edit,key:key()},b,409)
  const toggle=async active=>send(request({...config,fields:[{...field,active}]},await read(boss)),boss)
  const privateSave=await send(request({action:'draft',entry:{...data,images:[],values:{[field.id]:'私人备注'}}},book),b)
  await toggle(false)
  const hidden=await read(b)
  const submitted=await send(request({action:'create',entry:{...hidden.drafts[0].entry,description:'摇臂松动'},
    draft:{id:privateSave.id,version:1}},hidden),b)
  assert.ok((await query('select retired_at from qe_issue_image where id=$1',[file])).rows[0].retired_at)
  assert.deepEqual((await read()).events[0].entry.values,{})
  await send(request({action:'create',entry},book),b,409)
  await toggle(true)
  assert.deepEqual((await read()).events.find(e=>e.issue===submitted.id).entry.values,{})
  assert.equal((await read()).events[0].entry.values[field.id],'T01')
  const second=await create(a,{name:'授权历史'})
  const denied=await create(other,{name:'保密项目',lead:people[4],assist:[]})
  for(const [user,project] of [[a,second],[other,denied]]){
    const fresh=await read(user,project)
    assert.equal(fresh.fields.length,0)
    const copy={...entry,description:'侧板再次干涉',models:[fresh.models[0].id]}
    await send(request({action:'create',entry:copy},fresh),user)
  }
  const search=()=>post('issueSimilar',{id,description:'侧板再次干涉'},b)
  assert.deepEqual((await search()).items.map(v=>v.project),[id,second])
  await post('issueSimilar',{id,description:entry.description},boss,403)
  await read(b,denied,403)
  const wrong=request({action:'progress',issue:r.id,expected:2,description:'跨项目',images:[]},await read(a,second))
  await send(wrong,a,409)
  await save({...writer,version:2,members:writer.members.filter(m=>m.person!==people[1])})
  await post('issueReceipt',{id,key:command.key,cancel:false},b,403)
  await send(command,b,403)
  await post('issueSimilar',{id,description:entry.description},b,403)
})
