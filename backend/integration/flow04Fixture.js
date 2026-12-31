import {setupPurchase} from './flow03Fixture.js'
import {emptyDraft} from '../dist/draftContract.js'

export async function setupLabels(t){
  const x=await setupPurchase(t)
  const {a,call,act,b,d,query}=x
  const {record}=await call(a,'templateReadV2',{code:'IN-100'})
  async function pass(number){
    const body=emptyDraft(record)
    Object.assign(body.visual,{actual:'30',defects:'0',decision:'合格'})
    body.decision='合格'
    body.points[0].values.fill('0.0100')
    return (await call(a,'initialSubmit',{key:x.key(),startId:await x.start(a,number,'虚构合格厂','IN-100'),expected:0,body})).id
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
