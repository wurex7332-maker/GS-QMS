import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {setup} from './access.js'
import {prepare,signIn} from './workbenchSession.js'
import {chromium} from '../../frontend/node_modules/playwright/test.mjs'
import { isolatedDirectory,connectBrowser } from './directorySession.js'
import { service } from '../dist/service.js'
import { withApp } from '../../frontend/integration/app.js'
import { expect } from '../../frontend/node_modules/playwright/test.mjs'
import * as XLSX from '../../frontend/node_modules/@e965/xlsx/xlsx.mjs'
const entry=(external,name,path='品质部/来料检验组')=>({org:'ORG-DEMO',external,name,path})
const first=[entry('0001','员工甲'),entry('0002','员工乙','工程部/项目组')]
const next=[entry('0003','员工丙'),first[0],entry('0004','员工丁','品质部//检验组')]

test('AUTH-01 组织分组与指定账号角色随停用和复启更新',async t=>{
  const {origin,primary,pw,backup,peerPassword,cleanups}=await prepare(t)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  await signIn(p,origin,primary,pw,'测试0')
  await click('账号管理')
  const list=p.locator('.grow')
  const row=list.getByRole('row').filter({hasText:'测试5'})
  await expect(row).toContainText('项目品质岗')
  await p.locator('.org button').filter({hasText:'部门待核对'}).click()
  await expect(list.locator('.el-table__row')).toHaveCount(1)
  const term=p.getByPlaceholder('姓名、账号或人员编号')
  await term.fill('测试5')
  await p.locator('.toolbar .el-select').first().click()
  await p.getByRole('option',{name:'项目品质岗'}).click()
  await p.locator('.toolbar .el-select').last().click()
  await p.getByRole('option',{name:'已启用'}).click()
  await click('授权记录')
  await expect(p.locator('.auth-body').getByText('项目品质岗',{exact:false}).first()).toBeVisible()
  await click('组织人员')
  await expect(row).toContainText('项目品质岗')
  await click('返回工作台')
  await click('账号管理')
  await expect(term).toHaveValue('测试5')
  await expect(p.locator('.org button.selected')).toContainText('部门待核对')
  await expect(p.locator('.toolbar')).toContainText('项目品质岗')
  await expect(p.locator('.toolbar')).toContainText('已启用')
  await expect(row).toContainText('项目品质岗')
  await click('重置筛选')
  for(const action of ['停用','启用']){
    await row.getByRole('button',{name:'编辑授权'}).click()
    await click(action)
    await p.getByText('请选择确认人',{exact:true}).click()
    await p.getByRole('option',{name:'测试3'}).click()
    await p.locator('input[type=datetime-local]').fill('2025-01-02T10:00')
    await click('确认'+action)
    await expect(row).toContainText('已'+action)
    await expect(row).toContainText('未授权')
    await p.locator('.toolbar .el-select').first().click()
    await p.getByRole('option',{name:'项目品质岗'}).click()
    await expect(row).toHaveCount(0)
    await expect(list).toContainText('测试2')
    await click('重置筛选')
  }
  await p.locator('.toolbar .el-select').first().click()
  await p.getByRole('option',{name:'项目品质岗'}).click()
  await p.route('**/auth/roleOptionsV5',route=>route.abort())
  await click('刷新')
  await expect(list).toContainText('部门或角色加载失败')
  await expect(list.locator('h2')).toContainText('待核对')
  await expect(list).not.toContainText('没有符合条件的人员')
  await p.unroute('**/auth/roleOptionsV5')
  await click('刷新')
  await expect(list).toContainText('测试2')
  await term.fill('测试2')
  await click('退出登录')
  await p.getByPlaceholder('请输入手机号').fill(backup)
  await p.getByPlaceholder('请输入密码').fill(peerPassword)
  await click('登录')
  await click('账号管理')
  await expect(term).toHaveValue('')
  await expect(p.locator('.toolbar')).toContainText('全部角色')
  await expect(list.locator('.el-table__row')).toHaveCount(6)
})

const rosterUrl='**/api/v1/auth/accounts'
const personsUrl='**/api/v1/directory/persons'

