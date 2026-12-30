import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {flowInput,options} from '../src/flow01Contract.ts'
import {eligibleOperator,resolveSeats,signingGrant,planAction} from '../src/flow01Rules.ts'

const paper={site:'A',code:'AX-07',supplierId:id()}
const operator=id(),batch=id(),report=id()
const current={handler:operator,batch,report,version:0,decision:'不合格',paper,settled:false}
const inspection=(ops,profile='iqc')=>({profile,id:id(),version:1,until:null,defaults:[],limit:[],
  features:[{area:'ledger',ops},{area:'templates',ops:['view']}]})
const worker=inspection(['view','inspect','takeDraft'])
const leader=inspection(['view','paperStart','transferDraft'],'leader')
const sites=[worker,leader].map(g=>({code:'A',name:'虚构厂',role_id:g.id}))
const seat=(profile,person=id())=>{
  const role={...inspection([],profile),features:[{area:'reports',ops:['view','sign']}]}
  return {profile,person,account:id(),binding:id(),name:profile,role:role.id,assignment:id(),grant:role}
}
const key=id()+'.'+id()
const deny=n=>({authStatus:n})

test('FLOW-01 requires the current operator and inspection authority on one scoped role',()=>{
  const wrong=inspection(['view','inspect'])
  assert.equal(eligibleOperator([leader,wrong],sites,paper,'self'),undefined)
  assert.equal(eligibleOperator([{...worker,limit:['item:other']}],sites,paper,'request'),undefined)
  assert.equal(eligibleOperator([{...worker,until:'2000-01-01T00:00:00Z'}],sites,paper,'self'),undefined)
  assert.equal(eligibleOperator([worker],sites,paper,'self'),worker)
  assert.equal(eligibleOperator([{...worker,profile:'leader'}],sites,paper,'request').id,worker.id)
  const action={kind:'self',result:'接受入库',note:''}
  assert.throws(()=>planAction(current,id(),0,action),deny(403))
  assert.throws(()=>planAction({...current,decision:'合格'},operator,0,action),deny(409))
  assert.throws(()=>planAction({...current,settled:true},operator,0,action),deny(409))
  assert.throws(()=>planAction(current,operator,1,action),deny(409))
})

test('FLOW-01 only the four IQC outcomes can take effect, with an optional note and no self-task',()=>{
  assert.deepEqual([...options],['接受入库','加工','挑选','退货'])
  for(const result of options){
    const cmd=flowInput.parse({key,report,expected:0,intent:{kind:'self',result,note:''}})
    const next=planAction(current,operator,0,cmd.intent)
    assert.equal(next.effective,result)
    assert.equal(next.handler,operator)
    assert.equal(next.status,'待贴标')
    assert.equal(current.decision,'不合格')
  }
  for(const intent of [{kind:'self',result:'特采',note:''},{kind:'request',reason:'',person:id()},{kind:'later'}])
    assert.equal(flowInput.safeParse({key,report,expected:0,intent}).success,false)
  assert.equal(planAction(current,operator,0,{kind:'request',reason:'',roster:'a'.repeat(64)}).status,'待签核')
})

test('FLOW-01 handoff must be explicit and eligible, never by group visibility alone',()=>{
  assert.equal(eligibleOperator([leader],sites,paper,'take'),undefined)
  assert.equal(eligibleOperator([inspection(['view','takeDraft'])],sites,paper,'take'),undefined)
  assert.equal(eligibleOperator([{...worker,features:[{area:'ledger',ops:['view','inspect']}]}],sites,paper,'take'),undefined)
  const recipient=id()
  assert.equal(planAction(current,recipient,0,{kind:'take'}).handler,recipient)
  assert.throws(()=>planAction(current,operator,0,{kind:'take'}),deny(409))
})

test('FLOW-01 one valid designated person per seat; no fallback on missing, duplicate, expired or mixed grants',()=>{
  const e=seat('engineering'),q=seat('qe')
  assert.deepEqual(resolveSeats([q,e]),[e,q])
  for(const rows of [[],[e],[e,q,seat('qe')],[e,{...q,person:e.person}],[e,null]])
    assert.throws(()=>resolveSeats(rows),deny(409))
  assert.ok(signingGrant(q.grant,q,current))
  assert.ok(signingGrant({...q.grant,limit:['supplier:'+paper.supplierId],defaults:['item:ax-07']},q,current))
  for(const patch of [{profile:'leader'},{limit:['supplier:'+id()]},{defaults:['item:other']},
      {until:'2000-01-01T00:00:00Z'},{id:id()},{features:[{area:'reports',ops:['view']}]}])
    assert.equal(signingGrant({...q.grant,...patch},q,current),false)
})
