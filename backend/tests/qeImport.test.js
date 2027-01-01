import test from 'node:test'
import assert from 'node:assert/strict'
import {selection,ticket} from '../src/qeImportPlan.ts'
import {importApi} from '../src/qeImportContract.ts'
const project={current:1,phases:['FOT','TR','SS'].map(name=>({id:name,name})),categories:['组装','外观'],models:[{name:'甲',id:'A'}]}
const labels=['编号','问题点说明','类别','发现阶段','验证阶段','改善措施','对策类型','措施类型','实际完成日期']
const keys=['no','title','type','phase','verification','plan','method','method','actual']
const line=(values,index)=>({line:index+1,values,original:{...values},bad:[],ends:{},inherited:{}})
function fixture(values,choices={}){
  const source={mapping:{header:1,start:2,keys:{...keys},choices,links:{}}}
  const sheet={rows:[labels,...values].map(line),images:[]}
  return {source,sheet,plan:()=>selection(source,sheet,project,[],'2027-01-01',[])}
}
test('QE-07 distinct stages and original numbers are required even on a remapped sheet',()=>{
  const data=[['1','样件','组装','FOT','SS','调整','临时','永久','2026-12-10']]
  const {plan,source}=fixture(data)
  assert.equal(plan().accepted.length,0)
  source.mapping.choices[2]={method:'永久'}
  const row=plan().accepted[0]
  assert.equal(row.first.id,'FOT')
  assert.equal(row.second.id,'SS')
  assert.equal(row.method,'永久')
  assert.deepEqual(row.original.method,['临时','永久'])
  for(const n of [0,2,3,4,6,7,8]){
    source.mapping.keys[n]=''
    assert.throws(plan,{authStatus:422})
    source.mapping.keys[n]=keys[n]
  }
  assert.equal(fixture([['1','缺失','组装','FOT','','检查']]).plan().accepted.length,0)
  assert.equal(fixture([['1','缺失','组装','FOT','未知']]).plan().accepted.length,0)
  assert.equal(fixture([['1','无措施','组装','FOT']]).plan().accepted[0].method,'')
})
test('QE-07 inherited title alone never proves repeat, cross-category merge rejects group',()=>{
  const choices={3:{kind:'repeat'}}
  const {plan,sheet}=fixture([['2','相同描述','外观'],['2.1','相同描述','外观'],['3','独立问题']],choices)
  assert.deepEqual(plan().accepted.map(r=>r.kind),['create','repeat','create'])
  sheet.rows[2].inherited={1:2}
  assert.deepEqual(plan().accepted.map(r=>r.line),[4])
  choices[3].kind='progress'
  assert.equal(plan().accepted.length,3)
  sheet.rows[2].values=['','相同描述','组装']
  assert.deepEqual(plan().accepted.map(r=>r.line),[4])
})
test('QE-07 grouping, invalid dates, duplicate details, sheet identity and expiry binding',()=>{
  const {plan,source,sheet}=fixture([['1','新件'],['1*2','进展'],['1.3','重现'],['2','另一题']],{3:{kind:'progress'},4:{kind:'repeat'}})
  const first=plan()
  const digest=()=>ticket(source,plan(),['A'],1000).digest
  const d=digest()
  assert.notEqual(d,ticket(source,first,['B'],1000).digest)
  assert.notEqual(d,ticket(source,first,['A'],2000).digest)
  source.mapping.sheet=1
  assert.notEqual(d,digest())
  sheet.rows[2].values[8]='2999-01-01'
  assert.deepEqual(plan().accepted.map(r=>r.line),[2,4,5])
  sheet.rows[3].values[0]='1.2'
  assert.deepEqual(plan().accepted.map(r=>r.line),[5])
  assert.equal(importApi.issueImport.input.safeParse({...source,digest:d}).success,false)
})

test('QE-07 blank repeat grade inherits root, independent of interleaved groups and explicit overrides',()=>{
  const {source,sheet,plan}=fixture([['5','首条'],['6','未指定'],['5.1','再次'],['5.2','另一个等级']],{4:{kind:'repeat'},5:{kind:'repeat'}})
  sheet.rows[0].values=[...labels,'等级']
  source.mapping.keys[9]='grade'
  sheet.rows[1].values[9]='A 级'
  sheet.rows[4].values[9]='C'
  assert.deepEqual(plan().accepted.map(r=>r.grade),['A','B','A','C'])
})
test('QE-07 protected source headers cannot be discarded by punctuation or annotations',()=>{
  const {source,sheet,plan}=fixture([['2','首条','组装','FOT','TR'],['2.1','明细']],{3:{kind:'progress'}})
  sheet.rows[0].values=['ＮＯ（旧编号）*','问题描述','问题类别（旧表）','阶段（发现/验证）','原验证阶段：',...labels.slice(5)]
  assert.equal(plan().accepted.length,2)
  for(const n of [0,2,3,4]){
    source.mapping.keys[n]=''
    assert.throws(plan,{authStatus:422})
    source.mapping.keys[n]=keys[n]
  }
})
