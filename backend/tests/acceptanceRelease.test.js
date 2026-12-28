import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {workbench,login,inspection} from '../../tools/acceptance/hooks.mjs'
import {validateTarget} from '../../tools/acceptance/activate.mjs'

test('AUTH-02 验收构建复用产品退出、账号接口，缺少挂载位置即停止',()=>{
  const source=name=>readFileSync(new URL('../../frontend/formal/'+name+'.vue',import.meta.url),'utf8')
  assert.equal(workbench(source('Workbench'),false).match(/data-qms-exit/g).length,2)
  assert.throws(()=>workbench('<header/>',false))
  assert.throws(()=>workbench(source('Workbench'),true))
  assert.throws(()=>login('<form/>',source('Login')))
  assert.match(login(source('Login'),source('Login')),/data-qms-entry/)
  const paper="defineEmits(['close','page'])\n<div class=\"back-row\"></div>\n  <div class=\"report-title\">"
  assert.match(inspection(paper),/busy\|\|loading\|\|pending/)
  assert.match(inspection(paper),/mayDiscard/)
  assert.throws(()=>inspection(''))
})
test('AUTH-02 阻止业务或辅助版本丢失、原型漂移与未核对的库升级',()=>{
  const prior={business:'A',helper:'X',prototype:'Z'},next={business:'B',helper:'Y',prototype:'Z'}
  const git=(cmd,...args)=>{
    if(cmd==='rev-parse')return 'Y'
    if(cmd==='merge-base'&&!['AB','XY'].includes(args.slice(-2).join('')))throw Error('unrelated')
    return ''
  }
  validateTarget(prior,next,git)
  for(const patch of [{business:'C'},{helper:'X'},{prototype:'new'}])
    assert.throws(()=>validateTarget(prior,{...next,...patch},git))
  assert.throws(()=>validateTarget(prior,next,(cmd,...args)=>cmd==='diff'?'migration.sql':git(cmd,...args)))
})
