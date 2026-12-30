import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {emptyDraft} from '../dist/draftContract.js'
import {initialSetup} from './initialSetup.js'

const photo={src:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',caption:'虚构图片'}
function complete(base=null){
  const d=emptyDraft(base)
  if(!base){
    d.drawing='无模板图纸'
    d.revision='A'
    d.points=[{row:randomUUID(),name:'跳动',no:'01',kind:'尺寸',original:'≤ 0.02',low:'',high:'0.02',
      readingMode:'数值测量',spec:'',unit:'mm',tool:'DG',previous:null,match:'new',values:[],remark:'试装',retained:false}]
  }
  d.points[0].values=['0.000','0','0.0200','0.002','0.01','0.0100']
  d.decision='合格'
  Object.assign(d.visual,{actual:'30',defects:'1',decision:'不合格',photos:[photo]})
  return d
}
const status=n=>e=>e.authStatus===n

test('IN-04 direct submission: rollback, immutable result, receipt, supplier and lot isolation',async t=>{
  const {a,b,c,d,call,start,query,key,configure}=await initialSetup(t)
  const sid=await start(a,'R-001'),peer=await start(b,'R-001')
  const body=complete()
  const cmd={startId:sid,expected:0,key:key(),body}
  const run=(u,data)=>call(u,'initialSubmit',data)
  const count=async table=>Number((await query('select count(*) from '+table)).rows[0].count)
  await assert.rejects(run(a,{...cmd,body:{...body,drawing:''}}),status(422))
  await query('alter table iqc_initial_receipt add constraint simulated_failure check(false) not valid')
  await assert.rejects(run(a,cmd),status(500))
  assert.equal((await query("select count(*) from auth_commit where operation='initialSubmit'")).rows[0].count,'0')
  assert.equal((await query("select count(*) from auth_attempt where operation='initialSubmit' and outcome='fault'")).rows[0].count,'1')
  for(const table of ['iqc_batch','iqc_initial_report','iqc_initial_receipt','iqc_initial_photo'])assert.equal(await count(table),0)
  await query('alter table iqc_initial_receipt drop constraint simulated_failure')
  const result=await run(a,cmd)
  assert.deepEqual(await run(a,cmd),result)
  assert.deepEqual(await call(a,'initialReceipt',{key:cmd.key,cancel:false}),result)
  await assert.rejects(run(a,{...cmd,body:{...body,note:'不同'}}),status(409))
  await assert.rejects(run(b,{...cmd,startId:peer,key:key()}),status(409))
  const {id}=result
  assert.equal((await query("select count(*) from auth_commit where operation='initialSubmit' and request_id=$1",[result.requestId])).rows[0].count,'1')
  const state=(await call(a,'initialQueue')).items
  assert.deepEqual(state,[{batch:result.batch,id,status:'待贴标',decision:'合格'}])
  assert.equal((await call(b,'initialQueue')).items[0].id,null)
  const first=await call(a,'initialRead',{id})
  assert.equal(result.startId,sid)
  assert.equal(first.number,'批号相同-1')
  assert.equal(first.status,'待贴标')
  assert.equal(first.body.visual.decision,'不合格')
  assert.equal(first.system.recommended,80)
  assert.equal(first.body.visual.actual,'30')
  assert.deepEqual(first.body.visual.photos,[photo])
  assert.deepEqual(first.body.points[0].values,body.points[0].values)
  assert.equal(await count('iqc_draft_event'),0)
  await assert.rejects(call(d,'draftTake',{id:result.batch,expected:0,key:key()}),status(403))
  await assert.rejects(call(d,'initialRead',{id}),status(403))
  await assert.rejects(call(b,'initialRead',{id}),status(403))
  const sid2=await start(c,'R-002','虚构乙')
  const checkLoad=await start(b,'R-003')
  const other=await call(b,'draftSave',{startId:checkLoad,body,key:key(),expected:0})
  const targets=await call(c,'draftTargets',{id:other.id})
  // Awaiting a label is still unfinished work, even after the draft closed.
  assert.equal(targets.items.find(r=>r.name===a.name).load,1)
  const second=await run(c,{...cmd,key:key(),startId:sid2,body:{...body,decision:'不合格'}})
  assert.notEqual(id,second.id)
  const history=(await call(c,'initialList')).items
  assert.equal(history.length,1) // A common site alone does not establish a management link.
  const own=(await call(a,'initialList')).items
  assert.equal(own.length,1)
  const reportCount=async who=>(await call(who,'myAccessV4')).items.find(r=>r.area==='reports').count
  assert.equal(await reportCount(a),1)
  assert.equal(await reportCount(c),1)
  const visible=history.concat(own)
  assert.equal(history.find(r=>r.id===second.id).status,'待处置')
  assert.deepEqual(visible.map(r=>r.paper.supplier).sort(),['虚构乙','虚构甲'].sort())
  assert.deepEqual(await call(a,'initialRead',{id}),first)
  // Verified links are bound to report IDs. The same site or lot did not give B access.
  const relationships={area:'reports',formal:true,keys:['document:'+id],fields:{},
    relations:{[c.role.members[0].person]:{leader:['team']},[b.role.members[0].person]:{iqc:['linked']}}}
  await query('insert into access_object(id,facts) values ($1,$2)',[id,relationships])
  assert.equal((await call(c,'initialList')).items.length,2)
  assert.equal(await reportCount(c),2)
  assert.equal(await reportCount(b),1)
  assert.equal((await call(b,'snapshotOpen',{area:'reports',size:20,order:'progress'})).total,0)
  await assert.rejects(call(b,'record',{id,op:'view'}),status(403))
  assert.equal((await call(b,'initialRead',{id})).number,first.number)
  await query("update access_object set facts=$2,version=version+1 where id=$1",[id,{...relationships,relations:{}}])
  await assert.rejects(call(b,'initialRead',{id}),status(403))
  assert.equal((await call(b,'initialList')).items.length,0)
  assert.equal(await reportCount(b),0)
  await query('update access_object set facts=$2,version=version+1 where id=$1',[id,{...relationships,keys:['document:'+second.id]}])
  await assert.rejects(call(b,'initialRead',{id}),status(403))
  assert.equal(await reportCount(b),0)
  await query('update access_object set facts=$2,version=version+1 where id=$1',[id,{...relationships,keys:['document:'+id,'document:'+second.id]}])
  await assert.rejects(call(b,'initialRead',{id}),status(403))
  const k=key()
  assert.equal((await call(c,'initialReceipt',{key:k,cancel:true})).state,'void')
  await assert.rejects(run(c,{...cmd,key:k,startId:sid2}),status(409))
  await configure({...a.role,members:[]})
  await assert.rejects(call(a,'initialRead',{id}),status(403))
  await assert.rejects(run(a,cmd),status(403))
  await assert.rejects(call(a,'initialReceipt',{key:cmd.key,cancel:false}),status(403))
})
test('IN-04 point lineage requires a verified match and honors a carried local standard',async t=>{
  const {a,call,start,key,post,create,query}=await initialSetup(t)
  const source=create()
  await post('templatePublish',source,a.session)
  const read=async()=> (await post('templateReadV2',{code:source.code},a.session)).record
  const base=await read(),old=base.points[0]
  const open=number=>start(a,number,'虚构甲',source.code)
  const submit=async(startId,body,expected=0)=>{
    const {id}=await call(a,'initialSubmit',{startId,body,key:key(),expected})
    return call(a,'initialRead',{id})
  }
  const first=await open('MATCH-01')
  const local=complete(base)
  for(const change of [{name:'改名'},{no:'02'},{match:'separate'},{match:'new'}]){
    const body=complete(base)
    Object.assign(body.points[0],change)
    await assert.rejects(submit(first,body),status(422))
  }
  assert.equal((await query('select count(*) from iqc_batch')).rows[0].count,'0')
  Object.assign(local.points[0],{no:'02',name:'新点号',match:'same'})
  assert.equal((await submit(first,local)).links[0].feature,old.feature)
  const independent=complete(base)
  Object.assign(independent.points[0],{previous:null,match:'new',name:'新特性',row:randomUUID()})
  const detached=await submit(await open('MATCH-02'),independent)
  assert.deepEqual(detached.links,[{row:independent.points[0].row,point:null,feature:null}])

  const startId=await open('MATCH-03')
  const prior=complete(base)
  prior.points[0].high='0.025'
  await call(a,'draftSave',{startId,key:key(),expected:0,body:prior})
  await post('templatePublish',{...create(),mode:'edit',version:1,revision:'B',
    points:[{...source.points[0],no:'09',name:'径向跳动',match:'same',previous:old.id}]},a.session)
  const current=await read()
  const {planUpgrade,applyUpgrade}=await import('../dist/draftContract.js')
  const choices={[old.feature]:'local'}
  const updated=applyUpgrade(planUpgrade(base,prior,current),choices)
  const {basis,drawing,revision,points}=prior
  await call(a,'draftSave',{key:key(),startId,expected:1,body:updated,upgrade:{
    from:base.id,before:{basis,drawing,revision,points},choices}})
  updated.decision='合格'
  assert.equal(updated.points[0].name,old.name)
  assert.equal(updated.points[0].previous,current.points[0].id)
  const changed=structuredClone(updated)
  changed.points[0].no='10'
  await assert.rejects(submit(startId,changed,2),status(422))
  const result=await submit(startId,updated,2)
  assert.equal(result.links[0].point,current.points[0].id)
  assert.equal(result.links[0].feature,old.feature)
  assert.equal(result.body.points[0].high,'0.025')
})

test('IN-04 upgraded copy retains trusted origins and projects current history permissions',async t=>{
  const {a,b,d,call,post,key,start,query,create,configure,object}=await initialSetup(t)
  const original=create()
  original.points[0].imported={line:10,sheet:'IN-100-原图',sourceCode:'',digest:'d'.repeat(64)}
  await post('templatePublish',original,a.session)
  const code='IN-400'
  const copy={...original,key:key(),mode:'copy',code,copy:{code:original.code,version:1}}
  await post('templatePublish',copy,a.session)
  const read=async u=>(await post('templateReadV2',{code},u.session)).record
  const first=await read(a)
  const sid=await start(a,'U-004','虚构甲',code)
  const saved=await call(a,'draftSave',{key:key(),startId:sid,expected:0,body:complete(first)})
  const next={...copy,mode:'edit',key:key(),version:1,revision:'B',copy:null,
    points:[{...original.points[0],previous:first.points[0].id,match:'keep',high:'0.03'}]}
  await post('templatePublish',next,a.session)
  await object({progress:'模拟限定'},{keys:['item:'+code],names:{['item:'+code]:code}})
  await configure({...b.role,defaults:['item:'+code]})
  await call(b,'draftTake',{key:key(),id:saved.id,expected:1})
  const draft=(await call(b,'draftRead',{id:saved.id})).body
  assert.equal(draft.points[0].imported,undefined)
  const current=await read(b)
  const {planUpgrade,applyUpgrade}=await import('../dist/draftContract.js')
  const visible=(await post('templateReadV2',{code,version:1},b.session)).record
  const updated=applyUpgrade(planUpgrade(visible,draft,current),{})
  const {basis,drawing,revision,points}=draft
  const upgrade={from:first.id,before:{basis,drawing,revision,points},choices:{}}
  await call(b,'draftSave',{key:key(),startId:sid,expected:2,body:updated,upgrade})
  updated.decision='合格'
  await assert.rejects(call(b,'initialSubmit',{key:key(),startId:sid,expected:3,body:draft}),status(409))
  const {id}=await call(b,'initialSubmit',{key:key(),startId:sid,expected:3,body:updated})
  const report=await call(b,'initialRead',{id})
  assert.equal(report.templateVersion,2)
  assert.equal(report.body.points[0].imported,undefined)
  assert.equal(report.body.points[0].high,'0.03')
  assert.equal(report.body.points[0].values[2],'0.0200')
  assert.equal(report.links[0].feature,first.points[0].feature)
  const sourceRole={...b.role,id:randomUUID(),version:0,name:'独立标准查看',features:[{area:'templates',ops:['view']}]}
  const added=await configure(sourceRole)
  assert.equal((await call(b,'initialRead',{id})).body.points[0].imported,undefined)
  const together={...sourceRole,version:added.version,features:[...sourceRole.features,{area:'reports',ops:['view']}]}
  const joined=await configure(together)
  assert.deepEqual((await call(b,'initialRead',{id})).body.points[0].imported,original.points[0].imported)
  await configure({...sourceRole,version:joined.version})
  assert.equal((await call(b,'initialRead',{id})).body.points[0].imported,undefined)
  const facts={area:'reports',formal:true,keys:['document:'+id],fields:{},
    relations:{[a.role.members[0].person]:{iqc:['linked']},[d.role.members[0].person]:{warehouse:['responsible'],purchase:['responsible']}}}
  await query('insert into access_object(id,facts) values ($1,$2)',[id,facts])
  assert.deepEqual((await call(a,'initialRead',{id})).body.points[0].imported,original.points[0].imported)
  const role={...d.role,features:[{area:'reports',ops:['view']}],profile:'warehouse'}
  const {version}=await configure(role)
  const limited=await call(d,'initialRead',{id})
  assert.equal(limited.limited,true)
  assert.equal(limited.defect,null)
  assert.deepEqual(limited.photos,[])
  assert.equal(limited.body,undefined)
  assert.equal(limited.paper.template,undefined)
  await configure({...role,version,profile:'purchase'})
  const purchase=await call(d,'initialRead',{id})
  assert.equal(purchase.body,undefined)
  assert.deepEqual(purchase.photos,[photo])
  const latest=await read(a)
  await post('templatePublish',{...next,version:2,revision:'C',key:key(),
    points:[{...next.points[0],previous:latest.points[0].id,high:'0.04'}]},a.session)
  assert.deepEqual(await call(b,'initialRead',{id}),report)
  assert.equal((await query('select count(*) from iqc_initial_report')).rows[0].count,'1')
})
test('IN-04 handoff, concurrent conversion and old pages preserve the saved revision and start',async t=>{
  const {a,b,c,call,start,key,query,create,post}=await initialSetup(t)
  const template=create()
  await post('templatePublish',template,a.session)
  const base=(await post('templateReadV2',{code:template.code},a.session)).record
  const sid=await start(a,'D-001','虚构甲',template.code)
  const body=complete(base)
  const draft=await call(a,'draftSave',{startId:sid,key:key(),expected:0,body:{...body,decision:''}})
  const take={id:draft.id,key:key(),expected:1}
  await call(b,'draftTake',take)
  const cmd={startId:sid,body,expected:2,key:key()}
  await assert.rejects(call(a,'initialSubmit',cmd),status(403))
  await assert.rejects(call(b,'initialSubmit',{...cmd,expected:1}),status(409))
  await assert.rejects(call(b,'initialSubmit',{...cmd,body:{...body,revision:''}}),status(422))
  assert.equal((await call(b,'draftRead',{id:draft.id})).body.decision,'')
  const update={...create(),mode:'edit',version:1,revision:'B',points:[{...template.points[0],high:'0.015',match:'keep',previous:base.points[0].id}]}
  await post('templatePublish',update,c.session)
  const race=await Promise.allSettled([cmd,{...cmd,key:key()}].map(data=>call(b,'initialSubmit',data)))
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(race.find(r=>r.status==='rejected').reason.authStatus,409)
  const result=race.find(r=>r.status==='fulfilled').value
  const frozen=await call(b,'initialRead',{id:result.id})
  assert.equal(frozen.creator,a.name)
  assert.equal(frozen.inspector,b.name)
  assert.equal(frozen.templateVersion,1)
  assert.equal(frozen.body.revision,'A')
  assert.equal(frozen.system.over,0)
  assert.equal(frozen.links[0].feature,base.points[0].feature)
  const original=(await query('select started,due from iqc_paper_start where id=$1',[sid])).rows[0]
  assert.equal(frozen.started,original.started.toISOString())
  assert.equal(frozen.due,original.due.toISOString())
  assert.equal((await call(b,'draftDesk')).items.find(r=>r.id===draft.id).canEdit,false)
  await assert.rejects(call(b,'draftRead',{id:draft.id}),status(409))
  await assert.rejects(call(b,'draftSave',{...cmd,key:key()}),status(409))
  await assert.rejects(call(a,'draftTake',{...take,expected:2,key:key()}),status(409))
  await assert.rejects(call(c,'draftTransfer',{...take,to:a.role.members[0].person,expected:2,key:key(),reason:'换班'}),status(409))
  assert.equal((await query('select count(*) from iqc_draft_event')).rows[0].count,'2')
  assert.deepEqual(await call(b,'initialRead',{id:result.id}),frozen)
})
