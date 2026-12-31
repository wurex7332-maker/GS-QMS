import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {button,click,field,picker,url,query,pair,choose,login} from './previewSupport.js'
import {location,sha,read,windows} from '../preview/paths.js'
import {disposableVault,load,persist} from '../preview/vault.js'
import {openInstance,dispose,verify} from '../preview/instance.js'
import {seats} from '../preview/template.js'
import {existsSync} from 'node:fs'
import {cleanup} from '../preview/cleanup.js'
import {checked} from './previewFailure.js'

const picture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
async function draft(p){
  await click(p,'开始来料检验')
  for(const [name,value] of [['收货单号','PAPER-ENV'],['纸单料号','ENV-100'],['本批供应商','虚构厂'],['纸单批次','LOT-ENV'],['纸单数量','600']])
    await field(p,name).fill(value)
  await expect(p.getByRole('dialog')).toContainText('试用轴')
  await click(p,'进入检验')
  await field(p,'跳动 样板 1').fill('0.0100')
  await field(p,'跳动 备注').fill('试用复核')
}
async function records(i,q){
  const [saved]=await query(i,`select e.actor,e.handler,e.body,b.saved,s.started,s.due,
    (select count(*)::int from iqc_draft_event) n,(select count(*)::int from iqc_draft_receipt) r
    from iqc_draft_event e join iqc_draft_receipt k using(request_id)
    join iqc_batch b on b.id=e.batch join iqc_paper_start s on b.start_id=s.id`)
  assert.ok(saved.n===1&&saved.r===1&&saved.actor===i.s.people.iqc&&saved.handler===saved.actor)
  assert.ok(saved.due>saved.started&&saved.saved>=saved.started)
  assert.equal(saved.body.points[0].values[0],'0.0100')
  assert.equal(saved.body.points[0].remark,'试用复核')
  assert.equal((await query(q,'select * from iqc_batch')).length,0)
  assert.equal((await query(i,'select * from qe_issue')).length,0)
  const [image]=await query(q,`select f.*,s.namespace,e.receipt,e.actor,e.snapshot,
    (select count(*)::int from qe_issue) n,(select count(*)::int from qe_occurrence) o,
    (select count(*)::int from qe_issue_event) events
    from qe_issue_image f join qe_issue_event e using(request_id) cross join file_space s
    where f.retired_at is null and e.action='create'`)
  assert.ok(image.n===1&&image.o===1&&image.events===1&&image.receipt.state==='done')
  assert.ok(image.actor===q.s.people.qe&&image.snapshot.images[0]===image.id)
  assert.equal(image.snapshot.grade,'B')
  assert.equal(image.snapshot.category,'组装')
  assert.equal(sha(read(join(q.loc.files,'qms-files-'+image.namespace,image.id))),image.digest)
  assert.equal((await query(i,'select * from qe_issue_image')).length,0)
}

test('ENV-01 dual HTTPS previews and disposable concurrent browser isolation',{timeout:360000},
  t=>checked('dual',()=>dual(t)))
