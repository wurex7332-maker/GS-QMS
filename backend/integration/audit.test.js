import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { database } from './database.js'
import { scripts,migrate } from '../dist/data.js'
import { operate } from '../dist/operations.js'
import { trace,authorizationChange } from '../dist/audit.js'
import { capture,restore } from '../dist/recovery.js'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'

test('trace multiple events and retry, deny tampering, preserve failed attempt after rollback',async t=>{
  const db=await database(t)
  const {run,owner}=db
  await migrate(owner,db.target,await scripts())
  const audit=await db.connect(db.target,'qms_audit_writer')
  const reader=await db.connect(db.target,'qms_audit_reader')
  const target=randomUUID(),epoch=randomUUID(),person=randomUUID()
  const ctx=()=>({person,epoch,audit,requestId:randomUUID(),ttlSeconds:60,authorize:async()=>true})
  const payload=()=>({target,version:0,related:0,operation:'adjust',key:epoch+'.'+randomUUID(),value:'private-text'})
  await owner.query('insert into object_version(id,related) values($1,0)',[target])
  const success=ctx(), command=payload()
  const response=await operate(run,success,'submit',command)
  const first=await trace(reader,success.requestId,true)
  assert.deepEqual(first.audit.map(r=>r.outcome),['started','success'])
  assert.deepEqual(first.log.map(r=>r.outcome),['started','success'])
  assert.equal(first.audit[1].fact_id,response.factId)
  assert.equal(first.events.length,2)
  const [event,next]=first.events
  assert.notEqual(event.event_id,next.event_id)
  assert.equal(event.previous_id,null)
  assert.equal(next.previous_id,event.event_id)
  assert.deepEqual(first.events.map(r=>[r.event_no,r.version,r.kind]),[[1,1,'fact'],[2,1,'version']])
  const retry=ctx()
  assert.deepEqual(await operate(run,retry,'submit',command),response)
  const replay=await trace(reader,retry.requestId,true)
  assert.equal(replay.events.length,0)
  assert.equal(replay.audit[1].fact_id,response.factId)

  const denied={...ctx(),authorize:async()=>false}
  await assert.rejects(operate(run,denied,'submit',payload()),{statusCode:403})
  const failed=ctx()
  // Force a failure after the fact and events have been written inside the transaction.
  await owner.query('alter table operation_receipt add constraint simulated_fault check(false) not valid')
  await assert.rejects(operate(run,failed,'submit',{...payload(),version:1}),{code:'23514'})
  await owner.query('alter table operation_receipt drop constraint simulated_fault')
  for(const [request,outcome] of [[denied,'denied'],[failed,'fault']]){
    const observed=await trace(reader,request.requestId,true)
    assert.equal(observed.events.length,0)
    assert.equal(observed.audit[1].outcome,outcome)
    assert.equal(observed.audit[1].fact_id,null)
    assert.equal(observed.log[1].outcome,outcome)
    assert.doesNotMatch(JSON.stringify(observed),/private-text|simulated_fault|SQL|password/i)
  }
  const state=await owner.query(`select version,(select count(*)::int from operation_receipt) receipts,
    (select count(*)::int from operation_event) events,(select count(*)::int from operation_fact) facts from object_version`)
  assert.deepEqual(state.rows[0],{version:1,receipts:1,events:2,facts:1})
  const second=ctx()
  await operate(run,second,'submit',{...payload(),version:1})
  const following=await trace(reader,second.requestId,true)
  assert.equal(following.events[0].previous_id,next.event_id)
  assert.equal(following.events[0].event_no,3)

  const change=ctx()
  await authorizationChange(audit,change,randomUUID(),'revoke')
  assert.equal((await trace(reader,change.requestId,true)).changes[0].change_type,'revoke')
  await assert.rejects(trace(reader,change.requestId,false),/DENIED/)
  await assert.rejects(trace(run,change.requestId,true),{code:'42501'})
  for(const table of ['request_audit','authorization_audit','runtime_log']){
    for(const client of [run,reader,audit]){
      for(const sql of ['delete from '+table,'update '+table+' set request_id=gen_random_uuid()'])
        await assert.rejects(client.query(sql),{code:'42501'})
    }
    await assert.rejects(run.query('insert into '+table+' default values'),{code:'42501'})
  }
  await writeFile(join(db.files,'v1.bin'),'version one')
  await db.disconnect()
  const point=await capture(db.admin,db.target,db.files)
  const restored=await restore(db.admin,point)
  const recovered=await db.connect(restored.target,'qms_audit_reader')
  assert.deepEqual(await trace(recovered,success.requestId,true),first)
  assert.deepEqual(await trace(recovered,second.requestId,true),following)
  assert.equal((await trace(recovered,denied.requestId,true)).audit[1].outcome,'denied')
  assert.equal((await trace(recovered,failed.requestId,true)).log[1].outcome,'fault')
  const restoredOwner=await db.connect(restored.target,'qms_migrate')
  const restoredRun=await db.connect(restored.target,'qms_run')
  const restoredAudit=await db.connect(restored.target,'qms_audit_writer')
  const badInput={...ctx(),audit:restoredAudit},badResult={...ctx(),audit:restoredAudit}
  await assert.rejects(operate(restoredRun,badInput,'lookup',{}),{statusCode:400})
  await restoredOwner.query("update operation_receipt set result='{}' where request_key=$1",[command.key])
  await assert.rejects(operate(restoredRun,badResult,'lookup',
    {key:command.key,operation:command.operation}),{statusCode:500})
  assert.equal((await trace(recovered,badInput.requestId,true)).audit[1].outcome,'denied')
  assert.equal((await trace(recovered,badResult.requestId,true)).audit[1].outcome,'fault')
  t.diagnostic(JSON.stringify({success:success.requestId,denied:denied.requestId,fault:failed.requestId,
    events:first.events.map(r=>r.event_id),afterRollback:state.rows[0]}))
})
