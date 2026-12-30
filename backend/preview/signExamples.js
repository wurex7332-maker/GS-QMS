import {randomUUID} from 'node:crypto'
import {guard} from './paths.js'

// Called only by a fresh IQC manual instance. Existing sample roles and
// appointments apply. Neither signer has acted yet.
export async function signExamples(owner,post,key,emptyDraft){
  const site='ENV-A',code='ENV-100'
  const {record}=await post('templateReadV2',{code})
  const {today}=await post('paperHome')
  const {rows:vendors}=await owner(db=>db.query("select id,name from iqc_vendor where name='虚构精工甲'"))
  guard(vendors.length===1)
  const [vendor]=vendors
  async function send(number){
    const found=await post('paperFind',{site,number})
    if(found.batch){
      const ref=(await post('initialList')).items.find(r=>r.batch===found.batch.id&&r.paper.code===code)
      guard(ref)
      return ref.id
    }
    const paper={site,number,code,template:record.id,received:today,lot:'LOT-'+number,
      supplier:vendor.name,supplierId:vendor.id,quantity:600}
    const startId=found.start?.id??(await post('paperStart',{key:key(),paper})).id
    const {ready,roster}=await post('flowOptions',{startId})
    guard(ready)
    const body=emptyDraft(record)
    body.points[0].values=['0.0300','0.02','0.01','0.01','0.01']
    Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
    body.decision='不合格'
    const result=await post('flowApply',{key:key(),initial:{startId,body,expected:0},
      intent:{kind:'request',roster,reason:'虚构试用 · 请核对跳动'}})
    return result.report
  }
  const report=await send('SIGN-01')
  await send('SIGN-02')
  const details={subject:'虚构试用 · 试装时跳动偏大',position:'轴端',customer:'样例装配',status:'已记录',
    reason:'',measure:'复核装配间隙',hint:'注意轴端跳动',by:'虚构样例',updated:new Date().toISOString()}
  await owner(db=>db.query(`insert into iqc_reading_note values($1,'complaint',$2,'CC-SIGN-01',$3,true,$4)
    on conflict(kind,reference) do nothing`,[randomUUID(),report,today,details]))
}
