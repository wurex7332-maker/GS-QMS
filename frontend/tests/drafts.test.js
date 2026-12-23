import {addRetest} from '../src/iqcRounds.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createReport,demoBatches,excelRows,stageInspection,resumeReport,inspectionAction,statusOf,summary,clone,last,fillExample} from '../src/iqc.js'

test('仅一个读数，未填依据和结论仍可保存，空格不补零',()=>{
  const rows=demoBatches(), batch=rows[0], report=createReport(batch)
  report.points=excelRows(batch)
  report.points[0].values[0]='9.980'
  const [saved]=clone(stageInspection(rows,batch,report,true))
  assert.equal(statusOf(batch),'未检')
  assert.equal(statusOf(saved),'草稿')
  assert.equal(inspectionAction(saved),'继续检验')
  assert.equal(saved.records.length,0)
  const open=resumeReport(saved)
  assert.deepEqual(open,report)
  assert.equal(summary(open.points).missing,19)
  open.points[0].values[0]='10'
  assert.equal(saved.draft.record.points[0].values[0],'9.980')
})

test('纸单暂存和重复更新仅一行，保留自定义量具、外观、加测、依据及说明',()=>{
  const rows=demoBatches(), batch={...rows[0],id:'TEST-DRAFT-01',seed:excelRows(rows[0])}
  const report=createReport(batch)
  report.points[0].tool='专用环规 A-02'
  report.points[0].values.push('9.999')
  report.points[3].values[2]='轻微划痕'
  report.note='第六件加测'
  report.decision='不合格'
  const next=stageInspection(rows,batch,report,true)
  assert.equal(next[0].id,batch.id)
  assert.deepEqual(resumeReport(next[0]),report)
  report.points[0].values[1]='9.99'
  const saved=stageInspection(next,next[0],report,true)
  assert.equal(saved.length,rows.length+1)
  assert.deepEqual(resumeReport(saved[0]),report)
  assert.deepEqual(saved.slice(1),rows)
  assert.equal(last(saved[0]),undefined)
  fillExample(report.points,true)
  const [done]=stageInspection(saved,saved[0],report,false)
  assert.equal(done.draft,undefined)
  assert.equal(done.records.length,1)
  assert.equal(last(done).points[0].tool,'专用环规 A-02')
})

test('复检暂存不影响原始不合格，正式复检仅追加一次',()=>{
  const rows=demoBatches(), batch=rows[5], original=clone(last(batch))
  const report=createReport(batch)
  report.decision='合格'
  addRetest(report,original.points[0])
  report.points[0].values[1]='20.001'
  const next=stageInspection(rows,batch,report,true)
  assert.equal(last(next[5]).decision,'不合格')
  assert.equal(next[5].records.length,1)
  const restored=resumeReport(next[5])
  assert.deepEqual(restored,report)
  assert.equal(restored.type,'复检 1')
  fillExample(restored.points,false)
  const done=stageInspection(next,next[5],restored,false)[5]
  assert.deepEqual(done.records,[original,restored])
  assert.equal(statusOf(done),'待贴标')
  assert.equal(done.draft,undefined)
  assert.deepEqual(next[5].records,[original])
})
