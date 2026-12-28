// Installed as local-picker.mjs beside the local supervisor. Only the
// server can redeem tickets. This program does not open the password vault.
import {join} from 'node:path'
import {chromium,expect} from './frontend/node_modules/playwright/test.mjs'
import {runtime,origin,ensure,verify,spki} from './environment.mjs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const [initial='manual',mode]=process.argv.slice(2)
let ctx
try{
  assert.equal(origin,'https://127.0.0.1:49270')
  assert.ok(['manual','iqc','qe','admin'].includes(initial))
  if(process.env.NODE_ENV==='production'||process.env.QMS_ENV&&process.env.QMS_ENV!=='test')throw Error('环境错误')
  const env=await ensure()
  await verify(env)
  ctx=await chromium.launchPersistentContext(join(runtime,'browser-profile'),{
    channel:'msedge',headless:mode==='--check',viewport:null,serviceWorkers:'block',
    args:['--ignore-certificate-errors-spki-list='+spki(env),'--disable-background-networking']
  })
  await ctx.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url())
    if(u.origin!==origin||r.redirectedFrom()||!(/^\/(?:assets\/[\w.-]+|api\/v1\/[\w/]+|_accept\/[\w.]+)?$/.test(u.pathname)))return route.abort()
    return route.continue()
  })
  const p=ctx.pages()[0]??await ctx.newPage()
  const closed=once(p,'close')
  p.setDefaultTimeout(16000)
  await p.goto(origin+'/#/auth')
  const picker=p.getByRole('combobox',{name:'模拟账号'})
  const enable=p.getByRole('button',{name:'启用本机测试账号'})
  const change=p.getByRole('button',{name:'切换账号'})
  await picker.or(enable).or(change).first().waitFor()
  if(mode==='--check'){
    if(await enable.isVisible())throw Error('首次配对尚未完成')
    await p.reload()
    await picker.or(change).first().waitFor()
    console.log('PASS 专用窗口已恢复')
  }else{
    if(initial!=='manual'&&await picker.isVisible()){
      await picker.focus()
      await picker.press('Home')
      await picker.press(initial==='iqc'?'i':initial==='qe'?'q':'ArrowDown')
      await expect(picker).toHaveValue(initial)
    }
    await p.bringToFront()
    await closed
  }
}catch(e){
  console.error('请关闭重复的专用窗口，检查本机服务及浏览器授权。',e.name)
  process.exitCode=1
}finally{await ctx?.close()}
