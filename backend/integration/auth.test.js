import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {service} from '../dist/service.js'
import {fixture} from './authSession.js'
import {setup} from './access.js'
import {signIn} from './workbenchSession.js'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'

test('AUTH-02 记住指定账号、阻止脱敏重号误选，刷新后回查同一次办理',async t=>{
  const {user,add,primary,pw,origin,cleanups,query}=await setup(t)
  await add(user,'10000000008')
  await add(user,'10000000009')
  await add(user,'10012340009')
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  p.setDefaultTimeout(12000)
  const click=(name,page=p)=>page.getByRole('button',{name,exact:true}).click()
  await signIn(p,origin,primary,pw,'测试0')
  await click('账号管理')
  const row=p.locator('.grow .el-table__row').filter({hasText:'测试2'})
  const drawer=p.getByRole('dialog',{name:'账号与角色'})
  await click('编辑授权',row)
  const selector=drawer.locator('.auth-line .el-select').first()
  await selector.click()
  const ambiguous=p.getByRole('option').filter({hasText:'0009'})
  await expect(ambiguous).toHaveCount(2)
  await expect(ambiguous.first()).toBeDisabled()
  await expect(ambiguous.last()).toBeDisabled()
  await p.getByRole('option').filter({hasText:'0008'}).click()
  await click('关闭',drawer)
  await expect(drawer).toBeHidden()
  await click('返回工作台')
  await click('账号管理')
  await click('编辑授权',row)
  await expect(selector).toContainText('0008')
  await click('停用',drawer)
  await drawer.getByText('请选择确认人',{exact:true}).click()
  await p.getByRole('option',{name:'测试3'}).click()
  await drawer.locator('input[type=datetime-local]').fill('2025-01-01T10:00')
  let writes=0
  await p.route('**/api/v1/auth/manage',async route=>{
    writes++
    const r=await route.fetch()
    assert.equal(r.status(),200)
    await route.abort()
  })
  await click('确认停用',drawer)
  await expect(p.getByRole('button',{name:'查询保存结果'})).toBeVisible()
  await p.reload()
  await click('账号管理')
  await expect(p.getByRole('button',{name:'角色管理',exact:true})).toBeDisabled()
  await click('查询保存结果')
  await expect(p.locator('.ok')).toContainText('停用已完成')
  await expect(row).toContainText('已停用')
  assert.equal(writes,1)
  const result=await query('select phone,enabled from auth_account where person=$1',[user])
  assert.equal(result.rowCount,4)
  for(const record of result.rows)assert.equal(record.enabled,!record.phone.endsWith('0008'))
})

