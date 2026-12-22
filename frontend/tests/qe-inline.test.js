import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,copy,register,follow,current,occurrenceNo,matchesIssue,actionStart} from '../src/qe/model.js'
import {occurrenceRows,ledgerRow,historyTable,ledgerColumns,previewRows,insertRows} from '../src/qe/ledger.js'
import {registerInline,startEdit,saveInline,filterRows} from '../src/qe/inline.js'
import {atStage} from '../src/quality/projects.js'

const edit=(p,i,fields,repeat=false)=>saveInline(p,i,p.lead,{...startEdit(p,ledgerRow(i,p),repeat),...fields})

test('组合筛选支持关键词、多选、空白和自定义列，选项排除本列条件',()=>{
  const p=seed().projects[0],rows=p.issues.map(i=>ledgerRow(i,p))
  const f={plan:{term:'定位销'},grade:{values:['A','B']}}
  assert.deepEqual(filterRows(rows,f).map(r=>r.serial),[1])
  assert.ok(filterRows(rows,f,'plan').length>1)
  assert.deepEqual(filterRows(rows,{plan:{values:['']}}).map(r=>r.serial),[7])
  rows[1].extra.extra123='补测'
  assert.deepEqual(filterRows(rows,{extra123:{term:'补测'}}).map(r=>r.serial),[2])
})

test('编辑最新措施保留旧图和先前措施，普通编辑与追加履历不占发生编号',()=>{
  const p=seed().projects[0],i=p.issues[0],original=copy(i)
  edit(p,i,{plan:'定位销复测',verifier:'自填人员',due:'2027-01-03',progress:'联系试装'})
  assert.deepEqual(i.actions[0],original.actions[0])
  assert.deepEqual(i.pictures,original.pictures)
  assert.deepEqual(i.actions[1].images,original.actions[1].images)
  assert.deepEqual(i.events.slice(0,3),original.events)
  assert.deepEqual(i.events[3].priorProof,original.actions[1].proof)
  assert.equal(i.actions[1].verifier,'')
  assert.ok(matchesIssue(i,'自填人员'))
  assert.equal(occurrenceNo(i),1)
  assert.equal(matchesIssue(i,'1.3'),false)
  assert.ok(matchesIssue(i,'1.2'))
  assert.equal(historyTable([i],p).values.at(-1)[0],'')
  assert.equal(current(i).detail,'联系试装')
})

test('手填姓名不签核，工程人员不可结案，复发不复用签核，未结再次发生仍归原问题',()=>{
  const p=seed().projects[0],i=p.issues[0]
  const close={state:'已结案',result:'有效控制',verifier:'记录姓名',proof:'抽样 30 件通过'}
  assert.throws(()=>saveInline(p,i,p.engineer,{...startEdit(p,ledgerRow(i,p)),...close}),/仅项目/)
  assert.throws(()=>edit(p,i,{state:'已结案',proof:'只有说明'}),/验证/)
  follow(p,i,p.lead,{kind:'替代措施',index:0,replacement:1,detail:'永久措施取代临时措施'})
  edit(p,i,close)
  assert.equal(current(i).verified,p.lead)
  assert.equal(current(i).confirmed,p.lead)
  const closed=copy(current(i))
  edit(p,i,{cause:'试装再次干涉'},true)
  assert.equal(occurrenceNo(i),'1.1')
  assert.equal(actionStart(i),2)
  assert.deepEqual(i.events.find(e=>e.confirmed),closed)
  assert.throws(()=>follow(p,i,p.lead,{kind:'验证',index:1,detail:'套用',result:'有效控制'}),/上次发生/)
  assert.throws(()=>edit(p,i,{state:'已结案',proof:'旧证明'}),/验证/)
  edit(p,i,{cause:'另一处干涉'},true)
  assert.equal(occurrenceNo(i),'1.2')
  assert.equal(atStage(p).list.length,8)
  assert.equal(i.events.filter(e=>e.recurrence).length,1)
})