// Keep interception stable for this dedicated page. Dropping the last route
// while the next read starts can race with the browser's network events.
async function directoryRoutes(p){
  const state={}
  await p.route(rosterUrl,route=>{
    if(state.hold){
      state.hold=false
      state.held=route
      return
    }
    if(state.failRoster){
      state.failRoster=false
      return route.abort()
    }
    if(state.failedRead&&!state.freshRoster)state.freshRoster=route.request()
    return route.continue()
  })
  await p.route(personsUrl,route=>{
    if(!state.confirmed||state.failedRead)return route.continue()
    state.failedRead=route.request()
    return route.abort()
  })
  return state
}

// Hold a real, already computed roster until the UI proves it cannot import
// against that stale response. No bypass of the normal button or server.
async function holdRoster(routes,trigger,check){
  routes.hold=true
  try{
    await trigger()
    await expect.poll(()=>Boolean(routes.held)).toBe(true)
    const response=await routes.held.fetch()
    assert.equal(response.status(),200)
    await check()
    await routes.held.fulfill({response})
  }catch(error){
    // Preserve the original assertion or transport failure during teardown.
    if(routes.held)await routes.held.abort().catch(()=>{})
    throw error
  }finally{
    routes.hold=false
    routes.held=undefined
  }
}

// Both People and DirectoryImport read persons. A focus-driven read before
// confirmation must succeed and must not consume the post-commit fault.
async function checkRefreshFailure(p,routes,dialog,submit){
  const markResponse=r=>{
    if(r.url().endsWith('/directory/imports/confirm')&&r.status()===200)routes.confirmed=r.request()
  }
  p.on('response',markResponse)
  try{
    const [focus,roles]=await Promise.all([
      p.waitForResponse(personsUrl),
      p.waitForResponse('**/api/v1/auth/roleOptionsV5'),
      p.evaluate(()=>window.dispatchEvent(new Event('focus')))
    ])
    assert.equal(focus.status(),200)
    assert.equal(roles.status(),200)
    assert.ok(!routes.failedRead)
    const [roster]=await Promise.all([
      p.waitForResponse(r=>r.request()===routes.freshRoster),
      (async()=>{
        await submit()
        await expect(dialog).toContainText('已新增 2 人')
        await expect(dialog).toContainText('名单刷新失败')
        await expect(dialog.getByRole('button',{name:'确认保存'})).toHaveCount(0)
      })()
    ])
    assert.ok(routes.failedRead.failure())
    assert.equal(roster.status(),200)
    assert.equal((await roster.json()).rows.filter(r=>r.org==='ORG-DEMO').length,2)
    return routes.confirmed
  }finally{
    p.off('response',markResponse)
  }
}

