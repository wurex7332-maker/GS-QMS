import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setup} from './access.js'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'

const change=(role,wasAssigned=false,assigned=true,until=null)=>({id:role.id,version:role.version,wasAssigned,assigned,until})
test('AUTH-03 atomic account grants, draft, receipt, replay, stale binding, rollback and audit',async t=>{
  const {db,query,post,admin,session,user,quality,member,key,sample,save,add,roles,peer,object}=await setup(t)
  const {account,binding}=await member(user)
  const other=await add(user,'10000000008')
  const a={...sample(await member(user)),members:[]},b={...sample(await member(user)),members:[]}
  await save(a);await save(b)
  const first=change({...a,version:1}),second=change({...b,version:1})
  const draft={person:user,account,binding,changes:[first,second]}
  const cmd={...draft,key:key(),confirmedBy:quality}
  const run=(data,status,who=admin)=>post('assignRoles',data,who,status)
  const history=async()=> (await roles()).history
  const check=async()=>assert.equal((await history()).length,2)
  await object({progress:'样本'})
  await run(cmd,403,session)
  await run(cmd,403,peer)
  await run({...cmd,confirmedBy:user},403)
  await run({...cmd,binding:randomUUID()},409)
  await run({...cmd,changes:[first,first]},400)
  await run({...cmd,changes:[first,{...second,version:2}]},409)
  await run({...cmd,changes:[first,{...second,until:new Date(0).toISOString()}]},400)
  await run({...cmd,changes:[first,{...second,wasAssigned:true}]},409)
  const self=(await roles()).people.find(p=>p.masked.endsWith('0001'))
  await run({...cmd,account:self.account,person:self.person,binding:self.binding},403)
  const preview=await post('previewAssignments',draft,admin)
  assert.equal(preview.items.length,2)
  assert.deepEqual((await post('myAccess',{},session)).items,[])
  await check()
  const cancelled=key()
  assert.deepEqual(await post('roleReceipt',{key:cancelled,cancel:true},admin),{state:'void'})
  await run({...cmd,key:cancelled},409)
  // The second update fails after the first, in this disposable database only.
  await query(`alter table role_template add constraint fail_second check (id <> '${b.id}' or body->>'version'='1')`)
  await run(cmd,500)
  await check()
  assert.deepEqual((await post('myAccess',{},session)).items,[])
  assert.deepEqual(await post('roleReceipt',{key:cmd.key,cancel:false},admin),{state:'unknown'})
  await query("alter table role_template drop constraint fail_second")
  const done=await run(cmd,200)
  assert.deepEqual(await run(cmd,200),done)
  assert.deepEqual(await post('roleReceipt',{key:cmd.key,cancel:false},admin),done)
  await run({...cmd,changes:[first]},409)
  assert.equal((await history()).filter(h=>h.requestId===done.requestId).length,2)
  assert.deepEqual((await post('myAccess',{},session)).items,preview.items)
  assert.deepEqual((await post('myAccess',{},other.session)).items,[])
  const revoke={...cmd,key:key(),cover:'absent',changes:[first,second].map(c=>({...c,version:2,wasAssigned:true,assigned:false}))}
  await run(revoke,200,peer)
  assert.deepEqual((await post('myAccess',{},session)).items,[])
  assert.ok((await query("select 1 from auth_attempt where operation='assignRoles' and outcome='denied' and account=$1",[account])).rowCount)
  const reader=await db.connect(db.target,'qms_audit_reader')
  const audit=await reader.query(`select h.request_id, h.prior, h.updated, a.outcome, c.operation from role_history h
    left join auth_commit c using(request_id) left join auth_attempt a on a.request_id=h.request_id and a.outcome='success'
    where jsonb_typeof(h.updated)='array'`)
  assert.equal(audit.rowCount,2)
  for(const r of audit.rows){
    assert.equal(r.outcome,'success')
    assert.equal(r.operation,'assignRoles')
    assert.deepEqual(r.prior.map(v=>v.id),[a.id,b.id])
    assert.deepEqual(r.updated.map(v=>v.id),[a.id,b.id])
  }
  assert.equal((await query("select 1 from auth_commit where operation='assignRoles'")).rowCount,3)
})

