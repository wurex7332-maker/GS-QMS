import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {emptyDraft} from '../dist/draftContract.js'
import {initialSetup} from './initialSetup.js'

async function checkLookupFailure(page,open){
  const path='**/auth/flowOptions'
  const hold=Promise.withResolvers()
  let intercepted=false
  const unavailable=page.getByText(/没有本批检验与处置资格|请由有本批检验与处置资格/)
  const pending=page.getByText('正在核对本批处置资格…',{exact:true})
  const interrupt=async route=>{
    intercepted=true
    await hold.promise
    await route.abort()
  }
  await page.route(path,interrupt)
  try{
    await open()
    await expect.poll(()=>intercepted).toBe(true)
    await expect(pending).toBeVisible()
    await expect(unavailable).toHaveCount(0)
    await page.getByRole('button',{name:'提交检验并送签',exact:true}).click()
    hold.resolve()
    await expect(page.getByRole('alert').filter({hasText:'处置资格读取失败'})).toBeVisible()
  }finally{
    hold.resolve()
    await page.unroute(path,interrupt)
  }
  await expect(pending).toHaveCount(0)
  await expect(unavailable).toHaveCount(0)
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/auth/flowOptions')&&r.ok()),
    page.getByRole('button',{name:'重新核对',exact:true}).click()])
  await expect(page.getByRole('radio',{name:'提交工程和 QE',exact:true})).toBeEnabled()
  await expect(page.getByText(/处置资格读取失败/)).toHaveCount(0)
}

