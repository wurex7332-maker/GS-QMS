import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {database} from './database.js'
import {scripts,migrate} from '../dist/data.js'

test('QE-06 upgrade rollback, reentry and retained closed issue and grants',async t=>{
  const {owner,target,run}=await database(t)
  const all=await scripts()
  const position=all.findIndex(s=>s.name.endsWith('_qe_void.sql'))
  assert.ok(position>0)
  const prior=all.slice(0,position),next=all[position]
  await migrate(owner,target,prior)
  const query=(sql,...params)=>owner.query(sql,params)
  const project=id(),issue=id(),phase=id(),batch=id(),actor=id(),account=id(),binding=id(),role=id()
  await query("insert into directory_import values($1,$2,$3,'a','b','c',1,1,0)",batch,id(),actor)
  await query("insert into directory_person values($1,'TEST','A','虚构测试员',$2)",actor,batch)
  await query("insert into auth_account(id,person,phone,secret,enabled,binding) values($1,$2,'10000000000',$3,true,$4)",account,actor,id(),binding)
  const original={id:role,profile:'qe',name:'测试',version:1,defaults:[],features:[{area:'projects',ops:['view']},{area:'issues',ops:['view','edit']}],
    members:[{person:actor,account,binding,limit:[],until:null}]}
  await query('insert into role_template values ($1,$2)',role,original)
  await query("insert into identity_ref(id,name) values ($1,'试用项目')",project)
  await query('insert into qe_project(id,version,body) values($1,1,$2)',project,
    {id:project,version:1,current:0,models:[{id:id(),name:'甲'}],categories:['组装'],phases:[{id:phase,name:'FOT'}]})
  await query('insert into qe_phase_ref values($1,$2)',project,phase)
  await query('insert into qe_issue(id,project,number,version,occurrence,closed_at) values($1,$2,1,4,0,now())',issue,project)
  await query('insert into qe_occurrence values($1,$2,0,1,$3)',project,issue,phase)
  await query(`insert into qe_issue_event(request_id,actor,account,author,request_key,digest,role_id,role_version,
    project,project_version,phase,issue,ordinal,version,action,snapshot,receipt)
    values($1,$2,$3,'测试员',$4,'test',$5,1,$6,1,$7,$8,0,1,'create',$9,'{}')`,
    id(),actor,account,id(),role,project,phase,issue,{description:'旧问题'})
  const snapshot=async()=> (await query('select i.*,to_jsonb(e) source,r.body from qe_issue i join qe_issue_event e on e.issue=i.id join role_template r on e.role_id=r.id')).rows
  const before=await snapshot()
  assert.equal(before.length,1)
  const log=async()=> (await query('select * from migration_log order by name')).rows
  const old=await log()
  await assert.rejects(migrate(owner,target,[...prior,{...next,sql:next.sql+'\nselect 1/0;'}]),{code:'22012'})
  assert.deepEqual(await log(),old)
  assert.equal((await query("select to_regclass('qe_issue_void') as table_id")).rows[0].table_id,null)
  assert.deepEqual(await snapshot(),before)
  await migrate(owner,target,[...prior,next])
  const after=await log()
  assert.equal(after.length,position+1)
  assert.deepEqual(after.slice(0,-1),old)
  await migrate(owner,target,[...prior,next])
  assert.deepEqual(await log(),after)
  assert.deepEqual(await snapshot(),before)
  assert.equal((await run.query('select * from qe_effective_issue')).rowCount,1)
  assert.equal((await run.query('select * from qe_issue_void')).rowCount,0)
  await assert.rejects(run.query('delete from qe_issue_void where false'),{code:'42501'})
  await assert.rejects(run.query("update qe_issue_void set reason='test' where false"),{code:'42501'})
})
