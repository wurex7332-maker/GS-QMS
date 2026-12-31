import {pendingAction} from './pending.ts'
import {readWithFlow} from './flow01Client.js'

export async function submitOpinion(tracker,actor,task,rule,form,call){
  return tracker.send('flowSign',actor.epoch,signForm(task,rule,form),async({operation,...data})=>{
    try{return await call(operation,data)}
    catch(error){
      if([400,401,403,409,422].includes(error.status))tracker.rejected({operation,key:data.key})
      throw error
    }
  })
}

export async function recoverSignature(tracker,call,cancel){
  const ref=tracker.read()
  if(!ref)throw Error('没有待核对的签署请求')
  try{
    return await tracker.lookup(({key})=>call('flowSignReceipt',{key,cancel}))
  }catch(e){
    if(e.status!==403)throw e
    const outcome=await call('flowSignOutcome',{key:ref.key,cancel})
    if(!outcome.settled)return {state:'unknown'}
    tracker.rejected(ref)
    return {state:'settled'}
  }
}

export async function inspectReferral(call,task){
  const report=await readWithFlow(call,'initialRead',{id:task.report})
  const state=await call('flowSignStatus',reference(task))
  if(report.id!==task.report||report.status!=='待签核'||report.limited||!state.waiting.includes(task.seat))
    throw Object.assign(Error('签署资格或记录已变化'),{status:409})
  return {report:{...report,flow:{...report.flow,current:task.seat,signing:state}},rule:state.rule}
}

const reference=({source,report,seat})=>({source,report,seat})

// The only persisted information is the pending operation and random key.
// Keep it discoverable even if a successful signature removed the task.
const pointer={
  getItem:key=>history.state?.[key]??null,
  setItem:(key,value)=>history.replaceState({...history.state,[key]:value},''),
  removeItem(key){
    const next={...history.state}
    delete next[key]
    history.replaceState(next,'')
  }
}
export const signTracker=(actor,storage=pointer)=>
  pendingAction(storage,['flowSign',actor.person,actor.account,actor.epoch].join('.'))

export function signForm(task,rule,form){
  if(!form.result)throw Error('请选择本人建议')
  return {...reference(task),rule,result:form.result,note:form.note}
}

// PartLookup normally takes a paper start. Here the handle is a referral,
// never a draft ID. Material and supplier are resolved only on the server.
export function signLookup(call,task){
  const ref=reference(task)
  return async(operation,data)=>{
    if(operation==='labelStates'||operation==='labelTrace')return call(operation,data)
    if(operation==='purchaseTrace'||operation==='flowStatus'||operation==='flowSignTrace')return call(operation,{report:data.report})
    if(data.startId!==ref.source)throw Error('签署单据已变化')
    switch(operation){
      case 'partLookup':return call('flowSignLookup',ref)
      case 'partPhotos':return call('flowSignPhotos',{...ref,id:data.id,thumbnail:data.thumbnail})
      case 'partReport':return call('flowSignReport',{...ref,id:data.id})
      case 'flowSummaryV2':return call('flowSignSummary',ref)
      default:throw Error('该入口只提供签核资料查阅')
    }
  }
}
