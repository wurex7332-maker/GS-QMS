import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectionSetup} from './inspectionSetup.js'
import {randomUUID} from 'node:crypto'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'

async function setup(t){
 const env=await inspectionSetup(t)
 const {accounts:[a,b,c,d],query,post,key,admin,quality}=env
 await query("insert into iqc_site values ('A','收货甲厂'),('B','乙厂')")
 const call=(u,kind,body={},status=200)=>post(kind,body,u.session,status)
 const configure=(role,status=200)=>post('configureRoleV4',{role:{defaults:[],...role},key:key(),confirmedBy:quality,reviewed:false},admin,status)
 for(const u of [a,b,c,d]){
  await query("insert into iqc_site_role values ('A',$1)",[u.role.id])
  const ops=u===c?['view','paperStart','calendar','takeDraft','transferDraft']:['view','inspect','takeDraft']
  if(u!==d)await configure({...u.role,features:[{area:'ledger',ops},u.role.features[1]]})
 }
 const {today}=await call(a,'paperHome')
 const day=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10)
 await call(c,'paperCalendar',{expected:0,plan:{from:day(-2),to:day(90),week:[0,1,2,3,4,5,6],on:[],off:[],notice:'虚构工作日历'},key:key()})
 const start=async(u,number,supplier,code='NEW')=>{
  const {template}=await call(u,'paperChoices',{site:'A',code})
  const paper={site:'A',number,code,lot:'同批号',quantity:600,received:today,template:template?.id??null,supplier,supplierId:null}
  return (await call(u,'paperStart',{key:key(),paper})).id
 }
 return {...env,call,configure,start}
}
const point=()=>({no:'9',name:'',kind:'尺寸',original:'0.2',low:'',high:'',unit:'',readingMode:'数值测量',spec:'',tool:'粗糙度',previous:null,match:'new',
 row:randomUUID(),values:['0.00','','0','1.200','',''],remark:'试装',retained:false})
const form=()=>({template:null,basis:'图纸',drawing:'',revision:'',points:[point()],decision:'',note:'',
 visual:{special:false,amount:'',actual:'80',defects:'1',note:'划伤',decision:'不合格',photos:[]}})
