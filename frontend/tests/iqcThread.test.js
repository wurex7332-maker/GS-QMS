import {test} from 'node:test'
import assert from 'node:assert/strict'
import {threadPrintParts} from '../src/threadGauge.js'
import {createReport,point,readingText,rowResult,reportSummary,prepareSubmission,stageInspection,resumeReport,clone} from '../src/iqc.js'
import {addRetest} from '../src/iqcRounds.js'

test('IQC-T32 所有非空螺纹原文均由 IQC 手判，打印保留全部字符',()=>{
 const p={...point(1,'M3.5x6'),kind:'螺纹'}
 for(const raw of [0,1.23,'0',' NG ','Tok/Zng','TNG/TOK','通规通止规止','通规不通/止规止','ZNG','zNg ／ tOk','通规 OK，止规 NG','止规不止、通规通','不合格','试装顺畅','任意*']){
   p.values=[raw]
   assert.equal(rowResult(p),'人工判定')
   assert.equal(reportSummary({points:[p]}).missing,0)
   const printed=threadPrintParts(readingText(p,raw))
   assert.equal(printed.join(''),String(raw))
 }
})
test('IQC-T32 仅空白待录，不解释部分端别',()=>{
 const p={...point(1,'M3.5x6'),kind:'螺纹',values:['','   ',null,'Tok/','Zng/Zng']}
 assert.equal(reportSummary({points:[p]}).missing,3)
 assert.equal(rowResult(p),'待录入')
})
test('IQC-T32 人工判定、原草稿和历史原文保留，复检不复制判定或结果',()=>{
 const batch={id:'P0-THREAD',qty:500,owner:'iqc',records:[],drawing:'模拟',seed:[{...point(1,'M3.5x5','','','螺纹通止规'),kind:'螺纹'}]}
 const draft=createReport(batch),p=draft.points[0]
 p.values=['Tok/ZNG',{go:'通',stop:'止',manual:'不合格'},'3圈后卡涩','通规不通/止规止','ZNG/TOK']
 Object.assign(draft.visual,{actual:'50',defects:'0',decision:'合格'})
 const [saved]=stageInspection([batch],batch,draft,true,'iqc'),before=clone(saved)
 const restored=resumeReport(saved)
 assert.deepEqual(restored,draft)
 assert.equal(readingText(p,p.values[1]),'通规通、止规止 · 人工不合格')
 assert.equal(rowResult(p),'人工判定')
 const totals=reportSummary(restored)
 assert.equal(totals.over+totals.defects+totals.missing,0)
 assert.throws(()=>prepareSubmission(saved,restored,'模拟','iqc'),/补全/)
 for(const decision of ['合格','不合格']){
  const result=prepareSubmission(saved,{...restored,decision},'模拟','iqc')
  assert.equal(result.decision,decision)
  assert.deepEqual(result.points[0].values,p.values)
  assert.equal(result.actions,undefined)
  assert.throws(()=>prepareSubmission(saved,{...restored,decision},'模拟','qe'),/经办人/)
 }
 const next=createReport({...batch,records:[{...restored,decision:'合格'}]})
 addRetest(next,p)
 assert.deepEqual(next.points[0].values,Array(5).fill(''))
 assert.equal(next.decision,'')
 assert.deepEqual(saved,before)
})
