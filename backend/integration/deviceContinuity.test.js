import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {setup} from './access.js'
import {startBrowserAcceptance} from './browserAcceptance.js'
import {deviceFile} from './devices.js'
import {windowsDevices} from './windowsDevices.js'

test('AUTH-02 授权跨浏览器与服务重启，8 小时后自动恢复，撤销和 90 天闲置',async t=>{
  const root=mkdtempSync(join(tmpdir(),'gs-qms-device-'))
  let now=Date.now(),approved='',env,server,ctx,creds
  const memoryCodec={seal:v=>v,open:v=>v}
  const storage=()=>process.platform==='win32'?windowsDevices(root):deviceFile(root,memoryCodec)
  const boot=async config=>{
    env=config
    server=await startBrowserAcceptance(config,{
      phones:{iqc:'10000000003'},credential:()=>creds,approved:v=>v===approved,now:()=>now,storage:storage()
    })
    return server
  }
  const x=await setup(t,boot)
  x.cleanups.unshift(async()=>{
    await ctx?.close()
    if(server!==x.app)await server.close()
    rmSync(root,{force:true,recursive:true,maxRetries:4})
  })
  creds={phone:x.phone,pw:x.pass}
  const open=async()=>{
    ctx=await chromium.launchPersistentContext(join(root,'profile'),{
      channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome'),ignoreHTTPSErrors:true})
    const p=await ctx.newPage()
    p.setDefaultTimeout(12000)
    await p.goto(x.origin+'/#/auth')
    return p
  }
  let p=await open()
  const button=name=>p.getByRole('button',{name,exact:true})
  const picker=()=>p.getByRole('combobox',{name:'模拟账号'})
  const pair=async()=>{
    await button('启用本机测试账号').click()
    const note=p.getByText(/本机确认码/)
    await expect(note).toBeVisible()
    approved=(await note.innerText()).match(/[A-F0-9]{8}/)[0]
    await expect(picker()).toBeVisible({timeout:15000})
    approved=''
  }
  const fill=async()=>{
    await picker().press('ArrowDown')
    await expect(p.getByPlaceholder('请输入密码')).toHaveValue(/^qs-test-/)
  }
  const submit=async expected=>{
    const response=p.waitForResponse(r=>r.url().endsWith('/auth/login'))
    await button('登录').click()
    assert.equal((await response).status(),expected)
  }
  await pair()
  const rows=storage().read()
  assert.equal(rows.length,1)
  const bytes=readFileSync(join(root,'acceptance-devices.bin'))
  assert.ok(!bytes.includes(x.pass))
  if(process.platform==='win32')assert.ok(!bytes.includes(rows[0].key))
  await p.route('**/_accept/challenge',r=>r.abort(),{times:1})
  await p.reload()
  await expect(button('重试恢复')).toBeVisible()
  await expect(p.getByPlaceholder('请输入手机号')).toBeEnabled()
  await button('重试恢复').click()
  await expect(picker()).toBeVisible()
  await ctx.close()
  server.server.closeAllConnections()
  await server.close()
  now+=9*3600000
  await boot(env)
  p=await open()
  await expect(picker()).toBeVisible({timeout:15000})
  await fill()
  await submit(200)
  assert.equal(storage().read()[0].used,now)
  await button('退出登录').click()
  await expect(picker()).toBeVisible()
  // Simulate a stopped service with the page retained after logout.
  server.server.closeAllConnections()
  await server.close()
  await boot(env)
  const validUntil=storage().read()[0].used
  now+=3600000
  await fill()
  const correct=creds
  creds={...correct,pw:crypto.randomUUID()}
  await submit(401)
  assert.equal(storage().read()[0].used,validUntil)
  creds=correct
  await fill()
  storage().retire(storage().read()[0].id)
  await submit(403)
  await p.reload()
  await expect(p.getByText(/授权已撤销/)).toBeVisible()
  await pair()
  now+=90*86400000
  await p.reload()
  await expect(p.getByText(/授权已过期/)).toBeVisible()
  await expect(picker()).toHaveCount(0)
  await expect(p.getByPlaceholder('请输入手机号')).toBeEnabled()
})
