import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gaugeReading,recommendMode,readingMode} from '../src/iqcReading.js'
import {demoBatches,point,summary,reportSummary,judge,readingText,rowResult,createReport,prepareSubmission,stageInspection,resumeReport,clone} from '../src/iqc.js'
import {startBatch,standards,saveVersion,compareStandards,upgradedDraft} from '../src/iqcTemplate.js'
import {addRetest} from '../src/iqcRounds.js'
import {extract} from '../src/matchPoints.mjs'

const gauge=()=>({...point(6,'槽宽','8.01','8.03','槽宽量规'),readingMode:'通止组合'})
const pair='8.03Z/8.02T'
const [part]=demoBatches()
test('一通一止按标记识别，保留顺序、大小写、尾零和中文',()=>{
 const p=gauge()
 p.values=[pair,'8.02T/8.03Z','8.02通/8.03止','8.03z/8.02t','８.０２通／８.０３止']
 for(const v of p.values){
  assert.deepEqual(gaugeReading(v),{go:'8.02',stop:'8.03',text:'8.02 通 · 8.03 止'})
  assert.equal(readingText(p,v),v)
  assert.equal(judge(p,v),'人工判定')
 }
 assert.equal(gaugeReading('8.020T/8.030Z').go,'8.020')
 assert.equal(judge(p,'8.04T/8.01Z'),'人工判定')
 assert.equal(rowResult(p),'人工判定')
 const r=reportSummary({points:[p]})
 assert.equal(r.missing+r.over+r.defects,0)
 assert.match(r.text,/通止组合由 IQC 人工判定/)
})
test('缺端和重复端可存草稿，未补齐不能提交，复检另录',()=>{
 const b={...part,seed:[gauge()]}
 const r=createReport(b)
 r.decision='合格'
 Object.assign(r.visual,{actual:'50',defects:'0',decision:'合格'})
 r.points[0].values.fill(pair)
 for(const value of ['','8.02T','8.03Z','8.03T/8.02T','8止/9Z','8.02/8.03','T/Z','8T/9Z/','8T//9Z','8T/9Zabc']){
   r.points[0].values[1]=value
   assert.equal(summary(r.points).missing,1)
   assert.throws(()=>prepareSubmission(b,r,'模拟','iqc'),/补全/)
   const [draft]=stageInspection([b],b,r,true,'iqc')
   assert.equal(resumeReport(draft).points[0].values[1],value)
 }
 r.points[0].values[1]='8.02通/8.03止'
 assert.throws(()=>prepareSubmission(b,r,'模拟','qe'),/经办人/)
 const saved=prepareSubmission(b,r,'模拟','iqc')
 const next=createReport({...b,records:[saved]})
 addRetest(next,saved.points[0])
 assert.equal(readingMode(next.points[0]),'通止组合')
 assert.deepEqual(next.points[0].values,Array(5).fill(''))
 assert.equal(saved.points[0].values[1],'8.02通/8.03止')
})
test('旧量规数值和独立人工记录互不改变判定规则',()=>{
 const numeric=point(1,'槽宽','8.01','8.03','槽宽量规')
 const manual={...numeric,readingMode:'人工记录',values:['试装顺畅','OK','9.5']}
 assert.equal(judge(numeric,'8.03'),'正常')
 assert.equal(judge(numeric,'8.031'),'超差')
 assert.equal(judge(numeric,pair),'无效')
 assert.equal(rowResult(manual),'人工判定')
 assert.equal(judge(manual,'  '),'空白')
 assert.equal(summary([manual,{...numeric,values:['8.04']}]).over,1)
 assert.equal(judge({...numeric,readingMode:'错误方式'},pair),'无效')
})
test('模板版本保留方式，变更方式时隔离旧稿，已存值不进入标准',()=>{
 const points=standards(part)
 const index=points.findIndex(p=>p.tool==='槽宽量规')
 assert.ok(index>=0)
 const old=createReport(startBatch(part,part))
 old.points[index].values[0]='1.50'
 const before=clone(old)
 points[index].readingMode='通止组合'
 points[index].values[0]=pair
 const form={...part,original:part.code,points}
 assert.equal(compareStandards(part,form).length,1)
 const [version]=saveVersion([],form,'iqc','模拟')
 const r=createReport(startBatch(part,version))
 assert.equal(r.points[index].readingMode,'通止组合')
 assert.equal(r.points[index].values[0],'')
 const updated=upgradedDraft(old,version)
 assert.equal(updated.points.find(p=>p.retained).values[0],'1.50')
 assert.equal(updated.points[index].values[0],'')
 assert.deepEqual(old,before)
})
test('Excel 有尺寸限值的通止规仍是尺寸点，按量具推荐',()=>{
 const {points:[p]}=extract([['项目','规格','量具','样板1'],['槽宽','8.01-8.03','通止规',pair]])
 assert.deepEqual([p.kind,p.low,p.high,recommendMode(p.tool)],['尺寸','8.01','8.03','通止组合'])
 assert.equal(recommendMode('千分尺'),'数值测量')
 assert.equal(p.values,undefined)
})

test('IQC-T37 组合输入不将上标误读为实际数值',()=>{
 assert.ok(gaugeReading('8²T/9Z').error)
 assert.equal(gaugeReading('８．０２Ｔ／８．０３Ｚ').go,'8.02')
})
