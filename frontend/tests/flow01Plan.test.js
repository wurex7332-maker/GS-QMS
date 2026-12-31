import test from 'node:test'
import assert from 'node:assert/strict'
import {choice,prepare,submitLabel} from '../formal/flow01Plan.js'

test('FLOW-01 defer and unchanged pass keep initial submission unchanged',()=>{
  const later=choice('later')
  assert.equal(submitLabel(later,true),'正式提交初检')
  assert.equal(prepare(later,{inline:true,allowed:false}),null)
  assert.throws(()=>prepare(later,{inline:false,allowed:true}),/选择/)
  assert.throws(()=>prepare({...choice('self'),result:'退货'},{inline:true,allowed:false}),/资格/)
})
test('FLOW-01 switching choices clears stale decisions and preserves the separate source explanation',()=>{
  const plan={...choice('self'),result:'接受入库',note:'原报告另行核对'}
  assert.equal(submitLabel(plan,true),'提交检验及处置')
  assert.deepEqual(prepare(plan,{inline:true,allowed:true,explanation:'初检备注'}),{kind:'self',result:'接受入库',note:'初检备注'})
  assert.equal(prepare(plan,{inline:false,allowed:true}).note,'原报告另行核对')
  const send=choice('request')
  assert.equal(submitLabel(send,true),'提交检验并送签')
  assert.deepEqual(prepare(send,{inline:true,allowed:true,ready:true}),{kind:'request',reason:''})
  assert.throws(()=>prepare(send,{inline:true,allowed:true,ready:false}),/签署/)
  assert.throws(()=>prepare(choice('self'),{inline:true,allowed:true}),/选择/)
})
