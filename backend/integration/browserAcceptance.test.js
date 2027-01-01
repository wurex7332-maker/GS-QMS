import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {confirmBrowser,localApproval} from './browserApproval.js'
import {start} from '../dist/main.js'
import {signIn} from './workbenchSession.js'
import {setup} from './access.js'
import {startBrowserAcceptance} from './browserAcceptance.js'

test('AUTH-02 normal server, production output and non-test launch have no browser helper',async t=>{
  const x=await setup(t,env=>start({...env,QMS_ENV:'production'}))
  const page=await x.app.inject({url:'/',headers:{'sec-fetch-dest':'document'}})
  assert.ok(!page.body.includes('_accept'))
  const absent=await x.app.inject({method:'POST',url:'/_accept/begin',payload:{}})
  assert.equal(absent.statusCode,404)
  assert.equal((await x.app.inject({url:'/_accept/picker.js'})).statusCode,404)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  x.cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true})
  await p.goto(x.origin+'/?test=1#/auth')
  await expect(p.getByPlaceholder('请输入手机号')).toBeVisible()
  await expect(p.getByRole('combobox',{name:'模拟账号'})).toHaveCount(0)
  await expect(p.getByRole('button',{name:'启用本机测试账号'})).toHaveCount(0)
  await signIn(p,x.origin,x.phone,x.pass,'测试2')
  await expect(p.getByRole('button',{name:'切换账号'})).toHaveCount(0)
  await expect(p.getByRole('button',{name:'退出登录'})).toBeVisible()
  for(const action of ['challenge','resume','check','issue','forget']){
    assert.equal((await x.app.inject({method:'POST',url:'/_accept/'+action,payload:{}})).statusCode,404)
  }
  await assert.rejects(startBrowserAcceptance({QMS_ENV:'production',QMS_PORT:String(x.address),
    QMS_DATABASE:x.db.connectionString(x.db.target,'qms_run')},{}))
  const dist=new URL('../dist/',import.meta.url)
  const root=new URL('../../frontend/formal/dist/',import.meta.url)
  const files=[...readdirSync(dist).map(n=>new URL(n,dist)),
    ...Object.keys(JSON.parse(readFileSync(new URL('assets.json',dist)))).map(n=>new URL(n,root))]
  for(const f of files){
    const file=readFileSync(f)
    for(const marker of ['_accept/','qs-test-','qms.acceptance.tab','启用本机测试账号','browserPasses','qms.acceptance.browser','切换账号','模拟账号','__qmsPick','gs-qms-acceptance','acceptance-devices','qms-helper-status','data-qms-exit','qms-accept-transition','__Host-qms-local-','seat-vault','10000000001','10000000007','10000000008','10000000009','QE 工程师 B','IQC 检验员 2','10000000010','10000000101','10000000106',x.pw,x.pass])assert.ok(!file.includes(marker))
  }
})

