import test from 'node:test'
import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
import {withApp} from './app.js'
import {demoBatches,key,point} from '../src/iqc.js'
import {templateStore} from '../src/iqcTemplate.js'
import {calendarKey} from '../src/iqcMetrics.js'

const source=JSON.stringify(demoBatches())
const template={code:'GS-1001',name:'主轴',drawing:'T39 模拟图纸 C',version:3,
  actor:'iqc',time:'2026-12-21 10:00:00',standardPoints:[point(1,'外径','9','11','千分尺')]}
const versions=JSON.stringify([template])
const days=JSON.stringify({off:['2026-12-24'],on:['2026-12-26']})
const keys=[key,templateStore,calendarKey]
const set=(page,k,v)=>page.evaluate(([name,raw])=>localStorage.setItem(name,raw),[k,v])
const read=page=>page.evaluate(names=>names.map(k=>localStorage.getItem(k)),keys)
const alert=page=>page.getByRole('alert').filter({hasText:'IQC 已暂停写入'})
const row=(page,id)=>page.getByRole('row').filter({hasText:id})
const action=(parent,name)=>parent.getByRole('button',{name,exact:true})

async function seed(page,url){
  await set(page,key,source)
  await set(page,templateStore,versions)
  await set(page,calendarKey,days)
  await page.goto(url+'#/iqc/workbench')
  await page.reload()
  await expect(action(page,'开始来料检验')).toBeVisible()
}

test('IQC-T39 拒绝异常新件标记及大小写冲突，恢复后新批带出唯一最新模板',
  ()=>withApp(async({page,url,button})=>{
  await seed(page,url)
  const v4={...template,version:4,drawing:'T39 有效图纸 D',isNew:false}
  const valid=JSON.stringify([template,v4])
  for(const [bad,reason] of [
    [[{...template,isNew:'false'}],'新件标记'],
    [[{...template,isNew:true}],'新件标记'],
    [[{...template,code:'gs-1001'}],'料号'],
    [[template,{...v4,code:'gs-1001'}],'料号'],
    [[{...template,code:'QA-a'},{...v4,code:'qa-A'}],'料号']
  ]){
    const raw=JSON.stringify(bad)
    await set(page,templateStore,raw)
    await page.reload()
    await expect(alert(page)).toContainText(reason)
    await expect(button('开始来料检验')).toHaveCount(0)
    assert.deepEqual(await read(page),[source,raw,days])
    await set(page,templateStore,valid)
    await button('重新读取').click()
    await expect(button('开始来料检验')).toBeVisible()
  }
  await action(row(page,'IQC-DEMO-001'),'开始检验').click()
  await expect(page.getByPlaceholder('图纸编号、版本或检验标准')).toHaveValue(v4.drawing)
  await page.getByLabel('外径 样板1',{exact:true}).fill('10.24')
  await button('保存初检草稿').click()
  await expect(page.getByText(/草稿保存于/)).toBeVisible()
  const [raw,current]=await read(page)
  const draft=JSON.parse(raw)[0].draft.record
  assert.equal(current,valid)
  assert.equal(draft.templateVersion,4)
  assert.equal(draft.points.length,1)
  assert.equal(draft.basis,v4.drawing)
}))

