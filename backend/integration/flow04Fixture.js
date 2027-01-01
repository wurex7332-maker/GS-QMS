import {setupPurchase} from './flow03Fixture.js'
import {emptyDraft} from '../dist/draftContract.js'

export async function setupLabels(t){
  const x=await setupPurchase(t)
  const {a,call,act,b,d,query}=x
  const {record}=await call(a,'templateReadV2',{code:'IN-100'})
  async function pass(number,count=1){
    let template=record
    if(count>1){
      const base=x.create()
      const code='IN-LONG'
      const points=Array.from({length:count},(_,i)=>({...base.points[0],no:String(i+1),name:'跳动 '+(i+1)}))
      await call(a,'templatePublish',{...base,code,points})
      template=(await call(a,'templateReadV2',{code})).record
    }
    const body=emptyDraft(template)
    Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
    body.decision='合格'
    for(const point of body.points)point.values.fill('0.0100')
    return (await call(a,'initialSubmit',{key:x.key(),startId:await x.start(a,number,'虚构合格厂',template.code),expected:0,body})).id
  }
  const special=async report=>{
    await act(b,report,'apply','试装')
    await act(d,report,'approve','复核通过','特采')
  }
  const rows=async(user=a)=>(await call(user,'labelQueue')).items
  const trace=(report,u=a)=>call(u,'labelTrace',{report})
  const cmd=(targets,from='desk')=>({key:x.key(),targets,note:'虚构贴标',from})
  const submit=(data,user=a)=>call(user,'labelConfirm',data)
  const count=async view=>(await query('select * from '+view)).rowCount
  return {...x,pass,special,rows,trace,cmd,submit,count}
}
