import {preview} from 'vite'
import {fileURLToPath} from 'node:url'
import {chromium,expect} from 'playwright/test'
import assert from 'node:assert/strict'

// 默认测试构建产物。导航回归可显式指定主工程，仍使用全新浏览器上下文。
export async function withApp(run, {mainPreview=false}={}){
  const app=mainPreview ? null : await preview({root:fileURLToPath(new URL('../',import.meta.url)),preview:{host:'127.0.0.1',port:0,open:false}})
  let browser
  try{
    browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
    const url=mainPreview?'http://127.0.0.1:5173/':'http://127.0.0.1:'+app.httpServer.address().port+'/'
    const context=await browser.newContext({viewport:{width:1440,height:768}})
    const errors=[]
    context.on('page',tab=>tab.on('pageerror',err=>errors.push(err.message)))
    context.setDefaultTimeout(12000)
    const page=await context.newPage()
    // 演示数据使用 2026 年 12 月的固定样例。
    await page.clock.setFixedTime(new Date('2026-12-23T12:00:00'))
    const q=selector=>page.locator(selector)
    const button=name=>page.getByRole('button',{name,exact:true})
    const click=name=>button(name).first().click()
    const menu=async(category,name)=>{
      await q('nav').getByRole('button',{name:category,exact:true}).click()
      await q('nav .drawer').getByText(name,{exact:true}).click()
      await page.mouse.move(700,360)
    }
    const data=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gs-qms:qe-demo:v1')))
    const rows=q('.qledger .el-table__row')
    await page.goto(url+'#/qe')
    await expect(q('.qhead')).toContainText('QE 工作台',{timeout:12000})
    await run({q,page,click,button,menu,rows,data,url})
    assert.deepEqual(errors,[])
  }finally{
    await browser?.close()
    await app?.close()
  }
}
