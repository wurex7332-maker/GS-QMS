import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { rename, readFile } from 'node:fs/promises'
import Ajv from 'ajv/dist/2020.js'
import { chromium,expect } from '../../frontend/node_modules/playwright/test.mjs'
import { resources,port } from './resources.js'
import { start } from '../dist/main.js'

test('formal HTTPS, contract, PostgreSQL and attachment outages', {timeout:120000},async t=>{
  const {root,files,url,stop}=await resources(t)
  const key=join(root,'key.pem'), cert=join(root,'cert.pem')
  execFileSync(process.env.OPENSSL || 'openssl',['req','-x509','-newkey','rsa:2048','-nodes',
    '-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost'],{stdio:'pipe'})
  const doc=JSON.parse(await readFile('openapi.json','utf8'))
  const ajv=new Ajv({formats:{uuid:/^[a-f0-9-]{36}$/}})
  const address=await port()
  const app=await start({QMS_ENV:'test', QMS_PORT:String(address), QMS_DATABASE:url,
    QMS_ATTACHMENTS:files, QMS_KEY:key, QMS_CERT:cert})
  try {
    const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
    try {
      const page=await browser.newPage({ignoreHTTPSErrors:true})
      const origin='https://127.0.0.1:'+address
      const check=async (action,status)=>{
        const pending=page.waitForResponse(origin+'/api/v1/ready')
        await action()
        const res=await pending
        assert.equal(res.status(),status)
        const schema=doc.paths['/api/v1/ready'].get.responses[status].content['application/json'].schema
        assert.ok(ajv.validate(schema,await res.json()),ajv.errorsText())
        await expect(page.getByRole('status')).toContainText(status===200?'服务已就绪':'服务暂未就绪')
      }
      await check(()=>page.goto(origin),200)
      const input=page.getByRole('textbox')
      await input.fill('检查')
      const refresh=()=>page.getByRole('button',{name:'重新检查'}).click()
      await rename(files,files+'-offline')
      await check(refresh,503)
      await rename(files+'-offline',files)
      await check(refresh,200)
      await stop()
      await check(refresh,503)
      await expect(input).toHaveValue('检查')
      assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0])
      assert.equal((await page.request.get(origin+'/api/v1/live')).status(),200)
      for(const path of ['/demos/','/src/main.js','/api/v1/test','/components.html'])
        assert.equal((await page.request.get(origin+path)).status(),404)
    } finally { await browser.close() }
  } finally { await app.close() }
})