test('IQC-T39 组长只读履历在修复重读及跨页更新后原位刷新，返回编辑取新版',
  ()=>withApp(async({page,url})=>{
  await seed(page,url)
  const peer=await page.context().newPage()
  await peer.goto(url+'#/qe')
  await page.getByRole('combobox',{name:'切换演示账号'}).press('Enter')
  await page.getByRole('option',{name:'IQC 组长 · 潘武'}).click()
  const logButton=page.locator('.lead .bar').filter({hasText:'模板更新记录'}).getByRole('button')
  await expect(logButton).toHaveText('1 项')
  await logButton.click()
  const history=page.getByRole('dialog',{name:'模板变更履历'})
  const latest=history.locator('.versions summary').first()
  await expect(latest).toContainText('V03')
  await set(peer,templateStore,'null')
  await expect(history.getByRole('alert')).toContainText('检验模板')
  const v4={...template,version:4,drawing:'恢复图纸 D'}
  await set(page,templateStore,JSON.stringify([template,v4]))
  await action(history,'重新读取').click()
  await expect(history.getByRole('alert')).toHaveCount(0)
  await expect(latest).toContainText('V04')
  await expect(history).toContainText('共 2 项')
  const v5={...template,version:5,drawing:'最新图纸 E'}
  const updated=JSON.stringify([template,v4,v5])
  await set(peer,templateStore,updated)
  await expect(latest).toContainText('V05')
  await expect(history).toContainText('共 3 项')
  await action(history,'返回模板管理').click()
  await expect(page.getByLabel('模板检验依据',{exact:true})).toHaveValue(v5.drawing)
  assert.deepEqual(await read(page),[source,updated,days])
}))

test('IQC-T39 损坏的模板或日历进入 IQC 前被拦截，QE、旧记录及恢复后的版本可核对',
  {timeout:90000},()=>withApp(async({page,url,button})=>{
  await seed(page,url)
  for(const [kind,bad] of [
    ['检验模板','{'],['检验模板',JSON.stringify([{...template,code:12345}])],
    ['检验模板',JSON.stringify([{...template,standardPoints:[null]}])],
    ['检验模板',JSON.stringify([{...template,standardPoints:[{...template.standardPoints[0],kind:'螺纹',name:42}]}])],
    ...['{','null','{"off":1,"on":[]}','{"off":[],"on":1}',''].map(value=>['工作日历',value])
  ]){
    const k=kind==='工作日历'?calendarKey:templateStore
    await set(page,k,bad)
    await page.reload()
    await expect(alert(page)).toContainText(kind)
    await expect(button('开始来料检验')).toHaveCount(0)
    await page.goto(url+'#/qe')
    await expect(page.locator('.qhead')).toContainText('QE 工作台')
    await page.goto(url+'#/iqc/workbench')
    await expect(alert(page)).toBeVisible()
    assert.deepEqual(await read(page),[source,k===templateStore?bad:versions,k===calendarKey?bad:days])
    await set(page,k,k===templateStore?versions:days)
    await button('重新读取').click()
    await expect(button('开始来料检验')).toBeVisible()
  }
  await button('来料检验台账').click()
  await expect(row(page,'IQC-DEMO-001')).toBeVisible()
  await button('历史报告查询').click()
  await expect(row(page,'IQC-DEMO-004')).toBeVisible()
  await page.goto(url+'#/iqc/workbench')
  await button('检验模板管理').click()
  await expect(page.getByRole('dialog',{name:'检验模板管理'})).toContainText('V03')
  assert.deepEqual(await read(page),[source,versions,days])
}))

