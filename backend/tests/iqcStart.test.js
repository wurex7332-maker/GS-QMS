import assert from 'node:assert/strict'
import {test} from 'node:test'
import {service} from '../src/service.ts'
import {authApi} from '../src/authContract.ts'
import {supports} from '../src/permission.ts'

test('IN-02 IQC-01/02 not available without a real QMS session',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const r=await app.inject({method:'POST',url:'/api/v1/auth/paperHome',payload:{},headers:{
    host:'localhost',origin:'https://localhost','x-qms-client':'web'}})
  assert.equal(r.statusCode,503)
})
test('IN-02 IQC-17 Beijing working days, makeup Saturday, unavailable range, exact deadline',async()=>{
  assert.ok(authApi.paperCalendar)
  const {deadline,calendarIssue}=await import('../src/paperContract.ts')
  const plan={from:'2026-12-01',to:'2027-01-31',week:[1,2,3,4,5],off:['2026-12-28'],on:['2026-12-26'],notice:'年度通知'}
  assert.equal(deadline('2026-12-25T00:00:00.000Z',plan),'2026-12-29T00:00:00.000Z')
  // Beijing Friday Jan 1 00:05 → Tuesday Jan 5 00:05, still Jan 4 in UTC.
  assert.equal(deadline('2026-12-31T16:05:34.123Z',plan),'2027-01-04T16:05:34.123Z')
  assert.equal(deadline('2027-01-30T00:00:00.000Z',plan),null)
  assert.equal(deadline('2026-12-01T00:00:00.000Z',null),null)
  assert.ok(calendarIssue({...plan,off:plan.on}))
  assert.ok(calendarIssue({...plan,on:['2028-01-01']}))
})
test('IN-02 only explicit ledger rights, no template or multi-role elevation',async()=>{
  assert.equal(supports('leader','ledger','paperResolve'),true)
  for(const op of ['paperResolve','calendar'])for(const profile of ['iqc','manager','qe'])
    assert.equal(supports(profile,'ledger',op),false)
  const {paperRight}=await import('../src/paperContract.ts')
  const g={profile:'leader',limit:[],features:[{area:'templates',ops:['view','resolve','maintain']}]}
  assert.equal(paperRight(g,'paperResolve'),false)
  assert.equal(paperRight({...g,features:[{area:'ledger',ops:['view']}]},'start'),false)
  assert.equal(paperRight({...g,features:[{area:'ledger',ops:['view','inspect']}]},'start'),true)
})
test('IN-02 IQC-01 independent paper and lot, positive units, server-owned attribution',()=>{
  const input=authApi.paperStart?.input
  assert.ok(input)
  const p={site:'A',number:' 001 ',code:'M-1',supplier:'供应商甲',supplierId:null,lot:'001',quantity:20,received:'2026-12-24',template:null}
  const cmd={paper:p,key:crypto.randomUUID()+'.'+crypto.randomUUID()}
  assert.equal(input.parse(cmd).paper.number,'001')
  for(const patch of [{number:''},{quantity:0},{quantity:1.1},{lot:' '},{supplier:' '},{received:'2026-02-30'},{startedAt:'yesterday'}])
    assert.equal(input.safeParse({...cmd,paper:{...p,...patch}}).success,false)
})
