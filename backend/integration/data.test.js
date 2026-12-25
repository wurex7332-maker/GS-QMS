import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFile,readFile } from 'node:fs/promises'
import { database } from './database.js'
import { migrate, transaction, identity, snapshot, scripts } from '../dist/data.js'
import { capture, restore } from '../dist/recovery.js'

test('empty db, upgrade, roles, rollback and offline recovery',async t=>{
  const db=await database(t)
  const {target,owner,run,admin,files}=db
  const sql=await scripts()
  const fresh=await db.create()
  await migrate(fresh.owner,fresh.target,sql)
  await assert.rejects(migrate(run,target,sql),/迁移权限/)
  await assert.rejects(migrate(owner,fresh.target,sql),/迁移权限/)
  await migrate(owner,target,sql.slice(0,1))
  const a=identity('同名'),b=identity('同名')
  await run.query('insert into identity_ref values ($1,$2),($3,$4)',[a.id,a.name,b.id,b.name])
  await migrate(owner,target,sql)
  const history=async client=>(await client.query('select name,digest from migration_log order by name')).rows
  assert.deepEqual(await history(owner),await history(fresh.owner))
  await assert.rejects(migrate(owner,target,[{...sql[0],sql:sql[0].sql+' -- changed'},...sql.slice(1)]),/校验/)
  await assert.rejects(run.query('delete from migration_log'),{code:'42501'})
  await assert.rejects(run.query('create table forbidden(id int)'),{code:'42501'})
  const saved=snapshot(a,'paper','S01')
  await run.query('insert into original_ref(subject,original,source,source_code) values ($1,$2,$3,$4)',[saved.id,saved.original,saved.source,saved.code])
  await run.query("update identity_ref set name='新名' where id=$1",[a.id])
  const read=async client=>(await client.query('select name,original,source_code from identity_ref left join original_ref on subject=id order by id')).rows
  const before=await read(run)
  assert.equal(before.length,2)
  assert.deepEqual(before.find(r=>r.original),{name:'新名',original:'同名',source_code:'S01'})
  await assert.rejects(run.query("update original_ref set original='changed'"),{code:'42501'})
  for(const conflict of [true,false]){
    await assert.rejects(transaction(run,async client=>{
      await client.query("update identity_ref set name='未提交'")
      if(conflict) await client.query('insert into identity_ref select * from identity_ref')
      else throw Error('abort')
    }),conflict?{code:'23505'}:/abort/)
    assert.deepEqual(await read(owner),before)
  }
  const bad={name:String(sql.length+1).padStart(3,'0')+'_broken.sql',sql:'create table partial(id int); select 1/0'}
  await assert.rejects(migrate(owner,target,[...sql,bad]),{code:'22012'})
  assert.equal((await run.query("select to_regclass('partial') as result")).rows[0].result,null)
  assert.equal((await history(owner)).length,sql.length)
  await writeFile(join(files,'v1.bin'),'version one')
  await db.disconnect()
  const point=await capture(admin,target,files)
  const changed=await db.connect(target,'qms_run')
  await changed.query("update identity_ref set name='之后'")
  await writeFile(join(files,'v1.bin'),'later')
  const restored=await restore(admin,point)
  const reader=await db.connect(restored.target,'qms_run')
  assert.deepEqual(await read(reader),before)
  assert.notDeepEqual(await read(changed),before)
  assert.equal(await readFile(join(restored.files,'v1.bin'),'utf8'),'version one')
  await writeFile(join(point.files,'v1.bin'),'broken')
  await assert.rejects(restore(admin,point),/校验/)
  t.diagnostic(JSON.stringify({migrations:sql.length,point:point.target.name,versions:point.manifest}))
})

test('recovery cannot read directories outside the current fixture',async t=>{
  const db=await database(t)
  await db.disconnect()
  await assert.rejects(capture(db.admin,db.target,process.cwd()),/附件目录不符/)
})
