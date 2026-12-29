import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {qeFixture} from './qeFixture.js'
const ref=({id,version,stageVersion,membersVersion})=>({id,version,stageVersion,membersVersion})
const edit=({name,group,spec,engineer,lead,assist,categories,models,phases})=>({
  name,group,spec,engineer,lead,assist,categories,models:models.map(({id,name})=>({id,name})),
  phases:phases.map(({id,name,target})=>({id,name,target}))})

test('QE-01 real transaction, versions, model and phase identity, revocation and receipts',async t=>{
  const {accounts,people,key,post,query,role,save,draft,login}=await qeFixture(t)
  const [qe,assist,,manager,outside]=accounts.map(a=>a.session)
  const create={key:key(),project:draft}
  const list=async actor=>(await post('qeProjects',{},actor)).rows
  const [r,again]=await Promise.all([1,2].map(()=>post('qeCreate',create,qe)))
  assert.deepEqual(r,again)
  assert.equal((await list(qe)).length,1)
  assert.equal((await list(manager))[0].edit,false)
  assert.equal((await list(outside)).length,0)
  await post('qeHistory',{id:r.id},outside,403)
  await post('qeCreate',{key:key(),project:{...draft,lead:people[4]}},qe,403)
  await post('qeCreate',{key:key(),project:{...draft,assist:[people[2]]}},qe,403)
  await post('qeCreate',{key:key(),project:{...draft,assist:[draft.lead]}},qe,400)
  const current=async()=>(await list(qe)).find(x=>x.project.id===r.id).project
  const p=await current()
  assert.equal(p.spec,'05')
  assert.equal(p.models.length,2)
  assert.equal((await list(assist))[0].edit,false)
  const cmd={key:key(),...ref(p)}
  for(const user of [manager,outside,assist])await post('qeAdvance',cmd,user,403)
  await post('qeUpdate',{...cmd,project:{...edit(p),lead:people[4]}},qe,403)
  await post('qeUpdate',{...cmd,project:{...edit(p),assist:[]}},assist,403)
  const update=edit(p)
  update.name='中文改名'
  update.models[0].name='甲改'
  update.phases[2].target='2027-04-01'
  update.phases.splice(2,0,{name:'TR2',target:'2027-03-01'})
  await post('qeUpdate',{...cmd,project:update},qe)
  const revised=await current()
  assert.equal(revised.models[0].id,p.models[0].id)
  assert.equal(revised.models[0].original,'甲')
  assert.equal(revised.phases[3].id,p.phases[2].id)
  assert.equal(revised.membersVersion,p.membersVersion)
  assert.equal(revised.stageVersion,2)
  await post('qeAdvance',{...cmd,key:key()},qe,409)
  const step={...ref(revised),key:key()}
  const results=await Promise.all([1,2].map(()=>post('qeAdvance',step,qe)))
  assert.deepEqual(results[0],results[1])
  const next=await current()
  assert.equal(next.current,1)
  assert.match(next.phases[0].end,/^\d{4}-\d\d-\d\d$/)
  const modify=(patch,status)=>post('qeUpdate',{...ref(next),key:key(),project:{...edit(next),...patch}},qe,status)
  await modify({phases:edit(next).phases.slice(1)},409)
  await query('insert into qe_phase_reservation values($1,$2,$3)',[randomUUID(),p.id,next.phases[4].id])
  await modify({phases:edit(next).phases.slice(0,4)},409)
  await modify({assist:[]},200)
  assert.equal((await list(assist)).length,0)
  await post('qeHistory',{id:p.id},assist,403)
  const history=await post('qeHistory',{id:p.id},qe)
  assert.equal(history.events.length,4)
  assert.equal(history.events.at(-1).snapshot.name,draft.name)
  const fresh=await login(accounts[0].phone,accounts[0].pass)
  assert.equal((await list(fresh))[0].project.name,'中文改名')
  await post('qeCreate',{...create,key:key()},qe)
  assert.equal((await list(qe)).length,2)
  await save({...role,version:1,members:role.members.slice(1)})
  await post('qeCreate',create,qe,403)
  await post('qeReceipt',{key:create.key,cancel:false},qe,403)
})

