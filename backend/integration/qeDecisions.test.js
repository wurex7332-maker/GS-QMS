import test from 'node:test'
import assert from 'node:assert/strict'
import {decisionFixture,check,form,image} from './qeDecisionFixture.js'
test('QE-04 single submission rolls back both records, rechecks the same grant and seals the closed occurrence',async t=>{
  const {query,submit,target,request,a,b,boss,manager,other,one,post,read,list,ref,allow,entry,issue,issueSave,send,cmd,sample,save,seats}=await decisionFixture(t)
  const action=request(2,check(target,{close:true}))
  const lookup={...ref,key:action.key,cancel:false}
  for(const user of [one.session,boss,manager,other])await submit(action,user,403)
  assert.equal((await post('myAccessV4',{},a)).items.find(i=>i.area==='verify').count,1)
  await allow(['view'])
  await save({...sample(seats[0]),profile:'qe',features:[{area:'verify',ops:['view','close']}]})
  await submit(action,a,403)
  assert.equal((await list())[0].canVerify,false)
  await allow()
  await submit(request(2,check(target,{evidence:' '})),a,400)
  await query(`create function deny_close() returns trigger language plpgsql as $$
    begin if NEW.action='close' then raise exception 'rollback test';end if; return NEW;end $$;
    create trigger reject_closure before insert on qe_decision_event for each row execute function deny_close()`)
  await submit(action,a,500)
  assert.equal((await post('verifyReceipt',lookup,a)).state,'unknown')
  for(const name of ['qe_decision_event','qe_decision_request','qe_decision_image']){
    assert.equal((await query('select count(*)::int n from '+name)).rows[0].n,0)
  }
  await query('drop trigger reject_closure on qe_decision_event')
  const [r,again]=await Promise.all([submit(action),submit(action)])
  assert.deepEqual(r,again)
  assert.equal(r.events.length,2)
  assert.deepEqual(await post('verifyReceipt',lookup,a),r)
  await submit({...action,change:check(target)},a,409)
  const record=(await read(b)).decisions[0]
  assert.equal(record.closed,true)
  assert.deepEqual(record.events.map(e=>e.action),['verify','close'])
  assert.equal(record.events[0].body.verifier,'试验人员')
  assert.notEqual(record.events[0].author,record.events[0].body.verifier)
  assert.equal(record.events[1].body.basis[0].verification,record.events[0].id)
  const photo={...ref,file:record.events[0].body.images[0]}
  assert.equal((await post('verifyImage',photo,b)).data,image)
  await post('verifyImage',photo,one.session,403)
  assert.deepEqual(await list(),[])
  assert.equal((await post('myAccessV4',{},a)).items.find(i=>i.area==='verify').count,0)
  assert.equal((await post('issueProjects',{},a)).items[0].open,0)
  assert.equal((await post('measureTasks',{},one.session)).items.length,0)
  await issueSave({action:'repeat',entry,expected:4,issue},b,409)
  await issueSave({action:'progress',description:'不允许',images:[],expected:4,issue},b,409)
  await send(cmd(4,{action:'save',form}),b,409)
  await submit(request(4,{action:'close'}),b,409)
  await allow(['view'])
  await post('verifyReceipt',lookup,a,403)
  assert.deepEqual(await post('verifyOutcome',{key:action.key,cancel:false},a),{settled:true})
})
test('QE-04 multi-measure evidence tracks substantive versions, no temporary or ambiguous closure',async t=>{
  const {submit,request,send,cmd,target,one,b,read,list,post,ref,query}=await decisionFixture(t)
  const create={action:'save',form:{...form,actual:'2026-01-02'},owner:{ref:one.ref}}
  const another=(await send(cmd(2,create))).target
  await submit(request(3,check(target,{close:true})),b,422)
  await submit(request(3,check(another,{result:'暂时控制'})),b)
  await submit(request(4,check(target)),b)
  await submit(request(5,{action:'close'}),b,422)
  let row=(await read()).decisions[0]
  assert.equal(row.status,'暂时控制')
  assert.match(row.block,/02/)
  const pe=await post('measureTasksV2',{},one.session)
  assert.equal(pe.items[0].timing.status,'暂时控制')
  assert.ok(!JSON.stringify(pe).includes('负载收线复测'))
  await submit(request(5,check(another,{result:'改善无效'})),b)
  assert.equal((await read()).decisions[0].status,'改善中')
  await submit(request(6,check(another)),b)
  assert.equal((await list())[0].group,'待确认结案')
  await send(cmd(7,{...create,target:another,form:{...create.form,note:'补图',due:'2026-12-15',images:[image]}}))
  assert.equal((await read()).decisions[0].status,'待结案')
  const old=request(8,{action:'close'})
  await send(cmd(8,{...create,target:another,form:{...create.form,cause:'改原因',due:'2026-12-15'}}))
  await submit(old,b,409)
  row=(await read()).decisions[0]
  assert.equal(row.steps[1].stale,true)
  await submit(request(9,{action:'close'}),b,422)
  await send(cmd(9,{action:'replace',target:another,replacement:target,reason:'以主措施为准'}))
  assert.equal((await read()).decisions[0].status,'待结案')
  const signed=(await read()).decisions[0].events.find(e=>e.target===target)
  const original=(await query('select account from qe_decision_event where id=$1',[signed.id])).rows[0].account
  await query('update qe_decision_event set account=$2 where id=$1',[signed.id,one.seat.account])
  await submit(request(10,{action:'close'}),b,422)
  assert.equal((await read()).decisions[0].steps[0].stale,true)
  await query('update qe_decision_event set account=$2 where id=$1',[signed.id,original])
  const close=request(10,{action:'close'})
  const result=await submit(close,b)
  assert.equal(result.closed,true)
  await post('verifyReceipt',{...ref,key:close.key,cancel:false},one.session,403)
  assert.equal((await read()).decisions[0].events.at(-1).body.basis.length,1)
})
test('QE-04 one booking survives either verification order, receipts, replanning and cancellation',async t=>{
  const {submit,request,send,cmd,target,one,a,b,read,list,post,ref,query}=await decisionFixture(t)
  const next=(await read()).future
  const second=(await send(cmd(2,{action:'save',form:{...form,actual:'2026-01-02'},owner:{ref:one.ref}}))).target
  const reserve=check(target,{result:'暂时控制',next:next[0].id})
  const records=async()=> (await query('select phase,event from qe_decision_reservation where issue=$1',[ref.issue])).rows
  let version=3
  for(const reverse of [false,true]){
    const actions=[reserve,check(second)]
    let held
    for(const change of reverse?actions.reverse():actions){
      const order=request(version++,change),actor=change.target===target?a:b
      const receipt=await submit(order,actor)
      if(change===reserve)held=receipt.events[0]
      assert.deepEqual(await submit(order,actor),receipt)
      assert.deepEqual(await post('verifyReceipt',{...ref,key:order.key,cancel:false},actor),receipt)
    }
    assert.deepEqual(await records(),[{phase:next[0].id,event:held}])
    const queue=await list(b)
    assert.equal(queue.length,1)
    assert.equal(queue[0].group,'后续阶段验证')
    assert.deepEqual(queue[0].participants,['测试2','项目测试1'])
    const revised=await submit(request(version++,{action:'plan',phase:next[1].id,verifier:'复测员',reason:'样件延期'}),b)
    assert.deepEqual(await records(),[{phase:next[1].id,event:revised.events[0]}])
    const cancel=request(version++,{action:'cancel',reason:'调整验证批次'})
    const done=await submit(cancel)
    assert.deepEqual(await post('verifyReceipt',{...ref,key:cancel.key,cancel:false},a),done)
    assert.deepEqual(await records(),[])
    assert.equal((await read()).decisions[0].events.at(-1).body.reason,'调整验证批次')
    assert.deepEqual(await list(),[])
  }
})
test('QE-04 queue, delay, resume, reservation and actual stage transition; no stale scheduling',async t=>{
  const {submit,request,target,a,b,post,read,list,key,id,entry,issue,cmd,send,query,one}=await decisionFixture(t)
  const first=(await read()).future[0]
  const delay={action:'delay',resume:'2999-01-01',verifier:'试验员',reason:'等待样品'}
  const plan={action:'plan',phase:first.id,verifier:'试验员',reason:'下一阶段试制'}
  await submit(request(2,{...delay,resume:'2001-01-01'}),a,422)
  await submit(request(2,delay))
  assert.equal((await list())[0].group,'延期验证')
  await submit(request(3,{action:'resume',reason:'样品已到'}),b)
  assert.equal((await list())[0].group,'当前待验证')
  await submit(request(4,plan))
  assert.equal((await list())[0].group,'后续阶段验证')
  const p=(await post('qeProjects',{},a)).rows[0].project
  const edit={...p,phases:p.phases.filter(v=>v.id!==first.id).map(({id,name,target})=>({id,name,target})),models:p.models.map(({id,name})=>({id,name}))}
  for(const k of ['id','version','stageVersion','membersVersion','current'])delete edit[k]
  const step={id,version:1,membersVersion:1,stageVersion:1}
  await post('qeUpdate',{...step,key:key(),project:edit},a,409)
  const changes=p.phases.map(({id,name,target})=>({id,name,target}))
  const renamed=[changes[0],{...changes[2],name:changes[1].name},{...changes[1],name:'试产二'},changes[3]]
  await post('qeUpdate',{...step,key:key(),project:{...edit,phases:renamed}},a)
  const adjusted=(await list())[0]
  assert.equal(adjusted.plannedId,first.id)
  assert.equal(adjusted.planned,'试产二')
  assert.equal((await read()).decisions[0].events.at(-1).body.phaseName,first.name)
  await submit({...request(5,{action:'cancel',reason:'取消本次预约'}),projectVersion:2})
  assert.equal((await list())[0].group,'当前待验证')
  await submit({...request(6,{...plan,phase:renamed[1].id}),projectVersion:2},b)
  await post('qeAdvanceOpen',{...step,version:2,stageVersion:adjusted.projectVersion,key:key(),confirmedOpen:1},a)
  assert.equal((await list())[0].group,'当前待验证')
  assert.equal((await read()).decisions[0].plannedBy,'试验员')
  assert.equal((await list())[0].verifier,'试验员')
  await submit(request(7,check(target)),a,409)
  await submit({...request(7,check(target)),projectVersion:3})
  const book=await read()
  await post('issueSave',{...step,version:3,stageVersion:book.stageVersion,fieldsVersion:0,key:key(),
    change:{action:'repeat',issue,expected:8,entry}},a)
  const last=(await read()).decisions.at(-1)
  assert.equal(last.ordinal,1)
  assert.equal(last.status,'待分析')
  assert.deepEqual(last.events,[])
  await submit({...request(9,{action:'close'}),projectVersion:3},b,409)
  assert.equal((await list()).length,0)
  const add={action:'save',owner:{ref:one.ref},form:{...form,actual:'2026-01-02'}}
  const saveMeasure=(v,c)=>send({...cmd(v,c),ordinal:1,projectVersion:3})
  const saveDecision=(v,c)=>submit({...request(v,c),ordinal:1,projectVersion:3})
  const created=await saveMeasure(9,add)
  await saveDecision(10,plan)
  const reserved=async()=>(await query('select 1 from qe_decision_reservation where issue=$1',[issue])).rowCount
  assert.equal(await reserved(),1)
  await saveMeasure(11,{action:'cancel',target:created.target,reason:'不再执行'})
  assert.equal(await reserved(),0)
  const m2=await saveMeasure(12,add)
  assert.equal((await list())[0].group,'当前待验证')
  await saveDecision(13,delay)
  await saveMeasure(14,{action:'cancel',target:m2.target,reason:'不再执行'})
  const m3=await saveMeasure(15,add)
  assert.equal((await list())[0].group,'当前待验证')
  const race=await Promise.allSettled([saveDecision(16,check(m3.target,{close:true})),
    send({...cmd(16,{...add,target:m3.target,form:{...add.form,plan:'换模'}}),ordinal:1,projectVersion:3},b)])
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(race.find(r=>r.status==='rejected').reason.actual,409)
})
