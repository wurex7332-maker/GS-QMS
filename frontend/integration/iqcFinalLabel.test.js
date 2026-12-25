import test from 'node:test'
import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
import {withApp} from './app.js'
import {demoBatches,key,createReport,pendingLabel,stageLabels,prepareSubmission,stageInspection} from '../src/iqc.js'
import {accounts,applyAction} from '../src/disposition.js'
import {purchaseRounds} from '../tests/iqcPurchaseRounds.js'
import {addRetest} from '../src/iqcRounds.js'

// 在隔离上下文模拟一次拒写，失败时检查原记录和当前页面，再恢复存储。
async function rejectBatchWrite(page,action,check){
  const read=()=>page.evaluate(k=>localStorage.getItem(k),key)
  const saved=await read()
  await page.evaluate(k=>{
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(name,value){
      if(name===k)throw new DOMException('模拟空间不足','QuotaExceededError')
      return set.call(this,name,value)
    }
    window.restoreWrite=()=>{Storage.prototype.setItem=set}
  },key)
  const alert=page.locator('.batch-alert')
  try{
    await action()
    await expect(alert).toContainText('保存失败')
    await check()
    assert.equal(await read(),saved)
  }finally{
    await page.evaluate(()=>window.restoreWrite())
  }
  await page.getByRole('button',{name:'重新读取批次',exact:true}).click()
  await expect(alert).toHaveCount(0)
}

for(const early of [false,true]){
  test('IQC-T17 同批连续复核：'+(early?'手动换轮提前结案':'批准复检申请')+'后自动打开初检，下一单独立签署',()=>withApp(async({page,url,q,button})=>{
    const batch=purchaseRounds(early?'request':'ready')
    const [first,second]=batch.records
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],key)
    await page.evaluate(([k,b])=>localStorage.setItem(k,JSON.stringify([b])),[key,batch])
    await page.goto(url+'#/iqc/workbench')
    await page.reload()
    await q('.desk-titlebar').getByRole('combobox',{name:'切换演示账号'}).press('Enter')
    await page.getByRole('option',{name:'品质经理 · 王峰',exact:true}).click()
    const tasks=q('.task-row')
    await expect(tasks).toHaveCount(2)
    // 从 A 打开再手动查看 B 时，下一单 A 仍是最初的入口参数。
    await tasks.nth(early?0:1).getByRole('button',{name:'打开报告'}).click()
    if(early)await q('.history').getByRole('button',{name:/复检.*不合格/}).click()
    await expect(q('.case-panel')).toContainText('采购样例B')
    await button(early?'提前结案':'批准并明确处置').click()
    const choices=page.getByRole('radiogroup',{name:'处置结果'})
    await choices.getByText('挑选',{exact:true}).click()
    const reason=q('.case-form input.el-input__inner')
    await reason.fill('B 单独意见')
    const submit=button(early?'确认提前结案':'确认批准')
    if(!early){
      await rejectBatchWrite(page,()=>submit.click(),async()=>{
        await expect(q('.history')).toContainText(second.id)
        await expect(reason).toHaveValue('B 单独意见')
      })
    }
    await submit.click()
    await expect(q('.el-message').filter({hasText:'已打开下一张待复核报告'})).toBeVisible()
    await expect(q('.history')).toContainText(first.id)
    await expect(q('.case-panel')).toContainText('采购样例A')
    const afterB=await read()
    assert.deepEqual(afterB.records[0],first)
    assert.equal(afterB.records[1].actions.at(-1).type,early?'early':'approve')
    assert.equal(afterB.records[1].actions.at(-1).note,'B 单独意见')
    await button('批准并明确处置').click()
    await expect(reason).toHaveValue('')
    await expect(choices.locator('input:checked')).toHaveCount(0)
    await choices.getByText('退货',{exact:true}).click()
    await reason.fill('A 单独意见')
    await button('确认批准').click()
    await expect(q('.el-message').filter({hasText:'暂无下一张'})).toBeVisible()
    const final=await read()
    assert.deepEqual(final.records[1],afterB.records[1])
    assert.equal(final.records[0].actions.at(-1).note,'A 单独意见')
    assert.equal(final.currentReportId,first.id)
  },{mainPreview:process.env.IQC_T17_MAIN==='1'}))
}

