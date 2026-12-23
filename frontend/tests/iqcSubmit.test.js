import {test} from 'node:test'
import assert from 'node:assert/strict'
import {addRetest} from '../src/iqcRounds.js'
import {createReport,point,submissionIssue,prepareSubmission,stageInspection,clone,newVisual,pendingLabel,demoBatches,resumeReport} from '../src/iqc.js'

test('IQC-T33 无复检记录不能只凭判定提交，允许零项草稿，外观独立提交',()=>{
 const b=demoBatches()[3],original=clone(b),r=createReport(b)
 r.decision='合格'
 assert.equal(submissionIssue(b,r).field,'selection')
 assert.throws(()=>prepareSubmission(b,r,'模拟','iqc'),/至少一个复检项目/)
 const [draft]=stageInspection([b],b,r,true,'iqc')
 assert.deepEqual(resumeReport(draft),r)
 assert.deepEqual(b,original)
 assert.equal(pendingLabel(b).label,'合格标')
 assert.equal(pendingLabel(draft),null)
 r.visual=newVisual(b.qty)
 for(const [field,key,value] of [['actual','actual','80'],['defects','defects','0'],['appearance','decision','合格']]){
  assert.equal(submissionIssue(b,r).field,field)
  r.visual[key]=value
 }
 assert.equal(submissionIssue(b,r),null)
 assert.equal(prepareSubmission(b,r,'模拟','iqc').points.length,0)
 assert.throws(()=>prepareSubmission(b,r,'模拟','qe'),/经办人/)
})
test('IQC-T33 只校验本轮，具体定位螺纹空格、数值错误、人工结论与原因',()=>{
 const b=demoBatches()[3],r=createReport(b)
 addRetest(r,{...point(10,'M3.5x6'),kind:'螺纹'})
 r.points[0].values=['Tok','Zng','   ','随手填','0']
 assert.deepEqual(submissionIssue(b,r),{field:'sample',id:10,sample:3,message:'M3.5x6 · 样板 3 尚未填写'})
 r.points[0].values[2]='不合格'
 assert.equal(submissionIssue(b,r).field,'decision')
 r.decision='合格'
 assert.equal(submissionIssue(b,r),null)
 addRetest(r,b.records[0].points[0])
 r.points[1].values=['18','abc']
 assert.equal(submissionIssue(b,r).sample,2)
 r.points[1].values[1]='19'
 assert.equal(submissionIssue(b,r).field,'note')
 r.decision='不合格'
 r.plan={type:'self',result:''}
 assert.equal(submissionIssue(b,r).field,'result')
})

test('IQC-T37 复检反序选项时按原表顺序定位首个待补项目',()=>{
 const b=demoBatches()[3],r=createReport(b)
 addRetest(r,b.records[0].points[2])
 addRetest(r,b.records[0].points[0])
 assert.equal(submissionIssue(b,r).id,b.records[0].points[0].id)
})
