import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {setup} from './access.js'
import {installLoginPicker} from './loginPicker.js'

test('AUTH-02 test picker fills the original form only, login, logout and grants remain server decisions',async t=>{
  const x=await setup(t)
  const {origin,cleanups,phone,pass,user,member,sample,save}=x
  const iqc=await member(user)
  const alt='10000000008'
  const qe=await x.add(user,alt)
  await save({...sample(iqc),profile:'iqc',name:'来料检验岗'})
  await save({...sample(await member(user,'0008')),profile:'qe',name:'项目品质岗',features:[{area:'projects',ops:['view']}]})
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:720}})
  const page=await ctx.newPage()
  const url=origin+'/#/auth'
  const picker=page.getByRole('combobox',{name:'模拟账号',exact:true})
  const number=page.getByPlaceholder('请输入手机号')
  const password=page.getByPlaceholder('请输入密码')
  const click=label=>page.getByRole('button',{name:label,exact:true}).click()
  const choose=async key=>{await picker.focus();await picker.press(key)}
  const requests=[]
  page.on('request',r=>{if(r.url().endsWith('/auth/login'))requests.push(r.method())})
  const profiles={admin:{phone:x.primary,pw:x.pw},iqc:{phone,pw:pass},qe:{phone:alt,pw:qe.pass}}
  let unavailable=false,delay=false,started=false
  const release=Promise.withResolvers()
  await installLoginPicker(page,{origin,environment:'test',credential:key=>{
    if(unavailable)throw Error('private loader failure')
    if(delay&&key==='admin'){started=true;return release.promise}
    return profiles[key]
  }})
  const normal=await ctx.newPage()
  await normal.goto(url)
  await expect(normal.getByPlaceholder('请输入手机号')).toBeVisible()
  await expect(normal.getByText('模拟账号')).toHaveCount(0)
  const manifest=JSON.parse(readFileSync(new URL('../dist/assets.json',import.meta.url)))
  for(const path of Object.keys(manifest)){
    const file=readFileSync(new URL('../../frontend/formal/dist/'+path,import.meta.url))
    for(const marker of ['模拟账号','__qmsPick','本机验收'])assert.ok(!file.includes(marker))
  }
  await normal.close()
  await page.goto(url)
  await expect(picker).toHaveValue('')
  await choose('ArrowDown')
  await expect(number).toHaveValue(x.primary)
  await expect(page.getByText('已填入，请点击登录')).toBeVisible()
  const inputRect=await number.locator('xpath=ancestor::div[contains(@class,"el-input__wrapper")]').boundingBox()
  const menuRect=await picker.boundingBox()
  assert.ok(Math.abs(inputRect.x-menuRect.x)<2&&Math.abs(inputRect.width-menuRect.width)<2)
  await expect(password).toHaveAttribute('type','password')
  await page.locator('.login-form .el-input__password').click()
  await expect(password).toHaveAttribute('type','text')
  await choose('ArrowDown')
  await expect(number).toHaveValue(phone)
  await expect(password).toHaveAttribute('type','password')
  await expect.poll(async()=>await password.evaluate(el=>el.value.length>0)).toBe(true)
  assert.deepEqual(requests,[])
  await number.fill(alt)
  await expect(password).toHaveValue('')
  await expect(picker).toHaveValue('')
  await password.fill(randomUUID())
  const denied=page.waitForResponse(r=>r.url().endsWith('/auth/login'))
  await click('登录')
  assert.equal((await denied).status(),401)
  await expect(picker).toBeVisible()
  unavailable=true
  await choose('End')
  await expect(page.getByText('无法填入，请手动登录')).toBeVisible()
  await expect(password).toHaveValue('')
  await expect(number).toHaveValue('')
  assert.ok(!(await page.locator('body').innerText()).includes('private loader failure'))
  unavailable=false
  for(const [id,key,desk] of [['qe','End','我的项目'],['iqc','ArrowUp','历史报告'],['admin','ArrowDown','账号管理']]){
    if(id==='iqc')await choose('End')
    await choose(key)
    await expect(number).toHaveValue(profiles[id].phone)
    await expect.poll(async()=>password.evaluate(el=>el.value.length>0)).toBe(true)
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
    const ok=page.waitForResponse(r=>r.url().endsWith('/auth/login'))
    await click('登录')
    assert.equal((await ok).status(),200)
    await expect(page.getByRole('button',{name:desk,exact:true})).toBeVisible()
    await expect(picker).toHaveCount(0)
    if(id!=='admin')await expect(page.getByRole('button',{name:'账号管理'})).toHaveCount(0)
    if(id==='iqc')await expect(page.getByRole('button',{name:'我的项目'})).toHaveCount(0)
    await click('退出登录')
    await expect(picker).toHaveValue('')
    await expect(password).toHaveValue('')
  }
  assert.deepEqual(requests,Array(4).fill('POST'))
  await page.reload()
  await expect(picker).toHaveCount(1)
  await choose('End')
  await expect(number).toHaveValue(alt)
  await choose('Home')
  await expect(number).toHaveValue('')
  await expect(password).toHaveValue('')
  delay=true
  await choose('ArrowDown')
  await expect.poll(()=>started).toBe(true)
  await click('登录')
  assert.equal(requests.length,4)
  await choose('End')
  await expect(number).toHaveValue(alt)
  release.resolve(profiles.admin)
  await expect(picker).toHaveValue('qe')
  await expect(number).toHaveValue(alt)
  await choose('Home')
  await number.fill(phone)
  await password.fill(pass)
  await click('登录')
  await expect(page.getByRole('button',{name:'历史报告',exact:true})).toBeVisible()
  assert.equal(requests.length,5)
  await click('退出登录')
  const other=await member(user,'0008')
  await x.post('manage',{key:x.key(),action:'disable',basis:'quality',person:user,account:other.account,
    version:1,confirmedBy:x.quality,effectiveAt:new Date().toISOString()},x.admin)
  await choose('End')
  await expect(number).toHaveValue(alt)
  const disabled=page.waitForResponse(r=>r.url().endsWith('/auth/login'))
  await click('登录')
  assert.equal((await disabled).status(),401)
  await expect(page.locator('header.desk-bar')).toHaveCount(0)
  await expect(number).toHaveValue('')
  await expect(picker).toHaveValue('')
  await expect(page.getByText('已填入，请点击登录')).toHaveCount(0)
  await choose('End')
  await expect(number).toHaveValue(alt)
  assert.equal(requests.length,6)
  await choose('Home')
  const issued=await x.post('manage',{key:x.key(),action:'reset',basis:'inPerson',
    person:user,account:iqc.account,version:1},x.admin)
  await number.fill(phone)
  await password.fill(issued.temporary)
  await click('登录')
  await expect(page.getByRole('heading',{name:'设置新密码'})).toBeVisible()
  await expect(picker).toHaveCount(0)
  await expect(page.locator('input[autocomplete="new-password"]')).toHaveCount(2)
  await click('退出登录')
  await expect(picker).toHaveValue('')
})

