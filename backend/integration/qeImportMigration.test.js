import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {database} from './database.js'
import {scripts,migrate} from '../dist/data.js'

test('QE-07 026 upgrade, transactional abort, retained issue and reentry',async t=>{
  const {owner,target,run}=await database(t)
  const scriptsAll=await scripts()
  const i=scriptsAll.findIndex(v=>v.name==='027_qe_import.sql')
  assert.equal(i,26)
  const prior=scriptsAll.slice(0,i),next=scriptsAll[i]
  await migrate(owner,target,prior)
  const id=randomUUID(),issue=randomUUID()
  await owner.query("insert into identity_ref(id,name) values ($1,'历史测试')",[id])
  await owner.query("insert into qe_project(id,version,body) values($1,1,'{}')",[id])
  await owner.query("insert into qe_issue(id,project,number,version,occurrence) values($1,$2,5,1,0)",[issue,id])
  const rows=async sql=>(await owner.query(sql)).rows
  const log=()=>rows('select * from migration_log order by name')
  const before=await log(),old=await rows('select * from qe_issue')
  await assert.rejects(migrate(owner,target,[...prior,{...next,sql:next.sql+'\nselect 1/0;'}]),{code:'22012'})
  assert.deepEqual(await log(),before)
  assert.equal((await rows("select to_regclass('qe_import_batch') t"))[0].t,null)
  await migrate(owner,target,[...prior,next])
  const after=await log()
  assert.equal(after.length,27)
  assert.deepEqual(after.slice(0,-1),before)
  await migrate(owner,target,[...prior,next])
  assert.deepEqual(await log(),after)
  assert.deepEqual(await rows('select * from qe_issue'),old)
  for(const table of ['qe_import_batch','qe_import_row','qe_import_image','qe_import_link']){
    assert.equal((await run.query('select * from '+table)).rowCount,0)
    await assert.rejects(run.query('delete from '+table+' where false'),{code:'42501'})
  }
})