test('FLOW-01 real login: deferred takeover, direct disposition, lost send reply and two personal tasks',async t=>{
  const x=await initialSetup(t)
  const {a,b,c,d,post,call,query,key}=x
  await post('templatePublish',x.create(),a.session)
  const {record}=await post('templateReadV2',{code:'IN-100'},a.session)
  const body=emptyDraft(record)
  body.points[0].values=['0.0300','0.02','0.01','0.01','0']
  Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
  body.decision='不合格'
  const create=async number=>{
    const startId=await x.start(a,number,'虚构乙','IN-100')
    return call(a,'draftSave',{key:key(),startId,expected:0,body})
  }
  await create('FLOW-WAIT')
  await create('FLOW-SELF')
  await create('FLOW-SEND')
  await create('FLOW-OK')
  const later=await call(a,'initialSubmit',{key:key(),startId:await x.start(a,'FLOW-RETRY','虚构甲','IN-100'),body,expected:0})
  const duty=async(seat,user,report=null)=>{
    const m=user.role.members[0]
    const role=seat==='take'?user.role:{...user.role,id:randomUUID(),name:'试用 '+seat,
      profile:seat,version:0,features:[{area:'reports',ops:['view','sign']}]}
    if(seat!=='take')await x.configure(role)
    await query(`insert into iqc_flow_duty(id,seat,site,code_key,report,person,account,binding,role_id,active,valid_from)
      values ($1,$2,'A','in-100',$3,$4,$5,$6,$7,true,now())`,[randomUUID(),seat,report,m.person,m.account,m.binding,role.id])
  }
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  x.cleanups.unshift(()=>browser.close())
  const errors=[]
  const capture=(p,name)=>process.env.FLOW_CAPTURE==='1'?p.screenshot({
    path:'../tmp/flow-'+name+'.png',animations:'disabled'
  }):undefined
  const btn=(p,name)=>p.getByRole('button',{name,exact:true})
  const click=(p,name)=>btn(p,name).click()
  const byPaper=(p,number)=>p.getByRole('row').filter({hasText:number})
  async function login(u){
    const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}})
    p.setDefaultTimeout(13000)
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto(x.origin+'/#/auth')
    await p.getByPlaceholder('请输入手机号').fill(u.number)
    await p.getByPlaceholder('请输入密码').fill(u.pass)
    await click(p,'登录')
    await expect(btn(p,'退出登录')).toBeVisible()
    return p
  }
  const p=await login(a)
  const text=(p,value)=>p.getByText(value,{exact:true})
  await click(p,'来料检验台账')
  await click(byPaper(p,'FLOW-WAIT'),'继续检验')
  await expect(p.getByRole('radio',{name:'提交工程和 QE',exact:true})).toBeEnabled()
  await text(p,'提交工程和 QE').click()
  await expect(p.getByRole('alert')).toContainText('预指定')
  await expect(p.getByRole('alert')).toContainText('仍可自主处置')
  await expect(p.getByText(/可一并处置或送签/)).toHaveCount(0)
  await expect(p.getByRole('radio',{name:'IQC 自主处置',exact:true})).toBeEnabled()
  const reason=p.getByPlaceholder('选填，补充工程和 QE 需要关注的情况')
  await reason.fill('暂存原文 0.0100')
  const passed=p.locator('.decision').getByText('合格',{exact:true})
  await passed.click()
  await click(p,'继续编辑')
  await expect(reason).toHaveValue('暂存原文 0.0100')
  await Promise.all(['flowDraftSave','flowDraftRead'].map(op=>p.waitForResponse(r=>r.url().endsWith('/auth/'+op)&&r.status()===200))
    .concat(click(p,'保存初检草稿')))
  await expect(p.getByText(/草稿保存于/)).toBeVisible()
  await expect(reason).toHaveValue('暂存原文 0.0100')
  await click(p,'返回来料台账')
  await checkLookupFailure(p,()=>click(byPaper(p,'FLOW-WAIT'),'继续检验'))
  await expect(reason).toHaveValue('暂存原文 0.0100')
  await text(p,'稍后处置').click()
  await click(p,'放弃修改')
  await click(p,'正式提交初检')
  await expect(text(p,'初检不合格 · 办理处置')).toBeVisible()
  await click(p,'返回来料台账')
  const waiting=byPaper(p,'FLOW-WAIT')
  await expect(waiting).toContainText('待处置')
  const waitingId=(await query("select r.id from iqc_initial_report r join iqc_batch b on r.batch=b.id where b.number='FLOW-WAIT'")).rows[0].id
  await duty('take',b,waitingId)
  await duty('engineering',d)
  await duty('qe',c)
  await click(waiting,'办理处置')
  await click(p,'IQC 自主处置')
  const originalNote=p.getByPlaceholder('选填，补充本次处置说明')
  await originalNote.fill('交接前尚未提交')
  const receiver=await login(b)
  await click(receiver,'来料检验台账')
  await click(byPaper(receiver,'FLOW-WAIT'),'接手处置')
  await click(receiver,'接手处置')
  await click(receiver,'确认接手处置')
  await click(receiver,'IQC 自主处置')
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(p.getByRole('region',{name:'初检信息'}).getByRole('alert')).toContainText('本批已由他人接手')
  await expect(p.getByText(/交接前尚未提交/)).toBeVisible()
  await expect(btn(p,'确认自主处置')).toHaveCount(0)
  await click(p,'返回来料台账')
  await click(p,'放弃修改')
  await text(receiver,'挑选').click()
  const note=receiver.getByPlaceholder('选填，补充本次处置说明')
  await note.fill('按本批原图复核')
  await click(receiver,'提交工程和 QE')
  await click(receiver,'继续编辑')
  await expect(note).toHaveValue('按本批原图复核')
  await capture(receiver,'later')
  await click(receiver,'确认自主处置')
  await expect(receiver.getByLabel('初检正式报告')).toContainText('生效处置　挑选')
  await expect(receiver.getByLabel('初检正式报告')).toContainText(a.name)
  await expect(receiver.getByLabel('初检正式报告')).toContainText(b.name)
  await click(p,'刷新工作台')
  await p.getByText(/^团队工作/).click()
  await expect(waiting).toContainText('待贴标')
  await click(byPaper(p,'FLOW-SELF'),'继续检验')
  await text(p,'IQC 自主处置').click()
  await text(p,'接受入库').click()
  await capture(p,'self')
  await click(p,'提交检验及处置')
  await expect(p.getByLabel('初检正式报告')).toContainText('生效处置　接受入库')
  await Promise.all([p.waitForResponse(r=>r.url().endsWith('/auth/flowStatus')),p.evaluate(()=>window.dispatchEvent(new Event('focus')))])
  await expect(p.getByLabel('初检正式报告')).toContainText('生效处置　接受入库')
  await expect(p.getByLabel('初检正式报告')).toContainText('不合格')
  await click(p,'返回来料台账')
  await click(byPaper(p,'FLOW-SEND'),'继续检验')
  await text(p,'提交工程和 QE').click()
  await expect(p.getByText(/工程 · 查阅丁/)).toBeVisible()
  await capture(p,'request')
  let submissions=0
  await p.route('**/auth/flowApply',async route=>{
    submissions++
    const response=await route.fetch()
    assert.equal(response.status(),200)
    await route.abort()
  })
  await click(p,'提交检验并送签')
  await expect(btn(p,'核对提交结果')).toBeVisible()
  await p.reload()
  await click(p,'来料检验台账')
  await click(byPaper(p,'FLOW-SEND'),'查看报告')
  await click(p,'核对提交结果')
  await expect(btn(p,'核对提交结果')).toHaveCount(0)
  await expect(p.getByLabel('初检正式报告')).toContainText('待签核')
  assert.equal(submissions,1)
  await click(p,'返回来料台账')
  await click(p,'历史报告查询')
  await expect(byPaper(p,'FLOW-SELF')).toContainText('接受入库')
  await expect(byPaper(p,'FLOW-SEND')).toContainText('待签核')
  await click(p,'返回来料台账')
  await click(byPaper(p,'FLOW-OK'),'继续检验')
  await text(p,'提交工程和 QE').click()
  await reason.fill('不应送签')
  await passed.click()
  await click(p,'放弃修改')
  await expect(reason).toHaveCount(0)
  await p.getByLabel('跳动 样板 1',{exact:true}).fill('0.01')
  await click(p,'正式提交初检')
  await expect(p.getByLabel('初检正式报告')).toContainText('待贴标')
  assert.equal((await query('select count(*)::int n from iqc_flow_task')).rows[0].n,2)
  const leadStart=await x.start(c,'FLOW-LEAD','虚构乙','IN-100')
  await call(c,'draftSave',{key:key(),startId:leadStart,expected:0,body})
  for(const u of [c,d]){
    const page=await login(u)
    const task=byPaper(page,'FLOW-SEND').filter({hasText:'待本人签署'})
    await expect(task).toContainText('收货甲厂')
    if(u===d)await capture(page,'tasks')
    await click(task,'查看报告')
    await expect(page.getByRole('dialog')).toContainText('待签核')
    await expect(page.getByRole('dialog')).toContainText('0.0300')
    await expect(btn(page,'确认送签')).toHaveCount(0)
    if(u===c){
      await click(page,'返回待办')
      await click(page,'来料检验台账')
      await click(byPaper(page,'FLOW-LEAD'),'继续检验')
      await expect(text(page,'当前账号没有本批检验与处置资格。')).toBeVisible()
      await expect(page.getByText(/可一并处置或送签/)).toHaveCount(0)
      for(const name of ['IQC 自主处置','提交工程和 QE'])
        await expect(page.getByRole('radio',{name,exact:true})).toBeDisabled()
      await expect(btn(page,'正式提交初检')).toBeEnabled()
    }
  }
  await p.unroute('**/auth/flowApply')
  await click(p,'返回来料台账')
  await click(byPaper(p,'FLOW-RETRY'),'办理处置')
  await click(p,'提交工程和 QE')
  await expect(p.getByText(/工程 · 查阅丁/)).toBeVisible()
  await reason.fill('保留送签说明 0.0300')
  await query("update iqc_flow_duty set active=false where seat='qe'")
  await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/auth/flowApply')&&r.status()===409),
    click(p,'确认送签')
  ])
  await expect(reason).toHaveValue('保留送签说明 0.0300')
  await expect(btn(p,'确认送签')).toBeDisabled()
  await expect(btn(p,'IQC 自主处置')).toBeEnabled()
  const taskCount=async()=>Number((await query('select count(*) n from iqc_flow_task where report=$1',[later.id])).rows[0].n)
  assert.equal(await taskCount(),0)
  await click(p,'IQC 自主处置')
  await click(p,'继续编辑')
  await expect(reason).toHaveValue('保留送签说明 0.0300')
  await query("update iqc_flow_duty set active=true where seat='qe'")
  await click(p,'重新核对签署人')
  await expect(btn(p,'确认送签')).toBeEnabled()
  await expect(reason).toHaveValue('保留送签说明 0.0300')
  assert.equal(await taskCount(),0)
  await click(p,'确认送签')
  await expect(p.getByLabel('初检正式报告')).toContainText('待签核')
  assert.equal(await taskCount(),2)
  const event=(await query('select note from iqc_flow_event where report=$1',[later.id])).rows
  assert.deepEqual(event,[{note:'保留送签说明 0.0300'}])
  assert.deepEqual(errors,[])
})
