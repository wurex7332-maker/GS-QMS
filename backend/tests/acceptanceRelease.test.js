import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {workbench,login,inspection} from '../../tools/acceptance/hooks.mjs'
import {validateTarget} from '../../tools/acceptance/activate.mjs'

test('AUTH-02 验收构建复用产品退出、账号接口，缺少挂载位置即停止',()=>{
  // Mirror the acceptance builder's input on Windows and Linux.
  const source=name=>readFileSync(new URL('../../frontend/formal/'+name+'.vue',import.meta.url),'utf8').replaceAll('\r\n','\n')
  const desk=source('Workbench')
  assert.equal(workbench(desk,false).match(/data-qms-exit/g).length,2)
  assert.throws(()=>workbench('<header/>',false))
  const slot='<PaperDialog v-if="paperView"'
  const bound=workbench(desk,true)
  assert.equal(bound.match(/data-qms-exit/g).length,2)
  assert.equal(bound.match(/<PaperDialog @switch-user="exit" v-if="paperView"/g).length,1)
  assert.throws(()=>workbench(desk.replace(slot,'<PaperDialog'),true),/验收接线不匹配/)
  assert.throws(()=>workbench(desk+slot,true),/验收接线不匹配/)
  assert.throws(()=>login('<form/>',source('Login')))
  assert.match(login(source('Login'),source('Login')),/data-qms-entry/)
  const paper="defineEmits(['close','page'])\n<div class=\"back-row\"></div>\n  <div class=\"report-title\">"
  assert.match(inspection(paper),/busy\|\|loading\|\|pending/)
  assert.match(inspection(paper),/mayDiscard/)
  assert.throws(()=>inspection(''))
  const page=inspection(source('PaperDialog'))
  assert.equal(page.match(/data-qms-exit/g).length,1)
  assert.match(page,/data-qms-exit :disabled="busy\|\|loading\|\|pending\|\|editingPhotos"/)
  assert.throws(()=>inspection(source('PaperDialog').replace('editingPhotos=ref(false)','noPhotos=ref(false)')),/图片处理状态/)
  assert.match(page,/await mayDiscard\([^\n]+emit\('switch-user'\)/)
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