test('QE-01 supervisor assignments follow explicit team authority, revalidate old roles and direct requests',async t=>{
  const {accounts,people,key,post,query,draft,save,role,supervisor}=await qeFixture(t)
  const [qe,assist,boss,,outside]=accounts.map(a=>a.session)
  const create={key:key(),project:{...draft,spec:'075-L'}}
  const p=await post('qeCreate',create,boss)
  const list=async actor=>(await post('qeProjects',{},actor)).rows
  const first=(await list(qe))[0].project
  assert.equal(first.spec,'075-L')
  const detail=await post('myAccessV3',{},boss)
  assert.deepEqual(detail.items.find(i=>i.area==='projects').ops,['view','add','edit'])
  const unknown={...draft,lead:people[4],assist:[]}
  await post('qeCreate',{project:unknown,key:key()},boss,403)
  await post('qeCreate',{project:unknown,key:key()},outside)
  assert.equal((await list(boss)).length,1)
  assert.equal((await list(qe))[0].supervised,false)
  assert.equal((await list(boss))[0].supervised,true)
  const change={key:key(),...ref(first),project:{...edit(first),lead:people[1],assist:[]}}
  await post('qeUpdate',change,boss)
  assert.equal((await list(qe)).length,0)
  await post('qeAdvance',{key:key(),...ref(first)},qe,403)
  const now=(await list(assist))[0].project
  assert.equal(now.membersVersion,2)
  const history=await post('qeHistory',{id:p.id},boss)
  assert.equal(history.events[0].snapshot.lead,people[1])
  assert.equal(history.events[1].snapshot.lead,people[0])
  const step={key:key(),...ref(now)}
  await post('qeAdvance',step,boss)
  await post('qeUpdate',{key:key(),...ref(now),project:edit(now)},assist,409)
  await query('delete from qe_team_authority')
  await post('qeAdvance',step,boss,403)
  await post('qeReceipt',{key:step.key,cancel:false},boss,403)
  await save({...supervisor,version:1,members:[{...supervisor.members[0],limit:['project:'+p.id]}]})
  assert.equal((await list(boss)).length,1)
  assert.equal((await post('qeProjects',{},boss)).assign,false)
  assert.equal((await list(boss))[0].supervised,true)
  await query("update role_template set body=jsonb_set(body,'{members,1,until}',to_jsonb('2001-01-01T00:00:00.000Z'::text)) where id=$1",[role.id])
  await post('qeProjects',{},assist,403)
  await query('update auth_account set enabled=false where person=$1',[people[2]])
  await post('qeAdvance',step,boss,401)
})

test('QE-01 one role must cover both action and project, simultaneous writes cannot overwrite',async t=>{
  const {accounts,people,key,post,query,role,save,draft,sample,seats}=await qeFixture(t)
  const [qe,,boss]=accounts.map(a=>a.session)
  const make=()=>post('qeCreate',{project:{...draft,models:[{name:'同名'},{name:'同名'}]},key:key()},qe)
  const a=await make(),b=await make()
  const list=async()=>(await post('qeProjects',{},qe)).rows
  const [first,second]=await list()
  assert.notEqual(a.id,b.id)
  assert.equal(new Set([...first.project.models,...second.project.models].map(m=>m.id)).size,4)
  const step={key:key(),...ref(first.project)}
  const changes={...step,key:key(),project:{...edit(first.project),group:'并发组'}}
  const pair=await Promise.allSettled([post('qeUpdate',changes,boss),post('qeAdvance',step,qe)])
  assert.equal(pair.filter(r=>r.status==='fulfilled').length,1)
  assert.match(pair.find(r=>r.status==='rejected').reason.message,/CONFLICT/)
  assert.equal((await query('select count(*)::int n from qe_event where project=$1',[a.id])).rows[0].n,2)
  await save({...role,version:1,members:[{...seats[0],limit:['project:'+a.id]},seats[1]]})
  await save({...sample(seats[0]),profile:'qe',features:[{area:'projects',ops:['view']}],members:[{...seats[0],limit:['project:'+b.id]}]})
  const visible=await list()
  assert.equal(visible.find(r=>r.project.id===b.id).edit,false)
  await post('qeAdvance',{key:key(),...ref(second.project)},qe,403)
  await post('qeOptions',{id:b.id},qe,403)
  assert.equal((await query('select count(*)::int n from qe_member where person=$1',[people[0]])).rows[0].n,2)
})

test('QE-01 failure after project insert rolls back, receipt recovery and void',async t=>{
  const {session,key,post,query,draft}=await qeFixture(t)
  const cmd={key:key(),project:draft}
  await query("alter table qe_event add constraint fail_test check(action <> 'qeCreate')")
  await post('qeCreate',cmd,session,500)
  for(const table of ['qe_event','qe_project','qe_member','qe_phase_ref','original_ref'])
    assert.equal((await query('select * from '+table)).rowCount,0)
  await query('alter table qe_event drop constraint fail_test')
  assert.equal((await post('qeReceipt',{key:cmd.key,cancel:false},session)).state,'unknown')
  assert.equal((await post('qeReceipt',{key:cmd.key,cancel:true},session)).state,'void')
  await post('qeCreate',cmd,session,409)
  cmd.key=key()
  const receipt=await post('qeCreate',cmd,session)
  assert.deepEqual(await post('qeReceipt',{key:cmd.key,cancel:false},session),receipt)
  await post('qeCreate',{...cmd,project:{...draft,spec:'075-L'}},session,409)
})
