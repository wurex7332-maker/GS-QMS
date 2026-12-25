import test from 'node:test'
import {expect} from 'playwright/test'
import {withApp} from './app.js'

test('S03-T23 续填、刷新回查、验证保留与重新验证',async()=>{
  await withApp(async({q,page,click,menu,rows})=>{
    await q('.qcards section').filter({hasText:'NX ·'}).getByRole('button',{name:/进入台账/}).click()
    const first=rows.first()
    await first.locator('button.qtitle').last().click()
    const title=q('.edit-title textarea')
    await title.fill('模拟续填')
    await menu('看板','项目问题看板')
    await click('继续填写')
    await expect(title).toHaveValue('模拟续填')
    await expect(page).toHaveURL(/ledger\/NX$/)
    await click('保存本行')
    await expect(first).toContainText('模拟续填')
    await page.reload()
    await expect(first).toContainText('模拟续填')
    await click('1 验证')
    await q('.verify-box .el-radio-button').filter({hasText:'有效控制'}).click()
    await click('仅保存验证')
    await expect(q('.verify-box')).toContainText('请填写验证依据')
    await q('.verify-box textarea').fill('模拟复测合格')
    await click('仅保存验证')
    await expect(first).toContainText('待结案')
    for(const [field,key,value,state] of [['完成备注','note','补充说明','待结案'],['原因分析','cause','根因更新','待验证']]){
      await first.locator('.qe-cell[aria-label*="'+field+'"]').click()
      await q('.qe-writing .edit-'+key+' textarea').fill(value)
      await click('保存本行')
      await expect(first).toContainText(value)
      await expect(first).toContainText(state)
    }
    await menu('QE','验证清单')
    await expect(q('.verify-queue')).toContainText('模拟续填')
  })
})

test('S03-T23 停用后仅在用措施可验证，历史责任人不可新增',async()=>{
  await withApp(async({q,page,click,button,rows,url})=>{
    async function as(person){
      await q('.qhead .el-select').last().click()
      await q('.el-select-dropdown__item:visible').filter({hasText:person}).first().click()
      await expect(q('.qhead')).toContainText(person)
    }
    await as('孙妍')
    await q('.qcards section').filter({hasText:'RS ·'}).getByRole('button',{name:/进入台账/}).click()
    await click('措施与图片')
    await click('添加措施')
    await q('.measure-plan textarea').fill('模拟修模')
    await q('.measure-owner input').fill('张帆')
    await click('保存措施')
    await click('措施 02 更多')
    await q('.el-dropdown-menu__item:visible').filter({hasText:'取消措施'}).click()
    await q('[aria-label="处理原因"]').fill('重复项')
    await click('确认取消措施')
    await expect(q('.measure-wrap')).toContainText('已取消')
    await q('.measure-wrap .el-table__row').first().getByRole('button',{name:'验证',exact:true}).click()
    await expect(q('.verify-box')).toContainText('单条措施')
    await q('.verify-box').getByRole('button',{name:'取消',exact:true}).click()
    await click('‹ 返回问题台账')
    await expect(rows.first()).toContainText('何川')
    await as('张帆')
    await expect(page).toHaveURL(url+'#/qe')
    await page.goto(url+'#/qe/ledger/RS')
    await click('措施与图片')
    await expect(q('.qe-detail')).toContainText('已取消')
    await expect(button('添加措施')).toHaveCount(0)
    await expect(button('确认结案')).toHaveCount(0)
  })
})

test('S03-10 旧签核冲突进入待验证，重新验证后回到待确认结案',async()=>{
  await withApp(async({q,page,click,menu,rows,data})=>{
    await q('.qcards section').filter({hasText:'NX ·'}).getByRole('button',{name:/进入台账/}).click()
    await click('1 验证')
    const sign=async()=>{
      await q('.verify-box .el-radio-button').filter({hasText:'有效控制'}).click()
      await q('.verify-box textarea').fill('复测通过')
      await click('仅保存验证')
      await expect(rows.first()).toContainText('待结案')
    }
    await sign()
    const db=await data(),i=db.projects.find(p=>p.code==='NX').issues[0]
    const e=i.events.at(-1)
    for(const a of [i.actions[0],e,e.action]){delete a.actionId;delete a.actionIndex}
    e.verified='不匹配人员'
    await page.evaluate(db=>localStorage.setItem('gs-qms:qe-demo:v1',JSON.stringify(db)),db)
    await page.reload()
    await expect(rows.first()).toContainText('旧验证待核对')
    await menu('QE','验证清单')
    await expect(q('.verify-queue .el-table')).toContainText('NX-001')
    await menu('QE','问题台账')
    await click('1 验证')
    await sign()
    await page.reload()
    await expect(rows.first()).toContainText('待结案')
    await menu('QE','验证清单')
    await q('.queue-tabs button').filter({hasText:'待确认结案'}).click()
    await expect(q('.verify-queue .el-table')).toContainText('NX-001')
  })
})
