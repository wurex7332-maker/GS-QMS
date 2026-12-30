import {randomUUID as id} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {handleFlow02} from '../src/flow02Service.ts'

// P0 adapter for a single serialized application transaction. Real locking,
// constraints and rollback need the post-integration PostgreSQL suite.
function fixture(){
  const report=id(),source=id(),batch=id(),rule='FLOW-02/v1'
  const paper={site:'A',code:'Z-1',supplierId:id()}
  const actor=profile=>({person:id(),account:id(),name:profile,epoch:id(),restricted:false})
  const eng=actor('engineering'),qe=actor('qe')
  const pins=[eng,qe].map(a=>({assignment:id(),role:id(),person:a.person,account:a.account,binding:id(),profile:a.name}))
  const duties=pins.map(p=>({...p,seat:p.profile,duty:p.assignment}))
  const votes=[],receipts=new Map()
  const current={rule,active:rule,id:report,paper,batch,actor:id(),decision:'不合格',duties}
  const rows=(sql,args)=>{
    if(sql.includes('pg_advisory_xact_lock'))return []
    if(sql.includes('select binding from auth_account'))return pins.filter(p=>p.account===args[0])
    if(sql.includes('from role_template'))return revoked?[]:pins.map(p=>({body:{
      id:p.role,name:p.profile,profile:p.profile,version:1,features:[{area:'reports',ops:['view','sign']}],
      defaults:[],members:[{person:p.person,account:p.account,binding:p.binding,limit:[],until:null}]
    }}))
    if(sql.includes('from iqc_sign_receipt'))return [receipts.get(args[2])].filter(Boolean)
    if(sql.includes('from iqc_reading_feed')||sql.includes('from iqc_reading_alert'))return []
    if(sql.includes('from iqc_initial_report'))return [current]
    if(sql.includes('from iqc_flow_task'))return pins
    if(sql.includes('from iqc_flow_duty'))return pins.filter(p=>p.profile===args[0])
    if(sql.includes('from iqc_sign_vote'))return votes
    if(sql.includes('insert into iqc_sign_vote')){
      const [source,seat,rule,person,account,author,,result,note,requestId,first,effective,basis]=args
      votes.push({source,seat,rule,person,account,author,result,note,requestId,first,effective,basis,at:new Date()})
      return []
    }
    if(sql.includes('insert into iqc_sign_receipt')){
      const [person,account,key,digest,requestId]=args
      receipts.set(key,{...votes.find(v=>v.requestId===requestId),report,digest,requestId,person,account})
      return []
    }
    throw Error('unexpected query '+sql.slice(0,60))
  }
  const db={query:async(sql,args)=>({rows:rows(sql,args)})}
  let revoked=false
  const cmd=(a,result)=>({key:a.epoch+'.'+id(),report,source,seat:a.name,rule,result})
  const send=(a,data,action='flowSign')=>handleFlow02(db,a,action,data,id(),'')
  return {eng,qe,cmd,send,votes,receipts,current,revoke:()=>{revoked=true}}
}

test('FLOW-02 a lost response replays only its original receipt, with no second opinion or duplicate outcome',async()=>{
  const {eng,qe,send,cmd,votes,revoke}=fixture()
  const first=cmd(qe,'挑选')
  const a=await send(qe,first)
  assert.equal(a.waiting,'engineering')
  assert.equal(a.effective,null)
  await assert.rejects(send(qe,{...first,result:'退货'}),{authStatus:409})
  await assert.rejects(send(qe,cmd(qe,'加工')),{authStatus:409})
  const b=await send(eng,cmd(eng,'退货'))
  assert.equal(b.effective,'挑选')
  assert.equal(b.waiting,null)
  assert.deepEqual(await send(qe,first),a)
  const check=()=>send(qe,{key:first.key,cancel:false},'flowSignReceipt')
  assert.deepEqual(await check(),a)
  assert.equal(votes.length,2)
  assert.equal(votes[1].first,a.requestId)
  revoke()
  await assert.rejects(check(),{authStatus:403})
  await assert.rejects(send(qe,first),{authStatus:403})
})

test('FLOW-02 cancellation seals an unknown key, stale rule and revoked seats cannot append',async()=>{
  const {eng,qe,cmd,send,votes,current,revoke}=fixture()
  const first=cmd(eng,'特采')
  const receipt=cancel=>send(eng,{key:first.key,cancel},'flowSignReceipt')
  assert.equal((await receipt(false)).state,'unknown')
  assert.equal((await receipt(true)).state,'void')
  await assert.rejects(send(eng,first),{authStatus:409})
  assert.equal(votes.length,0)
  await send(eng,cmd(eng,'特采'))
  current.active='FLOW-02/v2'
  await assert.rejects(send(qe,cmd(qe,'特采')),{authStatus:409})
  current.active=current.rule
  revoke()
  await assert.rejects(send(qe,cmd(qe,'特采')),{authStatus:403})
  assert.equal(votes.length,1)
})

test('FLOW-02 scoped reading excludes the current report; signing or loss of duty closes linked lookups',async()=>{
  const {eng,qe,cmd,send,votes,revoke}=fixture()
  const {seat,source,report}=cmd(eng,'特采')
  const task={seat,source,report}
  const lookup=()=>send(eng,task,'flowSignLookup')
  const data=await lookup()
  assert.deepEqual(data.history,[])
  assert.deepEqual(data.entries,[])
  await assert.rejects(send(eng,{...task,id:report},'flowSignReport'),{authStatus:403})
  assert.equal(votes.length,0)
  await send(eng,cmd(eng,'特采'))
  await assert.rejects(lookup(),{authStatus:409})
  const status=await send(qe,{...task,seat:'qe'},'flowSignStatus')
  assert.deepEqual(status.waiting,['qe'])
  assert.equal(status.opinions[0].result,'特采')
  assert.equal(status.effective,null)
  revoke()
  await assert.rejects(send(qe,{...task,seat:'qe'},'flowSignLookup'),{authStatus:403})
})