test('IN-03 simultaneous first draft, ownership, scope, retry, immutable history and legacy batches',async t=>{
 const {accounts:[a,b,c,d],query,call,key,start,configure,admin,quality,post}=await setup(t)
 const sid=await start(a,'P01','供应商甲'),peer=await start(b,'P01','供应商甲')
 const second=await start(a,'P02','供应商乙')
 const body=form()
 const save={startId:sid,key:key(),expected:0,body}
 const r=await call(a,'draftSave',save)
 assert.deepEqual(await call(a,'draftSave',save),r)
 assert.deepEqual(await call(a,'draftReceipt',{key:save.key,cancel:false}),r)
 await call(b,'draftSave',{...save,key:key(),startId:peer},409)
 await call(a,'draftSave',{...save,key:key()},409)
 const read=(u,id=r.id,status)=>call(u,'draftRead',{id},status)
 assert.deepEqual((await read(a)).body,body)
 await read(b,r.id,403)
 await read(d,r.id,403)
 const s2=await call(a,'draftSave',{startId:second,key:key(),expected:0,body:{...form(),note:'另一单'}})
 assert.equal((await read(a,s2.id)).body.note,'另一单')
 assert.equal((await read(a)).body.note,'')
 const move={id:r.id,expected:1,key:key()}
 await call(d,'draftTake',move,403)
 await call(b,'draftTake',move)
 await call(a,'draftSave',{...save,key:key(),expected:1},409)
 await read(a,r.id,403)
 const taken=await read(b)
 assert.equal(taken.version,2)
 assert.deepEqual(taken.body,body)
 await configure({...d.role,features:[{area:'ledger',ops:['view','inspect']},d.role.features[1]]})
 const targets=await call(c,'draftTargets',{id:r.id})
 assert.equal(targets.items.some(i=>i.name===d.name),false)
 await call(c,'draftTransfer',{id:r.id,key:key(),expected:2,to:d.role.members[0].person,reason:'只有本人起检资格'},403)
 const to=targets.items.find(i=>i.name===a.name).person
 const assign={id:r.id,key:key(),expected:2,to,reason:'换班'}
 await call(a,'draftTransfer',assign,403)
 await call(c,'draftTransfer',{...assign,reason:' '},400)
 await call(c,'draftTransfer',assign)
 await call(b,'draftSave',{startId:sid,key:key(),expected:2,body},409)
 await call(a,'draftSave',{startId:sid,key:key(),expected:1,body},409)
 const result=await read(a)
 assert.equal(result.version,3)
 assert.deepEqual(result.body,body)
 assert.deepEqual(result.history.map(v=>v.action),['save','take','transfer'])
 assert.equal(result.history.at(-1).reason,'换班')
 assert.equal((await query('select count(*) from iqc_batch')).rows[0].count,'2')
 assert.equal((await query('select owner_id from iqc_batch where id=$1',[r.id])).rows[0].owner_id,to)
 // The leader can receive and hand back a saved draft, never to the same handler.
 const leader=c.role.members[0].person
 const receivers=await call(c,'draftTargets',{id:s2.id})
 assert.ok(receivers.items.some(i=>i.person===leader))
 assert.ok(!receivers.items.some(i=>i.person===to))
 const toLeader={id:s2.id,expected:s2.version,to:leader,reason:'组长接班',key:key()}
 await call(c,'draftTransfer',{...toLeader,to,key:key()},403)
 const moved=await call(c,'draftTransfer',toLeader)
 assert.equal((await read(c,s2.id)).body.note,'另一单')
 await call(c,'draftTake',{id:s2.id,expected:moved.version,key:key()},409)
 await call(a,'draftTake',{id:s2.id,expected:moved.version,key:key()})
 const returned=await read(a,s2.id)
 assert.equal(returned.body.note,'另一单')
 assert.deepEqual(returned.history.map(e=>e.action),['save','transfer','take'])
 const prev=await start(a,'P03','供应商甲')
 const legacy=await call(a,'paperSave',{startId:prev,key:key()})
 assert.equal((await read(a,legacy.id)).body,null)
 await call(a,'draftSave',{startId:prev,key:key(),expected:0,body})
 assert.equal((await read(a,legacy.id)).version,1)
 const voidKey=key()
 await call(a,'draftReceipt',{key:voidKey,cancel:true})
 await call(a,'draftSave',{...save,key:voidKey,expected:3},409)
 await post('configureRoleV3',{role:{...b.role,version:2,defaults:[]},key:key(),confirmedBy:quality,reviewed:false},admin,409)
 await configure({...b.role,version:2,members:[]})
 await call(b,'draftTake',{...move,expected:3,key:key()},403)
 await call(b,'draftReceipt',{key:move.key,cancel:false},403)
})

