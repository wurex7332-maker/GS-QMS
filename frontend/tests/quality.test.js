import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lots, summarize, outside, mm, parts, batchSummary } from '../src/quality/samples.js'
import {defaults,score,points,monthRange,priorMonth,monthlyStats,coverageText,delta} from '../src/quality/performance.js'

const source=lots.filter(r=>r.part===0)
const groups=summarize(source,[0,1,2],0)

test('示例批次唯一，五项指标排除未定案，IQC 接受计合格但保留初检不合格',()=>{
  assert.equal(new Set(lots.map(r=>r.lot)).size,lots.length)
  assert.equal(new Set(lots.map(r=>r.report)).size,lots.length)
  assert.deepEqual(groups.map(g=>[g.n,g.pending]),[[250,4],[200,2],[100,3]])
  assert.deepEqual(groups[0].counts,[230,10,4,3,3])
  assert.deepEqual(groups[0].rates,['92.0%','4.0%','1.6%','1.2%','1.2%'])
  assert.equal(groups[0].iqc,5)
  for(const r of lots){
    assert.equal(r.points.flat().some(outside),r.initial==='不合格')
    if(r.iqc) assert.equal(r.initial,'不合格')
  }
})

test('最新特采覆盖统计中的原退货分类，批次总数不变',()=>{
  const changed=source.find(r=>r.previous==='退货')
  const earlier=source.map(r=>r===changed?{...r,category:4}:r)
  const before=summarize(earlier,[0],0)[0]
  assert.equal(before.n,groups[0].n)
  assert.equal(before.counts[1]+1,groups[0].counts[1])
  assert.equal(before.counts[4]-1,groups[0].counts[4])
  assert.equal(changed.previous,'退货')
})

test('同一检验点的件数、极限值、分布和原始报告能相互核对',()=>{
  assert.deepEqual(groups.map(g=>[g.m,g.bad]),[[1250,16],[1000,6],[500,20]])
  assert.deepEqual(groups.map(g=>g.bins[11]),[10,4,15])
  assert.equal(mm(parts[0].points[0],11),'10.025')
  assert.equal(groups[2].samples.find(x=>x.lot.report==='IQC-1209-016' && x.j===2).bin,11)
  assert.deepEqual([1,2,10,11].map(outside),[true,false,false,true])
  for (const g of groups) assert.equal(g.bins.reduce((a,b)=>a+b),g.n*5)
})

test('仅有未定案时不伪造零合格率，换料号不混批',()=>{
  const [g]=summarize(source.filter(r=>r.category===null),[0],1)
  assert.equal(g.pending,4)
  assert.equal(g.m,0)
  assert.deepEqual(g.rates,Array(5).fill('—'))
  assert.equal(summarize(lots.filter(r=>r.part===1),[0],1)[0].n,50)
})

test('按图纸点号区分外径，缺测不补零，不改变批次指标',()=>{
  assert.equal(parts[0].points.length,7)
  for(const part of parts)assert.equal(new Set(part.points.map(p=>p.number)).size,part.points.length)
  const [left,right]=parts[0].points.filter(p=>p.name==='外径')
  assert.deepEqual([left.number,right.number,mm(left,10),mm(right,10),mm(right,11)],['01','04','10.020','10.0100','10.0125'])
  const slot=summarize(source,[0,1,2],5)
  assert.deepEqual(slot.map(g=>g.m),[1250,1000,0])
  assert.equal(slot[2].mean,null)
  assert.equal(mm(parts[0].points[5],undefined),'—')
  for(let i=0;i<7;i++){
    const stats=summarize(source,[0,1,2],i)
    assert.deepEqual(stats.map(g=>g.counts),groups.map(g=>g.counts))
    for (const g of stats)for(const s of g.samples)assert.equal(s.bin,s.lot.points[i][s.j])
  }
})

test('月度、跨年上月、闰月和年度覆盖范围',()=>{
  assert.deepEqual(priorMonth('2026-01-01'),['2025-12-01','2025-12-31'])
  assert.deepEqual(monthRange('2024-02'),['2024-02-01','2024-02-29'])
  assert.deepEqual(monthRange('2026-10','2026-12'),['2026-10-01','2026-12-31'])
  assert.equal(coverageText(['2026-01-01','2026-12-31']),'2026-10-05 至 2026-12-13')
  assert.equal(coverageText(monthRange('2025-10')),'无模拟数据')
  assert.deepEqual(monthlyStats(lots).map(m=>m.date),['2026-10','2026-11','2026-12'])
})

test('月度计分按原始批数，汇总不平均各家，未定案单列，分值可调',()=>{
  // 保留原 7 家的对照值，扩展样本另测全量与跨类别筛选。
  const [oct,nov,dec]=monthlyStats(lots.filter(l=>l.vendor<7))
  assert.deepEqual([nov.n,...nov.counts],[445,388,18,12,12,15])
  assert.equal(points(score(nov,defaults)),'92.58')
  assert.equal(delta(score(nov,defaults),score(oct,defaults)),'-0.92')
  assert.equal(points(score(nov,[100,100,30,50,0])),'93.39')
  const vendor=batchSummary(nov.rows.filter(r=>r.vendor===1))
  assert.equal(points(score(vendor,defaults)),'94.25')
  assert.equal(dec.pending,40)
  assert.equal(score(dec,defaults),score(batchSummary(dec.done),defaults))
  assert.equal(points(score(batchSummary(dec.rows.filter(r=>r.category===null)),defaults)),'—')
  assert.equal(delta(50,null),'—')
})
