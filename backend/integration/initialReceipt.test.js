import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {emptyDraft} from '../dist/draftContract.js'
import {initialSetup} from './initialSetup.js'

test('IN-04 successful submission with lost response: reload the batch, recover and return',async t=>{
  const x=await initialSetup(t),{a,post}=x
  await post('templatePublish',x.create(),a.session)
  await x.start(a,'IN04-RECEIPT','虚构甲','IN-100')
  const startId=await x.start(x.b,'IN04-TAKEN','虚构乙','IN-100')
  const body=emptyDraft((await post('templateReadV2',{code:'IN-100'},x.b.session)).record)
  body.points[0].values=['0.0300','0.01','0.01','0.01','0.01']
  Object.assign(body.visual,{actual:'12',defects:'1',decision:'不合格'})
  const draft=await x.call(x.b,'draftSave',{startId,key:x.key(),expected:0,body})
  await x.call(a,'draftTake',{id:draft.id,key:x.key(),expected:1})
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  x.cleanups.unshift(()=>browser.close())
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1024,height:576}})
  page.setDefaultTimeout(12000)
  let requestKey,submits=0,lookups=0
  page.on('request',r=>{
    if(r.url().endsWith('/auth/initialSubmit'))submits++
    if(r.url().endsWith('/auth/initialReceipt')){
      assert.equal(r.postDataJSON().key,requestKey)
      lookups++
    }
  })
  // Drop the response only after the real server has committed.
  await page.route('**/auth/initialSubmit',async route=>{
    requestKey=route.request().postDataJSON().key
    const response=await route.fetch()
    assert.equal(response.status(),200)
    await route.abort('failed')
  },{times:1})
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.getByLabel(name,{exact:true})
  const recover=button('核对提交结果'),back=button('返回来料台账')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(x.origin+'/#/auth')
  await page.getByPlaceholder('请输入手机号').fill(a.number)
  await page.getByPlaceholder('请输入密码').fill(a.pass)
  await button('登录').click()
  await button('来料检验台账').click()
  await page.getByRole('row').filter({hasText:'IN04-RECEIPT'}).getByRole('button',{name:'继续检验'}).click()
  await button('正式提交初检').click()
  await expect(field('跳动 样板 1')).toBeFocused()
  for(let i=1;i<=5;i++)await field('跳动 样板 '+i).fill('0.0100')
  await field('外观实检数').fill('30')
  await field('外观不良数').fill('0')
  await page.getByText('外观合格',{exact:true}).click()
  await page.locator('.decision').getByText('合格',{exact:true}).click()
  await button('正式提交初检').click()
  await expect(recover).toBeVisible()
  await page.reload()
  await button('来料检验台账').click()
  await button('查看报告').click()
  await expect(page.getByText('待贴标',{exact:true})).toBeVisible()
  await expect(back).toBeDisabled()
  await recover.click()
  await expect(recover).toHaveCount(0)
  await expect(back).toBeEnabled()
  await expect(button('正式提交初检')).toHaveCount(0)
  await expect(page.getByText('0.0100',{exact:true})).toHaveCount(5)
  await back.click()
  await expect(page.getByRole('heading',{name:'来料检验台账'})).toBeVisible()
  await button('历史报告查询').click()
  await field('搜索历史报告').fill('IN04-RECEIPT')
  await button('查看报告').click()
  await expect(page.getByText('0.0100',{exact:true})).toHaveCount(5)
  await expect(button('保存初检草稿')).toHaveCount(0)
  await expect(button('正式提交初检')).toHaveCount(0)
  await button('返回查询结果').click()
  await expect(field('搜索历史报告')).toHaveValue('IN04-RECEIPT')
  await button('返回来料台账').click()
  await expect(button('查看报告')).toBeVisible()
  assert.equal(submits,1)
  assert.equal(lookups,1)
  assert.equal((await x.query('select count(*) from iqc_initial_report')).rows[0].count,'1')

  await page.setViewportSize({width:1440,height:900})
  await button('继续检验').click()
  await expect(field('跳动 样板 1')).toHaveValue('0.0300')
  await page.locator('.decision').getByText('合格',{exact:true}).click()
  await expect(page.getByText(/外观不合格，整批判为合格/)).toBeVisible()
  await button('正式提交初检').click()
  const note=page.getByPlaceholder('尺寸超差判合格，请说明原因')
  await expect(note).toBeFocused()
  assert.equal(submits,1)
  await note.fill('虚构样件核对记录')
  await button('正式提交初检').click()
  const detail=page.getByLabel('初检正式报告')
  await expect(detail).toContainText('IN04-TAKEN')
  await expect(detail).toContainText('虚构样件核对记录')
  await expect(detail).toContainText('0.0300')
  await expect(button('正式提交初检')).toHaveCount(0)
  assert.equal(submits,2)
  assert.deepEqual(errors,[])
})
