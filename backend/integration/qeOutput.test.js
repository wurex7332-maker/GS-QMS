import test from 'node:test'
import assert from 'node:assert/strict'
import {hash,randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import ExcelJS from 'exceljs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {decisionFixture,form,check} from './qeDecisionFixture.js'
import {signIn} from './workbenchSession.js'
import {renderExcel} from '../dist/qeOutputService.js'
import {digest,stampOf} from '../dist/qeOutputRows.js'
import {criteria,columns,rowsOf,filterRows} from '../../frontend/formal/issueRows.js'
import {outputRows} from '../../frontend/formal/qeOutputRows.js'

async function setup(t){
  const x=await decisionFixture(t)
  const {seats,save,role,sample,id,post,a,cmd,two,send,issueSave,issue}=x
  const dedicated={...sample(seats[0]),profile:'qe',members:seats.slice(0,2),name:'试制输出'}
  const update=(version,ops,proof=false)=>save({...dedicated,version,
    features:[{area:'projects',ops:['view']},{area:'issues',ops:['view',...ops]},...proof?[{area:'verify',ops:['view']}]:[]]})
  await update(0,['export','print'])
  const extra=await send(cmd(2,{action:'save',form:{...form,cause:'专属原因乙',plan:'仅乙修模'},owner:{ref:two.ref}}))
  await issueSave({action:'progress',issue,expected:3,description:'共同试制进展',images:[]})
  const open=async(operation,filters={},user=a)=>{
    const b=await post('issueReadV5',{id},user),filter={...criteria(),filters}
    delete filter.extra
    const fields=columns(b)
    const list=filterRows(rowsOf(b.events,b.measures,b.decisions),filter,new Map())
    const set=outputRows(list,filter,new Map(),fields).map(r=>[r.serial,r.measureId])
    return {id,filter,operation,source:stampOf(b),selection:digest(set),template:false,
      columns:fields.map(({name,width,label})=>({name,width,label}))}
  }
  return {...x,update,open,extra,role}
}
const by=name=>({owner:{search:'',values:[name]}})
const ref=({id,snapshotId,operation})=>({id,snapshotId,operation})
const table=async bytes=>{
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  return book.worksheets.map(w=>({name:w.name,values:w.getSheetValues().slice(2).map(row=>row.slice(1))}))
}

async function imported(x,read){
  const {post,id,a,open,key}=x
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('旧表')
  sheet.addRows([
    ['编号','问题点说明','对策','对策类型','负责人','实际完成日期','原验证人','完成备注'],
    ['10','=已核对的原始描述','主行措施','永久','试制甲','2026-01-01','历史甲','第一项备注'],
    ['10.1','共同进展说明','另一项措施','临时','试制乙','2026-01-02','历史乙','另一项备注'],
    ['10.2','后次发生','新措施','永久','试制丙','2026-01-03','历史丙','下次备注']])
  const bytes=await book.xlsx.writeBuffer()
  const keys=Object.fromEntries(['no','title','plan','method','owner','actual','verifier','note'].map((v,i)=>[i,v]))
  const src={id,version:1,fieldsVersion:1,data:bytes.toString('base64'),extension:'xlsx',fileHash:hash('sha256',bytes),
    mapping:{sheet:0,header:1,start:2,keys,combine:false,links:{},choices:{3:{kind:'progress'},4:{kind:'repeat'}}}}
  const {accepted,digest,expires}=await post('issueImportPreview',src,a)
  assert.deepEqual(accepted,[2,3,4])
  await post('issueImport',{...src,accepted,digest,expires,key:key()},a)
  const exported=await post('issueOutputOpen',await open('export',by('试制甲')),a)
  const data=await read(exported)
  const result=await table(Buffer.from(data.excel,'base64'))
  assert.equal(result[0].values[1][1],'=已核对的原始描述')
  assert.match(JSON.stringify(result[1]),/历史甲/)
  assert.match(JSON.stringify(result[1]),/共同进展说明/)
  assert.doesNotMatch(JSON.stringify(result),/后次发生|历史乙|历史丙|另一项|试制乙|试制丙|新措施/)
}
test('QE-08 dedicated snapshot, grant and session boundaries, consistent read and print',async t=>{
  const x=await setup(t)
  const {id,post,a,b,open,manager,one,update,query,login,accounts,issue,issueSave,submit,request,target}=x
  const access=(await post('myAccessV5',{},a)).items.find(r=>r.area==='issues'&&r.name==='试制输出')
  assert.ok(access.ops.includes('export')&&access.ops.includes('print'))
  assert.doesNotMatch(access.reasons.join(),/导出未满足|打印未满足/)
  await issueSave({action:'settings',layoutVersion:0,fields:[{label:'后增栏位',active:true}]})
  const b0=await post('issueReadV5',{id},a)
  const blank={[b0.fields[0].id]:{values:[''],search:''}}
  const old=await post('issueOutputOpen',await open('print',blank),a)
  const cells=await post('issueOutputRead',ref(old),a)
  assert.deepEqual(cells.ledger.values.map(v=>v.at(-1)),['',''])
  const text=await post('issueOutputOpen',await open('export',blank),a)
  const sheets=await table(Buffer.from((await post('issueOutputRead',ref(text),a)).excel,'base64'))
  assert.equal(sheets[0].values[0].at(-1),'后增栏位')
  assert.equal(sheets[0].values.length,3)
  const before=await open('export',by('工程甲'))
  await submit(request(4,check(target)))
  await post('issueOutputOpen',before,a,409)
  const c=await open('export',by('工程甲'))
  for(const user of [one.session,manager])await post('issueOutputOpen',c,user,403)
  const ticket=await post('issueOutputOpen',c,a)
  assert.equal(ticket.count,1)
  assert.equal(ticket.verification,false)
  const read=(s,user=a,status=200)=>post('issueOutputRead',ref(s),user,status)
  await read(ticket,b,403)
  await read({...ticket,id:randomUUID()},a,403)
  const same=await read({...ticket,operation:'print'})
  assert.equal(same.ledger.values.length,1)
  assert.equal(same.history,undefined)
  await post('snapshotRead',{snapshotId:ticket.snapshotId,mode:'export'},a,409)
  const generic=await post('snapshotOpen',{area:'issues',size:20,order:'id'},a)
  await read({...ticket,snapshotId:generic.snapshotId},a,409)
  const printed={...ticket,operation:'print'}
  const rows=await read(printed)
  assert.equal(rows.ledger.values.length,1)
  assert.ok(!rows.ledger.titles.includes('验证人'))
  assert.ok(!rows.ledger.titles.includes('措施状态'))
  assert.doesNotMatch(JSON.stringify(rows),/待验证|试验人员/)
  const gated=await open('print',{status:{search:'',values:['有效控制']}})
  await post('issueOutputOpen',gated,a,403)
  assert.equal(rows.history,undefined)
  await post('issueSave',{id,key:x.key(),version:1,membersVersion:1,stageVersion:1,fieldsVersion:1,
    change:{action:'progress',issue,expected:5,description:'快照之后',images:[]}},a)
  assert.deepEqual(await read(printed),rows)
  await query("update query_snapshot set expires=now() where id=$1",[printed.snapshotId])
  await read(printed,a,409)
  const invalid=await post('issueOutputOpen',await open('export'),a)
  await query("update query_snapshot set payload=jsonb_set(payload,'{type}',to_jsonb('unknown'::text)) where id=$1",[invalid.snapshotId])
  await read(invalid,a,409)
  await update(1,['print'])
  const p=await open('print')
  await post('issueOutputOpen',{...p,operation:'export'},a,403)
  const prev=await post('issueOutputOpen',p,a)
  await read({...prev,operation:'export'},a,403)
  await update(2,['export'],true)
  await read(prev,a,403)
  await post('issueOutputOpen',p,a,403)
  const next=await post('issueOutputOpen',{...p,operation:'export'},a)
  assert.equal(next.verification,true)
  const full=await table(Buffer.from((await read(next)).excel,'base64'))
  assert.match(JSON.stringify(full[0]),/有效控制/)
  assert.match(JSON.stringify(full[0]),/试验人员/)
  await read({...next,operation:'print'},a,403)
  await imported(x,read)
  const separate={...x.sample(x.seats[0]),profile:'qe',name:'仅限打印',
    features:[{area:'projects',ops:['view']},{area:'issues',ops:['view','print']}]}
  await x.save(separate)
  const combined=await post('issueOutputOpen',await open('export',by('工程甲')),a)
  const masked=await read({...combined,operation:'print'})
  assert.ok(!masked.ledger.titles.includes('验证人'))
  assert.doesNotMatch(JSON.stringify(masked),/试验人员|有效控制/)
  assert.equal((await read(combined)).excel.length>100,true)
  await post('logout',{},a)
  await read(next,a,401)
  await read(next,await login(accounts[0].phone,accounts[0].pass),403)
})
test('QE-08 same-measure Excel and A4 print, current focus and input protection',async t=>{
  const {accounts,origin,cleanups,query,b,issueSave,issue,cmd,send,one}=await setup(t)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1640,height:964},acceptDownloads:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await signIn(page,origin,accounts[0].phone,accounts[0].pass,'测试2')
  await click('进入台账 ›')
  await click('栏位设置')
  await page.locator('.qi-settings .field').filter({hasText:'问题点说明'}).locator('.el-checkbox').click()
  await click('应用栏位')
  await expect(page.locator('.qi-settings')).toHaveCount(0)
  await expect(page.locator('.filter-label').filter({hasText:'问题点说明'})).toHaveCount(0)
  const header=key=>page.locator('.filter-label').filter({hasText:key})
  const popup=page.locator('.qi-filter:visible')
  const layers=page.locator('.el-popover.el-popper:visible')
  const search=popup.getByPlaceholder('输入关键词')
  const opened=async key=>{
    await header(key).click()
    await expect(popup).toContainText('全选')
    await expect(layers).toHaveCount(1)
  }
  const closed=async()=>{
    // The shell itself must leave. An empty popover consumes the next click.
    await expect(layers).toHaveCount(0)
    await expect(popup).toHaveCount(0)
  }
  const filter=async(key,value)=>{
    await opened(key)
    await search.fill(value)
    await popup.getByRole('button',{name:'筛选',exact:true}).click()
    await closed()
  }
  await opened('负责人')
  await popup.getByText('工程乙',{exact:true}).click()
  await popup.getByRole('button',{name:'筛选',exact:true}).click()
  await closed()
  await opened('负责人')
  await expect(popup.getByRole('checkbox',{name:'工程乙'})).toBeChecked()
  await popup.getByRole('button',{name:'清空',exact:true}).click()
  await closed()
  await opened('负责人')
  await expect(popup.getByRole('checkbox',{name:'工程乙'})).not.toBeChecked()
  await search.fill('工程乙')
  await search.press('Enter')
  await closed()
  await opened('负责人')
  await expect(search).toHaveValue('工程乙')
  // Switch straight back and forth without a click elsewhere or waiting for dismissal.
  await header('对策').click()
  await expect(popup).toContainText('仅乙修模')
  await header('负责人').click()
  await expect(search).toHaveValue('工程乙')
  await opened('对策')
  await expect(search).toHaveValue('')
  await expect(popup).toContainText('仅乙修模')
  await page.locator('.qe-summary h2').click()
  await closed()
  await filter('对策','增加侧板')
  await expect(page.locator('.qfilters').first()).toContainText('当前筛选 · 0 行')
  await click('清空筛选')
  await opened('负责人')
  await expect(search).toHaveValue('')
  await search.fill('工程甲')
  await popup.getByRole('button',{name:'筛选',exact:true}).click()
  await closed()
  await filter('对策','增加侧板')
  await expect(page.locator('.qledger')).toContainText('仅乙修模')
  const total=async()=> (await query('select version from qe_issue')).rows
  const before=await total()
  const snapshotIds=[]
  page.on('request',r=>{if(r.url().endsWith('/issueOutputRead'))snapshotIds.push(r.postDataJSON().snapshotId)})
  await expect(page.locator('.qfilters').first()).toContainText('当前筛选 · 1 行')
  const file=page.waitForEvent('download')
  await click('下载')
  const result=await table(await readFile(await (await file).path()))
  assert.deepEqual(result.map(s=>s.name),['问题台账','跟进记录'])
  assert.equal(result[0].values.length,2)
  assert.deepEqual(result[0].values[1].slice(0,3),['1','收线受力时擦碰侧板','01'])
  assert.match(JSON.stringify(result[1]),/共同试制进展/)
  assert.doesNotMatch(JSON.stringify(result),/工程乙|专属原因乙|仅乙修模|验证人/)
  assert.deepEqual(await total(),before)
  await issueSave({action:'progress',issue,expected:4,description:'其他人员补进展',images:[]},b)
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.traces')).toContainText('其他人员补进展')
  const revised=await total()
  await page.evaluate(()=>{
    const append=document.body.append.bind(document.body)
    document.body.append=(...nodes)=>{
      append(...nodes)
      for(const frame of nodes)if(frame.title==='QE 台账 A4 打印'){
        frame.contentWindow.print=()=>{window.printed=frame.contentDocument.documentElement.outerHTML}
      }
    }
  })
  await click('打印')
  await page.waitForFunction(()=>!!window.printed)
  assert.equal(snapshotIds.length,2)
  assert.equal(snapshotIds[0],snapshotIds[1])
  const markup=await page.evaluate(()=>window.printed)
  assert.match(markup,/A4 landscape/)
  assert.match(markup,/工程甲/)
  assert.doesNotMatch(markup,/工程乙|仅乙修模|专属原因乙/)
  const pages=(markup.match(/<thead>/g)||[]).length
  assert.ok(pages>1)
  const copy=await browser.newPage()
  await copy.setContent(markup)
  const pdf=await copy.pdf({preferCSSPageSize:true})
  const content=pdf.toString('latin1')
  assert.equal(content.match(/\/Type\s*\/Page\b/g)?.length,pages)
  assert.match(content,/\/MediaBox\s*\[0 0 84[0-4](?:\.\d+)? 59[3-7]/)
  for(const section of await copy.locator('section').all()){
    await expect(section.locator('thead')).toContainText('问题点说明')
    await expect(section).toContainText('收线受力时擦碰侧板')
    await expect(section.locator('footer')).toContainText('页 / 共 '+pages+' 页')
  }
  await copy.close()
  assert.deepEqual(await total(),revised)
  await expect(page.locator('.output-notice')).toContainText('台账已更新')
  await click('刷新')
  await expect(page.locator('.output-notice')).toHaveCount(0)
  const refreshed=page.waitForEvent('download')
  await click('下载')
  const second=await table(await readFile(await (await refreshed).path()))
  assert.match(JSON.stringify(second[1]),/其他人员补进展/)
  assert.notEqual(snapshotIds[0],snapshotIds[2])
  assert.deepEqual(await total(),revised)
  const pending=page.getByPlaceholder(/填写最新进展/)
  await click('Excel 导入')
  const blank=page.waitForEvent('download')
  await click('下载导入模板')
  const sheets=await table(await readFile(await (await blank).path()))
  assert.deepEqual(sheets.map(s=>s.name),['问题导入','填写说明'])
  await click('取消')
  await send(cmd(5,{action:'save',form:{...form,plan:'增加侧板定位检查'},owner:{ref:one.ref}}),b)
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.output-notice')).toContainText('输出范围已变化')
  await expect(page.getByRole('button',{name:'打印',exact:true})).toBeDisabled()
  await click('刷新')
  await expect(page.locator('.output-notice')).toHaveCount(0)
  await expect(page.locator('.qfilters').first()).toContainText('当前筛选 · 2 行')
  await pending.fill('未保存内容保留')
  await click('‹ 返回工作台')
  await click('继续编辑')
  await expect(pending).toHaveValue('未保存内容保留')
  await click('放弃进展')
  await click('放弃修改')
  await click('‹ 返回工作台')
  await click('进入台账 ›')
  await expect(page.locator('.qfilters').first()).toContainText('当前筛选 · 2 行')
  await expect(page.locator('.filter-label').filter({hasText:'问题点说明'})).toHaveCount(0)
  assert.deepEqual(errors,[])
})

test('QE-08 workbook resource bounds, failed job releases its slot and untrusted cells remain text',async()=>{
  const small={titles:['NO','问题点说明'],widths:[9,32],values:[['1','=A2'],['2','https://example.invalid/a']]}
  const run=ledger=>renderExcel({stamp:{operation:'export',project:'试制',dataVersion:'testhash',cutoff:'2027-01-01T00:00:00Z'},
    body:{ledger,history:small}})
  await assert.rejects(run({...small,titles:Array(120).fill('列'),values:Array(1800).fill(['1'])}),{authStatus:422})
  await assert.rejects(run({...small,values:[['9','长'.repeat(32768)]]}),{authStatus:422})
  // Induce a renderer failure, without relying on elapsed time.
  await assert.rejects(run({...small,titles:[]}),{authStatus:422})
  const pair=await Promise.all([run(small),run(small)])
  for(const result of pair){
    const data=await table(Buffer.from(result.excel,'base64'))
    assert.deepEqual(data[0].values.slice(1),small.values)
  }
})
