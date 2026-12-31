import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {records} from '../formal/partReading.js'
import {signForm,signLookup,signTracker,recoverSignature,submitOpinion,inspectReferral} from '../formal/flow02Client.js'

const actor={person:id(),account:id(),epoch:id()}
const task={seat:'qe',source:id(),report:id()}
const rule='FLOW-02/v1'
function storage(){
  const entries=new Map()
  return {getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),
    removeItem:k=>entries.delete(k),entries}
}

test('FLOW-02 exact disposition composes with supplier and historical concession filters',()=>{
  const history=['特采','加工','挑选','退货','接受入库',null].map((effective,i)=>({
    id:String(i),effective,paper:{supplier:'甲'},sameSupplier:i!==1
  }))
  const data={history,entries:[{kind:'concession',report:'3'}]}
  for(const row of history.slice(0,5)){
    assert.deepEqual(records(data,{result:row.effective}).map(r=>r.id),[row.id])
  }
  assert.equal(records(data,{mine:true,result:'加工'}).length,0)
  assert.deepEqual(records(data,{onlyWaiver:true}).map(r=>r.id),['0','3'])
  assert.deepEqual(records(data,{onlyWaiver:true,result:'退货'}).map(r=>r.id),['3'])
  assert.equal(records(data,{result:''}).length,6)
})
test('FLOW-02 preserves the current opinion while reading and ignores a stale result for a different referral',async()=>{
  const form={result:'退货',note:'  本人意见 '}
  const calls=[]
  const lookup=signLookup(async(op,data)=>{calls.push([op,data]);return {}},task)
  await lookup('partLookup',{startId:task.source})
  await lookup('partPhotos',{startId:task.source,id:'p',thumbnail:true})
  await lookup('partReport',{startId:task.source,id:'r'})
  await lookup('flowSummaryV2',{startId:task.source})
  assert.deepEqual(calls,[['flowSignLookup',task],['flowSignPhotos',{...task,id:'p',thumbnail:true}],
    ['flowSignReport',{...task,id:'r'}],['flowSignSummary',task]])
  await assert.rejects(lookup('partLookup',{startId:id()}))
  await assert.rejects(lookup('flowSign',{startId:task.source}))
  assert.deepEqual(signForm({...task,number:'虚构批次'},rule,form),{...task,rule,result:'退货',note:'  本人意见 '})
  assert.throws(()=>signForm(task,rule,{result:'',note:'退货'}),/本人建议/)
})

test('FLOW-02 protects a lost receipt across reload without storing text; repeat click cannot send',async()=>{
  const store=storage()
  const tracker=signTracker(actor,store)
  const form=signForm(task,rule,{result:'特采',note:'只在当前表单'})
  let count=0
  await assert.rejects(tracker.send('flowSign',actor.epoch,form,async()=>{count++;throw Error('断线')}))
  const recovered=signTracker(actor,store)
  assert.deepEqual(recovered.read(),tracker.read())
  assert.deepEqual(Object.keys(recovered.read()).sort(),['key','operation'])
  assert.equal(JSON.stringify([...store.entries]).includes(form.note),false)
  assert.equal(signTracker({...actor,account:id()},store).read(),null)
  await assert.rejects(recovered.send('flowSign',actor.epoch,form,async()=>{count++}))
  assert.equal(count,1)
  await recovered.lookup(async()=>({state:'unknown'}))
  assert.ok(recovered.read())
  await recovered.lookup(async()=>({state:'done'}))
  assert.equal(recovered.read(),null)
})

test('FLOW-02 an explicit refusal preserves the opinion; an uncertain response keeps the receipt pointer',async()=>{
  const tracker=signTracker(actor,storage())
  const form={result:'加工',note:'核对后处理'}
  const post=status=>submitOpinion(tracker,actor,task,rule,form,async(op,data)=>{
    assert.equal(op,'flowSign')
    assert.equal(data.seat,task.seat)
    assert.equal(data.note,form.note)
    throw Object.assign(Error('rejected'),{status})
  })
  await assert.rejects(post(409))
  assert.equal(tracker.read(),null)
  assert.equal(form.note,'核对后处理')
  await assert.rejects(post(503))
  assert.ok(tracker.read())
})

test('FLOW-02 lost response and revocation keep blockade until the server attests a terminal state',async()=>{
  const tracker=signTracker(actor,storage())
  const form={result:'退货',note:'尚未确认的意见'}
  await assert.rejects(submitOpinion(tracker,actor,task,rule,form,async()=>{throw Error('断线')}))
  const ref=tracker.read()
  const call=async(op,req)=>{
    assert.equal(req.key,ref.key)
    if(op==='flowSignReceipt')throw Object.assign(Error('撤权'),{status:403})
    assert.equal(op,'flowSignOutcome')
    return {settled:req.cancel}
  }
  assert.deepEqual(await recoverSignature(tracker,call,false),{state:'unknown'})
  assert.deepEqual(tracker.read(),ref)
  assert.deepEqual(await recoverSignature(tracker,call,true),{state:'settled'})
  assert.equal(tracker.read(),null)
  assert.equal(form.note,'尚未确认的意见')
})

test('FLOW-02 report access and active seat are both rechecked before revealing a task',async()=>{
  const calls=[]
  const read=async(op)=>{
    calls.push(op)
    if(op==='initialRead')return {id:task.report,decision:'不合格'}
    if(op==='labelTrace')return {stage:'待签核',outcome:null}
    if(op==='purchaseTrace')return {effective:null}
    if(op==='flowStatus')return {status:'待签核'}
    throw Object.assign(Error('已失权'),{status:403})
  }
  await assert.rejects(inspectReferral(read,task),{status:403})
  assert.deepEqual(calls,['initialRead','flowStatus','purchaseTrace','labelTrace','flowSignStatus'])
})
