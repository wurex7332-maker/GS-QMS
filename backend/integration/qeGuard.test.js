import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {signIn} from './workbenchSession.js'
import {qeFixture} from './qeFixture.js'

const button=(p,name)=>p.getByRole('button',{name,exact:true})
const click=(p,name)=>button(p,name).click()
const photo={name:'sample.png',mimeType:'image/png',
  buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}

async function ledger(t,multi=false){
  const {accounts,role,post,key,save,draft,origin,cleanups}=await qeFixture(t)
  let version=1
  const grant=(ops,manage=true)=>save({...role,version:version++,features:[
    manage?role.features[0]:{area:'projects',ops:['view']},{area:'issues',ops:['view',...ops]}]})
  await grant(['add','edit'])
  const {phone,pass,session}=accounts[0]
  const {id}=await post('qeCreate',{key:key(),project:draft},session)
  const read=()=>post('issueRead',{id},session)
  const {models}=await read()
  async function write(change){
    return post('issueSave',{id,version:1,stageVersion:1,membersVersion:1,fieldsVersion:0,key:key(),change},session)
  }
  const entry={description:'首次干涉',category:'组装',grade:'B',part:'侧板',code:'P1',
    models:models.map(m=>m.id),values:{},images:[photo.buffer.toString('base64')].map(s=>'data:image/png;base64,'+s)}
  const first=await write({action:'create',entry})
  if(multi){
    for(const expected of [1,2])await write({action:'repeat',issue:first.id,expected,
      entry:{...entry,description:'再次干涉 '+expected,images:[]}})
    for(let n=2;n<=11;n++)await write({action:'create',entry:{...entry,description:'普通问题 '+n,images:[]}})
  }else await write({action:'draft',entry:{...entry,description:'原有私人草稿'}})
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1280,height:720}})
  p.setDefaultTimeout(10000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.clock.install()
  await signIn(p,origin,phone,pass,'测试2')
  await click(p,'进入台账 ›')
  await expect(p.locator('.qi .qledger')).toContainText('首次干涉')
  const renew=async(poll=false)=>{
    const response=p.waitForResponse(r=>r.url().endsWith('/issueProjects')&&r.ok())
    if(poll)await p.clock.fastForward(16000)
    else await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await response
  }
  return {p,grant,renew,read,errors,origin,accounts}
}

test('QE-02 loss of edit alone keeps only local changes for review until explicit discard or restored grant',async t=>{
  const {p,grant,renew,read,errors}=await ledger(t)
  const note=p.getByPlaceholder(/填写最新进展/)
  await note.fill('本人未保存进展')
  // Hold image decoding across the grant change, without replacing the decoder.
  await p.evaluate(()=>{
    const decode=window.createImageBitmap.bind(window)
    window.createImageBitmap=async file=>{
      await new Promise(resolve=>{window.finishDecode=resolve})
      return decode(file)
    }
  })
  await p.locator('.progress input[type=file]').setInputFiles(photo)
  await p.waitForFunction(()=>!!window.finishDecode)
  await grant(['add'])
  await renew()
  await expect(p.locator('.qi')).toContainText('已停止保存')
  await p.evaluate(()=>window.finishDecode())
  await expect(p.locator('.qi')).toContainText('本人未保存进展')
  await expect(p.locator('.qi-held img')).toHaveCount(1)
  await expect(button(p,'记录进展')).toHaveCount(0)
  await expect(p.locator('.qi')).not.toContainText('原有私人草稿')
  await expect(p.locator('.qi')).not.toContainText('首次干涉')
  await grant(['add','edit'])
  await renew(true)
  await click(p,'继续编辑')
  await expect(note).toHaveValue('本人未保存进展')
  assert.equal((await read()).events.length,1)
  await click(p,'记录进展')
  await expect(p.locator('.traces')).toContainText('本人未保存进展')
  await click(p,'首次干涉')
  await p.locator('.qi-writing textarea').fill('现场新增的文字')
  await grant(['add'])
  await renew()
  await expect(p.locator('.qi-held')).toContainText('现场新增的文字')
  await expect(p.locator('.qi-held img')).toHaveCount(0)
  await click(p,'放弃输入')
  await click(p,'继续编辑')
  await expect(p.locator('.qi-held')).toContainText('现场新增的文字')
  await click(p,'放弃输入')
  await click(p,'放弃修改')
  await expect(p.locator('.qi-held')).toHaveCount(0)
  await expect(p.locator('.qledger')).toContainText('首次干涉')
  assert.equal((await read()).events.length,2)
  assert.deepEqual(errors,[])
})

