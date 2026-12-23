import {addRetest} from '../src/iqcRounds.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches,point,judge,rowResult,summary,stageInspection,createReport,readingText,validatePoint,resumeReport} from '../src/iqc.js'
import {extract,classifyPoint} from '../src/matchPoints.mjs'
import {accounts,applyAction,progress,allowed,tasksFor} from '../src/disposition.js'
const sample=()=>demoBatches()[5].records[0]
const task=(r,a)=>tasksFor([{id:'batch',records:[r]}],a)
const step=(r,a,type,result='',note='')=>applyAction(r,a,{type,result,note},'2026-12-20 16:51:00')
const submit=()=>step(sample(),'iqc','request','','外观异常，待确认')
const apply=r=>step(r,'buyer','apply','','生产急用')
const sign=(r,id,result)=>step(r,id,'sign',result)
test('按实际人员拒绝同一人以另一个岗位完成双签',()=>{
 const first=sign(submit(),'qe','特采')
 const samePerson=sign(submit(),'engineering','特采').actions.at(-1).personId
 first.actions.at(-1).personId=samePerson
 assert.throws(()=>sign(first,'engineering','特采'))
 assert.equal(progress(first).status,'待签核')
})
test('恢复旧主轴草稿时拆分点号和标准，历史数据不变',()=>{
 const batch={draft:{record:{points:[point(1,'2 · M3.5*0.6','','','TZ'),point(2,'9 · 0.2','','','粗糙仪'),point(3,'10 · 外观','','','目视')]}}}
 batch.draft.record.points[2].kind='外观'
 batch.draft.record.points[2].values[0]='正常'
 const [thread,rough,visual]=resumeReport(batch).points
 assert.equal(thread.kind,'螺纹')
 assert.deepEqual([rough.no,rough.name],['9','0.2'])
 assert.equal(visual.values[0],'正常')
 assert.equal(validatePoint(visual),'')
 assert.equal(batch.draft.record.points[0].name,'2 · M3.5*0.6')
})
test('自主处置须选择结果，判定说明选填，不生成贴标待办，不改变初检',()=>{
 const r=sample()
 assert.throws(()=>step(r,'iqc','self',''),/选择/)
 assert.equal(progress(step(r,'iqc','self','接受入库')).result,'接受入库')
 const next=step(r,'iqc','self','接受入库','已核对标准')
 assert.equal(progress(next).label,'合格标')
 assert.equal(progress(next).decision.person,accounts.iqc)
 assert.equal(task(next,'iqc').length,0)
 assert.equal(next.decision,'不合格')
 assert.deepEqual(next.points,r.points)
 assert.ok(!r.actions)
 assert.deepEqual(allowed(next,'engineering'),[])
})
for(const [a,b] of [['engineering','qe'],['qe','engineering']]){
 test(a+' 先签：一致即时生效，意见分歧按 QE，无默认经理',()=>{
  const r=submit()
  for(const role of [a,b])assert.equal(task(r,role)[0].record.id,r.id)
  const first=sign(r,a,'特采')
  assert.equal(progress(first).status,'待签核')
  assert.deepEqual(progress(first).waiting,[b])
  assert.equal(task(first,'iqc').length,0)
  assert.throws(()=>sign(first,a,'特采'))
  const both=sign(first,b,'特采')
  assert.equal(progress(both).result,'特采')
  assert.equal(progress(both).label,'特采标')
  assert.equal(task(both,'iqc').length,1)
  assert.equal(task(step(both,'iqc','label'),'iqc').length,0)
  const votes={engineering:'退货',qe:'挑选'}
  const diff=sign(sign(r,a,votes[a]),b,votes[b])
  assert.equal(progress(diff).result,'挑选')
  assert.equal(progress(diff).opinions.length,2)
  assert.equal(task(diff,'manager').length,0)
  assert.equal(diff.decision,'不合格')
 })
}
test('申请中原判定继续，驳回不改变原退货；经理明确改判才生效',()=>{
 const pending=apply(submit())
 assert.throws(()=>step(pending,'manager','approve','特采'))
 assert.throws(()=>apply(pending))
 const signed=sign(sign(pending,'qe','退货'),'engineering','退货')
 assert.equal(progress(signed).result,'退货')
 assert.ok(task(signed,'manager')[0].ready)
 assert.throws(()=>step(signed,'manager','approve'))
 const unchanged=step(signed,'manager','reject')
 assert.equal(progress(unchanged).result,'退货')
 assert.equal(task(unchanged,'manager').length,0)
 const changed=step(apply(unchanged),'manager','approve','特采')
 assert.equal(progress(changed).result,'特采')
 assert.deepEqual(changed.actions.filter(e=>e.effective).map(e=>e.effective),['退货','特采'])
 assert.equal(task(changed,'iqc').length,1)
 assert.equal(progress(changed).marked,false)
 assert.equal(progress(changed).application,null)
})
test('提前结案仅限经理，留未签事实，跳过待签齐单',()=>{
 const r=apply(sign(submit(),'engineering','退货'))
 assert.throws(()=>step(r,'manager','early','特采'))
 assert.throws(()=>step(r,'manager','early','','紧急'))
 assert.throws(()=>step(r,'buyer','early','特采','紧急'))
 const closed=step(r,'manager','early','特采','材料经核对可用')
 assert.equal(progress(closed).opinions.length,1)
 assert.equal(progress(closed).decision.person,accounts.manager)
 assert.equal(progress(closed).decision.note,'材料经核对可用')
 assert.ok(progress(closed).decision.time)
 for(const id of ['manager','engineering','qe'])assert.equal(task(closed,id).length,0)
 assert.throws(()=>sign(closed,'qe','退货'))
 const ready=apply(step(sample(),'iqc','self','退货','不适用'))
 const queue=tasksFor([closed,r,ready].map((record,i)=>({id:i,records:[record]})),'manager')
 assert.equal(queue.find(t=>t.ready).batch.id,2)
})
test('历史待工程记录能手动转签，已有工程补录不伪造线上意见',()=>{
 const old=demoBatches()[2].records[0]
 assert.equal(step(old,'iqc','request','','旧单转签').decision,'待工程判定')
 assert.deepEqual(allowed({...old,engineering:{result:'合格'}},'iqc'),[])
 assert.deepEqual(allowed({...old,type:'复检 1'},'iqc'),[])
})
test('螺纹、同编号底径和点号 9 的标准分别识别，外观要求可空',()=>{
 const {points}=extract([['编号','检测项目','检测仪器'],[2,'M3.5*0.6','TZ'],['','底径￠3.35-￠3.45','CP'],[9,'0.2','粗糙仪'],[10,'外观','目视']])
 assert.deepEqual(points.map(p=>p.no),['2','2','9','10'])
 assert.deepEqual(points.map(p=>p.kind),['螺纹','尺寸','尺寸','外观'])
 assert.equal(points[2].name,'')
 assert.equal(points[2].original,'0.2')
 assert.ok(validatePoint(points[2]))
 assert.equal(validatePoint(points[3]),'')
 assert.equal(validatePoint(points[0]),'')
 assert.equal(classifyPoint({name:'2 · M3.5*0.6',raw:'M3.5*0.6',kind:'尺寸',tool:'TZ'}).kind,'螺纹')
})
test('通止规只检查是否录入，旧量规内容和人工意见可查看',()=>{
 const p={...point(1,'M3.5*0.6'),kind:'螺纹'}
 const manual={go:'止',stop:'止',manual:'合格'}
 assert.equal(readingText(p,manual),'通规止、止规止 · 人工合格')
 assert.equal(readingText(p,{manual:'不合格'}),'人工不合格')
 assert.equal(readingText(p,{go:'通',stop:'止'}),'通规通、止规止')
 assert.equal(judge(p,{}),'空白')
 assert.equal(judge(p,manual),'人工判定')
 assert.equal(judge(p,{go:'止',stop:'通'}),'人工判定')
})
test('通止规只用一个文本框，数字、文字与混输不判合格、不计异常',()=>{
 const p={...point(8,'M2.3*0.4'),kind:'螺纹'}
 p.values=['0','2.300','合格','不合格','通规通，止规止','通规不通、止规止','3 圈后卡涩']
 assert.deepEqual(p.values.map(v=>readingText(p,v)),p.values)
 for(const v of [...p.values,0,2.3])assert.equal(judge(p,v),'人工判定')
 assert.equal(readingText(p,0),'0')
 assert.equal(rowResult(p),'人工判定')
 assert.equal(summary([p]).missing,0)
 assert.equal(summary([p]).text,'螺纹由 IQC 人工判定')
 p.values.push('   ')
 assert.equal(rowResult(p),'待录入')
 assert.equal(summary([p]).missing,1)
 const diameter=point(9,'螺纹底径','1.867','1.979')
 diameter.values=['1.85','1.90']
 assert.equal(summary([p,diameter]).over,1)
 assert.equal(rowResult(diameter),'超差 1')
})
test('通止规草稿与正式回查逐件保留原文，复检清空',()=>{
 const p={...point(8,'M2.3*0.4'),kind:'螺纹',no:'8'}
 p.values=[{go:'通',stop:'止'},'0','0.010','不合格','牙纹有毛刺',' 约 3 圈 ']
 const report={points:[p],type:'初检',id:'T-1'}
 const batch={id:'T',records:[]}
 const [saved]=stageInspection([batch],batch,report,true)
 const draft=resumeReport(JSON.parse(JSON.stringify(saved)))
 assert.deepEqual(draft,report)
 const [done]=stageInspection([saved],saved,draft,false)
 assert.deepEqual(done.records[0].points[0].values,p.values)
 assert.equal(summary(draft.points).missing,0)
 const retest=createReport(done)
 addRetest(retest,p)
 assert.deepEqual(retest.points[0].values,Array(5).fill(''))
})
