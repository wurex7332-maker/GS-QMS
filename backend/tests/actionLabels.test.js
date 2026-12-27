import test from 'node:test'
import assert from 'node:assert/strict'
import {actionLabels} from '../../frontend/formal/actionLabels.js'

test('AUTH-04 only the granted, disconnected operations carry the handling warning',()=>{
  assert.deepEqual(actionLabels(['view']),[])
  assert.deepEqual(actionLabels(['view','inspect','download','print','measure','sign']),[
    '检验与处置（办理暂未接入）','下载附件（接口已接入）','打印（仅快照数据）','实测字段（查阅）','签核（办理暂未接入）'])
  assert.deepEqual(actionLabels(['add','edit','close','upload','export']),[
    '新增（办理暂未接入）','编辑（办理暂未接入）','结案（办理暂未接入）','关联附件（接口已接入）','导出（仅快照数据）'])
})
