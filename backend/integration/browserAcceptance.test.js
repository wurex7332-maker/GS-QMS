import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {confirmBrowser,localApproval} from './browserApproval.js'
import {setup} from './access.js'
import {startBrowserAcceptance} from './browserAcceptance.js'

test('AUTH-02 normal server, production output and non-test launch have no browser helper',async t=>{
  const x=await setup(t)
  const page=await x.app.inject({url:'/',headers:{'sec-fetch-dest':'document'}})
  assert.ok(!page.body.includes('_accept'))
  const absent=await x.app.inject({method:'POST',url:'/_accept/begin',payload:{}})
  assert.equal(absent.statusCode,404)
  assert.equal((await x.app.inject({url:'/_accept/picker.js'})).statusCode,404)
  await assert.rejects(startBrowserAcceptance({QMS_ENV:'production',QMS_PORT:String(x.address),
    QMS_DATABASE:x.db.connectionString(x.db.target,'qms_run')},{}))
  const dist=new URL('../dist/',import.meta.url)
  const root=new URL('../../frontend/formal/dist/',import.meta.url)
  const files=[...readdirSync(dist).map(n=>new URL(n,dist)),
    ...Object.keys(JSON.parse(readFileSync(new URL('assets.json',dist)))).map(n=>new URL(n,root))]
  for(const f of files){
    const file=readFileSync(f)
    for(const marker of ['_accept/','qs-test-','qms.acceptance.tab','启用本机测试账号','browserPasses'])assert.ok(!file.includes(marker))
  }
})

test('AUTH-02 local approval, manual fallback, account switching, wrong password and revocation use QMS',async t=>{
  let approvalDir,credentials={},reads=0
  const phones={admin:'10000000001',iqc:'10000000003',qe:'10000000008'}
  const x=await setup(t,env=>startBrowserAcceptance(env,{
    phones,approved:(code,started)=>localApproval(approvalDir)(code,started),
    credential:key=>{reads++;return {phone:phones[key],pw:credentials[key]}}
  }))
  approvalDir=x.db.root
  const {app,origin,user,member,save,sample,add,post,admin,quality,key}=x
  const iqc=await member(user)
  const alt=await add(user,phones.qe)
  credentials={admin:x.pw,iqc:x.pass,qe:alt.pass}
  await save({...sample(iqc),name:'来料检验岗',profile:'iqc'})
  await save({...sample(await member(user,'0008')),profile:'qe',name:'项目品质岗',features:[{area:'projects',ops:['view']}]})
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
  await p.goto(url)
  await button('启用本机测试账号').click()
  const note=p.getByText(/本机确认码 [A-F0-9]{8}/)
  await expect(note).toBeVisible()
  await expect(picker).toHaveCount(0)
  assert.equal(reads,0)
  confirmBrowser(approvalDir,(await note.innerText()).match(/[A-F0-9]{8}/)[0])
  await expect(picker).toBeVisible()
  const other=await ctx.newPage()
  await other.goto(url)
  await expect(other.getByRole('button',{name:'启用本机测试账号'})).toBeVisible()
  await expect(other.getByRole('combobox',{name:'模拟账号'})).toHaveCount(0)
  await other.close()
  await p.reload()
  await expect(picker).toHaveValue('')
  const choose=async(id,k)=>{
    const n=attempts
    await picker.press(k)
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
  await choose('iqc','i')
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
  await logout()
  await choose('admin','ArrowDown')
  await login(200)
  await expect(button('账号管理')).toBeVisible()
  await logout()
  credentials.iqc=randomUUID()
  await choose('iqc','i')
  await login(401)
  await expect(picker).toHaveValue('')
  credentials.iqc=x.pass
  await post('manage',{key:key(),action:'disable',version:1,account:iqc.account,person:user,
    basis:'quality',confirmedBy:quality,effectiveAt:new Date().toISOString()},admin)
  await choose('iqc','i')
  await login(401)
  assert.equal(reads,5)
  assert.equal(leaked,false)
  await button('关闭辅助').click()
  await expect(button('启用本机测试账号')).toBeVisible()
  await expect(picker).toHaveCount(0)
  await number.fill(phones.qe)
  await password.fill(alt.pass)
  await login(200)
  await expect(button('我的项目')).toBeVisible()
})
