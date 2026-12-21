import test from 'node:test'
import assert from 'node:assert/strict'
import {clone,createReport,demoBatches,excelRows,fillExample,last,receiptBatch,resumeReport,
  stageInspection,supplierOptions} from '../src/iqc.js'

const template=demoBatches()[0]
const directory=['星海精工','远辰五金','其他供货方']
const receipt=(lot,qty,supplier)=>({
  ...receiptBatch(template,{lot,qty,supplier}),seed:excelRows(template)
})

test('供货方从本批纸单读取，同料号历史优先，搜索包含其他料号及未供过货的目录名称',()=>{
  const rows=demoBatches()
  const b=receipt(' B ','200','  试用供应商  ')
  assert.equal(b.supplier,'试用供应商')
  assert.equal(b.id,'B')
  assert.equal(template.supplier,'星海精工')
  assert.deepEqual(supplierOptions(rows,b.code,directory,'试用'),[])
  const saved=clone(stageInspection(rows,b,createReport(b),true))
  const options=supplierOptions(saved,b.code,directory)
  assert.deepEqual(options.slice(0,2),[
    {value:b.supplier,history:true},{value:'星海精工',history:true}
  ])
  assert.equal(options.filter(x=>x.value==='星海精工').length,1)
  assert.deepEqual(supplierOptions(saved,b.code,directory,' 其他 '),[{value:'其他供货方',history:false}])
  assert.deepEqual(supplierOptions(saved,'GS-1002',directory,'试用'),[{value:b.supplier,history:false}])
  assert.deepEqual(supplierOptions(saved,b.code,directory,'远辰'),[{value:'远辰五金',history:false}])
})

test('同一模板两批交替暂存、重开和正式提交，数量、读数、量具、结论、供应商逐批独立',()=>{
  const a=receipt('A',100,'星海精工'),b=receipt('B',200,'试用供应商')
  const ra=createReport(a),rb=createReport(b)
  assert.deepEqual(ra.points,rb.points)
  ra.points[0].values[0]='9.991'
  rb.points[0].values[1]='10.008'
  rb.points[0].tool='千分尺 B'
  let rows=stageInspection([],a,ra,true)
  rows=clone(stageInspection(rows,b,rb,true))
  const get=id=>rows.find(row=>row.id===id)
  const draft=resumeReport(get('A'))
  draft.points[0].values[2]='10.001'
  rows=clone(stageInspection(rows,get('A'),draft,true))
  assert.equal(rows.length,2)
  assert.deepEqual(resumeReport(get('A')),draft)
  assert.deepEqual(resumeReport(get('B')),rb)
  for(const [id,decision,value] of [['B','不合格','10.008'],['A','合格','9.991']]){
    const record=resumeReport(get(id))
    fillExample(record.points,decision==='不合格')
    record.points[0].values[id==='A'?0:1]=value
    record.decision=decision
    rows=clone(stageInspection(rows,get(id),record,false))
    assert.equal(get(id).draft,undefined)
    if(id==='B')assert.deepEqual(resumeReport(get('A')),draft)
  }
  assert.deepEqual(rows.map(r=>[r.id,r.supplier,r.qty,r.records.length,last(r).decision]),[
    ['B','试用供应商',200,1,'不合格'],['A','星海精工',100,1,'合格']
  ])
  assert.equal(last(get('B')).points[0].values[1],'10.008')
  assert.equal(last(get('A')).points[0].values[0],'9.991')
  assert.equal(last(get('B')).points[0].tool,'千分尺 B')
  assert.equal(last(get('A')).points[0].tool,'千分尺')
  assert.deepEqual(supplierOptions(rows,template.code,directory,'试用'),[{value:b.supplier,history:true}])
})
