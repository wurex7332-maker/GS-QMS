import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {mayReadOpinions} from '../src/initialAccess.ts'
import {flow02Api,advice} from '../src/flow02Contract.ts'
import {requireSigner,planSignature,checkReplay} from '../src/flow02Rules.ts'

const report=id(),source=id(),batch=id(),rule='FLOW-02/v1'
const context={paper:{site:'A',code:'P-71',supplierId:id()},report,batch}
const operator=profile=>({profile,person:id(),account:id(),binding:id(),assignment:id(),role:id(),name:profile})
const eng=operator('engineering'),qe=operator('qe')
const role={id:eng.role,profile:eng.profile,version:2,until:null,limit:['item:p-71'],defaults:[],
  features:[{area:'reports',ops:['view','sign']}]}
const cmd={source,report,seat:'engineering',rule,result:'加工',note:'  试装  ',key:id()+'.'+id()}
const denied={authStatus:403},conflict={authStatus:409}

test('FLOW-02 opinions follow the exact duty or authorized direct fields, never just a linked record',()=>{
  const person=eng.person,actor={person,account:eng.account}
  const doc={id:report,batch,paper:context.paper,actor:id(),duties:[],decision:'不合格'}
  const allowed=(profile,rel)=>mayReadOpinions(actor,[{...role,profile}],{...doc,
    access:{area:'reports',formal:true,keys:['document:'+report],fields:{},relations:{[person]:{[profile]:rel}}}})
  for(const profile of ['qe','iqc','leader','supervisor'])assert.equal(allowed(profile,['linked']),false)
  assert.equal(allowed('design',['responsible']),false)
  assert.equal(allowed('design',['responsible','opinion']),true)
  assert.equal(allowed('production',['responsible','opinion']),false)
  assert.equal(allowed('leader',['team']),true)
  assert.equal(mayReadOpinions(actor,[{...role,profile:'iqc'}],{...doc,actor:person}),true)
  const assigned={person,account:actor.account,role:role.id,seat:'qe'}
  assert.equal(mayReadOpinions(actor,[{...role,profile:'qe'}],{...doc,duties:[assigned]}),true)
  assert.equal(mayReadOpinions({...actor,account:id()},[{...role,profile:'qe'}],{...doc,duties:[assigned]}),false)
})
const vote=(s,result)=>({seat:s.profile,person:s.person,rule,result})
const plan=(who,result,prior=[],version=rule)=>planSignature(who,{...cmd,seat:who.profile,result},prior,version)

test('FLOW-02 signs only a pinned seat, opinion optional; no browser-supplied facts',()=>{
  const parse=flow02Api.flowSign.input
  assert.deepEqual(advice,['特采','加工','挑选','退货'])
  assert.equal(parse.parse({...cmd,note:undefined}).note,'')
  assert.equal(parse.parse(cmd).note,cmd.note)
  for(const extra of [{result:'接受入库'},{seat:'iqc'},{person:id()},{at:'now'},{effective:'特采'},{note:'文'.repeat(2001)}])
    assert.equal(parse.safeParse({...cmd,...extra}).success,false)
})

test('FLOW-02 requires the same account, current nomination and a single live, scoped sign + view role',()=>{
  const check=(who=eng,roles=[role],seats=[eng,qe],active=[eng])=>
    requireSigner(who,cmd,context,seats,active,roles)
  assert.equal(check().grant.id,role.id)
  for(const fields of [{person:id()},{account:id()},{restricted:true}])
    assert.throws(()=>check({...eng,...fields}),denied)
  for(const fields of [{until:'2000-01-01T00:00:00Z'},{id:id()},{profile:'qe'},{defaults:['supplier:'+id()]},{limit:['item:other']}])
    assert.throws(()=>check(eng,[{...role,...fields}]),denied)
  const grant=op=>({...role,features:[{area:'reports',ops:[op]}]})
  assert.throws(()=>check(eng,[grant('view'),{...grant('sign'),id:id()}]),denied)
  assert.throws(()=>check(eng,[role],[eng,{...qe,person:eng.person}]),conflict)
  for(const active of [[],[eng,eng],[{...eng,binding:id()}],[{...eng,assignment:id()}],
    [{...eng,expires:new Date(0)}]])
    assert.throws(()=>check(eng,[role],[eng,qe],active))
})

test('FLOW-02 first signature never takes effect; both orders, all outcomes produce one QE result',()=>{
  for(const [first,last] of [[eng,qe],[qe,eng]])for(const a of advice)for(const b of advice){
    const prior=[vote(first,a)]
    assert.deepEqual(plan(first,a),{effective:null,waiting:last.profile,basis:null})
    const final=plan(last,b,prior)
    assert.equal(final.effective,first===qe?a:b)
    assert.equal(final.basis,a===b?'双方一致':'意见分歧，按 QE 意见')
    assert.equal(final.waiting,null)
    assert.deepEqual(prior,[vote(first,a)])
    assert.throws(()=>plan(last,b,[...prior,vote(last,b)]),conflict)
  }
})
test('FLOW-02 cannot sign twice, sign for the other seat or mix rule revisions',()=>{
  const first=vote(eng,'退货')
  assert.throws(()=>plan(eng,'加工',[first]),conflict)
  assert.throws(()=>plan({...qe,person:eng.person},'挑选',[first]),conflict)
  assert.throws(()=>plan(qe,'挑选',[first],'FLOW-02/v2'),conflict)
  assert.throws(()=>plan(qe,'挑选',[{...first,rule:'FLOW-02/v0'}]),conflict)
  assert.throws(()=>planSignature(qe,cmd,[],rule),denied)
})
test('FLOW-02 receipt is bound to the request and cannot turn a cancelled request into a write',()=>{
  const receipt={state:'done',source,report,requestId:id(),seat:'engineering',effective:null,waiting:'qe'}
  assert.deepEqual(checkReplay(receipt,'old','old'),receipt)
  assert.deepEqual(checkReplay(receipt,'old',null),receipt)
  assert.throws(()=>checkReplay(receipt,'old','new'),conflict)
  assert.throws(()=>checkReplay({state:'void'},'','new'),conflict)
  assert.deepEqual(checkReplay({state:'void'},'',null),{state:'void'})
})
