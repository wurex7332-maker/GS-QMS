import {test} from 'node:test'
import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
import {withApp} from './app.js'
import {key} from '../src/iqc.js'

const button=(page,name)=>page.getByRole('button',{name,exact:true})
const row=(page,id)=>page.getByRole('row').filter({hasText:id})
const sample=page=>page.getByLabel('右侧卡簧槽 · 槽宽 样板1',{exact:true})
const save=page=>button(page,'保存初检草稿').click()
const alert=page=>page.locator('.batch-alert')
const read=page=>page.evaluate(k=>localStorage.getItem(k),key)
const stored=async(page,id)=>JSON.parse(await read(page)).find(b=>b.id===id)
const replace=(page,raw)=>page.evaluate(([k,data])=>{
  if(data===null)localStorage.removeItem(k)
  else localStorage.setItem(k,data)
},[key,raw])

async function openPair(page,url) {
  const peer=await page.context().newPage()
  await Promise.all([page,peer].map(async tab=>{
    await tab.goto(url+'#/iqc/workbench')
    await expect(button(tab,'开始来料检验')).toBeVisible()
  }))
  return peer
}

async function enter(page,id,value) {
  await button(page,'开始来料检验').click()
  await page.getByRole('combobox',{name:'纸单料号'}).fill('GS-1001')
  await page.getByRole('option',{name:'GS-1001 · 主轴'}).click()
  await page.getByLabel('纸单批次').fill(id)
  await page.getByLabel('纸单数量').fill('100')
  await page.getByLabel('本批供应商').fill('T38 模拟厂')
  await page.getByLabel('纸单数量').click()
  await button(page,'进入检验').click()
  await sample(page).fill(value)
}

// 先持有与应用相同的锁，确认两页都已请求保存后再放行，稳定复现并发窗口。
async function race(page,peer) {
  await page.evaluate(k=>new Promise(ready=>{
    navigator.locks.request(k,()=>new Promise(release=>{
      window.releaseWrite=release
      ready()
    }))
  }),key)
  try {
    await Promise.all([save(page),save(peer)])
    await expect.poll(()=>page.evaluate(async k=>
      (await navigator.locks.query()).pending.filter(l=>l.name===k).length,key)).toBe(2)
  } finally {
    await page.evaluate(()=>window.releaseWrite())
  }
}

test('IQC-T38 损坏的批次不覆盖原表，重读恢复编辑，写入失败可重试',()=>withApp(async({page,url})=>{
  const peer=await openPair(page,url)
  const id='T38-RESTORE'
  await enter(page,id,'1.21')
  await save(page)
  await expect(page.getByText(/草稿保存于/)).toBeVisible()
  const baseline=await read(page)
  await sample(page).fill('1.22')
  for (const [raw,reason] of [['{','无法解析'],['[{"records":[]}]','格式错误'],[null,'已被清除']]) {
    await replace(peer,raw)
    await expect(alert(page)).toContainText(reason)
    await save(page)
    await expect(sample(page)).toHaveValue('1.22')
    assert.equal(await read(peer),raw)
  }
  await replace(peer,baseline)
  await expect(alert(page)).toHaveCount(0)
  await expect(sample(page)).toHaveValue('1.22')
  await page.evaluate(k=>{
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(name,value){
      if(name===k)throw new DOMException('模拟空间不足','QuotaExceededError')
      set.call(this,name,value)
    }
    window.restoreWrite=()=>{Storage.prototype.setItem=set}
  },key)
  await save(page)
  await expect(alert(page)).toContainText('保存失败')
  assert.equal(await read(peer),baseline)
  await page.evaluate(()=>window.restoreWrite())
  await button(page,'重新读取批次').click()
  await expect(sample(page)).toHaveValue('1.22')
  await save(page)
  await expect(page.getByText(/草稿保存于/)).not.toContainText('未保存的修改')
  const batch=await stored(peer,id)
  assert.equal(batch.activity.filter(e=>e.type==='保存初检草稿').length,2)
  assert.equal(batch.records.length,0)
  await page.reload()
  await button(row(page,id),'继续检验').click()
  await expect(sample(page)).toHaveValue('1.22')
}))

