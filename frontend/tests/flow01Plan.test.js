import test from 'node:test'
import assert from 'node:assert/strict'
import {choice,prepare,submitLabel,eligibilityHint,otherHandlerHint} from '../formal/flow01Plan.js'

test('IQC-R02 pending or failed lookup never implies denial, missing signers only block referral',()=>{
  const checking=eligibilityHint(null,true,'')
  const failed='处置资格读取失败，可重新核对。'
  assert.match(checking,/正在核对/)
  assert.equal(eligibilityHint(null,false,failed),'')
  assert.match(eligibilityHint({allowed:false},false,''),/没有本批检验与处置资格/)
  assert.equal(eligibilityHint({allowed:true,ready:false},false,''),'')
  for(const hint of [checking,failed]){
    assert.throws(()=>prepare(choice('request'),{allowed:false,hint}),{message:hint,qualification:true})
    assert.equal(prepare(choice('later'),{inline:true,allowed:false,hint}),null)
  }
  const rights={allowed:true,ready:false}
  assert.equal(prepare({...choice('self'),result:'退货'},rights).result,'退货')
  assert.throws(()=>prepare(choice('request'),rights),{message:/签署/,qualification:true})
})

test('IQC-R02 only confirmed loss of ownership on a newer version identifies a handoff',()=>{
  const prev={mine:true,version:2}
  assert.match(otherHandlerHint(prev,{mine:false,version:3}),/已由他人接手/)
  for(const now of [null,{mine:true,version:3},{mine:false,version:2},{version:3}]){
    assert.equal(otherHandlerHint(prev,now),undefined)
  }
  assert.equal(otherHandlerHint({mine:false,version:1},{mine:false,version:2}),undefined)
})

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