async function dual(t){
  const token='test-'+randomUUID(),vault=disposableVault()
  const handles=new Map()
  async function start(name,template=seats){
    const x=await openInstance(location(name,token),vault,'start',template)
    handles.set(name,x)
    return x
  }
  let browser
  t.after(()=>checked('cleanup',()=>cleanup([
    ()=>browser?.close(),
    ...Array.from(handles.values()).flatMap(x=>[
      ()=>{if(x.s.pid)return x.close()},
      ()=>dispose(x.loc,vault,x.s.instance)
    ])
  ])))
  let i=await start('iqc'),q=await start('qe')
  assert.equal(new Set([i.s.port,i.s.pgPort,q.s.port,q.s.pgPort]).size,4)
  assert.notEqual(i.s.db,q.s.db)
  assert.notEqual(i.loc.files,q.loc.files)
  for(const x of [i,q]){
    assert.equal(Object.keys(x.s.logins).length,11)
    for(const {key} of seats){
      assert.ok(i.s.logins[key].pw!==q.s.logins[key].pw)
      assert.ok(!read(join(x.loc.dir,'instance.bin')).includes(x.s.logins[key].pw))
    }
  }
  browser=await chromium.launch({channel:process.env.QE_BROWSER||(windows?'msedge':'chrome')})
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:860}})
  ctx.setDefaultTimeout(18000)
  const a=await ctx.newPage(),b=await ctx.newPage()
  await pair(a,i);await pair(b,q)
  await login(a,i,'iqc',true);await login(b,q,'qe',true)
  console.log('ENV-01 01–03 两个 HTTPS 服务，四个独立端口，两套 11 身份，同上下文独立配对、预填和登录')
  await draft(a)
  await isolatedTask(i,q,b,a)
  console.log('ENV-01 09–11 独立进程和浏览器副本已回收，保留原页面输入。停用、撤权、过期、补缺故障恢复及端口冲突通过')
  await login(b,q,'qe2')
  await click(b,'退出登录')
  await expect(field(a,'跳动 备注')).toHaveValue('试用复核')
  await login(b,q,'qe',true)
  const peer=await ctx.newPage()
  await peer.goto(url(i))
  await choose(peer,'leader')
  await expect(peer.getByRole('dialog')).toContainText('其他标签页')
  await click(peer.getByRole('dialog'),'取消')
  await peer.close()
  await click(a,'保存初检草稿')
  await expect(a.getByText(/草稿保存于/)).toBeVisible()
  await a.reload()
  await click(b,'进入台账 ›')
  await click(b,'新增一行')
  const text=b.locator('.qi-writing textarea')
  const title='ENV-'+randomUUID().slice(0,8)
  await text.fill(title)
  await login(a,i,'leader')
  await click(a,'退出登录')
  await expect(text).toHaveValue(title)
  await login(a,i,'iqc',true)
  await b.locator('.qi-writing input[type=file]').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:picture})
  await expect(b.locator('.qi-writing img')).toHaveCount(1)
  await click(b,'保存问题')
  await expect(b.locator('.qledger')).toContainText(title)
  await records(i,q)
  console.log('ENV-01 05–07 IQC 草稿、经办、计时及回执，QE 首次发生、回执和有效图片摘要，双向隔离及编辑保护通过')
  const ip=i.s.port,qp=q.s.port
  await i.close()
  await verify(q.loc,q.s)
  i=await start('iqc')
  assert.equal(i.s.port,ip)
  await a.reload()
  await click(a,'继续检验')
  await expect(field(a,'跳动 样板 1')).toHaveValue('0.0100')
  await a.reload()
  await q.close()
  await verify(i.loc,i.s)
  q=await start('qe')
  assert.equal(q.s.port,qp)
  await b.close()
  const reopened=await ctx.newPage()
  await reopened.goto(url(q))
  await login(reopened,q,'qe2')
  await click(reopened,'进入台账 ›')
  await expect(reopened.locator('.qledger')).toContainText(title)
  await records(i,q)
  await click(a,'退出登录')
  await click(a,'关闭辅助')
  await expect(button(a,'启用本机测试账号')).toBeVisible()
  await login(reopened,q,'qe')
  await a.getByPlaceholder('请输入手机号').fill(i.s.logins.iqc.phone)
  await a.getByPlaceholder('请输入密码').fill(i.s.logins.iqc.pw)
  await click(a,'登录')
  await expect(button(a,'开始来料检验')).toBeVisible()
  await records(i,q)
  await verify(i.loc,i.s)
  await verify(q.loc,q.s)
  // The second database takes over the exact origin of an authorized, signed-in tab.
  // Its QMS session and device must both fail closed there.
  await i.close();await q.close()
  persist(i.loc,vault,{...load(i.loc,vault),port:qp})
  i=await start('iqc')
  assert.equal(i.s.port,qp)
  await reopened.reload()
  await expect(button(reopened,'登录')).toBeVisible()
  await expect(button(reopened,'启用本机测试账号')).toBeVisible()
  await expect(picker(reopened)).toHaveCount(0)
  console.log('ENV-01 04/08 重开和逐端重启后业务、凭据隔离，单端撤销，旧浏览器凭据不能跨库复用')
  await ctx.close()
}

async function isolatedTask(i,q,peer,editor){
  const env={...process.env}
  delete env.NODE_TEST_CONTEXT
  const child=fork(new URL('./previewCopy.js',import.meta.url),[],{execArgv:[],windowsHide:true,env})
  let proof
  child.on('message',data=>{proof=data})
  const [status]=await once(child,'exit')
  assert.equal(status,0)
  assert.equal(proof.version,i.s.rev.source)
  assert.ok(proof.db!==sha(i.s.db)&&proof.db!==sha(q.s.db)&&proof.login!==sha(i.s.logins.iqc.pw))
  assert.ok(existsSync(i.loc.dir)&&existsSync(q.loc.dir))
  await expect(field(editor,'跳动 备注')).toHaveValue('试用复核')
  await expect(button(peer,'进入台账 ›')).toBeVisible()
  await verify(i.loc,i.s);await verify(q.loc,q.s)
}
