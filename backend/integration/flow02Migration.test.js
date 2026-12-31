import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {database} from './database.js'
import {scripts,migrate,transaction} from '../dist/data.js'
import {handleFlow02} from '../dist/flow02Service.js'

test('FLOW-02 021 to 022: existing referral, concurrent seats, replay, revocation and single next task',async t=>{
  const {owner,run,target,connect}=await database(t)
  const all=await scripts()
  const prior=all.slice(0,21),next=all[21]
  assert.equal(next.name,'022_iqc_sign.sql')
  await migrate(owner,target,prior)
  const second=await connect(target,'qms_run')
  const insert=(sql,...params)=>owner.query(sql,params)
  const sender=id(),imported=id(),report=id(),batch=id(),source=id(),start=id()
  await insert("insert into directory_import values($1,$2,$3,'a','b','c',3,3,0)",imported,id(),sender)
  const actors=[]
  for(const profile of ['iqc','engineering','qe']){
    const person=actors.length?id():sender,account=id(),binding=id(),role=id(),name='虚构'+profile
    await insert("insert into directory_person values($1,$2,'A',$3,$4)",person,profile,name,imported)
    await insert('insert into auth_account(id,person,phone,secret,enabled,binding) values ($1,$2,$3,$4,true,$5)',
      account,person,'1000000000'+actors.length,id(),binding)
    await insert('insert into role_template values ($1,$2)',role,{id:role,name,profile,version:1,defaults:[],
      members:[{person,account,binding,limit:[],until:null}],features:[{area:'reports',ops:profile==='iqc'?['view']:['view','sign']}]})
    actors.push({person,account,binding,role,name,epoch:id(),restricted:false,profile})
  }
  const [iqc,eng,qe]=actors
  await insert("insert into iqc_site values ('X','虚构甲厂')")
  await insert("insert into iqc_calendar values (1,'{}',$1,$2,'虚构人员')",id(),sender)
  const paper={site:'X',code:'Z-1',number:'P-01',lot:'L-01',supplierId:null}
  await insert(`insert into iqc_paper_start
    (id,site,number,body,actor,author,account,started,due,zone,calendar,closed)
    values ($1,'X','P-01',$2,$3,'虚构检验员',$4,now(),now()+interval '2 days','Asia/Shanghai',1,'saved')`,
    start,paper,sender,iqc.account)
  await insert("insert into iqc_batch values ($1,'X','P-01',$2,$3)",batch,start,sender)
  await insert(`insert into iqc_initial_report
    (id,batch,draft_version,snapshot,conclusion,handoff,actor,account,inspector,role_id,role_version,request_id)
    values ($1,$2,0,$3,'不合格','待处置',$4,$5,'虚构检验员',$6,1,$7)`,report,batch,{paper},sender,iqc.account,iqc.role,id())
  await insert(`insert into iqc_flow_event(report,version,action,prior,actor,account,author,role_id,role_version,note,request_id)
    values ($1,1,'request',$2,$2,$3,'虚构检验员',$4,1,'',$5)`,report,sender,iqc.account,iqc.role,source)
  for(const a of [eng,qe]){
    const duty=id()
    await insert(`insert into iqc_flow_duty(id,seat,site,code_key,person,account,binding,role_id,active,valid_from)
      values($1,$2,'X','z-1',$3,$4,$5,$6,true,now())`,duty,a.profile,a.person,a.account,a.binding,a.role)
    await insert(`insert into iqc_flow_task(report,source,seat,duty,person,account,binding,name,role_id,role_version)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,1)`,report,source,a.profile,duty,a.person,a.account,a.binding,a.name,a.role)
  }
  const snapshot=async()=> (await owner.query('select r.*,t.* from iqc_initial_report r join iqc_flow_task t on r.id=t.report order by t.seat')).rows
  const before=await snapshot()
  assert.equal(before.length,2)
  await assert.rejects(migrate(owner,target,[...prior,{...next,sql:next.sql+'\nselect 1/0;'}]),{code:'22012'})
  assert.equal((await owner.query("select to_regclass('iqc_sign_vote') as t")).rows[0].t,null)
  assert.deepEqual(await snapshot(),before)
  await migrate(owner,target,[...prior,next])
  await migrate(owner,target,[...prior,next])
  assert.deepEqual(await snapshot(),before)
  assert.equal((await owner.query('select * from iqc_sign_round')).rowCount,1)
  await assert.rejects(run.query('delete from iqc_sign_round'),{code:'42501'})
  // Exercise current handlers only after upgrading the preserved 022 fixture.
  const prePurchase=all.slice(0,23),purchase=all[23]
  assert.equal(purchase.name,'024_iqc_purchase.sql')
  await migrate(owner,target,prePurchase)
  await assert.rejects(migrate(owner,target,[...prePurchase,{...purchase,sql:purchase.sql+'\nselect 1/0;'}]),{code:'22012'})
  assert.equal((await owner.query("select to_regclass('iqc_purchase_event') as t")).rows[0].t,null)
  assert.deepEqual(await snapshot(),before)
  const withPurchase=all.slice(0,24),labels=all[24]
  await migrate(owner,target,withPurchase)
  assert.equal(labels.name,'025_iqc_labels.sql')
  await assert.rejects(migrate(owner,target,[...withPurchase,{...labels,sql:labels.sql+'\nselect 1/0;'}]),{code:'22012'})
  assert.equal((await run.query("select to_regclass('iqc_label_event') as t")).rows[0].t,null)
  assert.deepEqual(await snapshot(),before)
  await migrate(owner,target,all)
  await migrate(owner,target,all)
  assert.equal((await run.query('select * from iqc_label_state')).rowCount,1)
  await assert.rejects(run.query('delete from iqc_label_event'),{code:'42501'})
  assert.deepEqual(await snapshot(),before)
  await assert.rejects(run.query('delete from iqc_purchase_event'),{code:'42501'})
  const cmd=a=>({report,source,seat:a.profile,key:a.epoch+'.'+id(),result:a===eng?'退货':'挑选',rule:'FLOW-02/v1'})
  const invoke=(db,a,data,kind='flowSign')=>transaction(db,()=>handleFlow02(db,a,kind,data,id(),''))
  const e=cmd(eng),q=cmd(qe)
  const task={source,report,seat:qe.profile}
  assert.deepEqual((await invoke(run,qe,task,'flowSignStatus')).waiting,['engineering','qe'])
  assert.deepEqual((await invoke(run,qe,task,'flowSignLookup')).history,[])
  assert.deepEqual((await invoke(run,qe,task,'flowSignSummary')).items,[])
  await assert.rejects(transaction(run,async()=>{
    await handleFlow02(run,eng,'flowSign',e,id(),'')
    throw Error('intentional abort')
  }),/intentional abort/)
  assert.equal((await owner.query('select * from iqc_sign_vote')).rowCount,0)
  assert.equal((await owner.query('select * from iqc_sign_receipt')).rowCount,0)
  const both=await Promise.all([invoke(run,eng,e),invoke(second,qe,q)])
  assert.equal(both.filter(r=>r.effective==='挑选').length,1)
  assert.equal(both.filter(r=>r.effective===null).length,1)
  assert.deepEqual(await invoke(run,qe,q),both[1])
  assert.deepEqual(await invoke(run,eng,{key:e.key,cancel:false},'flowSignReceipt'),both[0])
  await assert.rejects(invoke(run,eng,cmd(eng)),{authStatus:409})
  assert.equal((await owner.query('select * from iqc_sign_vote')).rowCount,2)
  assert.equal((await owner.query('select * from iqc_sign_receipt')).rowCount,2)
  assert.deepEqual((await run.query('select handler,effective from iqc_sign_due')).rows,[{handler:sender,effective:'挑选'}])
  await assert.rejects(run.query('delete from iqc_sign_vote'),{code:'42501'})
  assert.equal((await run.query('select progress from iqc_sign_progress')).rows[0].progress,'待贴标')
  await owner.query("update iqc_flow_duty set active=false where seat='qe'")
  await assert.rejects(invoke(run,qe,q),{authStatus:403})
  assert.equal((await owner.query('select * from iqc_sign_due')).rowCount,1)
})