test('AUTH-03 changing a deadline retains member limits and cannot rebind a re-enabled account',async t=>{
  const {post,admin,user,quality,member,key,roles,object,sample}=await setup(t)
  const m=await member(user)
  const role={...sample({...m,limit:['supplier:A']}),defaults:[]}
  await object({progress:'合格'},{names:{'supplier:A':'甲供应商'}})
  await post('configureRole',{role,confirmedBy:quality,reviewed:true,key:key()},admin)
  const until=new Date(Date.now()+86400000).toISOString()
  const body={account:m.account,binding:m.binding,person:user,confirmedBy:quality,key:key(),
    changes:[change({...role,version:1},true,true,until)]}
  await post('assignRoles',body,admin)
  assert.deepEqual((await roles()).roles[0].members,[{...m,limit:['supplier:A'],until}])
  for(const [i,action] of ['disable','enable'].entries()){
    await post('manage',{account:m.account,person:user,version:i+1,key:key(),action,
      confirmedBy:quality,basis:'quality',effectiveAt:new Date().toISOString()},admin)
  }
  await post('assignRoles',{...body,key:key(),changes:[change({...role,version:2})]},admin,409)
  assert.deepEqual((await roles()).roles[0].members,[])
})

test('AUTH-03 personnel drawer assigns two roles to one account, resolves lost response and revokes one',async t=>{
  const {origin,primary,pw,cleanups,user,member,add,save,sample,object,roles,a,query,key,phone,pass}=await setup(t)
  await add(user,'10000000008')
  const m=await member(user,'0003')
  for(const name of ['角色甲','角色乙'])await save({...sample(m),members:[],name})
  await object({progress:'合格'})
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  p.setDefaultTimeout(12000)
  await p.goto(origin+'/#/auth')
  await p.getByPlaceholder('请输入手机号').fill(primary)
  await p.getByPlaceholder('请输入密码').fill(pw)
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  await click('登录')
  await click('账号管理')
  const row=p.locator('tr').filter({hasText:'测试2'})
  const drawer=p.getByRole('dialog',{name:'账号与角色'})
  const open=async()=>{
    await row.getByRole('button',{name:'编辑授权'}).click()
    await drawer.locator('.auth-line .el-select').first().click()
    await p.getByRole('option',{name:/0003/}).click()
    await expect(drawer.getByText('角色甲',{exact:true}).first()).toBeVisible()
  }
  const submit=async()=>{
    await click('保存授权')
    await p.getByText('请选择确认人',{exact:true}).click()
    await p.getByRole('option',{name:'测试3'}).click()
    await click('确认保存')
  }
  await open()
  const toggle=name=>drawer.locator('.el-checkbox').filter({hasText:name}).click()
  await toggle('角色甲');await toggle('角色乙')
  await expect(drawer.locator('.role-preview')).toContainText('可查 1 条')
  await expect(drawer.locator('.role-preview')).toContainText('角色乙')
  await drawer.getByRole('button',{name:'取消',exact:true}).click()
  await click('继续编辑')
  await p.route('**/api/v1/auth/assignRolesV3',async route=>{
    const response=await route.fetch()
    assert.equal(response.status(),200)
    await route.abort('failed')
  },{times:1})
  await submit()
  await expect(p.getByRole('button',{name:'查询授权结果'})).toBeVisible()
  await p.reload()
  await click('账号管理')
  await click('查询授权结果')
  await expect(row).toContainText('角色乙')
  await open()
  await toggle('角色甲')
  await expect(drawer.locator('.role-preview')).not.toContainText('角色甲')
  await submit()
  await expect(row).toContainText('角色乙')
  await expect(row).not.toContainText('角色甲')
  const result=(await roles()).roles
  assert.deepEqual(result.flatMap(r=>r.members),[m])
  const other=result.find(r=>r.name==='角色乙')
  const until=new Date(Date.now()+86400000).toISOString().replace(/\.\d+Z$/,'Z')
  await query("update role_template set body=$2 where id=$1",[other.id,{...other,members:[{...m,until}]}])
  await open()
  await expect(drawer.getByRole('button',{name:'保存授权'})).toBeDisabled()
  await expect(drawer.getByRole('combobox',{name:'选择账号'})).toBeEnabled()
  await drawer.getByRole('button',{name:'关闭',exact:true}).last().click()
  const account=(await roles()).people.find(r=>r.person===a).account
  const oldKey=randomUUID()+'.'+randomUUID()
  await p.evaluate(({a,account,user,m,oldKey,ref})=>history.replaceState({...history.state,
    ['qms.assign.'+a+'.'+account]:oldKey,['qms.assign.'+user+'.'+m.account]:ref},''),{a,account,user,m,oldKey,ref:key()})
  await p.reload()
  await click('账号管理')
  await expect(p.getByRole('alert').filter({hasText:'旧恢复批次'})).toBeVisible()
  await click('退出登录')
  await p.getByPlaceholder('请输入手机号').fill(phone)
  await p.getByPlaceholder('请输入密码').fill(pass)
  await click('登录')
  await click('退出登录')
  await expect(p.getByPlaceholder('请输入手机号')).toBeVisible()
})
