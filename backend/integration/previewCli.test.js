import test from 'node:test'
import {connect} from 'node:tls'
import {once} from 'node:events'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {backend,location,windows} from '../preview/paths.js'
import {dispose,origin} from '../preview/instance.js'
import {load,localVault} from '../preview/vault.js'
import {button,click,login,picker} from './previewSupport.js'

// The persistent launcher uses Windows DPAPI. Its disposable run uses the same CLI,
// process attestation and confirmation prompt in a fresh directory, never manual/.
if(windows)test('ENV-01 Windows CLI, DPAPI, confirmed picker and isolated stop/restart',{timeout:270000},async()=>{
  const token='test-'+randomUUID(),loc=location('iqc',token),vault=localVault()
  const command=(op,input)=>new Promise((resolve,reject)=>{
    const job=execFile(process.execPath,['preview/cli.js','iqc',op],{
      windowsHide:true,cwd:backend,timeout:210000,env:{...process.env,GS_PREVIEW_TRIAL:token}
    },(err,output,errors)=>err?reject(Error(op+' '+errors.trim().slice(0,120))):resolve(output))
    if(input)job.stdin.end(input+'\n')
  })
  assert.ok(!existsSync(loc.dir))
  const first=await command('start')
  const s=load(loc,vault)
  const link=origin(s)+'/#/auth'
  try{
    assert.ok(first.includes(link)&&!Object.values(s.logins).some(x=>first.includes(x.pw)))
    assert.ok((await command('start')).includes(link))
    const browser=await chromium.launch({channel:'msedge'})
    try{
      const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:860}})
      p.setDefaultTimeout(20000)
      await p.goto(link)
      await click(p,'启用本机测试账号')
      const text=await p.getByText(/本机确认码 [A-F0-9]{8}/).innerText()
      await command('confirm',text.match(/[A-F0-9]{8}/)[0])
      await expect(picker(p)).toBeVisible({timeout:15000})
      await login(p,{s},'iqc',true)
      await expect(button(p,'开始来料检验')).toBeVisible()
      await click(p,'退出登录')
      await expect(picker(p)).toBeVisible()
      await p.goto('about:blank')
      // Deliberately keep a verified preconnect open without ever requesting a page.
      const idle=connect({host:'127.0.0.1',port:s.port,ca:readFileSync(join(loc.dir,'cert.pem')),allowHalfOpen:true})
      try{
        await once(idle,'secureConnect')
        assert.ok(idle.authorized)
        assert.ok((await command('restart')).includes(link))
      }finally{idle.destroy()}
      await p.goto(link)
      await expect(picker(p)).toBeVisible({timeout:15000})
      console.log('ENV-01 Windows CLI 就绪、复用、确认、预填、正式登录和独立重启通过')
    }finally{await browser.close()}
  }finally{
    await command('stop')
    dispose(loc,vault,s.instance)
  }
})
