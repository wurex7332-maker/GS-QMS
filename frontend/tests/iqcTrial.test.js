import {addRetest} from '../src/iqcRounds.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {utils,write} from '@e965/xlsx'
import {readReport} from '../src/matchPoints.mjs'
import {demoBatches,stageInspection,statusOf,workMatches,createReport,resumeReport,clone,
  validatePoint,point,fillExample,prepareSubmission,pendingLabel,stageLabels,last,newVisual,visualError} from '../src/iqc.js'
import {applyAction,progress,allowed} from '../src/disposition.js'
import {annualLots,vendors} from '../src/quality/samples.js'
import {monthlyStats} from '../src/quality/performance.js'

test('B12 只推荐明确字码，箭头、特殊原料不推断，人工判定与抽样数独立',()=>{
 for(const [qty,code,count] of [[50,'D',null],[51,'E',13],[90,'E',13],[91,'F',null],[280,'G',null],
 [281,'H',50],[500,'H',50],[501,'J',80],[600,'J',80],[1200,'J',80],[1201,'K',125],
 [3201,'L',200],[10001,'M',315],[35001,'N',500],[150001,'P',800],[500001,'Q',1250]]){
  const v=newVisual(qty)
  assert.deepEqual([v.code,v.recommended,v.actual,v.decision],[code,count,'',''])
 }
 const v=newVisual(600,true)
 assert.equal(v.recommended,null)
 assert.ok(visualError(v,600))
 assert.equal(visualError({...v,amount:'100 mL',decision:'合格'},600),'')
 for(const [actual,defects] of [[0,0],[1,2],[10,-1],[2.5,1],[601,0],['','']])
   assert.ok(visualError({actual,defects,decision:'合格'},600))
 assert.ok(visualError({actual:80,defects:0,decision:''},600))
})
test('只有点号和限值，无检验项目也可提取。跳过表前说明、表尾签署及历史样板',async()=>{
 const wb=utils.book_new()
 const head=['点号','下限','上限','量具','样板1']
 utils.book_append_sheet(wb,utils.aoa_to_sheet([['来料检验报告'],['料号','DEMO'],head,['说明','请看图纸'],
 ['1',0,0.02,'DG',9999],head,['2',78,'','硬度仪'],['检验结论','不合格']]),'仅限值')
 utils.book_append_sheet(wb,utils.aoa_to_sheet([['编号','检验项目','检验标准','下限','上限'],[1,'32.1±0.1'],[2,'','32.1(+0.05/+0.08)'],[3,'','','5','6'],[4,'0.3']]),'混排')
 for(const format of ['xls','xlsx']){
   const [a,b]=await readReport(write(wb,{type:'array',bookType:format}))
   assert.deepEqual(a.points.map(p=>[p.no,p.name,p.low,p.high]),[['1','','0','0.02'],['2','','78','']])
   assert.ok(!JSON.stringify(a).includes('9999'))
   assert.deepEqual(b.points.map(p=>[p.name,p.low,p.high]),[['','32','32.2'],['','32.15','32.18'],['','5','6'],['','','']])
   assert.ok(validatePoint(b.points[3]))
 }
 assert.equal(validatePoint(point(5,'','0','0.02')),'')
})
const now='2026-12-21 13:00:00'
function record(b,result='不合格'){
 const r=createReport(b)
 if(r.recheck)addRetest(r,last(b).points.at(-1))
 if(r.sorting)r.sorting.bad='0'
 r.decision=result
 fillExample(r.points,result==='不合格')
 if(r.visual)Object.assign(r.visual,{actual:'5',defects:'0',decision:'合格'})
 return r
}
function submit(b,r){
 return stageInspection([b],b,prepareSubmission(b,r,now,'iqc'),false)[0]
}
function mark(b){
 return stageLabels([b],[pendingLabel(b)],'iqc',now)[0]
}
test('旧草稿原判断依据合入判定说明，保留两项文字，不修改原草稿',()=>{
 const b={...demoBatches()[0],seed:[point(1,'','9','10')]}
 const r=record(b)
 r.note='检验说明'
 r.plan={type:'self',result:'挑选',note:'原处置依据'}
 const draft=stageInspection([],b,r,true)[0]
 const resumed=resumeReport(draft)
 assert.equal(resumed.note,'检验说明\n原处置依据')
 assert.equal(resumed.plan.note,'')
 assert.equal(draft.draft.record.plan.note,'原处置依据')
 assert.equal(last(submit(draft,resumed)).note,resumed.note)
})
test('一次提交、稍后处置、选填原因、超差判合格必填、草稿不生效',()=>{
 const b={...demoBatches()[0],seed:[point(1,'','9','10')]}
 const r=record(b)
 r.plan={type:'self',result:'挑选',note:''}
 const saved=last(submit(b,r))
 assert.equal(progress(saved).result,'挑选')
 assert.equal(saved.decision,'不合格')
 assert.equal(progress(saved).decision.note,'')
 assert.throws(()=>submit(b,{...r,plan:{type:'self',result:''}}),/选择/)
 const withNote=last(submit(b,{...r,note:'按图复核后挑选'}))
 assert.equal(withNote.note,'按图复核后挑选')
 assert.equal(progress(withNote).decision.note,'')
 const draft=stageInspection([],b,r,true)[0]
 assert.equal(statusOf(draft),'草稿')
 assert.deepEqual(resumeReport(draft),r)
 assert.equal(draft.records.length,0)
 r.plan={type:'later'}
 const later=last(submit(b,r))
 assert.equal(progress(later).decision,undefined)
 assert.equal(progress(applyAction(later,'iqc',{type:'request'},now)).waiting.length,2)
 r.plan={type:'request',note:''}
 const sent=submit(b,r)
 assert.equal(statusOf(sent),'待签核')
 assert.deepEqual(progress(last(sent)).waiting,['engineering','qe'])
 assert.equal(last(sent).decision,'不合格')
 assert.equal(last(sent).plan,undefined)
 r.decision='合格'
 assert.throws(()=>submit(b,r),/超差/)
 r.note='模拟复核'
 assert.equal(statusOf(submit(b,r)),'待贴标')
 assert.equal(b.records.length,0)
})
test('C 挑选贴标、复检不良再加工、复检合格贴合格标，三轮独立且原模板不变',()=>{
 const seed=[point(1,'总长','49','51'),point(2,'外径','9','11')]
 let b={...demoBatches()[0],seed}
 const first=record(b)
 first.points[0].values[2]='50'
 first.points[1].values[2]='11.03'
 first.points[1].tool='量具 B'
 first.plan={type:'self',result:'挑选',note:'外径异常'}
 b=submit(b,first)
 assert.equal(pendingLabel(b).label,'待挑选标')
 b=mark(b)
 const original=clone(last(b))
 assert.equal(statusOf(b),'待复检')
 assert.ok(workMatches(b,'待复检'))
 const r=record(b)
 assert.equal(r.points[0].name,'外径')
 assert.equal(r.points[0].recommended,undefined)
 assert.equal(r.recheck.from,original.id)
 r.plan={type:'self',result:'加工',note:'仍有超差'}
 b=submit(b,r)
 assert.equal(pendingLabel(b).label,'待加工标签')
 b=mark(b)
 assert.equal(statusOf(b),'待复检')
 const pass=record(b,'合格')
 b=submit(b,pass)
 assert.equal(pendingLabel(b).label,'合格标')
 assert.deepEqual(b.records[0],original)
 assert.equal(b.records[1].decision,'不合格')
 assert.equal(new Set(b.records.map(s=>s.id)).size,3)
 assert.equal(statusOf(mark(b)),'已贴标')
 assert.equal(seed[1].tool,'')
 const later={...r,plan:{type:'later'}}
 const failed=submit({...b,records:[original]},later)
 assert.equal(statusOf(failed),'待处置')
 assert.deepEqual(allowed(last(failed),'iqc'),['self','request'])
})
test('全年模拟数据 60 家可查 12 个月，同一批次、报告只出现一次',()=>{
 assert.equal(new Set(annualLots.map(r=>r.lot)).size,annualLots.length)
 assert.equal(new Set(annualLots.map(r=>r.report)).size,annualLots.length)
 for(let i=0;i<vendors.length;i++)assert.equal(monthlyStats(annualLots.filter(b=>b.vendor===i)).length,12)
})
