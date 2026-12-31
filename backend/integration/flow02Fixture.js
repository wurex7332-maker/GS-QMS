import {randomUUID} from 'node:crypto'
import {initialSetup} from './initialSetup.js'
import {emptyDraft} from '../dist/draftContract.js'

export async function setupSign(t){
  const x=await initialSetup(t)
  const {a,c,d,post,query,call,key}=x
  await post('templatePublish',x.create(),a.session)
  const {record}=await post('templateReadV2',{code:'IN-100'},a.session)
  const supplierId=randomUUID(),supplier='虚构试验甲'
  await query('insert into iqc_vendor(id,name) values ($1,$2)',[supplierId,supplier])
  const {today}=await call(a,'paperHome')
  for(const [u,seat] of [[c,'qe'],[d,'engineering']]){
    const m=u.role.members[0],role=randomUUID()
    await x.configure({...u.role,id:role,name:'虚构签署 '+seat,profile:seat,version:0,
      features:[{area:'reports',ops:['view','sign']}]})
    await query(`insert into iqc_flow_duty(id,seat,site,code_key,person,account,binding,role_id,active,valid_from)
      values($1,$2,'A','in-100',$3,$4,$5,$6,true,now())`,[randomUUID(),seat,m.person,m.account,m.binding,role])
  }
  async function send(number){
    const paper={site:'A',number,code:record.code,quantity:600,lot:'共享批号',received:today,
      supplier,supplierId,template:record.id}
    const startId=(await call(a,'paperStart',{key:key(),paper})).id
    const {roster}=await call(a,'flowOptions',{startId})
    const body=emptyDraft(record)
    Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
    body.decision='不合格'
    body.points[0].values=['0.0300','0.02','0.01','0.01','0.01']
    const saved=await call(a,'flowApply',{key:key(),initial:{startId,body,expected:0},
      intent:{kind:'request',roster,reason:'核对跳动'}})
    return {source:saved.requestId,report:saved.report}
  }
  return {...x,send,eng:d,qe:c}
}
