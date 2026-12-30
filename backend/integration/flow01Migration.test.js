import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {database} from './database.js'
import {migrate,scripts} from '../dist/data.js'

test('FLOW-01 019 to 020 preserves prior unhandled reports, roles and source data on failure and reapply',async t=>{
  const {owner,run,target}=await database(t)
  const all=await scripts(),prior=all.slice(0,19)
  const next=all[19]
  assert.equal(next.name,'020_iqc_flow.sql')
  await migrate(owner,target,prior)
  const [person,role,account,start,batch,report,imported]=Array.from({length:7},()=>randomUUID())
  const insert=(sql,...params)=>owner.query(sql,params)
  await insert("insert into directory_import values($1,$2,$3,'a','b','c',1,1,0)",imported,randomUUID(),person)
  await insert("insert into directory_person values($1,'TEST','A','虚构检验员',$2)",person,imported)
  await insert("insert into auth_account(id,person,phone,secret) values($1,$2,'10000000001',$3)",account,person,randomUUID())
  await insert("insert into role_template values($1,$2)",role,{id:role,name:'旧版测试角色'})
  await insert("insert into iqc_site values ('X','试用厂')")
  await insert("insert into iqc_calendar values (1,'{}',$1,$2,'虚构组长')",randomUUID(),person)
  const paper={site:'X',code:'F-20',number:'BEFORE',lot:'LOT-0',supplierId:null}
  await insert(`insert into iqc_paper_start
    (id,site,number,body,actor,author,account,started,due,zone,calendar,closed)
    values ($1,'X','BEFORE',$2,$3,'虚构检验员',$4,now(),now()+interval '2 days','Asia/Shanghai',1,'saved')`,
    start,paper,person,account)
  await insert("insert into iqc_batch values ($1,'X','BEFORE',$2,$3)",batch,start,person)
  await insert(`insert into iqc_initial_report
    (id,batch,draft_version,snapshot,conclusion,handoff,actor,account,inspector,role_id,role_version,request_id)
    values ($1,$2,0,$3,'不合格','待处置',$4,$5,'虚构检验员',$6,1,$7)`,
    report,batch,{paper,values:['0.0100','0']},person,account,role,randomUUID())
  const before=async()=> (await owner.query(`select r.*,b.saved,s.started,s.due,g.body from iqc_initial_report r
    join iqc_batch b on r.batch=b.id join iqc_paper_start s on b.start_id=s.id join role_template g on g.id=r.role_id`)).rows
  const snapshot=await before()
  assert.equal(snapshot.length,1)
  await assert.rejects(migrate(owner,target,[...prior,{...next,sql:next.sql+'\nselect 1/0;'}]),{code:'22012'})
  assert.equal((await owner.query("select to_regclass('iqc_flow_task') as t")).rows[0].t,null)
  assert.deepEqual(await before(),snapshot)
  await migrate(owner,target,[...prior,next])
  await migrate(owner,target,[...prior,next])
  assert.deepEqual(await before(),snapshot)
  for(const table of ['iqc_flow_duty','iqc_flow_event','iqc_flow_task','iqc_flow_receipt','iqc_flow_link'])
    assert.equal((await run.query('select * from '+table)).rowCount,0)
  await assert.rejects(run.query("update iqc_flow_duty set active=true"),{code:'42501'})
  await assert.rejects(run.query('delete from iqc_flow_event'),{code:'42501'})
})
