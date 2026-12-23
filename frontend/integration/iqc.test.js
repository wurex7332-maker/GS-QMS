import assert from 'node:assert/strict'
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

test('IQC-T34 模板缓存异常时隔离 IQC，保留旧批次及 QE 入口',()=>withApp(async({page,url})=>{
 const key='gs-qms.iqc.templates.demo.v1',lots='gs-qms.iqc.demo.v1'
 const before=JSON.stringify([{id:'OLD-34',records:[],code:'GS-1001',name:'模拟',date:'2026-12-21',supplier:'模拟厂',qty:25}])
 await page.evaluate(({key,lots,before})=>{localStorage.setItem(lots,before);localStorage.setItem(key,'{')},{key,lots,before})
 await page.reload()
 await expect(page.locator('.qhead')).toContainText('QE 工作台')
 await page.goto(url+'#/iqc/workbench')
 await expect(page.getByRole('alert')).toContainText('已暂停写入')
 await expect(page.getByText('开始来料检验')).toHaveCount(0)
 await page.evaluate(k=>localStorage.setItem(k,'[]'),key)
 await page.getByRole('button',{name:'重新读取'}).click()
 await expect(page.getByText('OLD-34',{exact:true})).toBeVisible()
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),lots),before)
}))

test('IQC-T29 原始记录只读、手选与草稿预览',()=>withApp(async({page,menu,button})=>{
 await menu('工作台','IQC 工作台')
 await button('IQC-DEMO-004').click()
 await button('新增复检').click()
 await expect(page.getByText('尚未选择复检项目')).toBeVisible()
 await button('复检').first().click()
 await page.getByLabel('外径 样板1',{exact:true}).fill('18.01')
 await page.getByLabel('外径备注',{exact:true}).fill('模拟试装')
 await button('打印草稿').click()
 const paper=page.getByRole('article',{name:'IQC 检验报告打印版'})
 await expect(paper).toContainText('模拟试装')
 await expect(paper).toContainText('未正式提交')
 await button('返回报告').click()
 await expect(page.getByLabel('外径 样板1',{exact:true})).toHaveValue('18.01')
}))

test('IQC-T35 已完成原页与历史都不能重新开单',()=>withApp(async({page,menu,button})=>{
 await menu('工作台','IQC 工作台')
 await button('IQC-DEMO-004').click()
 await expect(button('新增复检')).toBeVisible()
 await button('确认已贴标').click()
 await expect(page.getByText('本批检验已完成')).toBeVisible()
 await expect(button('新增复检')).toHaveCount(0)
 await button('返回 IQC 工作台').click()
 await expect(button('IQC-DEMO-004')).toHaveCount(0)
 await button('历史报告查询').click()
 await page.getByRole('row').filter({hasText:'IQC-DEMO-004'}).getByRole('button',{name:'查看报告'}).click()
 await expect(button('打印完整报告')).toBeVisible()
 await expect(button('新增复检')).toHaveCount(0)
 await expect(button('确认已贴标')).toHaveCount(0)
}))
