import test from 'node:test'
import assert from 'node:assert/strict'
import {taskMatches,withinPeriod,bucket} from '../src/lead.js'
import {demoBatches,stageLabels,pendingLabel,clone} from '../src/iqc.js'
import {batchConclusion} from '../src/iqcRounds.js'
import {applyAction} from '../src/disposition.js'
const now='2026-12-22 10:00:00'
test('来料总数包括完成批，工作任务不重复计算完成批',()=>{
 const all=demoBatches()
 const done=all.find(b=>pendingLabel(b))
 const list=stageLabels(all,[pendingLabel(done)],'iqc',now)
 const total=list.filter(b=>taskMatches(b,'来料'))
 const tasks=list.filter(b=>taskMatches(b,''))
 const complete=list.filter(b=>taskMatches(b,'已完成'))
 assert.equal(complete.length,1)
 assert.equal(total.length,all.length)
 assert.equal(tasks.length+complete.length,total.length)
 assert.ok(!tasks.some(b=>complete.includes(b)))
 assert.deepEqual(total.filter(b=>taskMatches(b,'未检')).map(b=>b.id),all.filter(b=>!b.records.length).map(b=>b.id))
 assert.ok(total.filter(b=>taskMatches(b,'检验中')).every(b=>bucket(b)==='检验中'))
})
test('统计沿用日期区间，零批和无匹配状态不混入其他任务',()=>{
 const all=demoBatches()
 const day='2026-12-18'
 const rows=all.filter(b=>withinPeriod(b.date,'今日',day))
 assert.equal(rows.filter(b=>taskMatches(b,'来料')).length,2)
 assert.equal(rows.filter(b=>taskMatches(b,'待复检')).length,0)
 assert.equal(rows.filter(b=>taskMatches(b,'待贴标')).length,1)
})
test('逐轮回查与整批摘要分离，采购申请期间保留原处置和贴标状态',()=>{
 const first={id:'TEST-1',type:'初检',decision:'不合格',points:[]}
 const failed=applyAction(first,'iqc',{type:'self',result:'挑选'},now)
 const requested=applyAction(failed,'buyer',{type:'apply',note:'模拟急用'},now)
 const lot={id:'TEST',records:[requested]}
 const before=clone(lot)
 assert.deepEqual(batchConclusion(lot),{first:'不合格',latest:'不合格',label:'待贴标 · 待挑选标',result:'挑选',pending:true})
 assert.deepEqual(lot,before)
 const second={id:'TEST-2',type:'复检 1',decision:'合格',points:[]}
 const saved=applyAction(second,'iqc',{type:'label'},now)
 const batch={records:[failed,saved],draft:{record:{decision:'不合格'}}}
 assert.deepEqual(batchConclusion(batch),{first:'不合格',latest:'合格',label:'已贴合格标',result:'挑选',pending:false})
 assert.equal(batch.records[0].decision,'不合格')
})
