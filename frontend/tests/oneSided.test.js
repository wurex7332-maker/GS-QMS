import {addRetest} from '../src/iqcRounds.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {utils,write} from '@e965/xlsx'
import {limits,extract,readReport} from '../src/matchPoints.mjs'
import {point,validatePoint,judge,requirements,summary,fillExample,createReport,samePoint,pointUnit,rowResult} from '../src/iqc.js'

test('跳动、箭头和硬度按原值取单边，方向不明不推断',()=>{
  for (const text of ['跳动0.02','圆跳动 0.02 mm','↗0.02','≤0.02','0.02以下'])
    assert.deepEqual(limits(text),['','0.02'],text)
  for (const text of ['硬度HRB78以上','HRB 78 以上','≥78 HRB','HRB≥78','78HRB以上'])
    assert.deepEqual(limits(text),['78',''],text)
  assert.deepEqual(limits('HRB70以上'),['70',''])
  for(const text of ['0.3','HRB78','M3.5*0.6','>78','跳动0.02±','—0.03'])assert.deepEqual(limits(text),['',''],text)
})

test('空限值不当作零，实际零、负值和双边的端点都有效',()=>{
  const upper=point(1,'跳动','','0.02'),lower=point(2,'硬度HRB','78','')
  for (const p of [upper,lower])assert.equal(validatePoint(p),'')
  assert.equal(requirements(upper),'≤ 0.02 mm')
  assert.equal(samePoint(upper,{...upper,low:'0'}),false)
  assert.equal(samePoint(upper,{...upper,high:'0.020'}),true)
  assert.equal(requirements(lower),'≥ 78 HRB')
  assert.deepEqual(['0.019','0.02','0.021'].map(v=>judge(upper,v)),['正常','正常','超差'])
  assert.deepEqual([77.9,78,79].map(v=>judge(lower,v)),['超差','正常','正常'])
  assert.equal(judge(point(3,'偏差','',0),-1),'正常')
  assert.equal(judge(point(3,'偏差',0,''),-1),'超差')
  assert.equal(judge(point(3,'偏差','-2',' '),1),'正常')
  assert.equal(judge(upper,''),'空白')
  assert.equal(judge(lower,'x'),'无效')
  for(const pair of [['',' '],['x','3'],['4','3'],['','NaN']]){
    const p=point(3,'尺寸',...pair)
    assert.ok(validatePoint(p))
    assert.equal(judge(p,3),'无效')
  }
  const both=point(4,'外径','9.98','10.02')
  assert.deepEqual([9.97,9.98,10.02,10.03].map(v=>judge(both,v)),['超差','正常','正常','超差'])
  assert.equal(requirements(both),'9.98 ～ 10.02 mm')
})

test('两种工作簿格式均能匹配同编号分行、单边和双边公差',async()=>{
  const wb=utils.book_new()
  const rows=[['料号','DEMO'],['编号','检测项目','检测仪器','样板1'],[9,'￠5.5(-0.01/-0.03)','MM'],['','↗0.02','DG','0.04'],[11,'HRB70以上','硬度仪'],[12,'0.3','粗糙度']]
  utils.book_append_sheet(wb,utils.aoa_to_sheet(rows),'报表样本')
  for (const bookType of ['xls','xlsx']){
    const [sheet]=await readReport(write(wb,{bookType,type:'array'}))
    assert.deepEqual(sheet.points.map(p=>[p.no,p.low,p.high]),[['9','5.47','5.49'],['9','','0.02'],['11','70',''],['12','','']])
    assert.equal(requirements(sheet.points[2]),'≥ 70 HRB')
    assert.deepEqual(sheet.points.map(p=>!!validatePoint(p)),[false,false,false,true])
  }
})

test('规格单列、独立限值列、只提供一列表头以及明确的零',()=>{
  const {points}=extract([['检测项目','检验要求','下限','上限'],['跳动',0.02,'',''],['硬度','HRB78以上','',''],['偏差','','',0],['尺寸','',2,'']])
  assert.deepEqual(points.map(requirements),['≤ 0.02 mm','≥ 78 HRB','≤ 0 mm','≥ 2 mm'])
  assert.equal(requirements(extract([['检验项目','下限'],['硬度HRB',70]]).points[0]),'≥ 70 HRB')
})

test('无方向的粗糙度只保留原文，核对方向和单位后才判定',()=>{
  const [raw]=extract([['编号','检测项目','检测仪器'],[12,0.3,'粗糙度']]).points
  const p={...point(1),...raw,unit:pointUnit(raw)}
  assert.equal(p.unit,'')
  assert.equal(rowResult(p),'待核对')
  assert.match(requirements(p),/0\.3/)
  fillExample([p],false)
  assert.deepEqual(p.values,Array(5).fill(''))
  assert.equal(summary([p]).pendingStandards,1)
  p.high='0.3'
  assert.equal(judge(p,'0.2'),'无效')
  p.unit='μm'
  assert.equal(validatePoint(p),'')
  assert.equal(requirements(p),'≤ 0.3 μm')
  assert.equal(judge(p,'0.3'),'正常')
  assert.equal(judge(p,'0.31'),'超差')
})

test('单边演示读数和复检不使用虚构的另一侧限值',()=>{
  for (const p of [point(1,'硬度HRB','78',''),point(1,'跳动','','0.02')]){
    fillExample([p],false)
    assert.equal(summary([p]).over,0)
    fillExample([p],true)
    assert.equal(summary([p]).over,1)
    const r=createReport({id:'demo',records:[{points:[p]}]})
    addRetest(r,p)
    const copy=r.points[0]
    assert.equal(requirements(copy),requirements(p))
    assert.deepEqual(copy.values,Array(5).fill(''))
  }
})
