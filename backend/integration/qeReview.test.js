import test from 'node:test'
import assert from 'node:assert/strict'
import {decisionFixture,check,form,image} from './qeDecisionFixture.js'

const pass={action:'reviewPass',reason:'样件通过复测',images:[image]}
const cancel={action:'reviewCancel',reason:'复查计划调整',images:[]}
const reopen={action:'reopen',confirmed:true,reason:'负载下再次擦碰',images:[image]}
async function closed(t){
  const x=await decisionFixture(t)
  const {issue,id,post,submit,request,target,a,query}=x
  const head=async()=> (await query('select * from qe_issue where id=$1',[issue])).rows[0]
  const read=(user=a)=>post('issueReadV4',{id},user)
  const act=(data,user=a,status=200)=>post('reviewSave',data,user,status)
  const plan=(phase,reason='等待复样')=>({action:'reviewPlan',phase,reason,images:[]})
  await act(request(2,reopen),a,409)
  await submit(request(2,check(target,{close:true})))
  return {...x,head,read,act,plan}
}
test('QE-05 booking identity, reschedule, cancel and pass preserve the original close and round',async t=>{
  const {read,act,plan,head,a,b,request,list,post,id,key,issue,ref,query}=await closed(t)
  const initial=await head(),book=await read(),first=book.future[0]
  const phase=first.id
  await act(request(4,pass),a,422)
  await act(request(4,cancel),a,422)
  await act(request(4,plan(phase,'  ')),a,400)
  await act(request(4,plan(null)),a,400)
  await act(request(4,plan(phase)))
  assert.equal((await list(b))[0].group,'已结案待复查')
  await act(request(5,pass),a,422)
  await act(request(5,plan(book.current.id,'')),a,400)
  await act(request(5,plan(book.current.id)),b)
  assert.equal((await list())[0].planned,'FOT')
  await act(request(6,cancel))
  assert.deepEqual(await list(),[])
  await act(request(7,plan(phase)))
  const project=(await post('qeProjects',{},a)).rows[0].project
  const change={...project,phases:project.phases.map(({id,name,target})=>({id,name,target})),models:project.models.map(({id,name})=>({id,name}))}
  for(const k of ['id','version','stageVersion','membersVersion','current'])delete change[k]
  const step={id,membersVersion:1,version:1,stageVersion:1}
  await post('qeUpdate',{...step,key:key(),project:{...change,phases:change.phases.filter(x=>x.id!==phase)}},a,409)
  change.phases[1].name='第二轮试制'
  await post('qeUpdate',{...step,key:key(),project:change},a)
  assert.equal((await list())[0].planned,'第二轮试制')
  await post('qeAdvanceOpen',{...step,version:2,stageVersion:2,key:key(),confirmedOpen:0},a,400)
  await post('qeAdvance',{...step,version:2,stageVersion:2,key:key()},a)
  const before=await read()
  assert.equal(before.decisions[0].events.at(-1).body.phaseName,first.name)
  assert.equal(before.decisions[0].plannedName,'第二轮试制')
  await act(request(8,pass),a,409)
  const data={...request(8,pass),projectVersion:3}
  const r=await act(data,b)
  assert.equal(r.closed,true)
  assert.deepEqual(await act(data,b),r)
  const after=await head()
  assert.deepEqual(after,{...initial,version:9})
  assert.deepEqual(await list(),[])
  const final=await read()
  assert.equal(final.events.length,1)
  assert.equal(final.decisions[0].status,'已结案')
  const photo=final.decisions[0].events.at(-1).body.images[0]
  assert.equal((await post('verifyImage',{...ref,file:photo},a)).data,image)
  await post('issueImage',{id,file:photo},b,403)
  assert.equal((await query('select * from qe_decision_reservation where issue=$1',[issue])).rowCount,0)
})
test('QE-05 only an authorized explicit recurrence creates a new round, repeated delivery preserves the original evidence',async t=>{
  const x=await closed(t)
  const {read,act,head,a,b,request,post,id,issue,ref,allow,plan,list,query,save,sample,seats,other,manager,one,issueSave,entry,send,cmd,submit,key}=x
  const old=await read(),next=old.future[0].id
  await act(request(4,plan(next)))
  const task=request(5,reopen)
  for(const user of [other,manager,one.session])await act(task,user,403)
  await act(request(5,{...reopen,confirmed:false}),a,400)
  await act(request(5,{...reopen,reason:' '}),a,400)
  await act(request(5,{...reopen,entry}),a,400)
  await allow([])
  await act(task,a,403)
  await save({...sample(seats[0]),profile:'qe',features:[{area:'verify',ops:['view','close']}]})
  await act(task,a,403)
  await allow(['view','close'],['view'])
  await issueSave({action:'progress',description:'禁止越权',issue,expected:5,images:[]},a,403)
  await query("update qe_decision_event set round_no=2 where action='verify' and issue=$1",[issue])
  await act(task,a,409)
  await query("update qe_decision_event set round_no=1 where action='verify' and issue=$1",[issue])
  const prior=await head()
  await query(`create function reject_repeat() returns trigger language plpgsql as $$
    begin raise exception 'rollback';end $$;
    create trigger reject_repeat before insert on qe_occurrence for each row execute function reject_repeat()`)
  await act(task,a,500)
  assert.deepEqual(await head(),prior)
  assert.equal((await list())[0].plannedId,next)
  assert.equal((await post('verifyReceipt',{...ref,key:task.key,cancel:false},a)).state,'unknown')
  await query('drop trigger reject_repeat on qe_occurrence')
  const [first,again]=await Promise.all([act(task),act(task)])
  assert.deepEqual(first,again)
  assert.equal(first.closed,false)
  assert.deepEqual(await post('verifyReceipt',{...ref,key:task.key,cancel:false},a),first)
  await act(request(5,reopen),b,409)
  await act({...task,change:{...reopen,reason:'另一情况'}},a,409)
  await act(request(7,reopen),a,409)
  assert.deepEqual(await list(),[])
  const after=await read()
  const snapshot=await head()
  assert.deepEqual(snapshot,{...prior,occurrence:1,round_no:2,version:7,closed_at:null})
  assert.equal(after.events[1].entry.description,reopen.reason)
  assert.deepEqual(after.events[1].entry.images,[])
  assert.deepEqual(after.decisions[0].events.slice(0,2),old.decisions[0].events)
  assert.equal(after.decisions[0].closed,true)
  assert.equal(after.decisions[1].status,'待分析')
  assert.equal(after.decisions[1].steps.length,0)
  const log=after.decisions[0].events.at(-1)
  assert.equal(log.action,'reopen')
  assert.equal(log.round,1)
  const photo={...ref,file:log.body.images[0]}
  assert.equal((await post('verifyImage',photo,b)).data,image)
  await post('verifyImage',{...photo,ordinal:1},a,403)
  await post('issueImage',{id,file:photo.file},a,403)
  assert.equal((await post('issueReadV3',{id},a)).decisions[0].events.length,2)
  await allow([])
  await post('verifyImage',photo,a,403)
  await act(task,a,403)
  await post('verifyReceipt',{...ref,key:task.key,cancel:false},a,403)
  assert.equal((await read()).decisions[0].events.length,0)
  await allow()
  await submit({...request(7,{action:'close'}),ordinal:1},a,422)
  await issueSave({action:'progress',issue,expected:7,description:'跟进不占号',images:[]},a)
  await issueSave({action:'repeat',issue,expected:8,entry},b)
  const action={action:'save',form:{...form,actual:'2026-01-01'},owner:{ref:one.ref}}
  const m=await send({...cmd(9,action),ordinal:2})
  await submit({...request(10,check(m.target,{close:true})),ordinal:2},b)
  assert.deepEqual((await query('select ordinal,round_no from qe_occurrence where issue=$1 order by ordinal',[issue])).rows,
    [{ordinal:0,round_no:1},{ordinal:1,round_no:2},{ordinal:2,round_no:2}])
  assert.equal((await read()).decisions[2].events.at(-1).round,2)
  const later={...request(12,reopen),ordinal:2}
  const compete=await Promise.allSettled([act(later,a),act({...later,key:key()},b)])
  assert.equal(compete.filter(c=>c.status==='fulfilled').length,1)
  assert.match(compete.find(c=>c.status==='rejected').reason.message,/409/)
  assert.equal((await head()).round_no,3)
  assert.equal((await head()).occurrence,3)
  assert.deepEqual(await act(task),first)
})