test('IQC-T38 首次拒读以及录入中拒读均有恢复入口，QE 和历史查询可用',()=>withApp(async({page,url})=>{
  await page.addInitScript(k=>{
    const get=Storage.prototype.getItem
    window.denyRead=true
    Storage.prototype.getItem=function(name){
      if(name===k&&window.denyRead)throw new DOMException('模拟拒读','SecurityError')
      return get.call(this,name)
    }
  },key)
  await page.goto(url+'#/iqc/workbench')
  await page.reload()
  await expect(alert(page)).toContainText('无法读取')
  await expect(button(page,'开始来料检验')).toHaveCount(0)
  await page.goto(url+'#/qe')
  await expect(page.locator('.qhead')).toContainText('QE 工作台')
  await page.goto(url+'#/iqc/workbench')
  await page.evaluate(()=>{window.denyRead=false})
  await button(page,'重新读取批次').click()
  const peer=await openPair(page,url)
  await enter(page,'T38-READ','1.19')
  await page.evaluate(()=>{window.denyRead=true})
  await replace(peer,'[]')
  await expect(alert(page)).toContainText('无法读取')
  await expect(sample(page)).toHaveValue('1.19')
  await page.evaluate(()=>{window.denyRead=false})
  await button(page,'重新读取批次').click()
  await save(page)
  await expect(page.getByText(/草稿保存于/)).toBeVisible()
  const saved=await read(page)
  await page.goto(url+'#/iqc/reports')
  await expect(page.getByRole('heading',{name:'历史报告查询'})).toBeVisible()
  assert.equal(await read(page),saved)
}))

test('IQC-T38 同批并发仅保存一份，另一页保留输入且不能覆盖',()=>withApp(async({page,url})=>{
  const peer=await openPair(page,url)
  const id='T38-SAME'
  await enter(page,id,'1.21')
  await enter(peer,id,'1.24')
  await race(page,peer)
  await expect.poll(async()=>await alert(page).count()+await alert(peer).count()).toBe(1)
  const [winner,loser,typed]=await alert(page).count()?[peer,page,'1.21']:[page,peer,'1.24']
  await expect(winner.getByText(/草稿保存于/)).toBeVisible()
  await expect(alert(loser)).toContainText('其他标签页已更新本批记录')
  const raw=await read(winner)
  assert.equal(JSON.parse(raw).filter(b=>b.id===id).length,1)
  await button(loser,'重新读取批次').click()
  await save(loser)
  await expect(sample(loser)).toHaveValue(typed)
  assert.equal(await read(loser),raw)
}))

test('IQC-T38 异批并发分别保存，刷新回查两份草稿',()=>withApp(async({page,url})=>{
  const peer=await openPair(page,url)
  const cases=[[page,'T38-A','1.18'],[peer,'T38-B','1.23']]
  for(const args of cases)await enter(...args)
  await race(page,peer)
  for(const [tab] of cases)await expect(tab.getByText(/草稿保存于/)).toBeVisible()
  for(const [tab,id,value] of cases){
    await tab.reload()
    await button(row(tab,id),'继续检验').click()
    await expect(sample(tab)).toHaveValue(value)
    await expect(alert(tab)).toHaveCount(0)
  }
}))

test('IQC-T38 另一经办人接手后，原页面不能再写入',()=>withApp(async({page,url})=>{
  const peer=await openPair(page,url)
  const id='T38-TRANSFER'
  await enter(page,id,'1.20')
  await save(page)
  await expect(page.getByText(/草稿保存于/)).toBeVisible()
  await sample(page).fill('1.27')
  await peer.getByRole('combobox',{name:'切换演示账号'}).press('Enter')
  await peer.getByRole('option',{name:'IQC · 李芳'}).click()
  await peer.getByText(/^团队工作/).first().click()
  await button(row(peer,id),'接手工作').click()
  await button(peer,'确认接手并继续').click()
  await expect(sample(peer)).toHaveValue('1.20')
  await expect(alert(page)).toContainText('其他标签页已更新本批记录')
  const before=await read(peer)
  await save(page)
  await expect(sample(page)).toHaveValue('1.27')
  assert.equal((await stored(peer,id)).owner,'iqc2')
  assert.equal(await read(page),before)
}))

