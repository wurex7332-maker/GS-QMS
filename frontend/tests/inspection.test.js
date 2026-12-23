import {addRetest} from '../src/iqcRounds.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {limits,extract} from '../src/matchPoints.mjs'
import {demoBatches,excelRows,createReport,rowResult,summary,fillExample} from '../src/iqc.js'
import {lots,parts,vendors,vendorsFor,batchSummary,summarize} from '../src/quality/samples.js'
import {score,defaults,points} from '../src/quality/performance.js'
test('双向、非对称、直径范围、螺纹、形位和裸数字',()=>{
 for(const [raw,low,high] of [['24.8±0.1','24.7','24.9'],['4（-0.01/-0.03）','3.97','3.99'],['底径￠1.867-￠1.979','1.867','1.979']])assert.deepEqual(limits(raw),[low,high])
 for(const s of ['≡0.03A','M2.3*0.4','0.2','—0.03'])assert.deepEqual(limits(s),['',''])
})
test('按表头定位项目和量具，跳过读数及签核',()=>{
 const s=extract([['料号','DEMO'],['编号','量具','检验项目','样板1'],['1','千分尺','10±0.1','9.999'],['备注','签署','待定']])
 assert.equal(s.points.length,1)
 assert.equal(s.points[0].tool,'千分尺')
 assert.equal(JSON.stringify(s).includes('9.999'),false)
})
test('外观描述完整保留，复检清空，旧记录不改',()=>{
 const b=demoBatches()[2],prior=JSON.stringify(b)
 const r=createReport(b)
 addRetest(r,b.records[0].points.at(-1))
 fillExample(r.points,false)
 const p=r.points.at(-1)
 p.values[2]='边缘轻微划痕'
 assert.equal(rowResult(p),'人工判读')
 assert.match(summary(r.points).text,/待人工判读/)
 p.values[4]='异常'
 assert.equal(summary(r.points).defects,1)
 b.records.push(JSON.parse(JSON.stringify(r)))
 assert.equal(b.records.at(-1).points.at(-1).values[2],'边缘轻微划痕')
 const next=createReport(b)
 addRetest(next,p)
 assert.deepEqual(next.points.at(-1).values,Array(5).fill(''))
 b.records.pop();assert.equal(JSON.stringify(b),prior)
})
test('三类各 20 家，跨类去重，样本与料号匹配',()=>{
 assert.equal(vendors.length,60)
 assert.equal(new Set(vendors.map(v=>v.name)).size,60)
 for(const t of ['机加工','电镀','包材'])assert.equal(vendors.filter(v=>v.type===t).length,20)
 assert.equal(new Set(lots.map(l=>l.lot)).size,lots.length)
 assert.equal(new Set(lots.map(l=>l.report)).size,lots.length)
 for(const l of lots)assert.ok(vendorsFor(l.part).includes(l.vendor)&&parts[l.part].points.length===l.points.length)
})
test('月度全量、跨类和单家报告均按有效批次汇总',()=>{
 const month=lots.filter(r=>r.date.startsWith('2026-11'))
 const stats=batchSummary(month)
 assert.equal(stats.n,2353)
 assert.equal(points(score(stats,defaults)),'92.12')
 const rows=summarize(month,[3,6],null)
 assert.equal(points(score(batchSummary(rows.flatMap(g=>g.rows)),defaults)),'92.86')
 assert.equal(points(score(summarize(month,[1],null)[0],defaults)),'94.25')
 assert.equal(batchSummary(lots.filter(l=>l.part===0)).n,550)
})
