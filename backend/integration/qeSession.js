// Optional local S03-01 walkthrough. No persistent account or business data.
import {once} from 'node:events'
import {X509Certificate,createHash} from 'node:crypto'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {chromium} from '../../frontend/node_modules/playwright/test.mjs'
import {qeFixture} from './qeFixture.js'

if(import.meta.main){
  let cleanup
  try{
    const {db,origin,accounts,cleanups,post,key,draft}=await qeFixture({after:f=>{cleanup=f}})
    await post('qeCreate',{key:key(),project:{...draft,engineer:''}},accounts[0].session)
    const cert=new X509Certificate(readFileSync(join(db.root,'cert.pem')))
    const spki=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64')
    const browser=await chromium.launch({headless:false,args:['--ignore-certificate-errors-spki-list='+spki],
      channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
    cleanups.unshift(()=>browser.close())
    const closed=[]
    for(const i of [2,1,0]){
      const ctx=await browser.newContext({viewport:null})
      await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
      const page=await ctx.newPage()
      closed.push(once(page,'close'))
      await page.goto(origin+'/#/auth')
      await page.getByPlaceholder('请输入手机号').fill(accounts[i].phone)
      await page.getByPlaceholder('请输入密码').fill(accounts[i].pass)
      await page.bringToFront()
    }
    console.log('QE-01 READY',origin+'/#/auth','仅虚构账号，三个窗口均关闭时回收隔离库。')
    await Promise.all(closed)
  }finally{await cleanup?.()}
}
