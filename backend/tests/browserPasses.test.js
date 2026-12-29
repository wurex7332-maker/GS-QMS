// AUTH-02: no test picker without explicit local approval; no password delivery to the page.
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {browserPasses,checkTestTarget} from '../integration/browserPasses.js'

import {localApproval,confirmBrowser} from '../integration/browserApproval.js'
import {mkdtempSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

test('AUTH-02 local confirmation is after the request, matched and consumed only once',()=>{
  const dir=mkdtempSync(join(tmpdir(),'gs-qms-confirm-'))
  const approve=localApproval(dir)
  assert.throws(()=>confirmBrowser(dir,'bad'))
  assert.equal(approve('0123ABCD',0),false)
  confirmBrowser(dir,'0123ABCD')
  assert.equal(approve('0123ABCD',Date.now()+60000),false)
  assert.equal(approve('A123ABCD',0),false)
  assert.equal(approve('0123ABCD',0),true)
  assert.equal(approve('0123ABCD',0),false)
  rmdirSync(dir)
})

const cfg={QMS_ENV:'test',QMS_DATABASE:'postgresql://qms_run@127.0.0.1:5678/qms_test_'+randomUUID().replaceAll('-',''),QMS_PORT:'41234'}
test('AUTH-02 browser adapter refuses non-test servers and unrelated databases',()=>{
  assert.equal(checkTestTarget(cfg),'https://127.0.0.1:41234')
  for(const QMS_ENV of ['development','acceptance'])assert.equal(checkTestTarget({...cfg,QMS_ENV}),'https://127.0.0.1:41234')
  for(const QMS_ENV of ['production','staging','',undefined])assert.throws(()=>checkTestTarget({...cfg,QMS_ENV}))
  assert.throws(()=>checkTestTarget({...cfg,NODE_ENV:'production'}))
  for(const QMS_DATABASE of [cfg.QMS_DATABASE.replace('127.0.0.1','example.org'),cfg.QMS_DATABASE.replace('qms_test_','other_')])
    assert.throws(()=>checkTestTarget({...cfg,QMS_DATABASE}))
})
test('AUTH-02 approval is local, expires, and each phone-bound ticket works once in the approved tab',()=>{
  let now=1,allowed='',reads=0
  const secret=randomUUID()
  const gate=browserPasses({now:()=>now,approved:code=>code===allowed,phones:{iqc:'10000000003',qe:'10000000008'},
    credential:()=>{reads++;return {phone:'10000000003',pw:secret}}})
  const {id,code}=gate.begin()
  let seq=0
  assert.ok(!gate.approve(id))
  assert.ok(!gate.issue(id,'','iqc',++seq))
  allowed=code
  assert.ok(!gate.approve(code))
  const cookie=gate.approve(id)
  assert.ok(cookie)
  assert.ok(!gate.approve(id))
  assert.ok(!gate.issue(id,'','iqc',++seq))
  assert.ok(!gate.issue('unknown',cookie,'iqc',++seq))
  assert.ok(!gate.issue(id,cookie,'toString',++seq))
  const one=gate.issue(id,cookie,'iqc',++seq)
  assert.ok(!JSON.stringify(one).includes(secret))
  const two=gate.issue(id,cookie,'iqc',++seq)
  assert.ok(!gate.issue(id,cookie,'qe',seq-1))
  assert.equal(gate.status(id,cookie).sequence,seq)
  assert.ok(!gate.redeem(cookie,one))
  assert.ok(!gate.redeem('wrong',two))
  assert.ok(!gate.redeem(cookie,{...two,phone:'10000000008'}))
  assert.equal(reads,0)
  const current=gate.issue(id,cookie,'iqc',++seq)
  assert.equal(gate.redeem(cookie,current),secret)
  assert.ok(!gate.redeem(cookie,current))
  assert.ok(!gate.redeem(cookie,gate.issue(id,cookie,'qe',++seq)))
  const late=gate.issue(id,cookie,'iqc',++seq)
  const waiting=gate.begin()
  now+=301000
  allowed=waiting.code
  assert.ok(!gate.approve(waiting.id))
  assert.ok(!gate.redeem(cookie,late))
  now+=8*3600000
  assert.ok(!gate.issue(id,cookie,'iqc',++seq))
})

test('AUTH-02 re-pairing releases only the same browser, capacity does not consume approvals',()=>{
  let checks=0
  const gate=browserPasses({approved:()=>{checks++;return true},phones:{admin:'10000000001'}})
  let cookie
  for(let i=0;i<18;i++){
    const {id}=gate.begin()
    const next=gate.approve(id,cookie)
    assert.ok(next&&next!==cookie)
    cookie=next
  }
  const sessions=Array.from({length:15},()=>{
    const {id}=gate.begin()
    return {id,cookie:gate.approve(id)}
  })
  const {id}=gate.begin()
  assert.throws(()=>gate.approve(id))
  assert.equal(checks,33)
  const first=sessions[0]
  gate.forget(first.id,first.cookie)
  assert.ok(gate.approve(id))
  assert.equal(gate.status(first.id,first.cookie),null)
})

test('AUTH-02 paired pages can choose roles independently, revoke for the whole browser',()=>{
  const phones={admin:'10000000001',iqc:'10000000003'}
  const gate=browserPasses({phones,approved:()=>true,credential:k=>({phone:phones[k],pw:'fixture-'+k})})
  const {id}=gate.begin()
  const cookie=gate.approve(id)
  const left=randomUUID(),right=randomUUID()
  const admin=gate.issue(id,cookie,'admin',1,left)
  const iqc=gate.issue(id,cookie,'iqc',1,right)
  assert.ok(admin&&iqc)
  assert.ok(!gate.issue(id,cookie,'admin',1,right))
  assert.equal(gate.redeem(cookie,iqc),'fixture-iqc')
  assert.equal(gate.redeem(cookie,admin),'fixture-admin')
  const old=gate.issue(id,cookie,'iqc',2,left)
  gate.forget(id,cookie)
  assert.ok(!gate.redeem(cookie,old))
  assert.ok(!gate.issue(id,cookie,'admin',3,right))
})

test('IN-03 second inspector is opt-in and retains existing identities',()=>{
  const phones={iqc:'10000000003',qe2:'10000000009'}
  const old=browserPasses({phones,approved:()=>true})
  assert.throws(()=>browserPasses({phones:{...phones,iqc2:phones.iqc},approved:()=>true}))
  const current=browserPasses({phones:{...phones,iqc2:'10000000010'},approved:()=>true})
  assert.deepEqual(current.choices,[...old.choices,['iqc2','IQC 检验员 2']])
})

test('QE-01 second engineer requires its own configured test account',()=>{
  const options={approved:()=>true,phones:{qe:'10000000008'}}
  const original=browserPasses(options)
  const page=original.begin()
  assert.deepEqual(original.choices,[['qe','QE 工程师']])
  assert.equal(original.issue(page.id,original.approve(page.id),'qe2',1),null)
  assert.throws(()=>browserPasses({...options,phones:{...options.phones,qe2:options.phones.qe}}))
  const phones={...options.phones,qe2:'10000000009'}
  const both=browserPasses({...options,phones,credential:k=>({phone:phones[k],pw:'fixture-'+k})})
  assert.deepEqual(both.choices,[...original.choices,['qe2','QE 工程师 B']])
  const {id}=both.begin()
  const cookie=both.approve(id)
  const ticket=both.issue(id,cookie,'qe2',1)
  assert.equal(ticket.phone,phones.qe2)
  assert.equal(both.redeem(cookie,ticket),'fixture-qe2')
  assert.equal(both.redeem(cookie,ticket),null)
})
