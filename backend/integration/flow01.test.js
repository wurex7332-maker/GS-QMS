import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {initialSetup} from './initialSetup.js'
import {emptyDraft} from '../dist/draftContract.js'
const status=authStatus=>({authStatus})
const request={kind:'request',reason:'',roster:'0'.repeat(64)}
const self={kind:'self',result:'接受入库',note:''}

test('FLOW-01 formal routes: direct, deferred, takeover, pinned tasks, recovery and rollback',async t=>{
  const x=await initialSetup(t)
  const {a,b,c,d,call,post,query,key}=x
  const invoke=async(user,cmd)=>cmd?call(user,'cancel' in cmd?'flowReceipt':'flowApply',cmd):
    (await call(user,'flowTasks')).items
  await post('templatePublish',x.create(),a.session)
  const {record}=await post('templateReadV2',{code:'IN-100'},a.session)
  const start=(number,user=a)=>x.start(user,number,'虚构供货甲',record.code)
  function inspection(startId,expected=0){
    const body=emptyDraft(record)
    body.points[0].values=['0.0300','0.02','0.01','0.01','0.01']
    Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
    body.decision='不合格'
    return {startId,expected,body}
  }
  const count=async table=>Number((await query('select count(*) from '+table)).rows[0].count)
  const permitted=async u=>(await call(u,'myAccessV4')).items.find(i=>i.area==='ledger').ops
  assert.ok((await permitted(a)).includes('inspect'))
  assert.ok(!(await permitted(c)).includes('inspect'))
  const first=inspection(await start('F01-001'))
  const send={key:key(),initial:first,intent:request}
  await assert.rejects(invoke(a,send),status(409))
  for(const table of ['iqc_batch','iqc_initial_report','iqc_initial_receipt','iqc_flow_event','iqc_flow_task','iqc_flow_receipt'])
    assert.equal(await count(table),0)

  // No seats are needed for an ordinary deferred submission.
  const deferred=await call(a,'initialSubmit',{key:key(),...first})
  const original=await call(a,'initialRead',{id:deferred.id})
  const act=(intent,expected=0)=>({report:deferred.id,key:key(),expected,intent})
  await assert.rejects(invoke(c,act(self)),status(403))
  await assert.rejects(invoke(b,act(self)),status(403))
  await assert.rejects(invoke(b,act({kind:'take'})),status(403))
  await assert.rejects(invoke(a,act(request)),status(409))
  const grant=async(seat,role,report=null)=>{
    const m=role.members[0],id=randomUUID()
    await query(`insert into iqc_flow_duty(id,seat,site,code_key,person,account,binding,role_id,report,active,valid_from)
      values ($1,$2,'A','in-100',$3,$4,$5,$6,$7,true,now())`,[id,seat,m.person,m.account,m.binding,role.id,report])
    return id
  }
  await grant('take',b.role,deferred.id)
  const take=act({kind:'take'})
  const moved=await invoke(b,take)
  assert.equal(moved.version,1)
  assert.deepEqual(await invoke(b,take),moved)
  await assert.rejects(invoke(a,act(self,1)),status(403))
  await assert.rejects(invoke(b,act(self)),status(409))
  const result=await invoke(b,act(self,1))
  assert.equal(result.status,'待贴标')
  await assert.rejects(invoke(b,act(request,2)),status(409))
  assert.equal(await count('iqc_flow_task'),0)
  assert.deepEqual(await call(a,'initialRead',{id:deferred.id}),original)
  assert.deepEqual(await call(b,'initialRead',{id:deferred.id}),original)
  const trail=await call(b,'flowStatus',{report:deferred.id})
  assert.deepEqual(trail.history.map(e=>e.action),['take','self'])
  assert.equal(trail.effective,self.result)
  assert.equal(trail.status,'待贴标')
  await assert.rejects(call(a,'draftRead',{id:result.batch}),status(409))
  const {rows:[event]}=await query('select * from iqc_flow_event where request_id=$1',[result.requestId])
  assert.equal(event.result,self.result)
  assert.equal(event.actor,b.role.members[0].person)
  assert.equal(event.note,'')

  const direct={key:key(),initial:inspection(await start('F01-002')),intent:self}
  const done=await invoke(a,direct)
  assert.equal(done.status,'待贴标')
  assert.deepEqual(await invoke(a,{key:direct.key,cancel:false}),done)
  await assert.rejects(invoke(a,{...direct,intent:request}),status(409))
  assert.equal((await call(a,'initialRead',{id:done.report})).decision,'不合格')

  const signer=async(user,profile)=>{
    const role={...user.role,name:'虚构席位 '+profile,profile,id:randomUUID(),version:0,
      defaults:['item:IN-100'],features:[{area:'reports',ops:['view','sign']}]}
    await x.configure(role)
    return grant(profile,role)
  }
  await x.object({}, {keys:['item:IN-100'],names:{'item:IN-100':'试验轴'}})
  await signer(d,'engineering')
  const startId=await start('F01-003')
  const initial=inspection(startId)
  const proposal={...initial,key:key(),plan:{kind:'self',result:'加工',note:''}}
  const saved=await call(a,'flowDraftSave',proposal)
  assert.deepEqual(await call(a,'flowDraftSave',proposal),saved)
  await assert.rejects(call(a,'flowDraftSave',{...proposal,plan:{...proposal.plan,result:'挑选'}}),status(409))
  assert.deepEqual((await call(a,'flowDraftRead',{id:saved.id})).plan,proposal.plan)
  const load=await call(c,'draftTargets',{id:saved.id})
  assert.equal(load.items.find(g=>g.person===b.role.members[0].person).load,1)
  assert.equal(await count('iqc_flow_task'),0)
  const combined={initial:{...initial,expected:saved.version},intent:request,key:key()}
  await assert.rejects(invoke(a,combined),status(409))
  const qe=await signer(b,'qe')
  const scoped=(await post('roleOptionsV4',{},x.admin)).roles.find(r=>r.name==='虚构席位 qe')
  const batchScope='batch:'+saved.id
  await x.object({}, {keys:[batchScope],names:{[batchScope]:'虚构指定批次'}})
  const changed=await x.configure({...scoped,defaults:[batchScope]})
  const another=await start('F01-OTHER')
  assert.equal((await call(a,'flowOptions',{startId:another})).ready,false)
  const prepared=await call(a,'flowOptions',{startId})
  assert.ok(prepared.ready&&prepared.allowed)
  assert.equal(prepared.qe,b.name)
  assert.equal(prepared.engineering,d.name)
  await assert.rejects(invoke(a,combined),status(409))
  combined.intent={...request,roster:prepared.roster}
  await query("alter table iqc_flow_task add constraint failed_seat check(seat<>'qe') not valid")
  await assert.rejects(invoke(a,combined),status(500))
  assert.equal(await count('iqc_flow_task'),0)
  assert.equal(await count('iqc_initial_report'),2)
  assert.deepEqual((await call(a,'draftRead',{id:saved.id})).body,initial.body)
  await query('alter table iqc_flow_task drop constraint failed_seat')
  const [sent,again]=await Promise.all([invoke(a,combined),invoke(a,combined)])
  assert.deepEqual(sent,again)
  assert.equal(sent.status,'待签核')
  assert.equal(await count('iqc_flow_task'),2)
  assert.equal(await count('iqc_initial_report'),3)
  for(const [user,seat] of [[d,'engineering'],[b,'qe']]){
    const tasks=await invoke(user)
    assert.equal(tasks.length,1)
    assert.equal(tasks[0].seat,seat)
    assert.equal(tasks[0].source,sent.requestId)
    assert.equal(tasks[0].report,sent.report)
    assert.equal(tasks[0].batch,sent.batch)
    assert.equal((await call(user,'initialRead',{id:sent.report})).decision,'不合格')
    assert.equal((await call(user,'flowStatus',{report:sent.report})).assigned.length,2)
  }
  assert.equal((await query("select count(*)::int n from auth_commit where operation='flowApply' and request_id=$1",[sent.requestId])).rows[0].n,1)
  assert.deepEqual(await invoke(a),[])
  await query('update iqc_flow_duty set active=false where id=$1',[qe])
  assert.deepEqual(await invoke(b),[])
  await assert.rejects(call(b,'initialRead',{id:sent.report}),status(403))
  assert.equal((await invoke(d)).length,1)
  assert.equal(await count('iqc_flow_task'),2)
  await x.configure({...scoped,version:changed.version})
  const late=await call(a,'initialSubmit',{key:key(),...inspection(await start('F01-004'))})
  const separate={report:late.id,expected:0,intent:request,key:key()}
  await assert.rejects(invoke(a,separate),status(409))
  await query('update iqc_flow_duty set active=true where id=$1',[qe])
  separate.intent={...request,roster:(await call(a,'flowOptions',{report:late.id})).roster}
  const competing=await Promise.allSettled([invoke(a,separate),invoke(a,{...separate,key:key()})])
  assert.equal(competing.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(competing.find(r=>r.status==='rejected').reason.authStatus,409)
  assert.equal(await count('iqc_flow_task'),4)
  const pending=await invoke(d)
  assert.equal(pending.length,2)
  assert.ok(pending.some(r=>r.report===late.id&&r.seat==='engineering'))
  await assert.rejects(invoke(b,{report:late.id,expected:1,key:key(),intent:{kind:'take'}}),status(403))
  await query('update iqc_flow_duty set active=false where id=$1',[qe])
  assert.deepEqual(await invoke(b),[])
  assert.equal((await invoke(d)).length,2)
  const ownStart=await start('F01-LEADER',c)
  assert.equal((await call(c,'flowOptions',{startId:ownStart})).allowed,false)
  const ownBody=inspection(ownStart)
  await assert.rejects(invoke(c,{initial:ownBody,key:key(),intent:self}),status(403))
  const only=await call(c,'initialSubmit',{key:key(),...ownBody})
  assert.equal(only.status,'待处置')
  await assert.rejects(invoke(c,{report:only.id,key:key(),expected:0,intent:self}),status(403))
  const cancelled=key()
  assert.equal((await invoke(a,{key:cancelled,cancel:true})).state,'void')
  await assert.rejects(invoke(a,{...direct,key:cancelled}),status(409))
  await x.configure({...a.role,members:[]})
  await assert.rejects(invoke(a,{key:direct.key,cancel:false}),status(403))
  await assert.rejects(invoke(a,{key:cancelled,cancel:true}),status(403))
})
