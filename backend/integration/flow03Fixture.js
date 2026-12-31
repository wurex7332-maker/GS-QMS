import {randomUUID} from 'node:crypto'
import {setupSign} from './flow02Fixture.js'
import {emptyDraft} from '../dist/draftContract.js'

export async function setupPurchase(t){
  const x=await setupSign(t)
  const {call,query,key,configure,a,b,eng,qe}=x
  const id=randomUUID(),number='10000000029'
  await query(`insert into directory_person(person_id,org,external_id,name,batch_id)
    select $1,org,'FLOW03-M','虚构复核员',batch_id from directory_person where person_id=$2`,[id,x.user])
  const d={...await x.add(id,number),number,name:'虚构复核员',role:x.sample(await x.member(id))}
  async function assign(user,profile,features){
    const role={...user.role,id:randomUUID(),profile,version:0,name:'虚构'+profile+randomUUID().slice(0,6),
      features:features??[{area:'reports',ops:['view']},{area:'purchase',ops:['view',profile==='purchase'?'add':'edit']}]}
    return {...role,version:(await configure(role)).version}
  }
  const buyer=await assign(b,'purchase')
  const manager=await assign(d,'manager')
  async function relate(report){
    await query('insert into access_object(id,facts) values ($1,$2)',[report,{
      formal:true,area:'reports',keys:['document:'+report],fields:{},
      relations:{[buyer.members[0].person]:{purchase:['responsible']}}}])
  }
  const items=async u=>(await call(u,'purchaseQueue')).items
  const find=async(u,report,purpose=u===b?'apply':'review')=>
    (await items(u)).find(i=>i.report===report&&i.purpose===purpose)
  const submit=(u,cmd)=>call(u,'purchaseSubmit',cmd)
  const act=async(u,report,action,note='',result)=>{
    const {expected}=await find(u,report,action==='apply'?'apply':'review')
    return submit(u,{key:key(),report,expected,action,note,result})
  }
  const sign=(ref,u,result='退货')=>call(u,'flowSign',{...ref,key:key(),rule:'FLOW-02/v1',
    result,seat:u===eng?'engineering':'qe'})
  async function pending(number){
    const ref=await x.send(number)
    await relate(ref.report)
    await act(b,ref.report,'apply','生产急用 '+number)
    return ref
  }
  async function self(number,result='退货'){
    const {record}=await call(a,'templateReadV2',{code:'IN-100'})
    const body=emptyDraft(record)
    body.decision='不合格'
    body.points[0].values.fill('0.03')
    Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
    const ref=await call(a,'flowApply',{key:key(),initial:{
      startId:await x.start(a,number,'虚构试用','IN-100'),expected:0,body},
      intent:{kind:'self',result,note:'原始判定'}})
    await relate(ref.report)
    return ref.report
  }
  return {...x,d,buyer,manager,assign,reviewer:d,applicant:b,items,find,submit,act,sign,pending,self,relate,qe}
}
