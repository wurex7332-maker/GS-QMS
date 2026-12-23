import {test} from 'node:test'
import {expect} from 'playwright/test'
import {withApp} from './app.js'

test('IQC-T34 工作台、台账、历史和 QE 看板单入口往返',()=>withApp(async({page,url,menu,button})=>{
 await menu('工作台','IQC 工作台')
 await expect(page.locator('h1')).toContainText('我的工作台')
 await button('来料检验台账').click()
 await expect(page.locator('h1')).toContainText('来料检验台账')
 await button('历史报告查询').click()
 await expect(page.locator('h1')).toContainText('历史报告查询')
 await button('返回 IQC 工作台').click()
 await menu('QE','QE 工作台')
 await expect(page.locator('.qhead')).toContainText('QE 工作台')
 await menu('看板','项目进度对比')
 await expect(page).toHaveURL(url+'#/qe/board')
 await expect(page.locator('nav').getByText('阶段分析',{exact:true})).toHaveCount(0)
 await menu('工作台','IQC 工作台')
 await expect(page.locator('h1')).toContainText('我的工作台')
}))