test('AUTH-02 local approval, manual fallback, account switching, wrong password and revocation use QMS',async t=>{
  let approvalDir,credentials={},reads=0
  const phones={admin:'10000000001',iqc:'10000000003',iqc2:'10000000010',qe2:'10000000009',qe:'10000000008'}
  const x=await setup(t,env=>startBrowserAcceptance(env,{
    phones,approved:(code,started)=>localApproval(approvalDir)(code,started),
    credential:key=>{reads++;return {phone:phones[key],pw:credentials[key]}}
  }))
  approvalDir=x.db.root
  const {app,origin,user,member,save,sample,add,post,admin,quality,key}=x
  const sessionCookie='__Host-qms-local-'+x.address+'='
  assert.ok(admin.cookie.startsWith(sessionCookie))
  const api=cookie=>app.inject({url:'/api/v1/auth/session',headers:{cookie,host:new URL(origin).host}})
  const foreign=admin.cookie.replace(sessionCookie,'__Host-qms=')
  assert.equal((await api(foreign)).statusCode,401)
  assert.equal((await api(admin.cookie.replace(sessionCookie,'__Host-qms-local-1='))).statusCode,401)
  assert.equal((await api(admin.cookie+'; '+admin.cookie)).statusCode,401)
  assert.equal((await api(foreign+'; '+admin.cookie)).statusCode,200)
  const iqc=await member(user)
  const alt=await add(user,phones.qe)
  const engineer=randomUUID()
  await x.query(`insert into directory_person(person_id,org,external_id,name,batch_id)
    select $1,org,'QE-B','项目测试乙',batch_id from directory_person where person_id=$2`,[engineer,user])
  const second=await add(engineer,phones.qe2)
  const qeB=await member(engineer)
  const inspector=randomUUID()
  await x.query(`insert into directory_person(person_id,org,external_id,name,batch_id)
    select $1,org,'IQC-B','来料测试乙',batch_id from directory_person where person_id=$2`,[inspector,user])
  const inspectorB=await add(inspector,phones.iqc2)
  const iqcB=await member(inspector)
  credentials={admin:x.pw,iqc:x.pass,iqc2:inspectorB.pass,qe:alt.pass,qe2:second.pass}
  await save({...sample(iqcB),name:'来料检验岗乙',profile:'iqc'})
  await save({...sample(iqc),name:'来料检验岗',profile:'iqc'})
  await save({...sample(await member(user,'0008')),profile:'qe',name:'项目品质岗',features:[{area:'projects',ops:['view']}]})
  await save({...sample(qeB),profile:'qe',name:'项目协作岗',features:[{area:'projects',ops:['view']}]})
  const headers={host:new URL(origin).host,origin,'sec-fetch-site':'same-origin','x-qms-client':'web','content-type':'application/json'}
  const attempt=(path,payload,extra)=>app.inject({url:'/_accept/'+path,method:'POST',headers:{...headers,...extra},payload})
  for(const change of [{origin:'https://example.org'},{'sec-fetch-site':'cross-site'},{host:'localhost'},{'x-qms-client':'other'}]){
    assert.equal((await attempt('begin',{},change)).statusCode,403)
  }
  assert.equal((await attempt('issue',{id:randomUUID(),key:'iqc'})).statusCode,403)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  x.cleanups.unshift(()=>browser.close())
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:760}})
  const p=await ctx.newPage()
  p.setDefaultTimeout(12000)
  const url=origin+'/#/auth'
  let attempts=0,leaked=false
  p.on('request',req=>{if(req.url().endsWith('/auth/login')){
    attempts++
    if(Object.values(credentials).some(pw=>req.postData()?.includes(pw)))leaked=true
  }})
  const button=name=>p.getByRole('button',{name,exact:true})
  const picker=p.getByRole('combobox',{name:'模拟账号'})
  const number=p.getByPlaceholder('请输入手机号'),password=p.getByPlaceholder('请输入密码')
  const original=randomUUID()
  await ctx.addCookies([{name:'__Host-qms',value:original,url:origin,secure:true,httpOnly:true}])
  await p.goto(url)
  await button('启用本机测试账号').click()
  const note=p.getByText(/本机确认码 [A-F0-9]{8}/)
  await expect(note).toBeVisible()
  await expect(picker).toHaveCount(0)
  assert.equal(reads,0)
  confirmBrowser(approvalDir,(await note.innerText()).match(/[A-F0-9]{8}/)[0])
  await expect(picker).toBeVisible()
  // Two IQC labels share an initial. Repeated type-ahead cycles through both.
  const selectInspector=async page=>{
    await page.getByRole('button',{name:'选择角色',exact:true}).click()
    await page.getByRole('dialog',{name:'切换测试账号'}).getByRole('button',{name:'IQC 检验员',exact:true}).click()
  }
  const other=await ctx.newPage()
  await other.goto(url)
  await expect(other.getByRole('combobox',{name:'模拟账号'})).toBeVisible()
  const separate=await browser.newPage({ignoreHTTPSErrors:true})
  await separate.goto(url)
  await expect(separate.getByRole('button',{name:'启用本机测试账号'})).toBeVisible()
  await expect(separate.getByRole('combobox',{name:'模拟账号'})).toHaveCount(0)
  await separate.close()
  await p.bringToFront()
  await p.reload()
  await expect(picker).toHaveValue('')
  const choose=async(id,k)=>{
    const n=attempts
    if(id==='iqc')await selectInspector(p)
    else await picker.press(k)
    await expect(picker).toHaveValue(id)
    await expect(number).toHaveValue(phones[id])
    await expect(password).toHaveAttribute('type','password')
    await expect(password).toHaveValue(/^qs-test-/)
    assert.equal(attempts,n)
  }
  const login=async status=>{
    const response=p.waitForResponse(r=>r.url().endsWith('/auth/login'))
    await button('登录').click()
    assert.equal((await response).status(),status)
  }
  const logout=async()=>{
    await button('退出登录').click()
    await expect(picker).toHaveValue('')
    await expect(password).toHaveValue('')
  }
  await button('选择角色').click()
  await p.getByRole('dialog',{name:'切换测试账号'}).getByRole('button',{name:'IQC 检验员',exact:true}).click()
  await expect(number).toHaveValue(phones.iqc)
  await expect(password).toHaveValue(/^qs-test-/)
  assert.equal(attempts,0)
  await number.fill(phones.qe)
  await expect(password).toHaveValue('')
  await expect(picker).toHaveValue('')
  // A delayed earlier choice cannot invalidate the currently displayed one.
  const release=Promise.withResolvers()
  let delayedSeen=false
  await p.route('**/_accept/issue',async route=>{
    delayedSeen=true
    await release.promise
    await route.continue()
  },{times:1})
  await picker.press('ArrowDown')
  await expect.poll(()=>delayedSeen).toBe(true)
  await choose('qe','End')
  const stale=p.waitForResponse(r=>r.url().endsWith('/_accept/issue')&&r.status()===403)
  release.resolve()
  await stale
  await expect(picker).toHaveValue('qe')
  assert.equal(reads,0)
  await login(200)
  await expect(button('我的项目')).toBeVisible()
  await expect(button('账号管理')).toHaveCount(0)
  await logout()
  await choose('iqc','i')
  await login(200)
  await expect(button('历史报告')).toBeVisible()
  await expect(button('我的项目')).toHaveCount(0)
  await p.reload()
  const switcher=button('切换账号')
  const dialog=p.getByRole('dialog',{name:'切换测试账号'})
  await switcher.click()
  await dialog.getByRole('button',{name:'取消',exact:true}).click()
  await expect(button('历史报告')).toBeVisible()
  const switchTo=async name=>{
    await switcher.click()
    await dialog.getByRole('button',{name,exact:true}).click()
  }
  const before=attempts
  const beforeCookie=(await ctx.cookies(origin)).find(c=>c.name+'='===sessionCookie)
  assert.ok(beforeCookie?.secure&&beforeCookie.httpOnly&&beforeCookie.sameSite==='Strict')
  await p.route('**/auth/logout',r=>r.abort(),{times:1})
  await switchTo('主管理员')
  await expect(p.getByText(/服务异常|退出未确认/).first()).toBeVisible()
  await expect(button('历史报告')).toBeVisible()
  assert.equal(attempts,before)
  // While the new ticket is being issued, a competing tab cannot replace
  // the shared session, even when its login form was already open.
  const peer=await ctx.newPage()
  await peer.goto(url)
  await expect(peer.getByRole('button',{name:'历史报告',exact:true})).toBeVisible()
  await p.bringToFront()
  const exiting=p.waitForRequest(r=>r.url().endsWith('/auth/logout')),continueExit=Promise.withResolvers()
  await p.route('**/auth/logout',async route=>{
    await continueExit.promise
    await route.continue()
  },{times:1})
  const resume=Promise.withResolvers()
  await p.route('**/_accept/issue',async route=>{
    await resume.promise
    await route.continue()
  },{times:1})
  await switchTo('主管理员')
  try{
    await exiting
    // Neither workbench may begin editing between the last guard and response.
    for(const tab of [p,peer])await expect(tab.locator('body')).toHaveAttribute('inert','')
  }finally{continueExit.resolve()}
  try{
    await expect(p.getByText('正在填入…',{exact:true})).toBeVisible()
    await selectInspector(other)
    await expect(other.getByPlaceholder('请输入手机号')).toHaveValue(phones.iqc)
    await other.getByRole('button',{name:'登录',exact:true}).click()
    await expect(other.getByText('正在切换账号，请稍后再试')).toBeVisible()
    assert.equal(attempts,before)
  }finally{resume.resolve()}
  await expect(button('账号管理')).toBeVisible()
  await expect(peer.getByRole('combobox',{name:'模拟账号'})).toBeVisible()
  await expect(peer.getByRole('button',{name:'历史报告',exact:true})).toHaveCount(0)
  await peer.close()
  assert.equal((await api(sessionCookie+beforeCookie.value)).statusCode,401)
  assert.ok((await ctx.cookies(origin)).some(c=>c.name==='__Host-qms'&&c.value===original))
  assert.equal(attempts,before+1)
  await expect(button('历史报告')).toHaveCount(0)
  await button('账号管理').click()
  const secondary=await ctx.newPage()
  await secondary.goto(url)
  const peerButton=name=>secondary.getByRole('button',{name,exact:true})
  await peerButton('账号管理').click()
  await expect(secondary.locator('.auth-head').getByRole('button',{name:'切换账号'})).toBeVisible()
  await p.bringToFront()
  await switchTo('QE 工程师')
  await expect(dialog).toContainText('其他标签页正在管理账号')
  await dialog.getByRole('button',{name:'取消',exact:true}).click()
  await peerButton('返回工作台').click()
  await expect(peerButton('账号管理')).toBeVisible()
  await secondary.close()
  await p.bringToFront()
  await button('角色管理').click()
  await button('新增角色').click()
  await p.getByPlaceholder('角色名称').fill('切换保护')
  await p.getByText('请选择岗位模板',{exact:true}).click()
  await p.getByRole('option',{name:'QE 工程师',exact:true}).click()
  await button('确定').click()
  await switchTo('QE 工程师')
  await button('继续编辑').click()
  const draft=p.locator('.role-head').filter({hasText:'切换保护'})
  await expect(draft).toBeVisible()
  // Keep the existing draft during a save and an unresolved receipt.
  const finish=Promise.withResolvers()
  await p.route('**/auth/configureRoleV5',async route=>{
    await finish.promise
    await route.abort()
  },{times:1})
  await button('保存配置').click()
  await p.getByText('请选择确认人',{exact:true}).click()
  await p.getByRole('option',{name:'测试3'}).click()
  await button('确认保存').click()
  const confirm=p.getByRole('button',{name:'确认保存',exact:true})
  await expect(confirm).toBeDisabled()
  try{
    await other.bringToFront()
    await selectInspector(other)
    await expect(other.getByPlaceholder('请输入手机号')).toHaveValue(phones.iqc)
    await other.getByRole('button',{name:'登录',exact:true}).click()
    await expect(other.getByText(/其他标签页正在管理账号/)).toBeVisible()
  }finally{finish.resolve()}
  await p.bringToFront()
  await expect(button('查询授权结果')).toBeVisible()
  await switchTo('QE 工程师')
  await expect(dialog).toContainText('待核对的结果')
  await dialog.getByRole('button',{name:'取消',exact:true}).click()
  assert.equal(attempts,before+1)
  await expect(draft).toBeVisible()
  await button('作废未提交请求').click()
  await expect(button('查询授权结果')).toHaveCount(0)
  // A failed focus check must never release the other tab's draft guard.
  await p.route('**/_accept/challenge',r=>r.abort(),{times:1})
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(button('重试恢复')).toBeVisible()
  // A tab that stayed on the login form must also respect this draft.
  await other.bringToFront()
  await selectInspector(other)
  await expect(other.getByPlaceholder('请输入手机号')).toHaveValue(phones.iqc)
  await other.getByRole('button',{name:'登录',exact:true}).click()
  await expect(other.getByText(/其他标签页正在管理账号/)).toBeVisible()
  await expect(draft).toBeVisible()
  await p.bringToFront()
  await button('重试恢复').click()
  await switchTo('QE 工程师')
  await button('放弃修改').click()
  await expect(button('我的项目')).toBeVisible()
  await expect(other.getByRole('combobox',{name:'模拟账号'})).toBeVisible()
  assert.equal(attempts,before+2)
  await expect(button('账号管理')).toHaveCount(0)
  const qeSession=(await ctx.cookies(origin)).find(c=>c.name+'='===sessionCookie)
  const current=(await api(sessionCookie+qeSession.value)).json()
  assert.equal(current.account,(await member(user,'0008')).account)
  await post('roles',{}, {cookie:sessionCookie+qeSession.value,'x-qms-csrf':current.csrf},403)
  credentials.iqc=randomUUID()
  const refused=p.waitForResponse(r=>r.url().endsWith('/auth/login'))
  await switchTo('IQC 检验员')
  assert.equal((await refused).status(),401)
  await expect(p.getByRole('alert')).toBeVisible()
  await expect(button('我的项目')).toHaveCount(0)
  assert.equal(attempts,before+3)
  await expect(picker).toHaveValue('')
  credentials.iqc=x.pass
  await post('manage',{key:key(),action:'disable',version:1,account:iqc.account,person:user,
    basis:'quality',confirmedBy:quality,effectiveAt:new Date().toISOString()},admin)
  await choose('iqc','i')
  await login(401)
  assert.equal(reads,6)
  // Use the original QE first, then switch to a distinct person in the same window.
  await choose('qe','End')
  await login(200)
  await expect(button('我的项目')).toBeVisible()
  const previousAttempts=attempts
  await switchTo('QE 工程师 B')
  await expect(p.locator('header.desk-bar')).toContainText('项目测试乙')
  await expect(button('我的项目')).toBeVisible()
  const switched=(await ctx.cookies(origin)).find(c=>c.name+'='===sessionCookie)
  const active=(await api(sessionCookie+switched.value)).json()
  assert.equal(active.account,qeB.account)
  assert.equal(active.person,engineer)
  assert.equal(attempts,previousAttempts+1)
  await switchTo('IQC 检验员 2')
  await expect(p.locator('header.desk-bar')).toContainText('来料测试乙')
  const next=(await ctx.cookies(origin)).find(c=>c.name+'='===sessionCookie)
  const who=(await api(sessionCookie+next.value)).json()
  assert.equal(who.person,inspector)
  assert.equal(who.account,iqcB.account)
  assert.equal(attempts,previousAttempts+2)
  await logout()
  assert.equal(leaked,false)
  await button('关闭辅助').click()
  await expect(button('启用本机测试账号')).toBeVisible()
  await expect(picker).toHaveCount(0)
  await expect(other.getByRole('combobox',{name:'模拟账号'})).toHaveCount(0)
  await other.close()
  await number.fill(phones.qe)
  await password.fill(alt.pass)
  await login(200)
  await expect(button('我的项目')).toBeVisible()
})
