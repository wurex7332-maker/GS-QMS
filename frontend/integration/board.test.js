import test from 'node:test'
import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
import {withApp} from './app.js'

test('S04-T14 台账关联、复发轮次、调期明细与示例隔离',async()=>{
  await withApp(async({q,page,click,menu,rows,data})=>{
    await q('.qcards section').filter({hasText:'NX ·'}).getByRole('button',{name:/进入台账/}).click()
    await rows.first().locator('button.qtitle').last().click()
    await q('.edit-title textarea').fill('模拟看板回查')
    await click('保存本行')
    await expect(rows.first()).toContainText('模拟看板回查')
    const before=await data()
    assert.ok(before)
    await menu('看板','项目问题看板')
    await click('结案及时率')
    const panel=q('.timing')
    await expect(panel).toBeVisible()
    await click('综合结案及时率明细')
    await q('.detail-panel').getByRole('textbox').fill('模拟看板回查')
    await expect(q('.detail-panel .el-table__row')).toHaveCount(1)
    await panel.getByText('图稿示例',{exact:true}).click()
    await expect(q('.metric-num b')).toHaveText(['80.0%','84.0%','60.0%','88.3%','90.0%','96.4%'])
    await q('.detail-panel .el-table__row').first().getByText('查看履历').click()
    const history=q('.time-history')
    await expect(history).toContainText('P0001 · 1.1')
    await expect(history).toContainText('延期 7 天')
    await expect(history).toContainText('提前 3 天')
    await click('‹ 返回明细')
    await panel.getByText('本机台账',{exact:true}).click()
    await menu('QE','问题台账')
    await expect(rows.first()).toContainText('模拟看板回查')
    // 左栏打开通用台账，刷新按具体项目路径回查。
    await q('nav').getByRole('button',{name:'工作台',exact:true}).click()
    await q('.qcards section').filter({hasText:'NX ·'}).getByRole('button',{name:/进入台账/}).click()
    await expect(page).toHaveURL(/ledger\/NX$/)
    await page.reload()
    await expect(rows.first()).toContainText('模拟看板回查')
    assert.deepEqual(await data(),before)
  })
})

test('S04-13 异常措施单列，原负责人可筛选，首轮调期保留 5 天差值',async()=>{
  await withApp(async({q,page,click,url})=>{
    // 用应用的存储结构模拟旧台账，异常数据无法通过正常新建入口写入。
    const {seed}=await import('../src/qe/model.js')
    const db=seed(),p=db.projects.find(x=>x.code==='NX')
    const day=n=>'2026-12-'+String(n).padStart(2,'0')
    const initial={kind:'登记',date:day(1),stage:0,status:'待分析',owner:'原负责人'}
    const done={kind:'结案',date:day(15),stage:0,status:'已结案',control:'有效控制',confirmed:p.lead,verified:p.lead}
    const raw={owner:'原负责人',kind:'永久',plan:'模拟调整',cause:'尺寸',due:day(10),finished:day(14)}
    const adjusted={...raw,due:day(20)}
    const now={...adjusted,owner:'现负责人'}
    const base={...p.issues[0],owner:'现负责人',grade:'C',check:null}
    const repeat={kind:'复发',date:day(19),stage:0,status:'待分析',occurrence:true,recurrence:true,actionStart:2}
    p.issues=[
      {...base,title:'首轮核算',actions:[adjusted,{...adjusted,disposition:{date:day(6),type:'已取消'}}],
       events:[initial,{kind:'措施',actionIndex:0,priorAction:raw,action:adjusted,date:day(5),stage:0,status:'改善中'},
         {...done,snapshot:{...base,actions:[],events:[],title:'首轮核算',grade:'A',owner:'原负责人'}},repeat]},
      {...base,id:'NX-002',title:'日期异常',events:[initial,done],
       actions:[{...now,finished:day(16),plan:'异常项'},{...now,plan:'正常项'}]},
      {...base,id:'NX-003',title:'历史改派',actions:[now],events:[
        {...initial,owner:'历史经办人'},
        {kind:'措施',date:day(18),stage:0,status:'待验证',actionIndex:0,action:now,
         priorAction:{...now,owner:'历史经办人'},owner:'现负责人'}]}
    ]
    db.projects=[p]
    await page.evaluate(db=>localStorage.setItem('gs-qms:qe-demo:v1',JSON.stringify(db)),db)
    await page.goto(url+'?qeTab=timeliness#/qe/board')
    await click('改善待核对 1 条')
    const detail=q('.detail-panel .el-table__row')
    await expect(detail).toHaveCount(1)
    await expect(detail).toContainText('实际完成日期晚于结案日')
    await click('改善及时率明细')
    await expect(detail).toHaveCount(3)
    await expect(q('.detail-panel')).not.toContainText('异常项')
    await click('首次结案及时率明细')
    const firstRound=detail.filter({hasText:'首轮核算'})
    await expect(firstRound).toHaveCount(1)
    await expect(firstRound).toContainText('延期 5 天')
    await expect(firstRound).toContainText('提前 5 天')
    await click('更多筛选')
    const selectOwner=async()=>{
      await q('.advanced [aria-label="改善负责人"]').click()
      await q('.el-select-dropdown__item:visible').getByText('历史经办人',{exact:true}).click()
    }
    const cut=q('.advanced input[aria-label="统计截止日"]')
    await cut.fill(day(16))
    await cut.press('Enter')
    await expect(cut).toHaveValue(day(16))
    await selectOwner()
    await click('计划填写率明细')
    await expect(detail).toHaveCount(1)
    await expect(detail).toContainText('历史改派')
    await click('项目进度对比')
    await click('更多筛选')
    await q('.controls-q [aria-label="改善负责人"]').click()
    await expect(q('.el-select-dropdown__item:visible').filter({hasText:'历史经办人'})).toBeVisible()
  })
})