test('IQC-T17 多轮申请：经理批准 A，失效的 B 移出待办，原报告可回查终止依据',()=>withApp(async({page,url,q,button})=>{
  const batch=purchaseRounds()
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],key)
  await page.evaluate(([k,b])=>localStorage.setItem(k,JSON.stringify([b])),[key,batch])
  await page.goto(url+'#/iqc/workbench')
  await page.reload()
  const manager=async()=>{
    await q('.desk-titlebar').getByRole('combobox',{name:'切换演示账号'}).press('Enter')
    await page.getByRole('option',{name:'品质经理 · 王峰',exact:true}).click()
    await expect(q('.desk-titlebar')).toContainText('王峰')
  }
  await manager()
  await expect(q('.task-row')).toHaveCount(2)
  await q('.task-row').filter({hasText:'待复核'}).getByRole('button',{name:'打开报告'}).click()
  await button('批准并明确处置').click()
  await page.getByRole('radiogroup',{name:'处置结果'}).getByText('退货',{exact:true}).click()
  await button('确认批准').click()
  await expect(q('.batch-summary')).toContainText('待贴不合格标')
  await expect(q('.batch-summary')).not.toContainText('采购复核中')
  await q('.history').getByRole('button',{name:/复检.*不合格/}).click()
  await expect(q('.case-panel')).toContainText('申请已终止')
  await q('.case-foot summary').click()
  await expect(q('.case-foot')).toContainText('采购样例B')
  await expect(q('.case-foot')).toContainText(batch.records[0].id)
  const saved=await read()
  assert.equal(saved.records[1].actions.at(-1).type,'terminate')
  await page.goto(url+'#/iqc/workbench')
  await page.reload()
  await manager()
  await expect(q('.task-row')).toHaveCount(0)
  assert.deepEqual(await read(),saved)
},{mainPreview:process.env.IQC_T17_MAIN==='1'}))

for(const ambiguous of [false,true]){
  test('IQC-T17 多轮申请：旧记录'+(ambiguous?'无法排序，暂停贴标和完成统计':'恢复最新退货决定'),()=>withApp(async({page,url,q,button})=>{
    const batch=purchaseRounds('approved',ambiguous?'2026-12-22 10:07:00':'2026-12-22 10:20:00')
    const raw=JSON.stringify([batch])
    await page.evaluate(([k,s])=>localStorage.setItem(k,s),[key,raw])
    await page.goto(url+'#/iqc/workbench')
    await page.reload()
    const row=page.getByRole('row').filter({hasText:batch.id})
    const label=ambiguous?'待人工核对':'待贴不合格标'
    await expect(row).toContainText(ambiguous?label:'不合格标')
    await expect(row.getByRole('button',{name:'确认已贴标'})).toHaveCount(ambiguous?0:1)
    await page.goto(url+'#/iqc/reports')
    await expect(row).toContainText(ambiguous?label:'退货')
    await expect(page.getByText('已完成 0',{exact:true})).toBeVisible()
    await row.getByRole('button',{name:'查看报告'}).click()
    await expect(q('.batch-summary')).toContainText(label)
    await expect(q('.batch-summary')).not.toContainText(/本批检验已完成|已贴合格标/)
    await button('打印完整报告').click()
    await expect(q('.paper-status').first()).toContainText(label)
    await expect(q('.paper-status').first()).not.toContainText(/本批检验已完成|已贴合格标/)
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw)
  },{mainPreview:process.env.IQC_T17_MAIN==='1'}))
}

const paths=[
  ['T17-JG','加工','待加工标签','20.01'],
  ['T17-TX','挑选','待挑选标','19.99']
]

test('IQC-T17 无最终贴标的旧检验只留在全部报告，不计完成或生成新待办',()=>withApp(async({page,url,q})=>{
  const batch=demoBatches()[2]
  batch.records[0].engineering={result:'特采',note:'历史补录'}
  await page.evaluate(([k,b])=>localStorage.setItem(k,JSON.stringify([b])),[key,batch])
  await page.goto(url+'#/iqc/reports')
  await page.reload()
  const row=page.getByRole('row').filter({hasText:batch.id})
  await expect(row).toContainText('已检')
  await expect(page.getByText('处理中 0',{exact:true})).toBeVisible()
  await page.getByText('已完成 0',{exact:true}).click()
  await expect(row).toHaveCount(0)
  await page.getByText('全部报告 1',{exact:true}).click()
  await row.getByRole('button',{name:'查看报告'}).click()
  await expect(q('.batch-summary')).toContainText('初检结论')
  await expect(q('.batch-summary')).not.toContainText(/本批检验已完成|未放行|入库资格/)
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),[batch])
},{mainPreview:process.env.IQC_T17_MAIN==='1'}))

