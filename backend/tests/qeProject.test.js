import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {qeApi,checkSchedule} from '../src/qeContract.ts'

import {service} from '../src/service.ts'
const id=randomUUID(),lead=randomUUID()
const project={name:'试制',group:'一组',spec:'05',engineer:'',lead,assist:[],categories:['组装'],
  models:[{name:'甲'}],phases:['FOT','TR','SS','量产'].map(name=>({name,target:null}))}
const key=randomUUID()+'.'+randomUUID()
test('QE-01 HTTPS API routes validate before invoking a provider and refuse missing identity service',async t=>{
  let calls=0
  const app=service(async()=>{},undefined,undefined,{run:async(kind,ctx)=>{
    calls++
    return {data:{state:'done',action:kind,requestId:ctx.id,id,version:1}}
  }})
  const unavailable=service(async()=>{})
  t.after(async()=>{await app.close();await unavailable.close()})
  const submit=(target,payload)=>target.inject({method:'POST',url:'/api/v1/auth/qeCreate',payload,
    headers:{host:'localhost',origin:'https://localhost','x-qms-client':'web'}})
  assert.equal((await submit(app,{key,project})).json().id,id)
  assert.equal((await submit(app,{key,project,actor:lead})).statusCode,400)
  assert.equal(calls,1)
  assert.equal((await submit(unavailable,{key,project})).statusCode,503)
})

test('QE-01 中文项目保留前导零，拒绝缺项、成员重复及伪造实际日期',()=>{
  const parse=patch=>qeApi.qeCreate.input.safeParse({key,project:{...project,...patch}})
  assert.equal(parse({}).data.project.spec,'05')
  for(const patch of [{name:' '},{spec:''},{group:''},{lead:null},{assist:[lead]},{assist:[id,id]},
    {phases:[]},{models:[]},{categories:[]},{phases:[{name:'TR',target:null,end:'2026-01-01'}]},
    {phases:[{name:'TR',target:null},{name:' TR ',target:null}]},{phases:[{name:'',target:null}]}])
    assert.equal(parse(patch).success,false)
})
test('QE-01 已开始阶段锁定身份与顺序，保留预约，可补日期及插入试产',()=>{
  const old=project.phases.map(p=>({...p,id:randomUUID(),end:null}))
  const plan=structuredClone(old)
  plan[1].target='2027-01-01'
  plan.splice(2,0,{name:'TR2',target:null})
  assert.equal(checkSchedule(old,1,plan,[]),true)
  assert.equal(checkSchedule(old,1,plan.slice(1),[]),false)
  assert.equal(checkSchedule(old,1,plan.slice(0,3),[old[2].id]),false)
  assert.equal(checkSchedule(old,1,[...plan,plan[2+1]],[]),false)
  plan[1].name='试制'
  assert.equal(checkSchedule(old,1,plan,[]),false)
})