test('IQC-T39 跨页损坏不丢输入，不写坏配置，恢复后按原版与原期限保存，新批按新配置计时',
  ()=>withApp(async({page,url,button})=>{
  await seed(page,url)
  const peer=await page.context().newPage()
  await peer.goto(url+'#/qe')
  await expect(peer.locator('.qhead')).toContainText('QE 工作台')
  await action(row(page,'IQC-DEMO-001'),'开始检验').click()
  const field=page.getByLabel('外径 样板1',{exact:true})
  await field.fill('10.22')
  await expect(page.locator('.facts')).toContainText('2026-12-26 12:00:00')
  await expect(page.getByPlaceholder('图纸编号、版本或检验标准')).toHaveValue(template.drawing)
  await set(peer,calendarKey,'null')
  await expect(alert(page)).toContainText('工作日历')
  await button('保存初检草稿').click()
  await expect(field).toHaveValue('10.22')
  assert.deepEqual(await read(peer),[source,versions,'null'])
  await set(peer,templateStore,JSON.stringify([{...template,code:41}]))
  await expect(alert(page)).toContainText('检验模板')
  await set(peer,calendarKey,'{"off":[],"on":[]}')
  await button('重新读取').click()
  await expect(alert(page)).toContainText('检验模板')
  await set(peer,templateStore,versions)
  await expect(alert(page)).toHaveCount(0)
  await expect(field).toHaveValue('10.22')
  await button('保存初检草稿').click()
  await expect(page.getByText(/草稿保存于/)).toBeVisible()
  const [saved]=await read(peer)
  const first=JSON.parse(saved)[0]
  assert.equal(first.draft.record.templateVersion,3)
  assert.equal(first.draft.record.points[0].values[0],'10.22')
  assert.equal(first.dueAt,'2026-12-26 12:00:00')
  await page.reload()
  await action(row(page,'IQC-DEMO-001'),'继续检验').click()
  await expect(field).toHaveValue('10.22')
  await expect(page.locator('.facts')).toContainText(first.dueAt)
  await button('返回来料台账').click()
  await action(row(page,'IQC-DEMO-002'),'开始检验').click()
  await expect(page.locator('.facts')).toContainText('2026-12-25 12:00:00')
  assert.equal((await read(peer))[0],saved)
}))

test('IQC-T39 组长查看跨页日历变化，模板编辑中遇到异常不会覆盖新版本或清空输入',
  ()=>withApp(async({page,url,button})=>{
  await seed(page,url)
  const peer=await page.context().newPage()
  await peer.goto(url+'#/qe')
  await page.getByRole('combobox',{name:'切换演示账号'}).press('Enter')
  await page.getByRole('option',{name:'IQC 组长 · 潘武'}).click()
  await page.locator('.lead').waitFor()
  await button('统计口径').click()
  const rules=page.getByRole('dialog',{name:'统计口径与工作日历'})
  await expect(rules).toBeVisible()
  await set(peer,calendarKey,'{"off":1,"on":[]}')
  await expect(rules.getByRole('alert')).toContainText('工作日历')
  await action(rules,'追加 5 批统计样例').click()
  assert.equal((await read(peer))[0],source)
  await set(peer,calendarKey,days)
  await expect(rules.getByRole('alert')).toHaveCount(0)
  await action(rules,'返回工作台').click()
  await page.locator('.lead').getByRole('button',{name:/检验模板管理/}).click()
  const dialog=page.getByRole('dialog',{name:'检验模板管理'})
  await dialog.getByLabel('模板品名',{exact:true}).fill('T39 暂未保存')
  await set(peer,templateStore,'null')
  await expect(dialog.getByRole('alert')).toContainText('检验模板')
  await action(dialog,'核对变更').click()
  const review=page.getByRole('dialog',{name:'核对共用模板变更'})
  await action(review,'保存并立即生效').click()
  assert.equal((await read(peer))[1],'null')
  const newer=JSON.stringify([template,{...template,version:4,name:'另一页修改'}])
  await set(peer,templateStore,newer)
  await expect(review.getByRole('alert')).toHaveCount(0)
  await action(review,'保存并立即生效').click()
  await expect(page.getByText('其他页面已更新模板，请重新打开核对')).toBeVisible()
  await action(review,'返回编辑').click()
  await expect(dialog.getByLabel('模板品名',{exact:true})).toHaveValue('T39 暂未保存')
  await action(dialog,'变更履历').click()
  const history=page.getByRole('dialog',{name:'模板变更履历'})
  await expect(history.locator('.versions summary').first()).toContainText('V04')
  await action(history,'返回模板管理').click()
  await expect(dialog.getByLabel('模板品名',{exact:true})).toHaveValue('T39 暂未保存')
  await expect(dialog.locator('.tools .el-tag').first()).toHaveText('V03')
  assert.deepEqual(await read(peer),[source,newer,days])
}))