test('AUTH-02 real HTTPS, admin lifecycle, revocation and account isolation',{timeout:120000},async t=>{
  const cleanups=[]
  t.after(async()=>{for(const cleanup of cleanups) await cleanup()})
  const {db,query,a,b,user,quality,hr,pw,peerPassword,epoch,primary,backup,phone,address,origin,app}=await fixture(cleanups)
  async function call(path,payload,actor={},expected=200){
    const res=await app.inject({url:'/api/v1/auth/'+path,method:payload?'POST':'GET',payload,
      headers:{origin,host:'127.0.0.1:'+address,'x-qms-client':'web',...actor}})
    assert.equal(res.statusCode,expected,path+' '+(res.statusCode!==200?res.body:'unexpected success'))
    const data=res.json()
    if(path==='login'&&expected===200) return {cookie:res.headers['set-cookie'].split(';')[0],'x-qms-csrf':data.csrf}
    return data
  }
  const login=(phone,password,status)=>call('login',{phone,password},{},status)
  const admin=await login(primary,pw),peer=await login(backup,peerPassword)
  const keyOf=()=>epoch+'.'+randomUUID()
  const approved={basis:'quality',confirmedBy:quality,effectiveAt:new Date().toISOString()}
  const create={person:user,account:null,version:0,action:'create',phone,key:keyOf(),...approved}
  await call('manage',{...create,confirmedBy:hr},admin,403)
  await call('manage',create,{...admin,'x-qms-csrf':randomUUID()},403)
  await call('manage',{...create,role:'admin'},admin,400)
  const missing=keyOf()
  assert.equal((await call('receipt',{key:missing},admin)).unknown,true)
  await call('cancel',{key:missing},admin)
  await call('manage',{...create,key:missing},admin,409)
  const first=await call('manage',create,admin)
  assert.ok(first.temporary)
  assert.equal((await call('manage',create,admin)).temporary,undefined)
  assert.equal((await call('receipt',{key:create.key},admin)).requestId,first.requestId)
  await call('manage',{...create,phone:'10000000005'},admin,409)
  await login(phone,first.temporary,401)
  const target={person:user,account:first.account}
  const manage=(action,version,fields,by=admin,status=200)=>call('manage',{...target,action,version,key:keyOf(),...fields},by,status)
  await manage('enable',1,approved,peer,403)
  await manage('enable',1,{...approved,cover:'absent'},peer)
  await query("alter table auth_attempt add constraint fail_success check(outcome<>'success') not valid")
  const once=await login(phone,first.temporary)
  await query('alter table auth_attempt drop constraint fail_success')
  assert.equal((await query(`select count(*)::int as n from auth_commit c
    where c.operation='login' and c.actor=$1 and not exists
    (select 1 from auth_attempt a where a.request_id=c.request_id and a.outcome in ('fault','success'))`,[user])).rows[0].n,1)
  await login(phone,first.temporary,401)
  await call('accounts',{},once,403)
  const fresh=randomUUID()
  await call('password',{password:fresh},once)
  await call('session',undefined,once,401)
  const old=[await login(phone,fresh),await login(phone,fresh)]
  await call('accounts',{},old[0],403)
  await manage('changePhone',3,{basis:'callback',phone:primary},admin,409)
  assert.equal((await call('session',undefined,old[0])).person,user)
  const next='10000000004'
  await manage('changePhone',3,{basis:'callback',phone:next})
  for(const h of old) await call('session',undefined,h,401)
  await login(phone,fresh,401)
  const before=await login(next,fresh),second=await login(next,fresh)
  await query("alter table auth_change add constraint auth_fault check(false) not valid")
  await manage('disable',4,{basis:'departure',confirmedBy:hr,effectiveAt:approved.effectiveAt},admin,500)
  assert.equal((await call('session',undefined,before)).person,user)
  await query('alter table auth_change drop constraint auth_fault')
  const reset=await manage('reset',4,{basis:'inPerson'})
  for(const cookie of [before,second]) await call('session',undefined,cookie,401)
  await login(next,fresh,401)
  await query("update auth_account set valid_until=now()-interval '1 hour' where person=$1",[user])
  await login(next,reset.temporary,401)
  const other=await login(backup,peerPassword)
  const row=(await call('accounts',{},admin)).rows.find(r=>r.person===b)
  const stop={person:b,account:row.account,version:row.version,action:'disable',key:keyOf(),basis:'risk'}
  // Hold only the peer's request key. Revoke the session while the request is queued.
  const queued={...target,key:keyOf(),version:5,action:'disable',basis:'risk',cover:'risk'}
  await query('begin')
  await query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([b,'account',queued.key])])
  const waiting=call('manage',queued,peer,401)
  try{
    await expect.poll(async()=>Number((await db.admin.query(
      "select count(*) from pg_locks where locktype='advisory' and not granted")).rows[0].count)).toBeGreaterThan(0)
    await call('manage',stop,admin)
  }finally{await query('rollback')}
  await waiting
  await manage('disable',5,{basis:'departure',confirmedBy:hr,effectiveAt:approved.effectiveAt})
  for(const h of [peer,other]){
    await call('receipt',{key:create.key},h,401)
    await call('manage',create,h,401)
  }
  await reimport(db,b,epoch,a)
  assert.deepEqual((await query('select enabled,duty from auth_account where person=$1',[b])).rows,[{enabled:false,duty:null}])
  await login(backup,peerPassword,401)
  await call('manage',{...stop,action:'reset',version:2,key:keyOf(),basis:'callback'},admin)
  await login(backup,peerPassword,401)
  await call('manage',{...stop,action:'enable',version:3,key:keyOf(),...approved},admin)
  await call('session',undefined,peer,401)
  assert.deepEqual((await query('select enabled,duty from auth_account where person=$1',[b])).rows,[{enabled:true,duty:null}])
  const audit=(await query('select * from auth_attempt')).rows
  for(const state of ['success','denied','fault']) assert.ok(audit.some(r=>r.outcome===state))
  const events=(await query('select * from auth_change')).rows
  assert.equal(events.filter(r=>r.action==='create').length,1)
  assert.ok(events.some(r=>r.actor===b && r.cover==='absent' && r.confirmed_by===quality))
  for(const sensitive of [first.temporary,pw,phone,primary,fresh,admin.cookie.split('=')[1]])
    assert.ok(!JSON.stringify([audit,events]).includes(sensitive))
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const context=await browser.newContext({ignoreHTTPSErrors:true})
  const p=await context.newPage()
  p.setDefaultTimeout(10000)
  await p.goto(origin+'/#/auth')
  await expect(p.getByPlaceholder('请输入手机号')).toBeVisible()
  await expect(p.locator('.wordmark')).toContainText('Globalsino')
  await expect(p.getByText('模拟管理员')).toHaveCount(0)
  if(process.env.AUTH_CAPTURE) await p.screenshot({path:'tmp/login.png'})
  await p.getByPlaceholder('请输入手机号').fill(primary)
  await p.getByPlaceholder('请输入密码').fill(pw)
  await p.getByRole('button',{name:'登录',exact:true}).click()
  await p.getByRole('button',{name:'账号管理',exact:true}).click()
  await expect(p.getByRole('heading',{name:'组织人员',exact:true})).toBeVisible()
  await expect(p.getByText('测试2',{exact:true}).first()).toBeVisible()
  if(process.env.AUTH_CAPTURE) await p.screenshot({path:'tmp/roster.png'})
  const row2=p.getByRole('row').filter({hasText:'测试2'})
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  await row2.getByRole('button',{name:'编辑授权'}).click()
  await expect(p.getByRole('dialog',{name:'账号与角色'})).toContainText('测试2')
  await click('换号')
  await p.getByPlaceholder('请输入手机号').fill('10000000009')
  await click('取消')
  await click('继续编辑')
  await expect(p.getByPlaceholder('请输入手机号')).toHaveValue('10000000009')
  await click('取消')
  await click('放弃修改')
  await row2.getByRole('button',{name:'编辑授权'}).click()
  await click('重置密码')
  await p.getByText('请选择办理依据',{exact:true}).click()
  await p.getByRole('option',{name:'已当面核实本人'}).click()
  await click('确认重置密码')
  const temp=await p.locator('code').innerText()
  assert.ok(temp.length>=24)
  await click('已交付')
  await row2.getByRole('button',{name:'编辑授权'}).click()
  await click('启用')
  await p.getByText('请选择确认人',{exact:true}).click()
  await p.getByRole('option',{name:'测试3'}).click()
  await p.locator('input[type=datetime-local]').fill('2025-01-02T10:00')
  const hold=async(expected)=>{
    const entered=Promise.withResolvers(),release=Promise.withResolvers()
    await p.route('**/api/v1/auth/manage',async route=>{
      entered.resolve()
      await release.promise
      await route.continue()
    },{times:1})
    const response=p.waitForResponse(r=>r.url().endsWith('/auth/manage'))
    await click('确认启用')
    await entered.promise
    try{
      await expect(p.locator('input[type=datetime-local]')).toBeDisabled()
      await expect(p.locator('.edit .el-select__wrapper.is-disabled')).toHaveCount(2)
    }finally{release.resolve()}
    assert.equal((await response).status(),expected)
  }
  await p.locator('input[type=datetime-local]').fill('2099-01-01T10:00')
  await hold(403)
  await expect(p.locator('input[type=datetime-local]')).toBeEnabled()
  await expect(p.locator('input[type=datetime-local]')).toHaveValue('2099-01-01T10:00')
  await p.locator('input[type=datetime-local]').fill('2025-01-02T10:00')
  await hold(200)
  await expect(row2).toContainText('已启用')
  await p.reload()
  const sibling=await context.newPage()
  await sibling.goto(origin+'/#/auth')
  await sibling.getByRole('button',{name:'账号管理',exact:true}).click()
  await expect(sibling.getByRole('heading',{name:'组织人员',exact:true})).toBeVisible()
  await p.getByRole('button',{name:'退出登录'}).click()
  await expect(sibling.getByPlaceholder('请输入手机号')).toBeVisible()
  await expect(sibling.getByText('测试2',{exact:true})).toHaveCount(0)
  await expect(p.getByPlaceholder('请输入手机号')).toHaveValue('')
  await expect(p.getByText('测试2',{exact:true})).toHaveCount(0)
  await p.getByPlaceholder('请输入手机号').fill(next)
  await p.getByPlaceholder('请输入密码').fill(temp)
  await click('登录')
  await expect(p.getByText('设置新密码',{exact:true})).toBeVisible()
  const newPassword=randomUUID()
  for(const field of await p.locator('input[type=password]').all()) await field.fill(newPassword)
  await click('保存新密码')
  await expect(p.getByText('密码已更新，请重新登录')).toBeVisible()
  await p.getByPlaceholder('请输入手机号').fill(next)
  await p.getByPlaceholder('请输入密码').fill(newPassword)
  await click('登录')
  await expect(p.getByText('当前账号没有账号管理权限。')).toBeVisible()
  await expect(p.getByText('测试3',{exact:true})).toHaveCount(0)
})

