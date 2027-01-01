import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {purchasePlan,purchaseGrant} from '../src/flow03Rules.ts'
import {purchaseApi} from '../src/flow03Contract.ts'

const report=id(),person=id(),account=id(),role=id()
const actor={person,account},paper={code:'GS-TEST',supplierId:id()}
const row={id:report,actor:id(),batch:id(),paper,decision:'不合格',duties:[],access:{
  area:'reports',formal:true,keys:['document:'+report],fields:{},relations:{[person]:{purchase:['responsible']}}}}
const access={id:role,profile:'purchase',limit:[],defaults:[],until:null,
  features:[{area:'purchase',ops:['view','add']},{area:'reports',ops:['view']}]}
test('FLOW-03 report path needs one responsible account role in scope',()=>{
  const allowed=(roles,r=row)=>purchaseGrant(roles,actor,r,'apply')
  assert.equal(allowed([access]),access)
  assert.equal(allowed([access],{...row,access:null}),undefined)
  assert.equal(allowed([access],{...row,id:id()}),undefined)
  for(const prop of [{profile:'engineering'},{limit:['supplier:'+id()]},{defaults:['item:else']},{until:'2000-01-01T00:00:00Z'}])
    assert.equal(allowed([{...access,...prop}]),undefined)
  assert.equal(allowed(access.features.map(f=>({...access,id:id(),features:[f]}))),undefined)
  assert.equal(purchaseGrant([access],actor,row,'review'),undefined)
})
test('FLOW-03 application, pending IQC, early and normal review are disjoint',()=>{
  const base={decision:'不合格',pending:false,effective:null,signing:false,compatible:true}
  assert.deepEqual(purchasePlan(base,'apply'),['apply'])
  assert.deepEqual(purchasePlan({...base,decision:'合格'},'apply'),[])
  const p={...base,pending:true}
  assert.deepEqual(purchasePlan(p,'apply'),[])
  assert.deepEqual(purchasePlan(p,'review'),[])
  assert.deepEqual(purchasePlan({...p,signing:true},'review'),['early'])
  assert.deepEqual(purchasePlan({...p,effective:'退货'},'review'),['approve','reject'])
  assert.deepEqual(purchasePlan({...p,effective:'退货',compatible:false},'review'),[])
})
test('FLOW-03 no implied approvals, mandatory reason for application and early conclusion',()=>{
  const input=purchaseApi.purchaseSubmit.input
  const cmd={report,key:id()+'.'+id(),expected:'a'.repeat(64)}
  for(const action of ['apply','early'])assert.equal(input.safeParse({...cmd,action,note:'   '}).success,false)
  for(const action of ['approve','early']){
    assert.equal(input.safeParse({...cmd,action,note:'急用'}).success,false)
    assert.ok(input.safeParse({...cmd,action,note:'急用',result:'特采'}).success)
  }
  assert.ok(input.safeParse({...cmd,action:'reject',note:''}).success)
  for(const extra of [{actor:person},{result:'特采'},{at:'today'}])
    assert.equal(input.safeParse({...cmd,action:'reject',note:'',...extra}).success,false)
})
