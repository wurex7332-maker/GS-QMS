import {randomUUID} from 'node:crypto'
import {initialSetup} from './initialSetup.js'
import {installReadings} from './partSamples.js'

export async function setup(t){
  const x=await initialSetup(t)
  const {a,b,post,call,key,query,db}=x
  const owner=fn=>fn(db.owner)
  await post('templatePublish',x.create(),a.session)
  const issue=async (u,kind,body)=>post(kind,body,u.session)
  const history=await installReadings(owner,db.files,(kind,body)=>issue(a,kind,body),key,'IN-100')
  const other=await x.start(b,'B-01','另一家','IN-100')
  const draft=await call(b,'draftSave',{startId:other,key:key(),expected:0,body:history.body})
  const hidden=await call(b,'initialSubmit',{startId:other,key:key(),expected:draft.version,body:history.body})
  const {today}=await call(a,'paperHome')
  const {template}=await call(a,'paperChoices',{site:'A',code:'IN-100'})
  const paper={site:'A',number:'READ-01',lot:'CURRENT',code:'IN-100',received:today,quantity:600,
    supplier:history.supplier,supplierId:history.vendor,template:template.id}
  const startId=(await call(a,'paperStart',{paper,key:key()})).id
  return {...x,history,startId,paper,hidden}
}

export async function narrowToSummary(x){
  const warehouse={...x.a.role,id:randomUUID(),name:'试用仓库查阅',profile:'warehouse',
    version:0,features:[{area:'reports',ops:['view']}]}
  for(const id of [x.history.first,x.history.second]){
    const facts={area:'reports',formal:true,keys:['document:'+id],fields:{},
      relations:{[x.a.role.members[0].person]:{warehouse:['responsible']}}}
    await x.query('insert into access_object(id,facts) values ($1,$2)',[id,facts])
  }
  await x.configure(warehouse)
  await x.configure({...x.a.role,features:x.a.role.features.filter(f=>f.area!=='reports')})
}