test('IQC-T38 异批嵌套损坏不进入当前快照，恢复后可续填，首读同样拒绝',()=>withApp(async({page,url})=>{
  const peer=await openPair(page,url)
  await enter(peer,'T38-BAD','1.13')
  await save(peer)
  await expect(peer.getByText(/草稿保存于/)).toBeVisible()
  const valid=await read(peer)
  await enter(page,'T38-EDIT','1.17')
  for(const damage of [
    b=>b.draft.record.plan={type:'self',note:42},
    b=>b.activity.push({type:'接手工作',actor:'iqc2'}),
  ]){
    const rows=JSON.parse(valid)
    damage(rows.find(b=>b.id==='T38-BAD'))
    const bad=JSON.stringify(rows)
    await replace(peer,bad)
    await expect(alert(page)).toContainText('检验记录格式错误')
    await save(page)
    await expect(sample(page)).toHaveValue('1.17')
    assert.equal(await read(peer),bad)
    await peer.reload()
    await expect(alert(peer)).toContainText('检验记录格式错误')
    await expect(button(peer,'开始来料检验')).toHaveCount(0)
    await replace(peer,valid)
    await expect(alert(page)).toHaveCount(0)
    await expect(sample(page)).toHaveValue('1.17')
  }
  await save(page)
  await expect(page.getByText(/草稿保存于/)).toBeVisible()
  assert.deepEqual(await stored(peer,'T38-BAD'),JSON.parse(valid).find(b=>b.id==='T38-BAD'))
  assert.equal((await stored(peer,'T38-EDIT')).activity.filter(e=>e.type==='保存初检草稿').length,1)
}))

test('IQC-T38 组长转交保留异批刷新前的输入，本批变动拒绝旧转交',()=>withApp(async({page,url})=>{
  const peer=await openPair(page,url)
  const a='IQC-DEMO-004', b='T38-OTHER'
  await page.getByRole('combobox',{name:'切换演示账号'}).press('Enter')
  await page.getByRole('option',{name:'IQC 组长 · 潘武'}).click()
  const dialog=page.getByRole('dialog',{name:'转交工作'})
  const reason=dialog.locator('input[aria-label="转交原因"]')
  const confirm=button(dialog,'确认转交')
  async function choose(id){
    await button(row(page,id),'转交').click()
    await dialog.getByRole('combobox',{name:'转交给'}).press('Enter')
    await page.getByRole('option',{name:/李芳 · 当前/}).click()
    await reason.fill('换班继续 '+id)
    await dialog.locator('.flow').click()
    await expect(confirm).toBeEnabled()
  }
  await choose(a)
  await enter(peer,b,'1.12')
  await save(peer)
  await expect(page.locator('.lead tr').filter({hasText:b})).toBeVisible()
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.flow')).toContainText('李芳')
  await expect(reason).toHaveValue('换班继续 '+a)
  const other=await stored(peer,b)
  await confirm.click()
  await expect(dialog).toBeHidden()
  const handed=await stored(page,a)
  assert.equal(handed.owner,'iqc2')
  assert.equal(handed.activity.at(-1).reason,'换班继续 '+a)
  assert.deepEqual(await stored(page,b),other)

  await choose(b)
  await sample(peer).fill('1.15')
  await save(peer)
  await expect(dialog).toContainText('批次已更新')
  await expect(confirm).toBeDisabled()
  await expect(reason).toHaveValue('换班继续 '+b)
  const changed=await stored(page,b)
  assert.equal(changed.owner,'iqc')
  assert.notEqual(changed.draft.revision,other.draft.revision)
}))
