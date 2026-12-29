import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {emptyDraft} from '../src/draftContract.ts'
import {initialReview,initialSample} from '../src/initialReview.ts'
import {gaugeReading} from '../../frontend/src/iqcReading.js'
import {newVisual} from '../../frontend/src/iqcSampling.js'

function example(){
  const d=emptyDraft(null)
  Object.assign(d,{drawing:'DW-01',revision:'B',decision:'合格'})
  Object.assign(d.visual,{actual:'30',defects:'0',decision:'合格'})
  d.points.push({no:'01',name:'外径',kind:'尺寸',original:'0 ~ 0.20',low:'0',high:'0.20',
    unit:'mm',readingMode:'数值测量',tool:'卡尺',spec:'',previous:null,match:'new',
    row:randomUUID(),retained:false,remark:'试装',values:['0','0.20','0.2000','+0.1',' .2 ']})
  return d
}
test('IN-04 exact limits, missing versus zero, ordered issue and additional sample',()=>{
  const d=example(),p=d.points[0]
  const review=()=>initialReview(d,600)
  const raw=structuredClone(d)
  assert.equal(review().issue,null)
  assert.deepEqual(d,raw)
  p.values.push(' ')
  d.drawing=''
  assert.equal(review().issue.field,'drawing')
  d.drawing='DW'
  assert.equal(review().issue.sample,6)
  assert.equal(review().issue.row,p.row)
  p.values[5]='0.200000000000000000000001'
  assert.equal(review().system.over,1)
  assert.equal(review().issue.field,'note')
  d.note='已复核'
  assert.equal(review().issue,null)
  p.high=''
  assert.equal(review().system.over,0)
  p.values[0]='-.00000000000001'
  assert.equal(review().system.over,1)
  p.low='';p.high='0.2'
  assert.equal(review().system.over,1)
  p.high=''
  assert.equal(review().issue.field,'standard')
  p.high='0.2';p.unit=''
  assert.equal(review().issue.field,'standard')
  p.retained=true
  assert.equal(review().issue.field,'add')
  d.points.push(example().points[0])
  assert.equal(review().system.over,0)
})
test('IN-04 thread and manual keep original, gauges match confirmed parser',()=>{
  const d=example(),p=d.points[0]
  p.readingMode='通止组合'
  for(const value of ['8.03Z/8.02T','8.02通 / 8.03止','８．０２Ｔ／８．０３ｚ','8T/8T','8.3Z','1/2','/','0通/0止']){
    p.values.fill(value)
    const r=initialReview(d,500)
    assert.equal(!r.issue,!gaugeReading(value).error,value)
    assert.equal(r.system.over,0)
    assert.equal(p.values[0],value)
  }
  p.readingMode='人工记录';p.values.fill('试装 OK')
  assert.equal(initialReview(d,500).issue,null)
  Object.assign(p,{kind:'螺纹',name:'M3.5x5',unit:'',low:'',high:'',readingMode:'',
    values:['Tok/Zng','通规通止规止','OK',' 无卡滞 ','0.000']})
  const r=initialReview(d,500)
  assert.equal(r.issue,null)
  assert.deepEqual(r.system.rows[0].samples,Array(5).fill('人工判定'))
  p.values[2]='  '
  assert.equal(initialReview(d,500).issue.sample,3)
})
test('IN-04 appearance recommendation is not actual inspection or batch verdict',()=>{
  const d=example(),v=d.visual
  for(const qty of [1,2,8,9,15,16,25,26,50,51,90,91,150,151,280,281,500,501,600,1200,1201,3200,3201,10000,10001,35000,35001,150001,500001]){
    const {code,recommended}=newVisual(qty)
    assert.deepEqual(initialSample(qty,false),{code,recommended})
  }
  v.actual=''
  assert.equal(initialReview(d,600).issue.field,'actual')
  v.actual='30';v.defects='31'
  assert.equal(initialReview(d,600).issue.field,'defects')
  v.defects='1';v.decision='不合格'
  const result=initialReview(d,600)
  assert.equal(result.issue,null)
  assert.ok(result.warning)
  assert.equal(result.system.recommended,80)
  assert.equal(v.actual,'30')
  assert.equal(d.decision,'合格')
  v.special=true
  assert.equal(initialReview(d,600).issue.field,'amount')
  v.amount='12 kg'
  assert.equal(initialReview(d,600).system.recommended,null)
  v.decision=''
  assert.equal(initialReview(d,600).issue.field,'appearance')
  v.decision='合格';d.decision=''
  assert.equal(initialReview(d,600).issue.field,'decision')
})
