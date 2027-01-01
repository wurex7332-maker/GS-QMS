import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {signIn} from './workbenchSession.js'
import {qeFixture} from './qeFixture.js'

test('QE-02 delayed receipts, offline permissions and editor isolation across projects',async t=>{
  const {accounts,post,save,role,key,draft,cleanups,origin,object,user}=await qeFixture(t)
  const {session,phone,pass}=accounts[0]
  await save({...role,version:1,features:[role.features[0],{area:'issues',ops:['view','add','edit']}]})
  const x=await post('qeCreate',{project:{...draft,name:'甲项目'},key:key()},session)
  const y=await post('qeCreate',{project:{...draft,name:'乙项目'},key:key()},session)
  const {id,version,membersVersion,stageVersion,fieldsVersion,models}=await post('issueRead',{id:y.id},session)
  const ref={id,version,membersVersion,stageVersion,fieldsVersion}
  await object({progress:'旧台账'},{area:'issues',keys:['project:Y'],relations:{[user]:{qe:['own']}}})
  for(const description of ['弹簧回位慢','线轮与侧板干涉']){
    const entry={description,grade:'B',category:'组装',part:'',code:'',models:models.map(m=>m.id),images:[],values:{}}
    await post('issueSave',{key:key(),...ref,change:{action:'create',entry}},session)
  }
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  p.setDefaultTimeout(8000)
  const btn=(page,name)=>page.getByRole('button',{name,exact:true})
  const click=name=>btn(p,name).click()
  const fail=route=>route.abort()
  const lost=async route=>{
    const res=await route.fetch()
    assert.equal(res.status(),200)
    // The HTTPS service has committed. Deliver a truncated JSON envelope.
    await route.fulfill({response:res,body:'{'})
  }
  await signIn(p,origin,phone,pass,'测试2')
  await btn(p.locator('.qe-lane-body section').filter({hasText:'乙项目'}),'进入台账 ›').click()
  await click('栏位设置')
  const label=p.getByPlaceholder('自定义文本栏位')
  await label.fill('试制批次')
  await p.route('**/qeProjects',fail,{times:1})
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await click('重新核对权限')
  await expect(label).toHaveValue('试制批次')
  await click('添加')
  await p.route('**/issueSave',lost,{times:1})
  await p.route('**/issueReceipt',fail,{times:1})
  await click('应用栏位')
  await btn(p.getByRole('dialog'),'核对回执').click()
  await expect(p.locator('.qledger')).toContainText('试制批次')
  await click('新增一行')
  const input=p.locator('.qi-writing textarea')
  await input.fill('线轮与侧板干涉')
  await expect(btn(p,'下钻')).toBeDisabled()
  await p.route('**/issueSave',lost,{times:1})
  await p.route('**/issueReadV5',fail,{times:1})
  const committed=p.waitForResponse(r=>r.url().endsWith('/issueReceipt')&&r.ok())
  await click('暂存草稿，转入原问题')
  const confirmed=await (await committed).json()
  assert.equal(confirmed.state,'done')
  assert.equal(confirmed.action,'draft')
  await expect(p.locator('.qi-history h2')).toContainText('问题 2')
  // Recover a different project's pending acknowledgement while editing Y.
  const auth=await p.evaluate(()=>Object.keys(history.state??{}))
  assert.ok(auth.every(s=>!s.startsWith('qms.pending.issue.')))
  const open=(await post('qeProjects',{},session)).rows.find(r=>r.project.id===x.id).project
  const token=key()
  const ack=await post('qeAdvance',{id:x.id,version:open.version,stageVersion:open.stageVersion,membersVersion:open.membersVersion,key:token},session)
  assert.equal(ack.version,2)
  const account=(await p.evaluate(async()=> (await (await fetch('/api/v1/auth/session')).json()).account))
  await p.evaluate(({token,user,account,x})=>{
    history.replaceState({...history.state,['qms.pending.qe.'+user+'.'+account+'.'+token.split('.')[0]+'.'+x]:
      JSON.stringify({key:token,operation:'qeAdvance'})},'')
  },{token,user,account,x:x.id})
  let restore=false
  await p.route('**/qeReceipt',route=>restore?route.continue():route.fulfill({status:503,body:'{}'}))
  await p.reload()
  await expect(btn(p,'重新查询')).toBeEnabled()
  await btn(p.locator('.qe-lane-body section').filter({hasText:'乙项目'}),'进入台账 ›').click()
  await click('新增一行')
  await input.fill('乙项目保留输入')
  await expect(btn(p,'重新查询')).toBeEnabled()
  restore=true
  await click('重新查询')
  await expect(btn(p,'重新查询')).toHaveCount(0)
  await expect(p.locator('.qi-head')).toContainText('乙项目')
  await expect(input).toHaveValue('乙项目保留输入')
  await post('qeAdvanceOpen',{id,version,stageVersion,membersVersion,confirmedOpen:2,key:key()},session)
  await click('保存问题')
  await click('核对新版')
  await click('保留输入并载入')
  await expect(input).toHaveValue('乙项目保留输入')
  await click('保存问题')
  await expect(p.locator('.qi-writing')).toHaveCount(0)
  const updated=await post('issueRead',{id},session)
  assert.equal(updated.events.at(-1).phase,'TR')
  assert.equal(updated.events.at(-1).entry.description,'乙项目保留输入')
  assert.equal((await post('issueRead',{id:x.id},session)).events.length,0)
  await click('‹ 返回工作台')
  await click('未结案')
  await btn(p.locator('.qe-lane-body section').filter({hasText:'乙项目'}),'进入台账 ›').click()
  await expect(p.locator('.qledger')).toContainText('乙项目保留输入')
  await click('‹ 返回工作台')
  await expect(p.locator('.qwork h2').first()).toHaveText('未结案')
  // Revoke X on another connection before the old project card is used.
  await save({...role,version:2,features:[role.features[0],{area:'issues',ops:['view','add','edit']}],
    members:role.members.map(m=>m.person===user?{...m,limit:['project:'+y.id]}:m)})
  await btn(p.locator('.qe-lane-body section').filter({hasText:'甲项目'}),'进入台账 ›').click()
  await expect(p.locator('.error').filter({hasText:'原项目已不在可查看范围'})).toBeVisible()
  await expect(p.locator('.qledger')).toHaveCount(0)
  await expect(p.locator('.qcards')).toContainText('乙项目')
})
