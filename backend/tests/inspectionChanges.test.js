import test from 'node:test'
import assert from 'node:assert/strict'
import * as standards from '../../frontend/formal/standards.js'

const point={...standards.standard({no:'02',name:'硬度',original:'HRB80以上',low:'80',unit:'HRB',tool:'硬度仪'}),id:'old',feature:'stable'}
const old={code:'IN-01',basis:'图纸',revision:'A',name:'试验轴',drawing:'DW',points:[point]}
function update(patch){
  const next=standards.fromVersion(old,'edit')
  Object.assign(next.points[0],patch)
  return next
}
test('IN-01 R02 标准原文同义变化折叠，纯原文修改和其他变动保留',()=>{
  const after=update({original:'HRB78以上',low:'78'})
  const rows=standards.differences(old,after)
  assert.equal(rows.length,1)
  assert.equal(rows[0].field,'下限')
  assert.equal(rows[0].before,'80 HRB')
  assert.equal(rows[0].after,'78 HRB')
  assert.deepEqual(rows[0].original,['HRB80以上','HRB78以上'])
  assert.equal(standards.differences(old,update({original:'最低80 HRB'}))[0].field,'标准原文')
  assert.deepEqual(standards.differences(old,update({low:'78',original:'表面 HRB78以上'})).map(r=>r.field).sort(),['下限','标准原文'].sort())
  assert.deepEqual(standards.differences(old,update({})),[])
})
test('IN-01 R02 同义限值以十进制精确匹配，展示保留原精度',()=>{
  const base={...old,points:[{...point,low:'80.0'}]}
  const rows=standards.differences(base,update({low:'78.00',original:'HRB78以上'}))
  assert.equal(rows.length,1)
  assert.equal(rows[0].before,'80.0 HRB')
  assert.equal(rows[0].after,'78.00 HRB')
  assert.deepEqual(rows[0].original,['HRB80以上','HRB78以上'])
  const zero={...old,points:[{...point,original:'≥0',low:'0'}]}
  for(const low of ['-0.2','.2','+0.2','−0.2']){
    const result=standards.differences(zero,update({low:low.replace('−','-'),original:'≥'+low}))
    assert.equal(result.length,1)
    assert.equal(result[0].field,'下限')
  }
  for(const low of ['78.000000000000000001','-78','']){
    assert.equal(standards.differences(old,update({low,original:'HRB78以上'})).length,2)
  }
})
test('IN-01 R01 多状态并列，不能凭同名同号串点',()=>{
  assert.equal(typeof standards.lineage,'function')
  const next=update({no:'03',name:'表面硬度',low:'0',match:'same'})
  assert.deepEqual(standards.lineage(point,next.points[0]).sort(),['点号变更','名称变更','标准变更'].sort())
  assert.deepEqual(standards.lineage(point,update({}).points[0]),['沿用上版'])
  assert.deepEqual(standards.lineage(point,update({match:'separate'}).points[0]),['独立建点'])
  assert.deepEqual(standards.lineage(null,point),['新增项目'])
  const rows=standards.differences(old,next)
  assert.equal(rows.length,3)
  assert.equal(rows.find(v=>v.field==='下限').after,'0 HRB')
  assert.equal(new Set(rows.map(r=>r.point)).size,1)
  assert.deepEqual(standards.differences(old,update({match:'separate'})).map(r=>r.type),['新增','删除'])
})
test('IN-01 R02 同号两点独立计数，模板字段不混入点数，空限与零不等价',()=>{
  const base={...old,points:[point,{...point,id:'second',feature:'other'}]}
  const next=standards.fromVersion(base,'edit')
  next.revision='B'
  next.points[0].low='0'
  next.points[0].high='80'
  next.points[1].tool='仪器'
  const rows=standards.differences(base,next)
  assert.equal(rows.length,4)
  assert.deepEqual(standards.totals(rows),{added:0,modified:2,fields:3,removed:0,header:1})
  assert.equal(rows.find(r=>r.field==='上限').before,'—')
})