test('跨阶段记录进展不回写前期结案状态，导入原文和阶段目标保持原样',()=>{
  const p=seed().projects[0]
  p.targets=['','','2027-01-03']
  const rows=[['序号','问题描述','发现阶段','改善措施','责任人','实际完成情况','验证人员'],
    ['15','导入样件','TR','改模','陈凯','试装2件','甲'],['15.1','复测','TR','调垫片','陈凯','试装3件','乙']]
  const input=previewRows(rows.map((values,n)=>({line:n+1,values})),p,ledgerColumns())
  insertRows(p,input.results,p.lead)
  const i=p.issues.at(-1),before=copy(i.events)
  edit(p,i,{cause:'公差偏差',plan:'复核垫片'})
  assert.deepEqual(i.events.slice(0,2),before)
  assert.equal(occurrenceNo(i),9)
  assert.equal(current(i).stage,p.stage)
  assert.equal(ledgerRow(i,p).phase,'TR')
  assert.equal(ledgerRow(i,p).actual,'')
  assert.equal(ledgerRow(i,p).note,'试装3件')
  assert.equal(ledgerRow(i,p).verifier,'乙')
  assert.deepEqual(p.targets,['','','2027-01-03'])
  assert.equal(atStage(p,1).list.at(-1).events.length,2)
})

test('独立新问题的普通编辑不产生可搜索的子号，作废和无权限用户禁止改写',()=>{
  const p=seed().projects[0]
  const i=register(p,{title:'普通登记',models:p.models,grade:'B',extra:{},pictures:[]},p.lead)
  edit(p,i,{progress:'首次联系'})
  assert.equal(matchesIssue(i,'9.1'),false)
  assert.throws(()=>saveInline(p,i,'品质主管',startEdit(p,ledgerRow(i,p))),/项目 QE/)
  i.voided={stage:p.stage}
  assert.throws(()=>edit(p,i,{progress:'修改'}),/有效问题/)
})

test('主表按实际发生分行，历史只读，重复导出的履历只保留一份',()=>{
  const p=seed().projects[0],i=p.issues[0]
  edit(p,i,{progress:'普通跟进'})
  assert.equal(occurrenceRows(i,p).length,1)
  follow(p,i,p.lead,{kind:'取消措施',index:0,detail:'临时措施结束'})
  edit(p,i,{state:'已结案',result:'有效控制',verifier:'林悦',proof:'重测通过'})
  edit(p,i,{cause:'再次干涉',plan:'试配定位销'},true)
  edit(p,i,{title:'负载下干涉',cause:'间隙偏小'})
  edit(p,i,{cause:'复测异常'},true)
  const rows=occurrenceRows(i,p)
  assert.deepEqual(rows.map(r=>[r.serial,r.historical,r.title,r.cause]),[
    [1,true,'线轮与侧板干涉','侧板定位不足'],
    ['1.1',true,'负载下干涉','间隙偏小'],
    ['1.2',false,'负载下干涉','复测异常']])
  assert.equal(rows[0].state,'已结案')
  assert.equal(historyTable(rows,p).values.length,i.events.length)
  assert.throws(()=>startEdit(p,rows[0]),/历史/)
  assert.equal(atStage(p).list.length,8)
})

test('新增一行保留图片、型号、类别与对策，迟填资料不占发生编号',()=>{
  const p=seed().projects[0]
  const entry={title:'直接新增',models:p.models,extra:{extra1:'测量'},type:p.categories[0],grade:'A',resp:'待判定',owner:'陈凯',pictures:['photo'],cause:'偏心',plan:'调整',state:'改善中'}
  registerInline(p,entry,p.lead)
  const i=p.issues.at(-1)
  assert.equal(occurrenceNo(i),9)
  assert.equal(ledgerRow(i,p).plan,'调整')
  assert.deepEqual(i.pictures,['photo'])
  assert.deepEqual(i.extra,entry.extra)
  assert.equal(current(i).status,'改善中')
})
