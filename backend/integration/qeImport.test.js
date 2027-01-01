import test from 'node:test'
import assert from 'node:assert/strict'
import {hash} from 'node:crypto'
import {readdir} from 'node:fs/promises'
import ExcelJS from 'exceljs'
import jpeg from 'jpeg-js'
import {PNG} from 'pngjs'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {decisionFixture} from './qeDecisionFixture.js'
import {signIn} from './workbenchSession.js'

const header=['编号','问题点说明','阶段','原因分析','改善措施','对策类型','负责人','实际完成日期','验证人','完成备注','等级']
const keys=Object.fromEntries(['no','title','phase','cause','plan','method','owner','actual','verifier','note','grade'].map((k,i)=>[i,k]))
async function sheet(id,rows,images=[]){
  const book=new ExcelJS.Workbook()
  const w=book.addWorksheet('试制')
  w.addRows([header,...rows])
  const bitmap={width:2,height:2,data:Buffer.alloc(16,255)}
  for(const [i,c] of images.entries()){
    const buffer=i%2?jpeg.encode(bitmap).data:PNG.sync.write(bitmap)
    const ref=book.addImage({buffer,extension:i%2?'jpeg':'png'})
    w.addImage(ref,{tl:{col:c,row:1},ext:{width:3,height:3}})
  }
  const bytes=await book.xlsx.writeBuffer()
  return {id,version:1,fieldsVersion:0,extension:'xlsx',data:bytes.toString('base64'),fileHash:hash('sha256',bytes),
    mapping:{sheet:0,header:1,start:2,combine:false,keys,links:{},choices:{}}}
}
const action=(src,{accepted,digest,expires},key)=>({...src,accepted,digest,expires,key})
const main=['5','手柄异常','FOT / TR','干涉','修模','','虚构工程师','2026/01/01','原表签名','已调整','A']
const preview='issueImportPreview',confirm='issueImport'
test('QE-07 grouped admission, phase mapping, source evidence, transfer rollback and lost replies',async t=>{
  const x=await decisionFixture(t)
  const {post,key,query,id,a,b,boss,manager,one,allow,read,issue,db}=x
  const base=await read()
  const p=(await query('select body from qe_project where id=$1',[id])).rows[0].body
  const src=await sheet(id,[main,['5.1','跟进调整'],['5*2','重现','FOT','毛刺','去毛刺','临时','测试','2026-01-01'],
    ['6','未结主行'],['7','日期异常','','','更换','永久','','2999-01-01'],['8','未结主行'],['9.1','遗失主行']], [1,3,4,9,8])
  for(const user of [boss,manager,one.session])await post(preview,src,user,403)
  const initial=await post(preview,src,b)
  const stale=action(src,initial,key())
  await post(confirm,{...stale,accepted:[2]},b,409)
  const fence={key:key(),id,cancel:true}
  assert.equal((await post('issueImportReceipt',fence,b)).state,'void')
  await post(confirm,{...stale,key:fence.key},b,409)
  assert.deepEqual(initial.accepted,[5])
  assert.match(initial.rows[0].errors.join(),/双阶段/)
  assert.match(initial.rows[0].errors.join(),/对策类型/)
  assert.match(initial.rows[0].errors.join(),/明细性质/)
  assert.equal(initial.pictures.length,5)
  src.mapping.choices={2:{method:'永久',discovery:p.phases[0].id,verification:p.phases[1].id},
    3:{kind:'progress'},4:{kind:'repeat'}}
  const reviewed=await post(preview,src,b)
  assert.deepEqual(reviewed.accepted,[2,3,4,5])
  assert.deepEqual(reviewed.pictures.map(i=>i.error),Array(5).fill(''))
  const cmd=action(src,reviewed,key())
  await post(confirm,{...cmd,accepted:[2]},b,409)
  await post(confirm,cmd,a,409)
  const tamper=structuredClone(cmd)
  tamper.mapping.links[4]={field:'pictures'}
  await post(confirm,tamper,b,409)
  await post(confirm,{...cmd,fileHash:'0'.repeat(64)},b,422)
  const wrongVersion={...cmd,version:2}
  await post(confirm,wrongVersion,b,409)
  assert.deepEqual(await read(),base)
  const getFiles=async()=>(await readdir(db.files,{recursive:true})).sort()
  const old=await getFiles()
  await query(`create function reject_batch() returns trigger language plpgsql as $$
    begin raise exception 'rollback';end $$;
    create trigger reject_batch before insert on qe_import_batch for each row execute function reject_batch()`)
  await post(confirm,cmd,b,500)
  assert.deepEqual(await read(),base)
  assert.deepEqual(await getFiles(),old)
  assert.equal((await query('select * from qe_import_link')).rowCount,0)
  await query('drop trigger reject_batch on qe_import_batch')
  const [first,again]=await Promise.all([post(confirm,cmd,b),post(confirm,cmd,b)])
  assert.deepEqual(first,again)
  assert.deepEqual(first.numbers,[2,3])
  assert.equal(first.skipped.length,3)
  const receipt={id,key:cmd.key,cancel:false}
  assert.deepEqual(await post('issueImportReceipt',receipt,b),first)
  const found=(await read()).events.filter(e=>e.number===2)
  assert.deepEqual(found.map(e=>[e.action,e.ordinal]),[['create',0],['progress',0],['repeat',1]])
  assert.equal((await x.list()).find(i=>i.number===2).status,'待验证')
  const details=()=>post('issueImportHistory',{id},b)
  const record=(await details()).items.find(r=>r.no==='5')
  assert.equal(record.actual,'2026/01/01')
  assert.equal(record.verifier,'原表签名')
  assert.equal(record.verification,'TR')
  assert.equal(found[2].entry.grade,'A')
  const projects=await post('issueProjects',{},b)
  assert.equal(projects.items.find(p=>p.id===id).high,1)
  const proof={id,issue:record.issue,ordinal:0,file:record.proof[0]}
  assert.match((await post('issueImportProof',proof,b)).data,/^data:image\/png;base64,/)
  await post('issueImportProof',{...proof,issue},b,403)
  await post('issueImage',{id,file:proof.file},b,403)
  assert.equal((await query('select * from qe_import_link')).rowCount,5)
  assert.equal((await query('select * from qe_decision_event')).rowCount,0)
  await allow([])
  await post('issueImportProof',proof,b,403)
  const hidden=await details()
  assert.ok(!JSON.stringify(hidden).includes(proof.file))
  assert.equal(hidden.items.find(r=>r.no==='5').phase,'FOT')
  assert.equal(hidden.items.find(r=>r.no==='5').verifier,'')
  await allow([],['view','add'])
  await post(preview,src,b,403)
  const trimmed=structuredClone(src)
  trimmed.mapping.keys[3]=trimmed.mapping.keys[4]=''
  await post(preview,trimmed,b,403)
  const simple=await sheet(id,[['44','仅登记']])
  const checked=await post(preview,simple,b)
  const single=action(simple,checked,key())
  await post(confirm,single,b)
  await post(confirm,{...single,key:key()},b,409)
  assert.deepEqual((await post(preview,simple,b)).accepted,[])
  await post('issueImportReceipt',receipt,b,403)
  assert.deepEqual(await post('issueImportOutcome',{key:cmd.key,cancel:false},b),{settled:true})
})
test('QE-07 through ledger, explicit classification, cancellation and reload',async t=>{
  const {id,accounts,origin,cleanups,query,allow}=await decisionFixture(t)
  const src=await sheet(id,[['1','试制间隙','FOT','','检查定位','','试制甲','2026-01-01','原表乙']],[8])
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1600,height:940}})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await signIn(page,origin,accounts[0].phone,accounts[0].pass,'测试2')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('进入台账 ›')
  const open=async()=>{
    await click('Excel 导入')
    await page.locator('.preview input[type=file]').setInputFiles({name:'核对.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from(src.data,'base64')})
    await click('核对导入')
    await expect(page.locator('.preview')).toContainText('对策类型待核')
    await page.locator('.el-select').filter({has:page.getByRole('combobox',{name:'对策类型 2'})}).click()
    await page.getByRole('option',{name:'永久',exact:true}).click()
    await expect(page.getByRole('button',{name:/确认导入/})).toHaveCount(0)
    await click('核对导入')
    await expect(page.locator('.preview')).toContainText('可写入 1 行')
  }
  await open()
  await click('取消')
  await click('放弃修改')
  assert.equal((await query('select * from qe_import_batch')).rowCount,0)
  await open()
  await page.route('**/auth/issueImport',async route=>{const r=await route.fetch();assert.equal(r.status(),200);await route.abort()},{times:1})
  await click('确认导入 1 行')
  await expect(page.locator('.preview')).toHaveCount(0)
  await page.reload()
  await click('进入台账 ›')
  let requests=0
  page.on('request',r=>{if(r.url().endsWith('/issueImportProof'))requests++})
  await click('查看 2 操作履历')
  await page.locator('.qi-history summary').click()
  await expect(page.locator('.qi-history')).toContainText('原表乙')
  assert.equal((await query('select * from qe_import_batch')).rowCount,1)
  const history=page.locator('.qi-history')
  await history.locator('img[alt="原表验证图 1"]').click()
  const viewer=page.locator('.el-image-viewer__wrapper')
  await expect(viewer).toBeVisible()
  const refresh=async()=>{
    const response=page.waitForResponse(r=>r.url().endsWith('/issueImportHistory'))
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await response
  }
  await refresh()
  await expect(viewer).toBeVisible()
  assert.equal(requests,2)
  await allow([])
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(viewer).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('原表乙')
  assert.deepEqual(errors,[])
})