for(const [,cause] of paths)for(const draft of [false,true]){
  test('IQC-T17 '+cause+(draft?'复检暂存':'复检已贴合格标')+'后经理跨轮改判，重新贴标且历史不丢失',()=>withApp(async({page,url,q,button})=>{
    const time='2026-12-22 10:00:00'
    let b=demoBatches()[5]
    b.records[0]=applyAction(b.records[0],'iqc',{type:'self',result:cause},time)
    b.records[0]=applyAction(b.records[0],'buyer',{type:'apply',note:'申请复核'},time)
    const mark=()=>{[b]=stageLabels([b],[pendingLabel(b)],'iqc',time)}
    mark()
    const r=createReport(b)
    addRetest(r,b.records[0].points[0])
    r.points[0].values=Array(5).fill('20.00')
    r.decision='合格'
    if(r.sorting)r.sorting.bad='0'
    ;[b]=stageInspection([b],b,draft?r:prepareSubmission(b,r,time,'iqc'),draft)
    if(!draft)mark()

    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],key)
    const row=page.getByRole('row').filter({hasText:b.id})
    const open=async path=>{
      await page.goto(url+'#/iqc'+path)
      await page.reload()
    }
    await page.evaluate(([k,lot])=>localStorage.setItem(k,JSON.stringify([lot])),[key,b])
    await open('/workbench')
    await q('.desk-titlebar').getByRole('combobox',{name:'切换演示账号'}).press('Enter')
    await page.getByRole('option',{name:'品质经理 · 王峰',exact:true}).click()
    await button('打开报告').click()
    await button('批准并明确处置').click()
    await page.getByRole('radiogroup',{name:'处置结果'}).getByText('退货',{exact:true}).click()
    await button('确认批准').click()
    await expect(q('.batch-summary')).toContainText('退货')
    await expect(q('.batch-summary')).toContainText('待贴不合格标')
    await expect(q('.batch-summary')).not.toContainText('本批检验已完成')
    await open('/workbench')
    await expect(row).toContainText('不合格标')
    await expect(row.getByRole('button',{name:'继续检验'})).toHaveCount(0)
    const changed=await read()
    assert.equal(changed.draft,undefined)
    if(draft)assert.deepEqual(changed.revokedRechecks.at(-1).draft,b.draft)
    await open('/reports')
    await expect(row).toContainText('待贴标')
    await expect(page.getByText('已完成 0',{exact:true})).toBeVisible()
    await row.getByRole('button',{name:'查看报告'}).click()
    await button('打印完整报告').click()
    await expect(q('.paper-status').first()).toContainText('待贴不合格标')
    await expect(q('.paper-status').first()).not.toContainText('本批检验已完成')
    await open('')
    await expect(row).toContainText('待贴标')
    await row.getByRole('button',{name:b.id,exact:true}).click()
    await expect(button('新增复检')).toHaveCount(0)
    await button('确认已贴标').click()
    await expect(q('.batch-summary')).toContainText('本批检验已完成')
    await open('/reports')
    await page.getByText('已完成 1',{exact:true}).click()
    await expect(row).toContainText('退货')
    const final=await read()
    assert.deepEqual(final.records.slice(1),b.records.slice(1))
    const events=final.records[0].actions
    assert.deepEqual(events.slice(0,-2),b.records[0].actions)
    assert.equal(events.at(-1).label,'不合格标')
    assert.equal(events.at(-1).decisionId,events.at(-2).id)
  },{mainPreview:process.env.IQC_T17_MAIN==='1'}))
}

