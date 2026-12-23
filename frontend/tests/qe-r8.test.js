import test from 'node:test'
import assert from 'node:assert/strict'
import {projectProblem,measureGap} from '../src/qe/formChecks.js'
import {seed,closureBlock,saveVerification} from '../src/qe/model.js'
import {activeActions,completion,effective} from '../src/qe/trial.js'

const form={name:'测试项目',spec:'05',group:'一组',lead:'QE',assist:[],models:['A'],schedule:[{name:'TR'},{name:'TR2'}],categories:['组装']}
test('建项按页面顺序定位第一项，已有项目未设置规格时不新增必填项',()=>{
  assert.equal(projectProblem(form,true),undefined)
  assert.equal(projectProblem({...form,name:'',spec:''},true)[0],'name')
  assert.equal(projectProblem({...form,spec:''},true)[0],'spec')
  assert.equal(projectProblem({...form,spec:''},false),undefined)
  for(const [key,value,field] of [['group','','group'],['models',[],'modelText'],['categories',[],'catText'],['assist',['QE'],'assist']]){
    assert.equal(projectProblem({...form,[key]:value},true)[0],field)
  }
})
test('阶段名校验定位到空白或重复行，保留原输入',()=>{
  for(const name of ['  ',' tr ']){
    const schedule=[...form.schedule,{name}]
    assert.equal(projectProblem({...form,schedule},true)[0],'phase-2')
    assert.equal(schedule.at(-1).name,name)
  }
})
test('待处理提示区分缺项、未验证、暂时控制和无效',()=>{
  const a={plan:'修模',owner:'张帆',actual:'2026-12-19'}
  assert.match(measureGap({...a,plan:''}),/措施/)
  assert.match(measureGap({...a,owner:''}),/负责人/)
  assert.match(measureGap({...a,actual:''}),/实际完成/)
  assert.equal(measureGap(a),'待验证')
  assert.match(measureGap({...a,result:'暂时控制'}),/暂时控制/)
  assert.match(measureGap({...a,result:'无效'}),/无效/)
})
test('定位提示不改动验证结果和结案条件',()=>{
  const p=seed().projects.find(x=>x.code==='RX')
  const issue=p.issues[0]
  const before=JSON.stringify(issue)
  const gaps=activeActions(issue).filter(a=>!effective(a)).map(a=>measureGap({...a,...completion(a)}))
  assert.equal(JSON.stringify(issue),before)
  assert.equal(gaps.length,2)
  saveVerification(p,issue,p.lead,1,{result:'有效控制',detail:'模拟复测',verifier:p.lead})
  assert.match(closureBlock(issue),/01/)
})
