import {pendingAction} from './pending'

const storage={
  getItem:k=>history.state?.[k]??null,
  setItem(k,v){history.replaceState({...history.state,[k]:v},'');notice()},
  removeItem(k){
    const s={...history.state};delete s[k]
    history.replaceState(s,'');notice()
  }
}
const prefix=a=>['qe','measure',a.person,a.account,a.epoch].join('.')+'.'
export const notice=()=>window.dispatchEvent(new Event('qe-receipts'))
export const measureRequest=(actor,role,r,target='new')=>
  pendingAction(storage,prefix(actor)+[role,r.id,r.issue,r.ordinal,target].join('.'))

// Only request pointers are retained. The alert has no titles, descriptions,
// images or assignee names, and cannot be used to submit a change.
export function measureReferences(actor){
  const start='qms.pending.'+prefix(actor)
  return Object.keys(history.state??{}).filter(k=>k.startsWith(start)).map(k=>{
    const [role,id,issue,ordinal,target]=k.slice(start.length).split('.')
    const source={role,id,issue,ordinal:Number(ordinal)}
    return {request:measureRequest(actor,role,source,target),source}
  })
}
export async function settleOwn(req,call,decision=false){
  const ref=req.read()
  if(!ref)return true
  const check=cancel=>call(decision==='import'?'issueImportOutcome':decision==='voidIssue'?'issueVoidOutcome':decision?'verifyOutcome':'measureOutcome',{key:ref.key,cancel})
  if(!(await check(false)).settled&&!(await check(true)).settled)return false
  req.rejected(ref)
  return true
}