test('AUTH-01 正式管理员会话导入、取消、重导和回执隔离',async t=>{
  const {origin,app,primary,pw,admin,peer,session,post,query,cleanups}=await setup(t)
  const call=(actor,path='persons',body,from=origin)=>app.inject({url:'/api/v1/directory/'+path,
    method:body?'POST':'GET',payload:body,headers:{host:new URL(origin).host,origin:from,'x-qms-client':'web',...actor}})
  assert.equal((await call(session)).statusCode,403)
  assert.equal((await call(peer)).statusCode,200)
  assert.equal((await call({...admin,'x-qms-csrf':''})).statusCode,403)
  assert.equal((await call(admin,'imports/preview',{rows:first},'https://other.invalid')).statusCode,403)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  await signIn(p,origin,primary,pw,'测试0')
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  const dialog=p.getByRole('dialog',{name:'导入人员名单'})
  const open=p.getByRole('button',{name:'导入名单',exact:true})
  const routes=await directoryRoutes(p)
  await holdRoster(routes,()=>click('账号管理'),async()=>{
    await expect(open).toBeDisabled()
    await expect(dialog).toBeHidden()
  })
  await expect(open).toBeEnabled()
  await expect(p.locator('.grow h2')).toContainText('5 人')
  const upload=async list=>{
    await expect(dialog.getByRole('button',{name:'选择 Excel 名单'})).toBeEnabled()
    await dialog.locator('input[type=file]').setInputFiles(workbook(list))
    await expect(dialog).toContainText('拟新增')
  }
  const count=async()=>Number((await query("select count(*) from directory_person where org='ORG-DEMO'")).rows[0].count)
  const submit=()=>dialog.getByRole('button',{name:'确认保存'}).click()
  await click('导入名单')
  await upload(first)
  // The receipt is definitive even if the following directory read fails.
  const firstSave=await checkRefreshFailure(p,routes,dialog,submit)
  const receipt={key:firstSave.postDataJSON().key,operation:'directory_import'}
  assert.equal((await call(admin,'imports/lookup',receipt)).json().state,'done')
  await expect(p.locator('.grow')).toContainText('员工甲')
  await expect(p.locator('.grow h2')).toContainText('7 人')
  assert.equal(await count(),2)
  await click('取消')
  await expect(dialog).toBeHidden()
  await click('导入名单')
  await upload(next)
  await expect(dialog).toContainText('部门路径缺级')
  await expect(dialog).toContainText('重复 1')
  await expect(dialog.locator('tbody tr').first()).toHaveCSS('height','72px')
  await expect(dialog.locator('th .cell').first()).toHaveCSS('white-space','nowrap')
  assert.ok(await dialog.locator('th .cell').evaluateAll(cells=>cells.every(c=>c.scrollWidth<=c.clientWidth)))
  const footer=dialog.locator('.el-dialog__footer')
  await expect.poll(()=>footer.evaluate(el=>Math.abs(el.getBoundingClientRect().right-
    el.querySelector('button:last-child').getBoundingClientRect().right))).toBeLessThan(1)
  await click('取消')
  await expect(dialog).toBeHidden()
  assert.equal(await count(),2)
  await click('导入名单')
  await upload(next)
  let ref
  await holdRoster(routes,async()=>{
    const [request]=await Promise.all([p.waitForRequest(r=>r.url().endsWith('/imports/confirm')),submit()])
    await expect(dialog).toContainText('已新增 1 人')
    ref={key:request.postDataJSON().key,operation:'directory_import'}
    assert.equal((await call(admin,'imports/lookup',ref)).json().state,'done')
    assert.equal((await call(peer,'imports/lookup',ref)).json().state,'unknown')
  },async()=>{
    await upload([entry('0005','员工戊')])
    await expect(dialog).toContainText('拟新增 1')
    await expect(dialog.getByRole('button',{name:'选择 Excel 名单'})).toBeEnabled()
    await expect(dialog.getByRole('button',{name:'确认保存'})).toBeDisabled()
  })
  await expect(dialog.getByRole('button',{name:'确认保存'})).toBeEnabled()
  assert.equal(await count(),3)
  await upload(next)
  await expect(dialog).toContainText('拟新增 0')
  await click('取消')
  await expect(dialog).toBeHidden()
  assert.equal(await count(),3)
  await expect(p.getByRole('row').filter({hasText:'员工丙'})).toContainText('未建号')
  await expect(p.getByRole('row').filter({hasText:'员工丙'})).toContainText('未授权')
  await expect(p.locator('.auth-box .org')).toContainText('来料检验组')
  routes.failRoster=true
  await click('刷新')
  await expect(p.locator('.grow')).toContainText('人员名单加载失败，请刷新')
  assert.equal(routes.failRoster,false)
  await expect(p.locator('.grow h2')).toContainText('待核对')
  await click('刷新')
  await expect(p.locator('.grow')).toContainText('员工甲')
  await expect(p.locator('.grow')).toContainText('员工丙')
  if(process.env.AUTH_CAPTURE)await p.screenshot({path:'tmp/people.png',animations:'disabled'})
  await post('logout',{},admin)
  assert.equal((await call(admin,'imports/lookup',ref)).statusCode,403)
})

async function fixture(t){
  const {db,actor,directory}=await isolatedDirectory(t)
  const app=service(async()=>{},undefined,directory)
  t.after(()=>app.close())
  const call=async(path,payload,expected=200)=>{
    const r=await app.inject({url:'/api/v1/directory/'+path,method:payload?'POST':'GET',payload})
    const out=r.json()
    if(Array.isArray(expected)) assert.ok(expected.includes(r.statusCode),JSON.stringify(out))
    else assert.equal(r.statusCode,expected,JSON.stringify(out))
    return out
  }
  const preview=async rows=>(await call('imports/preview',{rows})).previewId
  const command=async(rows,lines)=>({operation:'directory_import',key:actor.epoch+'.'+randomUUID(),rows,lines,previewId:await preview(rows)})
  const confirm=(body,code)=>call('imports/confirm',body,code)
  return {db,actor,call,command,confirm,directory,app}
}

