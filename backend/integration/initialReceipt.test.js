import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from '../../frontend/node_modules/vite/dist/node/index.js'
import vue from '../../frontend/node_modules/@vitejs/plugin-vue/dist/index.mjs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {initialSetup} from './initialSetup.js'

// Mount the real component in memory until the common routes can be wired.
// Use a disposable session and service. Drop only the successful response.
async function editorBundle(){
  const root=fileURLToPath(new URL('../../frontend/',import.meta.url))
  const entry=root+'formal/main.ts'
  const result=await build({root,configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},plugins:[vue(),{
    name:'initial-receipt-test',
    enforce:'pre',
    load(id){
      if(id.replaceAll('\\','/')!==entry.replaceAll('\\','/'))return
      return `import {createApp,h} from 'vue'
        import PaperDialog from './PaperDialog.vue'
        import {initialApi} from '../../backend/src/initialContract.ts'
        import {initialReview} from '../../backend/src/initialReview.ts'
        import 'element-plus/dist/index.css'
        async function call(name,data={}){
          const result=await window.invoke(name,JSON.parse(JSON.stringify(data)))
          if(result.lost)throw Error('lost response')
          return result.value
        }
        call('context').then(({view,actor})=>createApp({
          render:()=>h(PaperDialog,{view,actor,call,initial:{review:initialReview,api:initialApi},
            onClose:target=>document.querySelector('output').textContent=target})
        }).mount('#app'))`
    }
  }],build:{write:false,minify:false,lib:{name:'InitialReceiptTest',entry,formats:['iife']}}})
  const files=(Array.isArray(result)?result[0]:result).output
  return {js:files.find(f=>f.type==='chunk').code,css:files.find(f=>f.fileName.endsWith('.css')).source}
}

test('IN-04 successful submission with lost response: reload the batch, recover and return',async t=>{
  const x=await initialSetup(t),{a,post,call}=x
  await post('templatePublish',x.create(),a.session)
  const start=await x.start(a,'IN04-RECEIPT','虚构甲','IN-100')
  const {js,css}=await editorBundle()
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  t.after(()=>browser.close())
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1024,height:576}})
  page.setDefaultTimeout(12000)
  const url=x.origin+'/initial-receipt'
  await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><style>'+css+'</style><div id="app"></div><output></output><script src="/component.js"></script>'}))
  await page.route(x.origin+'/component.js',route=>route.fulfill({contentType:'application/javascript',body:js}))
  let requestKey,submits=0,lookups=0
  await page.exposeFunction('invoke',async(name,data)=>{
    if(name==='context'){
      const home=await post('paperHome',{},a.session)
      const session=await x.app.inject({method:'GET',url:'/api/v1/auth/session',headers:{host:new URL(x.origin).host,...a.session}})
      const {person,account,name,epoch}=session.json()
      const item=home.active.find(r=>r.id===start)??home.batches[0]
      return {value:{actor:{person,account,name,epoch},view:{home,item,mode:item.saved?'batch':'active',source:'ledger'}}}
    }
    const value=/^(initial|draft)/.test(name)?await call(a,name,data):await post(name,data,a.session)
    if(name==='initialSubmit'){requestKey=data.key;submits++;return {lost:true}}
    if(name==='initialReceipt'){assert.equal(data.key,requestKey);lookups++}
    return {value}
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.getByLabel(name,{exact:true})
  const recover=button('核对提交结果'),back=button('返回来料台账')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await button('正式提交初检').click()
  await expect(field('跳动 样板 1')).toBeFocused()
  for(let i=1;i<=5;i++)await field('跳动 样板 '+i).fill('0.0100')
  await field('外观实检数').fill('30')
  await field('外观不良数').fill('0')
  await page.getByText('外观合格',{exact:true}).click()
  await page.locator('.decision').getByText('合格',{exact:true}).click()
  await button('正式提交初检').click()
  await expect(recover).toBeVisible()
  await page.reload()
  await expect(page.getByText('待贴标',{exact:true})).toBeVisible()
  await expect(back).toBeDisabled()
  await recover.click()
  await expect(recover).toHaveCount(0)
  await expect(back).toBeEnabled()
  await expect(button('正式提交初检')).toHaveCount(0)
  await expect(page.getByText('0.0100',{exact:true})).toHaveCount(5)
  await back.click()
  await expect(page.locator('output')).toHaveText('ledger')
  assert.deepEqual(errors,[])
  assert.equal(submits,1)
  assert.equal(lookups,1)
  assert.equal((await x.query('select count(*) from iqc_initial_report')).rows[0].count,'1')
})
