import test from 'node:test'
import assert from 'node:assert/strict'
import Excel from 'exceljs'
import {seed,follow,current,copy,phasePlan,applyPlan} from '../src/qe/model.js'
import {ledgerRow,occurrenceRows,insertRows,previewRows} from '../src/qe/ledger.js'
import {startEdit,saveInline} from '../src/qe/inline.js'
import {lanes,verificationGroup,completion,nextTrial,stageLane} from '../src/qe/trial.js'
import {atStage} from '../src/quality/projects.js'
import {readExcel,readSheets} from '../src/qe/workbook.js'

test('2C 协助 QE 有效签核，主表与看板一致，日期与依据缺失时阻止结案',()=>{
  const p=seed().projects[0],original=p.issues[0]
  const close={state:'已结案',result:'有效控制',proof:'30 件复测通过',verifier:'记录人'}
  const draft={...startEdit(p,ledgerRow(original,p)),...close}
  for(const bad of [{actual:'',note:'完成'},{actual:'2026-02-30'},{proof:' '},{result:'暂时控制'}]){
    assert.throws(()=>saveInline(p,copy(original),p.assist[0],{...draft,...bad}))
  }
  assert.throws(()=>saveInline(p,copy(original),p.assist[0],draft),/01/)
  follow(p,original,p.assist[0],{kind:'替代措施',index:0,replacement:1,detail:'临时措施由永久措施替代'})
  saveInline(p,original,p.assist[0],{...startEdit(p,ledgerRow(original,p)),...close})
  assert.equal(current(original).confirmed,p.assist[0])
  assert.equal(atStage(p).closed.length,4)
  assert.throws(()=>follow(p,original,p.lead,{kind:'跟进',status:'改善中',detail:'篡改'}))
  assert.deepEqual(completion({reportedActual:'旧的完成说明'}),{actual:'',note:'旧的完成说明'})
})

test('3B 泳道内保留输入顺序，自定义阶段在量产前',()=>{
  const rows=['量产','TR2','FOT','SS','TR','自定义','FOT'].map((key,id)=>({id,stage:0,project:{phases:[key]}}))
  assert.deepEqual(lanes(rows).map(l=>[l.name,l.items.map(x=>x.id)]),[['FOT',[2,6]],['试产',[1,4]],['销售样',[3]],['自定义',[5]],['量产',[0]]])
})

test('试产按需追加，保留原阶段目标日期和复查安排',()=>{
  const p={phases:['FOT','TR','SS','量产'],targets:['','2027-01-05','2027-03-12',''],stage:1,issues:[{check:2}]}
  const plan=phasePlan(p)
  const next=nextTrial(plan,p.stage+1)
  assert.deepEqual(next,{name:'TR2',index:2})
  plan.splice(next.index,0,{name:next.name,target:'2027-02-10',origin:'new'})
  applyPlan(p,plan)
  assert.deepEqual(p.phases,['FOT','TR','TR2','SS','量产'])
  assert.deepEqual(p.targets,['','2027-01-05','2027-02-10','2027-03-12',''])
  assert.equal(p.issues[0].check,3)
  assert.deepEqual(nextTrial(plan,2),{name:'TR3',index:3})
  assert.equal(nextTrial(plan,4),null)
  for(const name of ['TR','TR2','试产','试产2','试装'])assert.equal(stageLane(name),'试产')
})

test('验证暂缓与取消留痕，取消复查不撤销结案',()=>{
  const p=seed().projects[0],i=p.issues[0],done=p.issues[2]
  const group=item=>verificationGroup(atStage(p).list.find(x=>x.id===item.id),p)
  const event=(i,kind,check)=>follow(p,i,p.assist[0],{kind,detail:'模拟原因',check})
  follow(p,i,p.lead,{kind:'延期验证',detail:'等样件',verifier:p.lead,resumeOn:'2099-01-01'})
  assert.equal(group(i),'延期验证')
  event(i,'恢复验证')
  assert.equal(group(i),'当前待验证')
  event(done,'复查',3)
  assert.equal(group(done),'已结案待复查')
  assert.throws(()=>follow(p,done,p.lead,{kind:'取消安排',detail:''}))
  event(done,'取消安排')
  assert.equal(group(done),'')
  assert.equal(atStage(p).closed.length,3)
  assert.match(current(done).detail,/模拟原因/)
})

test('图片编辑和再次发生保留发生时的各类原图',()=>{
  const p=seed().projects[0],i=p.issues[0]
  const next=startEdit(p,ledgerRow(i,p))
  Object.assign(next,{pictures:['new'],causeImages:['cause'],images:['plan'],proofImages:['proof']})
  saveInline(p,i,p.lead,next)
  assert.equal(current(i).before?.pictures?.[0]||i.events[3].before.pictures[0],'/qe/issue.svg')
  saveInline(p,i,p.lead,{...startEdit(p,ledgerRow(i,p),true),cause:'再发生'})
  const [old,row]=occurrenceRows(i,p)
  assert.deepEqual([old.pictures,old.causeImages,old.images,old.proofImages],[['new'],['cause'],['plan'],['proof']])
  assert.deepEqual(row.pictures,[])
})

test('合并表头右侧取值，纵向明细共用原问题，内嵌图与原表行绑定',async()=>{
  const b=new Excel.Workbook(),ws=b.addWorksheet('模拟')
  ws.addRow(['NO','问题描述','原因分析','','对策','','改善图片','实际完成'])
  ws.addRow([1,'试装碰擦','','垫片偏薄','','加厚','','2026/12/21'])
  ws.addRow(['','','','','','复测','','试装原文'])
  for(const ref of ['C1:D1','E1:F1','A2:A3','B2:B3','D2:D3'])ws.mergeCells(ref)
  const img=b.addImage({base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lbRSHwAAAABJRU5ErkJggg==',extension:'png'})
  ws.addImage(img,'G2:G2')
  ws.addImage(img,'B2:B2')
  const p=seed().projects[0]
  const bytes=await b.xlsx.writeBuffer()
  const preview=await readExcel(bytes,p,[],'测试.xlsx')
  assert.equal(preview.results.length,2)
  assert.ok(preview.images.every(x=>x.linked))
  insertRows(p,preview.results,p.lead)
  const i=p.issues.at(-1)
  assert.equal(p.issues.length,9)
  assert.equal(i.actions[0].finished,'2026-12-21')
  assert.equal(i.actions[0].images.length,1)
  assert.equal(i.pictures.length,1)
  assert.deepEqual(i.actions.map(a=>[a.cause,a.plan]),[['垫片偏薄','加厚'],['垫片偏薄','复测']])
  assert.equal(ledgerRow(i,p).note,'试装原文')
  const sheet=(await readSheets(bytes))[0]
  const manual=previewRows(sheet.rows,{...p,issues:[]},[],{images:sheet.images,links:{0:{field:'causeImages',line:3}}})
  assert.equal(manual.results[1].photos.causeImages.length,1)
})

test('多源文字需显式合并，单值列冲突不覆盖',()=>{
  const data=[['问题描述','对策','改善措施'],['模拟','改模','试装']].map((values,i)=>({line:i+1,values}))
  const p=seed().projects[0]
  assert.throws(()=>previewRows(data,p,[]),/重复/)
  assert.equal(previewRows(data,p,[],{combine:true}).results[0].raw.plan,'改模\n试装')
  data[0].values=['问题描述','等级','权重']
  assert.throws(()=>previewRows(data,p,[],{combine:true}),/重复/)
})