test('AUTH-02 eight acceptance posts use one picker, only the server grants access',async t=>{
  const x=await setup(t)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  x.cleanups.unshift(()=>browser.close())
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1280,height:720}})
  const additionalRoles=['leader','supervisor','manager','pe','engineering','purchase']
  const used=[]
  let submits=0
  page.on('request',r=>{if(r.url().endsWith('/auth/login'))submits++})
  await installLoginPicker(page,{origin:x.origin,environment:'test',additionalRoles,credential:key=>{
    used.push(key)
    if(key!=='purchase')throw Error('not provisioned')
    return {phone:x.phone,pw:x.pass}
  }})
  await page.goto(x.origin+'/#/auth')
  const picker=page.getByRole('combobox',{name:'模拟账号',exact:true})
  await expect(picker.locator('option')).toHaveText(['手动登录','主管理员','IQC 检验员','QE 工程师',
    'IQC 组长','品质主管','品质经理','项目工程','工程签核','采购'])
  const login=async()=>{
    const before=submits
    await picker.press('End')
    await expect(page.getByText('已填入，请点击登录',{exact:true})).toBeVisible()
    assert.equal(submits,before)
    await page.getByRole('button',{name:'登录',exact:true}).click()
    await expect(page.locator('header.desk-bar')).toContainText('测试2')
    assert.equal(submits,before+1)
    await expect(page.getByRole('button',{name:'账号管理',exact:true})).toHaveCount(0)
  }
  await login()
  await expect(page.getByText('当前没有生效的业务权限',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'退出登录',exact:true}).click()
  await expect(picker).toHaveValue('')
  const m=await x.member(x.user)
  await x.save({...x.sample(m),name:'验收专用 · 采购',features:[{area:'purchase',ops:['view']}]})
  await login()
  await expect(page.getByRole('button',{name:'采购特别申请',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'我的项目',exact:true})).toHaveCount(0)
  assert.deepEqual(used,['purchase','purchase'])
})