test('IN-03 account-specific grants, no cross-role site access and no legacy overwrite',async t=>{
 const {accounts:[a,b,c],call,configure,query,key,start,member,add,admin,post}=await setup(t)
 const sid=await start(a,'LIMIT-1','虚构甲')
 const {id}=await call(a,'draftSave',{startId:sid,key:key(),expected:0,body:form()})
 const account=await add(b.role.members[0].person,'10000000016')
 const alternate=await member(b.role.members[0].person,'0016')
 const role={...b.role,id:randomUUID(),name:'兼岗原授权',version:0,members:[alternate]}
 await configure(role)
 await query("insert into iqc_site_role values ('A',$1)",[role.id])
 const ops=async(u,v)=>(await call(u,'myAccessV'+v)).items.find(r=>r.area==='ledger').ops
 assert.ok((await ops(b,4)).includes('takeDraft'))
 assert.ok(!(await ops(b,3)).includes('takeDraft'))
 assert.ok(!(await ops(account,4)).includes('takeDraft'))
 assert.ok((await ops(c,4)).includes('transferDraft'))
 assert.ok(!(await call(account,'draftDesk')).items[0].canTake)
 await call(account,'draftTake',{id,expected:1,key:key()},403)
 const options=await post('roleOptionsV3',{},admin)
 assert.ok(!options.roles.find(r=>r.id===b.role.id).features[0].ops.includes('takeDraft'))
 const original=(await post('roleOptionsV4',{},admin)).roles.find(r=>r.id===b.role.id)
 await configure({...original,features:[{area:'ledger',ops:['view','inspect','takeDraft']}]},400)
 await query("update iqc_site_role set site='B' where role_id=$1",[b.role.id])
 const companion={...role,id:randomUUID(),name:'同人不同范围',members:b.role.members}
 await configure(companion)
 await query("insert into iqc_site_role values ('A',$1)",[companion.id])
 const item=(await call(b,'draftDesk')).items[0]
 assert.equal(item.canTake,false)
 await call(b,'draftTake',{id,expected:1,key:key()},403)
 await call(c,'draftTransfer',{id,expected:1,key:key(),to:b.role.members[0].person,reason:'跨范围'},403)
 assert.equal((await call(a,'draftRead',{id})).version,1)
})