async function reimport(db,person,epoch,admin){
  const audit=await db.connect(db.target,'qms_audit_writer')
  const directory=service(async()=>{},undefined,{
    acquire:async()=>({db:db.run,audit,release(){}}),
    identify:()=>({person:admin,epoch}),authorize:async()=>true
  })
  try{
    const rows=[{org:'TEST',external:'0001',name:'测试1',path:'测试组'},
      {org:'TEST',external:'0009',name:'测试9',path:'测试组'}]
    const submit=async(path,payload)=>(await directory.inject({
      url:'/api/v1/directory/imports/'+path,method:'POST',payload})).json()
    const preview=await submit('preview',{rows})
    assert.equal(preview.rows[0].status,'duplicate')
    const result=await submit('confirm',{operation:'directory_import',key:epoch+'.'+randomUUID(),
      previewId:preview.previewId,rows,lines:[3]})
    assert.equal(result.added,1)
    assert.equal((await db.run.query("select person_id from directory_person where external_id='0001'")).rows[0].person_id,person)
  }finally{await directory.close()}
}

test('AUTH-02 replacing a browser session is serialized with delayed account writes',{timeout:60000},async t=>{
  const cleanups=[]
  t.after(async()=>{for(const cleanup of cleanups) await cleanup()})
  const {db,query,a,user,quality,pw,peerPassword,epoch,primary,backup,phone,address,origin,app}=await fixture(cleanups)
  const post=(path,payload,headers={})=>app.inject({method:'POST',url:'/api/v1/auth/'+path,payload,
    headers:{origin,host:'127.0.0.1:'+address,'x-qms-client':'web',...headers}})
  const admin=async()=>{
    const res=await post('login',{phone:primary,password:pw})
    return {cookie:res.headers['set-cookie'].split(';')[0],'x-qms-csrf':res.json().csrf}
  }
  const first=await admin()
  const create=await post('manage',{person:user,account:null,action:'create',version:0,
    key:epoch+'.'+randomUUID(),phone,basis:'quality',confirmedBy:quality,effectiveAt:new Date().toISOString()},first)
  const action={person:user,account:create.json().account,action:'changePhone',version:1,
    key:epoch+'.'+randomUUID(),basis:'callback',phone:'10000000007'}
  const waiting=async type=>(await db.admin.query("select count(*)::int as n from pg_locks where locktype=$1 and not granted",[type])).rows[0].n>0
  const switchToBackup=h=>post('login',{phone:backup,password:peerPassword},h)
  await query('begin')
  await query('select id from auth_account where person=$1 for update',[user])
  const work=post('manage',action,first)
  let switched,finished=false
  try{
    await expect.poll(()=>waiting('transactionid')).toBe(true)
    switched=switchToBackup(first).then(r=>{finished=true;return r})
    await expect.poll(async()=>finished||await waiting('advisory')).toBe(true)
    assert.equal(finished,false,'switch must wait for the original operation')
  }finally{await query('rollback')}
  assert.equal((await work).statusCode,200)
  assert.equal((await switched).statusCode,200)
  assert.equal((await post('manage',action,first)).statusCode,401)
  const later=await admin()
  const queued={...action,key:epoch+'.'+randomUUID(),phone,version:2}
  await query('begin')
  await query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([a,'account',queued.key])])
  const slow=post('manage',queued,later)
  try{
    await expect.poll(()=>waiting('advisory')).toBe(true)
    assert.equal((await switchToBackup(later)).statusCode,200)
  }finally{await query('rollback')}
  assert.equal((await slow).statusCode,401)
  assert.equal((await query('select version from auth_account where person=$1',[user])).rows[0].version,2)
})