for(const [id,cause,label,value] of paths){
  test('IQC-T17 '+cause+'中间贴标仍待复检，最终贴标才完成，历史及打印一致',()=>withApp(async({page,url,q,button})=>{
    // 只预置原始不合格初检。处置、两次贴标、草稿及正式复检全部从主工程操作。
    const batch=demoBatches()[5]
    Object.assign(batch,{id,qty:100,owner:'iqc'})
    const first=batch.records[0]
    Object.assign(first,{id:id+'-1',basis:'GS-1006-A',inspector:accounts.iqc,inspectorId:'iqc',points:first.points.slice(0,1)})
    const row=page.getByRole('row').filter({hasText:id})
    const act=name=>row.getByRole('button',{name,exact:true}).click()
    const field=name=>page.getByLabel(name,{exact:true}).and(q('input'))
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],key)
    const summary=q('.batch-summary')
    const check=async(el,completed=false)=>{
      await expect(el).toBeVisible()
      await expect(el).not.toContainText(/入库资格|可办理入库|暂不可入库|未放行|已入库|已放行/)
      if(completed)await expect(el).toContainText('本批检验已完成')
      else await expect(el).not.toContainText('本批检验已完成')
    }
    const rejectWrite=(action,el)=>rejectBatchWrite(page,action,()=>check(el))
    const open=async path=>{
      await page.goto(url+'#/iqc'+path)
      await page.reload()
      await expect(q('h1').first()).toBeVisible()
    }
    await page.evaluate(([k,b])=>localStorage.setItem(k,JSON.stringify([b])),[key,batch])
    await open('/workbench')
    await act(id)
    await check(summary)
    await button('IQC 自主处置').click()
    await page.getByRole('radiogroup',{name:'处置结果'}).getByText(cause,{exact:true}).click()
    await button('确认处置').click()
    await expect(summary).toContainText(label)
    await check(summary)
    await button('确认已贴标').click()
    await expect(button('开始复检')).toBeVisible()
    await expect(summary).toContainText('待复检')
    await check(summary)
    await button('打印完整报告').click()
    await check(q('.paper-status').first())
    await expect(q('.paper-status').first()).toContainText('待复检')
    await button('返回报告').click()
    const original=(await read()).records[0]
    assert.deepEqual(original.actions.filter(a=>a.type==='label').map(a=>a.label),[label])
    await button('返回 IQC 工作台').click()
    await expect(row).toContainText('待复检')
    await check(row)
    await act('开始复检')
    await expect(q('.tools-recheck')).toContainText(cause+'后复检')
    await button('复检').first().click()
    await page.getByPlaceholder('图纸编号、版本或检验标准').fill('GS-1006-B')
    if(cause==='挑选')await field('实际不良件数').fill('0')
    await field('外径 样板1').fill(value)
    await button('保存复检草稿').click()
    await expect(page.getByText(/草稿保存于/)).toBeVisible()
    await open('')
    await check(row)
    await act('继续检验')
    await expect(field('外径 样板1')).toHaveValue(value)
    for(let j=2;j<=5;j++)await field('外径 样板'+j).fill('20.00')
    await page.getByRole('radiogroup',{name:'IQC 人工判定'}).getByText('合格',{exact:true}).click()
    await button('保存复检草稿').click()
    await expect.poll(async()=>(await read()).draft?.record.decision).toBe('合格')
    await check(summary)
    assert.deepEqual((await read()).records,[original])
    await open('/reports')
    await expect(row).toContainText('复检中')
    await check(row)
    await open('/workbench')
    await act('继续检验')
    await expect(page.getByRole('radio',{name:'合格',exact:true})).toBeChecked()
    if(cause==='加工')await rejectWrite(()=>button('正式提交复检').click(),summary)
    await button('正式提交复检').click()
    await expect(summary).toContainText('待贴合格标')
    await check(summary)
    await expect(button('确认已贴标')).toBeVisible()
    const submitted=await read()
    assert.equal(submitted.draft,undefined)
    assert.equal(submitted.records.length,2)
    assert.deepEqual(submitted.records[0],original)
    assert.deepEqual(submitted.records[1].actions||[],[])
    await open('')
    await expect(row).toContainText('待贴标')
    await check(row)
    await open('/reports')
    await expect(row).toContainText('待贴标')
    await expect(page.getByText('已完成 0',{exact:true})).toBeVisible()
    await check(row)
    await open('/workbench')
    await check(row)
    await page.getByRole('combobox',{name:'切换演示账号'}).press('Enter')
    await page.getByRole('option',{name:'IQC 组长 · 潘武'}).click()
    const leadRow=q('.lead').getByRole('row').filter({hasText:id})
    await check(leadRow)
    await expect(leadRow).toContainText('待贴标')
    assert.deepEqual(await read(),submitted)
    await page.getByRole('combobox',{name:'切换演示账号'}).press('Enter')
    await page.getByRole('option',{name:'IQC · 陈敏'}).click()
    await expect(q('.pending-list')).toBeVisible()
    if(cause==='挑选'){
      await rejectWrite(()=>act('确认已贴标'),row)
      await expect(row).toContainText('待贴标')
    }
    await act('确认已贴标')
    await expect(row).toHaveCount(0)
    await open('/reports')
    await expect(row).toContainText('已贴标')
    await page.getByText('已完成 1',{exact:true}).click()
    await expect(row).toContainText(cause)
    await check(row)
    await act('查看报告')
    await expect(summary).toContainText('已贴合格标')
    await check(summary,true)
    await expect(q('.history')).toContainText(id+'-2')
    await expect(q('.meta')).toContainText('GS-1006-B')
    await q('.history').getByRole('button',{name:/初检.*不合格/}).click()
    await expect(q('.history')).toContainText(id+'-1')
    await expect(q('.meta')).toContainText('GS-1006-A')
    await expect(q('body')).toContainText('20.04')
    await check(summary,true)
    const final=await read()
    assert.deepEqual(final.records[0],original)
    assert.deepEqual(final.records.flatMap(r=>r.actions||[]).filter(e=>e.effective).map(e=>e.effective),[cause])
    assert.deepEqual(final.records[1].actions.map(e=>[e.type,e.label]),[['label','合格标']])
    await button('打印完整报告').click()
    await check(q('.paper-status').first(),true)
    await expect(q('.paper-status').first()).toContainText('已贴合格标')
    assert.deepEqual(await read(),final)
  },{mainPreview:process.env.IQC_T17_MAIN==='1'}))
}