test('QE-02 saving after add revocation keeps unsaved draft input private and rejects cross-account disclosure',async t=>{
  const {p,grant,read,accounts,errors}=await ledger(t)
  await click(p,'继续填写')
  const editor=p.locator('.qi-writing textarea')
  await editor.fill('本次新增的情况')
  await p.locator('.qi-writing input[type=file]').setInputFiles(photo)
  await expect(p.locator('.qi-writing img')).toHaveCount(2)
  await grant(['edit'])
  const rejected=p.waitForResponse(r=>r.url().endsWith('/issueSave'))
  await click(p,'保存问题')
  assert.equal((await rejected).status(),403)
  await expect(p.locator('.qi')).toContainText('本次新增的情况')
  await expect(p.locator('.qi-held img')).toHaveCount(1)
  await expect(button(p,'保存问题')).toHaveCount(0)
  await expect(p.locator('body')).not.toContainText('原有私人草稿')
  assert.equal((await read()).events.length,1)
  await click(p,'退出登录')
  await click(p,'放弃修改')
  await p.getByPlaceholder('请输入手机号').fill(accounts[1].phone)
  await p.getByPlaceholder('请输入密码').fill(accounts[1].pass)
  await click(p,'登录')
  await click(p,'进入台账 ›')
  await expect(p.locator('.qledger')).toContainText('首次干涉')
  await expect(p.locator('body')).not.toContainText('本次新增的情况')
  await expect(p.locator('.qi-held')).toHaveCount(0)
  assert.deepEqual(errors,[])
})

test('QE-02 project repeat drill shows first and later occurrences and restores independent list position',async t=>{
  const {p,errors}=await ledger(t,true)
  const search=p.getByPlaceholder(/模糊查找/)
  await search.fill('普通')
  await click(p,'更多筛选')
  await click(p,'NO ↑')
  await click(p,'查看 8 操作履历')
  await p.locator('.qi-history summary').click()
  const scroll=p.locator('.qledger .el-table__body-wrapper .el-scrollbar__wrap').first()
  await scroll.evaluate(el=>el.scrollTo(114,146))
  const position=()=>scroll.evaluate(el=>[el.scrollLeft,el.scrollTop])
  await expect.poll(position).toEqual([114,146])
  await p.locator('.qe-summary button').filter({hasText:'再次发生'}).click()
  await expect(p.locator('.qi .el-table:visible .el-table__row')).toHaveCount(3)
  await expect(p.locator('.qi .el-table:visible')).toContainText('首次干涉')
  await expect(p.locator('.qi .el-table:visible')).not.toContainText('普通问题')
  await expect(p.locator('.qe-summary')).toContainText('2 次')
  await expect(p.locator('.qi .el-table:visible .el-table__row').last()).toContainText('1.2')
  await expect(button(p,'新增一行')).toHaveCount(0)
  await expect(button(p,'记录进展')).toHaveCount(0)
  await click(p,'返回原筛选')
  await expect(search).toHaveValue('普通')
  await expect(button(p,'收起筛选')).toBeVisible()
  await expect(button(p,'NO ↓')).toBeVisible()
  await expect(p.locator('.qi-active')).toContainText('普通问题 8')
  await expect(p.locator('.qi-history details')).toHaveAttribute('open','')
  await expect.poll(position).toEqual([114,146])
  assert.deepEqual(errors,[])
})

test('QE-02 suspended shared settings stay private and cannot publish without management rights',async t=>{
  const {p,grant,renew,errors,read}=await ledger(t)
  await click(p,'栏位设置')
  const dialog=p.getByRole('dialog',{name:'自定义栏位'})
  const name=dialog.getByPlaceholder('自定义文本栏位')
  await name.fill('未应用的批次')
  await click(dialog,'添加')
  await name.fill('仍在填写的栏位')
  await grant(['add','edit'],false)
  await renew(true)
  await expect(dialog).toContainText('未应用的批次')
  await expect(dialog).toContainText('仍在填写的栏位')
  await expect(button(dialog,'应用栏位')).toHaveCount(0)
  await grant(['add','edit'])
  await renew()
  await click(dialog,'继续编辑')
  await expect(name).toHaveValue('仍在填写的栏位')
  assert.deepEqual((await read()).fields,[])
  await click(dialog,'取消')
  await click(p,'放弃修改')
  await expect(dialog).toHaveCount(0)
  assert.deepEqual((await read()).fields,[])
  assert.deepEqual(errors,[])
})