test('IN-03 first save rollback, image ownership, template revision, two competing writers',async t=>{
 const {accounts:[a,b,c,d],post,query,call,key,start,create}=await setup(t)
 const original=create()
 const published=await post('templatePublish',original,a.session)
 const readTemplate=()=>post('templateReadV2',{code:original.code},a.session).then(r=>r.record)
 const old=await readTemplate()
 const {emptyDraft,applyUpgrade,planUpgrade}=await import('../dist/draftContract.js')
 const body=emptyDraft(old)
 body.points[0].values[0]='0.0200'
 body.points[0].high='0.025'
 body.visual.photos=[{src:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',caption:'虚构外观'}]
 const startId=await start(a,'V-01','甲',original.code)
 const first={startId,key:key(),expected:0,body}
 await query('alter table iqc_draft_event add constraint simulated_fault check(false) not valid')
 await call(a,'draftSave',first,500)
 assert.equal((await query('select count(*) from iqc_batch')).rows[0].count,'0')
 assert.equal((await query('select count(*) from iqc_draft_photo')).rows[0].count,'0')
 await query('alter table iqc_draft_event drop constraint simulated_fault')
 const {id}=await call(a,'draftSave',first)
 assert.equal((await call(a,'draftRead',{id})).body.visual.photos[0].caption,'虚构外观')
 const next={...create(),mode:'edit',revision:'B',version:1,points:[{...original.points[0],previous:old.points[0].id,match:'keep',high:'0.03'}]}
 await post('templatePublish',next,a.session)
 const current=await readTemplate()
 const plan=planUpgrade(old,body,current)
 const choices={[plan.conflicts[0].key]:'latest'}
 const updated=applyUpgrade(plan,choices)
 const before={points:body.points,basis:body.basis,drawing:body.drawing,revision:body.revision}
 const accept={expected:1,startId,body:updated,upgrade:{from:published.id,choices,before}}
 const altered=structuredClone(updated)
 altered.points[0].high='0.025'
 await call(a,'draftSave',{...accept,key:key(),body:altered},422)
 await call(a,'draftSave',{...accept,key:key(),upgrade:{from:published.id,choices:{},before}},422)
 const race=await Promise.allSettled([1,2].map(()=>call(a,'draftSave',{...accept,key:key()})))
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
 assert.match(race.find(r=>r.status==='rejected').reason.message,/409/)
 assert.equal((await call(a,'draftRead',{id})).history.at(-1).upgrade,true)
 const move={expected:2,id,key:key()}
 await call(c,'draftTransfer',{...move,to:d.role.members[0].person,reason:'无权'},403)
 await call(b,'draftTake',move)
 const inherited=await call(b,'draftRead',{id})
 assert.equal(inherited.body.points[0].values[0],'0.0200')
 assert.equal(inherited.body.points[0].high,'0.03')
 assert.deepEqual(inherited.body.visual.photos,body.visual.photos)
 await call(a,'draftRead',{id},403)
 await call(d,'draftTargets',{id},403)
 assert.equal((await query('select count(*) from iqc_draft_photo')).rows[0].count,'1')
 assert.equal((await query('select count(*) from iqc_draft_event')).rows[0].count,'3')
})

// Direct copy A → B, then indirect copy B → C. A second role that can
// read A alone must not complete a lineage for the role that reads B/C.
async function copiedDrafts(t){
 const env=await setup(t)
 const {accounts:[a,b],call,configure,create,key,object}=env
 const source=create()
 const origin=(sourceCode,line)=>({sourceCode,line,sheet:'IN-100-受控'+line,digest:String(line).repeat(64)})
 source.points[0].imported=origin(source.code,1)
 source.points.push({...source.points[0],no:'02',name:'槽宽',imported:origin('',2)})
 await call(a,'templatePublish',source)
 const copy=async(code,from)=>call(a,'templatePublish',{...source,key:key(),mode:'copy',code,copy:{code:from,version:1}})
 await copy('IN-200',source.code)
 await copy('IN-300','IN-200')
 for(const code of [source.code,'IN-200','IN-300']){
  await object({progress:'模拟限定'},{keys:['item:'+code],names:{['item:'+code]:code}})
 }
 const restrict=async user=>{
  const prior=(await env.post('roleOptionsV4',{},env.admin)).roles.find(r=>r.id===user.role.id)
  await configure({...prior,defaults:['item:IN-200','item:IN-300']})
  await configure({...user.role,id:randomUUID(),version:0,name:'独立来源查看'+user.name,
   defaults:['item:IN-100'],features:[{area:'templates',ops:['view']}]})
 }
 const template=async(u,code,version)=>(await call(u,'templateReadV2',{code,version})).record
 const clean=result=>assert.doesNotMatch(JSON.stringify(result),/imported|IN-100|受控|([123])\1{63}/)
 return {...env,a,b,source,origin,restrict,template,clean}
}

test('IN-03 R02 direct and indirect draft origins follow current rights after narrowing and handoff',async t=>{
 const {a,b,call,key,template,start,restrict,clean,source,query}=await copiedDrafts(t)
 const {emptyDraft}=await import('../dist/draftContract.js')
 const save=async code=>{
  const startId=await start(a,'ORIGIN-'+code,'模拟甲',code)
  const body=emptyDraft(await template(a,code))
  body.points[0].values[0]='0.0100'
  // Simulate removing an already measured item while preserving the reading.
  Object.assign(body.points[1],{previous:null,retained:true,match:'new',remark:'复核'})
  const {id}=await call(a,'draftSave',{startId,key:key(),expected:0,body})
  return {startId,id}
 }
 const direct=await save('IN-200'),indirect=await save('IN-300')
 await restrict(a)
 clean(await call(a,'draftRead',{id:direct.id}))
 await restrict(b)
 await call(b,'draftTake',{id:indirect.id,key:key(),expected:1})
 const result=await call(b,'draftRead',{id:indirect.id})
 clean(result)
 assert.equal(result.body.points[1].retained,true)
 assert.equal(result.body.points[0].values[0],'0.0100')
 const submit=(body,status)=>call(b,'draftSave',{startId:indirect.startId,key:key(),expected:2,body},status)
 for(const i of [0,1]){
  const forged=structuredClone(result.body)
  forged.points[i].imported={...source.points[i].imported,sheet:'伪造来源'}
  await submit(forged,422)
 }
 result.body.note='仅续填'
 await submit(result.body)
 clean(await call(b,'draftRead',{id:indirect.id}))
 const records=await query("select body from iqc_draft_event where batch=$1 and action='save' order by version",[indirect.id])
 assert.equal(records.rowCount,2)
 for(const {body} of records.rows)assert.deepEqual(body.points.map(p=>p.imported),source.points.map(p=>p.imported))
})

test('IN-03 R02 projected upgrade validates every field and restores authoritative workbook origins',async t=>{
 const {a,b,call,key,template,start,restrict,clean,source,origin,query}=await copiedDrafts(t)
 const {emptyDraft,planUpgrade,applyUpgrade}=await import('../dist/draftContract.js')
 const code='IN-300'
 const first=await template(a,code)
 await restrict(b)
 const old=await template(b,code)
 clean(old.points)
 const startId=await start(b,'UPGRADE-ORIGIN','模拟乙',code)
 const body=emptyDraft(old)
 body.points[0].values[0]='0.0100'
 body.points[1].values[0]='0.0200'
 const {id}=await call(b,'draftSave',{startId,key:key(),expected:0,body})
 const changed={...source.points[0],high:'0.03',match:'keep',previous:first.points[0].id}
 const extra={...source.points[0],name:'新增点',no:'03',imported:origin('',3)}
 await call(a,'templatePublish',{...source,key:key(),code,mode:'edit',version:1,revision:'B',points:[changed,extra]})
 const current=await template(b,code)
 clean(current.points)
 clean((await template(b,code,1)).points)
 const draft=(await call(b,'draftRead',{id})).body
 // The inspector can import a batch-only point and adopt a newer template
 // immediately, without saving the local addition first.
 const local={...draft.points[0],row:randomUUID(),previous:null,match:'new',no:'04',name:'本批加测',
  values:['0.0120'],imported:{...origin(code,4),sheet:'本批检验'}}
 draft.points.push(local)
 const {basis,drawing,revision,points}=draft
 const upgraded=applyUpgrade(planUpgrade(old,draft,current),{})
 const upgrade={from:first.id,before:{basis,drawing,revision,points},choices:{}}
 const save=(body,change,status)=>call(b,'draftSave',{startId,expected:1,key:key(),body,upgrade:change},status)
 const tampered=structuredClone(upgraded)
 tampered.points[1].high='999'
 await save(tampered,upgrade,422)
 const injected=structuredClone(upgraded)
 injected.points[1].imported=origin('IN-300',3)
 await save(injected,upgrade,422)
 const falseHistory=structuredClone(upgrade)
 falseHistory.before.points[1].imported=origin('IN-300',2)
 await save(upgraded,falseHistory,422)
 const edited=structuredClone(upgraded)
 edited.points[2].imported.line=5
 await save(edited,upgrade,422)
 await save(upgraded,upgrade)
 const result=await call(b,'draftRead',{id})
 clean(result)
 assert.equal(result.body.points[0].values[0],'0.0100')
 assert.equal(result.body.points[1].values[0],'')
 assert.equal(result.body.points[2].row,local.row)
 assert.deepEqual(result.body.points[2].values,local.values)
 assert.ok(result.body.points[3].retained)
 assert.equal(result.body.points[3].values[0],'0.0200')
 const stored=(await query("select body,upgrade from iqc_draft_event where batch=$1 and version=2",[id])).rows[0]
 assert.deepEqual(stored.upgrade.before.points.map(p=>p.imported),[...source.points.map(p=>p.imported),local.imported])
 await call(a,'draftTake',{id,expected:2,key:key()})
 const full=(await call(a,'draftRead',{id})).body
 assert.deepEqual(full.points.map(p=>p.imported),[changed.imported,extra.imported,local.imported,source.points[1].imported])
 assert.deepEqual(stored.body,full)
})

test('IN-03 real HTTPS: partial draft, lost receipt, two inspectors, old page and leader',async t=>{
 const x=await setup(t)
 const {accounts:[a,b,c,d],post,create}=x
 await post('templatePublish',create(),a.session)
 const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
 x.cleanups.unshift(()=>browser.close())
 const btn=(p,name)=>p.getByRole('button',{name,exact:true})
 const click=(p,name)=>btn(p,name).click()
 const field=(p,name)=>p.getByLabel(name,{exact:true})
 const enter=async who=>{
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  p.setDefaultTimeout(12000)
  await p.goto(x.origin+'/#/auth')
  await p.getByPlaceholder('请输入手机号').fill(who.number)
  await p.getByPlaceholder('请输入密码').fill(who.pass)
  await click(p,'登录')
  if(who!==d)await expect(btn(p,'开始来料检验')).toBeEnabled()
  return p
 }
 const p=await enter(a)
 await click(p,'开始来料检验')
 for(const [name,value] of [['收货单号','PAPER-WEB'],['纸单料号','IN-100'],['本批供应商','模拟厂'],['纸单批次','BATCH-A'],['纸单数量','600']])
   await field(p,name).fill(value)
 await expect(p.getByRole('dialog')).toContainText('试验轴')
 await click(p,'进入检验')
 await p.setViewportSize({width:1024,height:576})
 const saveButton=btn(p,'保存初检草稿')
 await expect(saveButton).toBeInViewport({ratio:1})
 await field(p,'跳动 样板 1').fill('0.0100')
 await field(p,'跳动 样板 1').press('Enter')
 await expect(field(p,'跳动 样板 2')).toBeFocused()
 await field(p,'跳动 样板 2').fill('0.03')
 await expect(saveButton).toBeInViewport({ratio:1})
 await expect.poll(async()=>await field(p,'跳动 样板 2').evaluate(el=>
   el.getBoundingClientRect().bottom<=document.querySelector('.submit-strip').getBoundingClientRect().top)).toBe(true)
 await p.setViewportSize({width:1440,height:768})
 await click(p,'加测')
 await field(p,'跳动 样板 6').fill('0')
 await field(p,'跳动 备注').fill('试装')
 await click(p,'按推荐数填写')
 await field(p,'外观不良数').fill('1')
 await field(p,'外观不良描述').fill('模拟不良')
 await p.locator('input[type=file]').setInputFiles({name:'example.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')})
 await field(p,'当前图片说明').fill('模拟照片')
 await p.locator('.decision').getByText('不合格',{exact:true}).click()
 await p.route('**/auth/draftSave',async route=>{
   const res=await route.fetch()
   assert.equal(res.status(),200)
   await route.abort()
 },{times:1})
 await click(p,'保存初检草稿')
 await expect(btn(p,'核对提交结果')).toBeVisible()
 await click(p,'核对提交结果')
 await expect(p.getByText(/草稿保存于/)).toBeVisible()
 await p.reload()
 await click(p,'继续检验')
 await expect(field(p,'跳动 样板 1')).toHaveValue('0.0100')
 await expect(field(p,'跳动 样板 6')).toHaveValue('0')
 await expect(field(p,'当前图片说明')).toHaveValue('模拟照片')
 // Upgrade via the real editor. A read-only colleague sees the selected
 // standard, never the body, photos or unpublished local readings.
 const original=(await post('templateReadV2',{code:'IN-100'},c.session)).record
 await post('templatePublish',{...create(),mode:'edit',revision:'B',version:1,
   points:[{...create().points[0],previous:original.points[0].id,match:'keep',high:'0.03'}]},c.session)
 await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
 const diff=p.getByRole('button',{name:/查看新版差异/})
 await diff.click()
 await click(p,'取消')
 await expect(field(p,'跳动 样板 1')).toHaveValue('0.0100')
 await diff.click()
 await click(p,'本批采用新版')
 await expect(btn(p,'撤回本次升级')).toBeVisible()
 await click(p,'保存初检草稿')
 await expect(p.getByText('已核对模板版本差异')).toBeAttached()
 const viewer=await enter(d)
 await click(viewer,'查看检验')
 await expect(viewer.locator('.report-info .basis')).toContainText('DW-100 · B')
 await expect(viewer.getByText('模拟照片')).toHaveCount(0)
 await expect(field(viewer,'跳动 样板 1')).toHaveCount(0)
 await expect(btn(viewer,'保存初检草稿')).toHaveCount(0)
 await viewer.close()
 await field(p,'跳动 样板 3').fill('0.002')
 await p.locator('.decision').getByText('不合格',{exact:true}).click()
 await expect(p.getByRole('radio',{name:'提交工程和 QE',exact:true})).toBeEnabled()
 await p.getByText('提交工程和 QE',{exact:true}).click()
 await expect(p.getByText(/仍可自主处置/)).toBeVisible()
 const unsaved=p.getByPlaceholder('选填，补充工程和 QE 需要关注的情况')
 await unsaved.fill('换人前的送签说明')
 const abortEligibility=route=>route.abort()
 await p.route('**/auth/flowOptions',abortEligibility)
 await click(p,'重新核对签署人')
 await expect(p.getByText(/处置资格读取失败/)).toBeVisible()
 await p.unroute('**/auth/flowOptions',abortEligibility)
 const q=await enter(b)
 await click(q,'接手工作')
 await expect(q.getByRole('dialog')).toContainText('3 / 6')
 await click(q,'确认接手并继续')
 await expect(field(q,'跳动 样板 3')).toHaveValue('')
 await expect(field(q,'跳动 样板 1')).toHaveValue('0.0100')
 await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
 await expect(p.getByText(/已保留本页输入/)).toBeVisible()
 await expect(p.getByText(/本批已由他人接手/)).toBeVisible()
 await expect(p.getByText(/仍可自主处置/)).toHaveCount(0)
 await expect(p.getByText(/处置资格读取失败/)).toHaveCount(0)
 await expect(btn(p,'重新核对')).toHaveCount(0)
 await expect(btn(p,'重新核对签署人')).toHaveCount(0)
 await expect(unsaved).toHaveValue('换人前的送签说明')
 await expect(unsaved).toBeDisabled()
 await expect(field(p,'跳动 样板 3')).toHaveValue('0.002')
 await expect(btn(p,'保存初检草稿')).toHaveCount(0)
 const z=await enter(c)
 await click(z,'转交')
 await z.getByText('选择具备检验资格的接收人',{exact:true}).click()
 await z.getByRole('option',{name:/检验甲/}).click()
 await field(z,'转交原因').fill('换班支援')
 await click(z,'确认转交')
 await expect(z.getByRole('dialog')).toHaveCount(0)
 await expect(z.getByRole('row').filter({hasText:'PAPER-WEB'})).toContainText('检验甲')
 await expect(p.getByText(/已保留本页输入/)).toBeVisible()
 await click(z,'转交')
 await field(z,'转交原因').fill('待核对')
 const previous=(await post('roleOptionsV4',{},x.admin)).roles.find(r=>r.id===c.role.id)
 const features=previous.features.map(f=>({...f,ops:f.ops.filter(op=>op!=='transferDraft')}))
 await x.configure({...previous,features})
 await z.evaluate(()=>window.dispatchEvent(new Event('focus')))
 await expect(z.getByRole('dialog')).toContainText('已无交接资格')
 await expect(btn(z,'确认转交')).toBeDisabled()
 await expect(field(z,'转交原因')).toBeDisabled()
 await expect(field(z,'转交原因')).toHaveValue('待核对')
 assert.equal((await x.query('select count(*) from iqc_batch')).rows[0].count,'1')
 assert.equal((await x.query("select count(*) from iqc_draft_event where action='transfer'")).rows[0].count,'1')
})
