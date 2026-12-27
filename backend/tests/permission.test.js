import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {service} from '../src/service.ts'
import {scopeNames} from '../src/explain.ts'
import {supports,needsReview,profiles} from '../src/permission.ts'

test('AUTH-03 only unreviewed cross-dimension assignments are held',()=>{
  assert.equal(needsReview(undefined,['project:A','supplier:B']),true)
  assert.equal(needsReview(undefined,['project:A','project:B']),false)
  assert.equal(needsReview([],['project:A','supplier:B']),false)
  assert.equal(needsReview(undefined,[]),false)
})
test('AUTH-03 issue printing and export are restricted independently of reports',()=>{
  for(const profile of Object.keys(profiles))for(const op of ['print','export']){
    assert.equal(supports(profile,'issues',op),['qe','supervisor'].includes(profile))
    assert.equal(supports(profile,'reports',op),profile!=='pe')
  }
})

test('AUTH-03 only unambiguous names within a dimension can be selected',()=>{
  const row=(key,label)=>({facts:{formal:true,keys:[key],names:{[key]:label}}})
  const result=scopeNames([row('project:A','项目甲'),row('project:B','项目甲'),row('supplier:B','项目甲'),
    row('project:C','项目丙'),row('project:C','项目丁'),row('project:D','项目乙')])
  assert.deepEqual([...result],[['supplier:B','项目甲'],['project:D','项目乙']])
})
test('AUTH-03 optional measured fields are configured only for purchasing and production',()=>{
  for(const profile of ['iqc','qe','engineering','design','plan','warehouse','manager','pe','leader','supervisor'])
    assert.equal(supports(profile,'reports','measure'),false)
  for(const profile of ['purchase','production'])assert.equal(supports(profile,'reports','measure'),true)
})
const person=randomUUID(), other=randomUUID()
const grant=(profile,ops,limit=[])=>({profile,limit,features:[{area:'reports',ops}]})
const obj={area:'reports',formal:true,keys:['project:A'],fields:{progress:'1',decision:'2',result:'3',
  defect:'4',picture:'5',measure:'6',opinion:'7',performance:'8'},relations:{[person]:{qe:['sign','own'],iqc:['own','sign']}}}
test('AUTH-03 protected roles require a session provider',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const res=await app.inject({url:'/api/v1/auth/roles',method:'POST',payload:{},
    headers:{origin:'https://t.local',host:'t.local','x-qms-client':'web'}})
  assert.equal(res.statusCode,503)
})
test('D1 responsibility plus least fields and separate export scope',async()=>{
  const {project}=await import('../src/permission.ts')
  for(const profile of ['purchase','plan','engineering','design','production','warehouse']){
    const g=grant(profile,['view'])
    const record={...obj,relations:{[person]:{[profile]:['responsible','opinion']}}}
    const view=project(person,[g],record,'view')
    const simple=['warehouse','plan'].includes(profile),technical=['engineering','design'].includes(profile)
    assert.deepEqual(Object.keys(view).sort(),['progress','decision','result',...simple?[]:['defect','picture'],
      ...technical?['measure','opinion']:[]].sort())
    assert.equal(project(other,[g],record,'view'),null)
    assert.equal(project(person,[g],record,'export'),null)
    const mixed=[grant(profile,['view','measure']),grant(profile,['view','export'])]
    assert.equal(project(person,mixed,record,'view').measure,simple?undefined:'6')
    assert.equal(project(person,mixed,record,'export').measure,technical?'6':undefined)
  }
})
test('D1 cross-post read, scope, dual signatures and autonomous IQC',async()=>{
  const {project}=await import('../src/permission.ts')
  const linked={...obj,relations:{[person]:{qe:['linked']}}}
  const cross=grant('qe',['view','sign'])
  assert.equal(project(person,[cross],linked,'view').performance,undefined)
  assert.equal(project(person,[cross],linked,'sign'),null)
  assert.equal(project(person,[cross],{...linked,formal:false},'view'),null)
  assert.equal(project(person,[cross],{...linked,area:'iqcBoard'},'view'),null)
  assert.equal(project(person,[grant('manager',['view']),grant('iqc',['view','sign'],['project:B'])],obj,'sign'),null)
  assert.equal(project(person,[cross],{...obj,signed:[person]},'sign'),null)
  assert.ok(project(person,[cross],{...obj,signed:[other]},'sign'))
  assert.ok(project(person,[grant('iqc',['view','inspect'])],{...obj,relations:{[person]:{iqc:['own','inspect']}},signed:[person]},'inspect'))
  assert.equal(project(other,[grant('leader',['view'])],obj,'view'),null)
  assert.equal(project(other,[grant('manager',['view'],['project:B'])],obj,'view'),null)
})

test('AUTH-03 D1 1A：同维度可任选，不同限定维度须同时命中，职责仍须满足',async t=>{
  const {project}=await import('../src/permission.ts')
  const grants=[grant('qe',['view'],['project:A','project:B','supplier:C'])]
  for(const [code,supplier,duty,expected] of [
    ['A','C',true,true],['B','C',true,true],['A','D',true,false],
    ['X','C',true,false],['X','D',true,false],['A','C',false,false]
  ]){
    await t.test(`项目 ${code}、供应商 ${supplier}、${duty?'有':'无'}职责`,()=>{
      const record={...obj,keys:['project:'+code,'supplier:'+supplier],relations:duty?obj.relations:{}}
      assert.equal(project(person,grants,record,'view')!==null,expected)
    })
  }
})
