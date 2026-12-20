import test from 'node:test'
import assert from 'node:assert/strict'
import {batchSummary,lots,parts,period,vendors,vendorsFor} from '../src/quality/samples.js'
import {fitParts,fitPoints,match,pairsAt,samplesOf} from '../src/quality/fit.js'
import {atStage,isClosed,projects,replay,tally} from '../src/quality/projects.js'

const hole={item:1,dim:2,vendor:-1,mode:'recent',count:1}
const shaft={item:0,dim:0,vendor:-1,mode:'recent',count:1}
const inputs=side=>samplesOf(side).entries

test('三类供应商合计按批数加权，未定案单列，不混料号',()=>{
  assert.deepEqual([...new Set(vendors.map(v=>v.type))],['机加工','电镀','包材'])
  const original=batchSummary(lots.filter(l=>l.vendor<7))
  assert.deepEqual([original.n,original.pending,...original.counts],[1050,40,912,50,33,29,26])
  const all=batchSummary(lots)
  assert.deepEqual([all.n,all.pending,...all.counts],[5510,198,4839,214,171,149,137])
  const subset=batchSummary(lots.filter(r=>r.part===0 && [0,2].includes(r.vendor)))
  assert.deepEqual([subset.n,subset.pending,subset.rates[0]],[350,7,'90.3%'])
  assert.deepEqual(vendorsFor(3),[3,4])
  assert.deepEqual(vendorsFor(4),[5,6])
  for(const [i,p] of parts.entries()){
    assert.ok(lots.filter(l=>l.part===i).every(l=>vendorsFor(i).includes(l.vendor)&&l.points.length===p.points.length))
  }
})

test('5 × 5 逐对计算与频数算法结果一致，零差值独立统计',()=>{
  const H=inputs(hole), S=inputs(shaft),r=match(H,S)
  const expected=H.flatMap(h=>S.map(s=>h.value-s.value))
  assert.deepEqual([r.total,r.gap,r.zero,r.interference],[25,12,4,9])
  for(const bin of r.bins){
    assert.equal(bin.n,expected.filter(x=>x===bin.delta).length)
    const pairs=pairsAt(bin,0,bin.n)
    assert.equal(pairs.length,bin.n)
    assert.equal(new Set(pairs.map(p=>p.id)).size,bin.n)
    for (const {hole:h,shaft:s} of pairs) assert.equal(h.value-s.value,bin.delta)
  }
})

test('历史全量组合、跨块分页与尾页，原始数据保持不变',()=>{
  const H=inputs({...hole,mode:'all'}), S=inputs({...shaft,mode:'all'})
  const r=match(H,S)
  assert.deepEqual([H.length,S.length,r.total],[750,2750,2062500])
  assert.equal(r.gap+r.zero+r.interference,r.total)
  assert.equal(r.bins.reduce((sum,b)=>sum+b.n,0),r.total)
  const b=r.bins.find(b=>b.delta===0)
  const rows=pairsAt(b,b.blocks[0].n-1,2)
  assert.equal(rows.length,2)
  assert.notEqual(rows[0].hole.value,rows[1].hole.value)
  assert.equal(pairsAt(b,b.n-1,7).length,1)
  assert.equal(pairsAt(b,b.n,7).length,0)
})

test('日期两端、单日、单批、最近批、空数据，按检验点限定配合方向',()=>{
  assert.deepEqual(fitParts('hole'),[1,2])
  assert.deepEqual(fitPoints(0,'shaft'),[0,2])
  assert.deepEqual(fitPoints(1,'hole'),[1,2])
  assert.equal(inputs({...shaft,mode:'range',dates:period}).length,2750)
  const recent=samplesOf({...shaft,count:3,vendor:1})
  assert.equal(recent.rows.length,3)
  const one=recent.rows[0]
  assert.equal(inputs({...shaft,mode:'batch',lot:one.lot}).length,5)
  assert.ok(inputs({...shaft,mode:'range',dates:[one.date,one.date]}).some(r=>r.lot===one))
  const empty=inputs({...shaft,mode:'range',dates:['2026-01-01','2026-01-01']})
  assert.deepEqual(match(inputs(hole),empty),{total:0,gap:0,zero:0,interference:0,bins:[],average:null})
})

test('QE 模拟项目合计与分组未结明细一致，型号共用不重复计数',()=>{
  const rows=projects.map(p=>atStage(p))
  const all=tally(rows.flatMap(r=>r.list))
  assert.deepEqual([rows.length,all.list.length,all.closed.length,all.pending.length,all.verify.length,all.urgent.length],[16,275,203,72,30,12])
  assert.equal(rows.filter(r=>r.urgent.length).length,9)
  assert.equal(new Set(all.list.map(r=>r.id)).size,all.list.length)
  assert.ok(all.temp.every(i=>!i.closed))
  for(const model of replay.models)assert.ok(atStage(replay,1,{model}).list.some(i=>i.id==='问题甲'))
  assert.equal(isClosed({...replay.issues[0].events[1],confirmed:'协助 QE'},replay),false)
})

test('TR 结案、TR2 复发，阶段快照只显示当时证据',()=>{
  const [fot,tr,tr2,ss]=[0,1,2,3].map(i=>atStage(replay,i))
  assert.deepEqual([fot,tr,tr2,ss].map(s=>[s.doneNew.length,s.fresh.length,s.closed.length,s.list.length]),
    [[0,1,0,1],[0,1,1,2],[0,0,1,2],[0,0,2,2]])
  assert.equal(tr.closed[0].id,'问题甲')
  assert.equal(tr2.closed[0].id,'问题乙')
  assert.equal(tr.closed[0].events.length,2)
  assert.equal(tr.relapsed.length,0)
  assert.equal(tr2.relapsed[0].id,'问题甲')
  assert.equal(ss.relapsed.length,1)
})