test('AUTH-01 independent connections, preview integrity, permissions, rollback and history',async t=>{
  const {db,actor,call,command,confirm,directory}=await fixture(t)
  const list=async()=> (await call('persons')).people
  const invalid=[first[0],entry('0013','甲'.repeat(129))]
  const check=await call('imports/preview',{rows:invalid})
  assert.equal(check.rows[0].status,'new')
  assert.equal(check.rows[1].line,3)
  assert.match(check.rows[1].reason,/姓名.*128/)
  await confirm(await command(invalid,[2,3]),409)
  const initial=await command(first,[2,3])
  assert.deepEqual(await list(),[])
  const [one,two]=await Promise.all([confirm(initial),confirm(initial)])
  assert.deepEqual(one,two)
  assert.equal(one.added,2)
  const original=await list()
  assert.equal(original.length,2)
  const cmd=await command(next,[2])
  await confirm({...cmd,rows:first},409)
  await confirm({...cmd,lines:[2,4]},409)
  await confirm({...cmd,role:'manager'},400)
  const who=actor.person
  actor.person=randomUUID()
  await confirm(cmd,409)
  actor.person=who
  actor.allowed=false
  await confirm(cmd,403)
  await call('imports/preview',{rows:next},403)
  actor.allowed=true
  const fault=await command(next,[2])
  await db.owner.query('alter table directory_membership add constraint simulated_fault check(false) not valid')
  await confirm(fault,500)
  await db.owner.query('alter table directory_membership drop constraint simulated_fault')
  assert.deepEqual(await list(),original)
  assert.equal((await db.owner.query('select * from directory_import')).rowCount,1)
  const concurrent={...cmd,key:actor.epoch+'.'+randomUUID()}
  const race=await Promise.all([cmd,concurrent].map(body=>confirm(body,[200,409])))
  assert.equal(race.filter(r=>r.added===1).length,1)
  assert.equal(race.filter(r=>r.code==='CONFLICT').length,1)
  const saved=race.findIndex(r=>r.state==='done')
  const winner=[cmd,concurrent][saved]
  await confirm({...winner,lines:[3]},409)
  await confirm(await command(next,[2]),409)
  const lookup={operation:winner.operation,key:winner.key}
  assert.deepEqual(await call('imports/lookup',lookup),race[saved])
  assert.deepEqual(await call('imports/void',lookup),race[saved])
  const originalPolicy=directory.authorize
  directory.authorize=async(_db,_actor,purpose,batchId)=>
    !(purpose==='lookup' && batchId===race[saved].batchId)
  for(const path of ['lookup','confirm','void']){
    const blocked=await call('imports/'+path,path==='confirm'?winner:lookup,403)
    assert.equal(blocked.code,'FORBIDDEN')
    assert.ok(!('batchId' in blocked))
  }
  assert.equal((await list()).length,3)
  assert.equal((await db.owner.query('select * from directory_import')).rowCount,2)
  directory.authorize=originalPolicy
  const lost=await command([entry('0010','未送达')],[2])
  const ref={operation:lost.operation,key:lost.key}
  assert.equal((await call('imports/lookup',ref)).state,'unknown')
  assert.equal((await call('imports/void',ref)).state,'void')
  await confirm(lost,409)
  actor.allowed=false
  await call('imports/lookup',lookup,403)
  await call('imports/void',lookup,403)
  await confirm(winner,403)
  actor.allowed=true
  assert.equal((await list()).length,3)
  const person=original.find(r=>r.external==='0001').personId
  await db.owner.query("update directory_person set inactive=true,name='新名' where person_id=$1",[person])
  await confirm(await command(first,[2]),409)
  const historic=await db.owner.query('select original_name,path from directory_membership where person_id=$1',[person])
  assert.deepEqual(historic.rows,[{original_name:'员工甲',path:first[0].path}])
  const changes=await db.owner.query('select * from directory_import')
  assert.equal(changes.rowCount,2)
  assert.equal(changes.rows.find(r=>r.batch_id===race[saved].batchId).actor,who)
  const audit=await db.owner.query('select * from request_audit')
  assert.doesNotMatch(JSON.stringify(audit.rows),/员工|品质部|ORG-DEMO/)
  for(const state of ['success','denied','fault']) assert.ok(audit.rows.some(r=>r.outcome===state))
  assert.deepEqual((await db.owner.query('select count(*)::int as n from directory_membership')).rows,[{n:3}])
  const dual=[entry('0011','员工乙'),entry('0011','员工乙','工程部/项目组')]
  const result=await confirm(await command(dual,[2,3]))
  assert.equal(result.added,1)
  assert.equal(result.relations,2)
  const same=(await list()).filter(p=>p.name==='员工乙')
  assert.equal(new Set(same.map(p=>p.personId)).size,2)
  assert.equal(same.filter(p=>p.external==='0011').length,2)
})

