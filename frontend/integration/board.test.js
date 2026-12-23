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
    await menu('看板','项目进度对比')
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
    await menu('工作台','QE 工作台')
    await q('.qcards section').filter({hasText:'NX ·'}).getByRole('button',{name:/进入台账/}).click()
    await expect(page).toHaveURL(/ledger\/NX$/)
    await page.reload()
    await expect(rows.first()).toContainText('模拟看板回查')
    assert.deepEqual(await data(),before)
  })
})