function workbook(rows){
  const sheet=XLSX.utils.aoa_to_sheet([['来源组织标识','来源人员标识','姓名','部门路径'],
    ...rows.map(r=>[r.org,r.external,r.name,r.path])])
  const wb=XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb,sheet,'人员名单')
  return {name:'人员名单.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:XLSX.write(wb,{type:'buffer',bookType:'xlsx'})}
}

test('AUTH-01 UI-T04 Excel preview, cancel, save, reload and recover lost reply',async t=>{
  const {db,directory}=await isolatedDirectory(t)
  const count=async()=> (await db.owner.query('select * from directory_person')).rowCount
  let lose=false
  await withApp(async({page,url})=>{
    const p=await page.context().newPage()
    p.setDefaultTimeout(12000)
    const close=await connectBrowser(p,url,db,directory,()=>{const result=lose; lose=false; return result})
    try{
      const btn=name=>p.getByRole('button',{name,exact:true})
      const dialog=p.getByRole('dialog',{name:'导入人员名单'})
      const open=async()=>{await btn('导入名单').click();await expect(dialog).toBeVisible()}
      const load=async rows=>{
        await dialog.locator('input[type=file]').setInputFiles(workbook(rows))
        await expect(dialog).toContainText('拟新增')
      }
      await p.goto(url+'?auth=1#/auth')
      await btn('模拟管理员').click()
      await btn('登录').click()
      await btn('组织人员').click()
      await open()
      await load(first)
      assert.equal(await count(),0)
      await dialog.getByRole('button',{name:'确认保存'}).click()
      await expect(dialog).toContainText('已新增 2 人')
      await load(next)
      for(const text of ['拟新增 1','重复 1','异常 1','部门路径缺级']) await expect(dialog).toContainText(text)
      await expect(dialog.getByLabel('保存第3行')).toBeDisabled()
      await expect(dialog.getByLabel('保存第4行')).toBeDisabled()
      await dialog.getByLabel('保存第2行').uncheck()
      await expect(dialog.getByRole('button',{name:'确认保存'})).toBeDisabled()
      await dialog.getByRole('button',{name:'取消'}).click()
      await expect(dialog).toBeHidden()
      assert.equal(await count(),2)
      await open()
      await load(next)
      lose=true
      await dialog.getByRole('button',{name:'确认保存'}).click()
      await expect(dialog).toContainText('结果待核对')
      await p.reload()
      await open()
      await dialog.getByRole('button',{name:'查询保存结果'}).click()
      await expect(dialog).toContainText('已新增 1 人')
      await expect(dialog).toContainText('员工丙')
      await expect(dialog).toContainText('员工乙')
      await expect(dialog).not.toContainText('员工丁')
      await load(next)
      await expect(dialog).toContainText('拟新增 0')
      await expect(dialog.getByRole('button',{name:'确认保存'})).toBeDisabled()
      await dialog.getByRole('button',{name:'取消'}).click()
      assert.equal(await count(),3)
      await open()
      await load([entry('0010','未送达')])
      await p.route('**/api/v1/directory/imports/confirm',r=>r.abort('failed'),{times:1})
      await dialog.getByRole('button',{name:'确认保存'}).click()
      await dialog.getByRole('button',{name:'查询保存结果'}).click()
      await dialog.getByRole('button',{name:'作废未提交请求'}).click()
      await expect(dialog).toContainText('原请求未提交，已作废')
      assert.equal(await count(),3)
    }finally{await close()}
  },{mainPreview:process.env.AUTH_MAIN==='1'})
})
