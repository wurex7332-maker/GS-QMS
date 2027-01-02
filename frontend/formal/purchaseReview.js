import {pendingAction} from './pending.ts'

export function nextReview(items,receipt){
  if(receipt.state!=='done'||receipt.action==='apply')return
  return items.find(r=>r.report!==receipt.report&&r.purpose==='review'&&r.choices.includes('approve'))
}

export function makeDecision(row,action,result,note){
  if(!row.choices.includes(action))throw Error('请核对当前可办理事项')
  if(action==='apply'&&!note.trim())throw Error('请填写特别申请原因')
  if(action==='early'&&!note.trim())throw Error('请填写提前结案原因')
  const required=action==='early'||action==='approve'
  if(required&&!result)throw Error('请选择明确的处置结果')
  return {report:row.report,expected:row.expected,action,note,...required?{result}:{}}
}

const storage={
  getItem:k=>history.state?.[k]??null,
  setItem:(k,v)=>history.replaceState({...history.state,[k]:v},''),
  removeItem(k){const s={...history.state};delete s[k];history.replaceState(s,'')}
}

export const purchaseTracker=user=>pendingAction(storage,['purchase',user.person,user.account,user.epoch].join('.'))
export async function checkReceipt(call,tracker,cancel){
  const ref=tracker.read()
  try{return await tracker.lookup(({key})=>call('purchaseReceipt',{key,cancel}))}
  catch(e){
    if(e.status!==403)throw e
    if(!(await call('purchaseOutcome',{key:ref.key,cancel})).settled)return {state:'unknown'}
    tracker.rejected(ref)
    return {state:'settled'}
  }
}

export const names={apply:'提交特别申请',approve:'确认批准',reject:'不批准',early:'确认提前结案'}
export function stage(r){
  if(r.conflict)return '需核对规则或办理人'
  if(r.purpose==='apply')return r.pending?'采购复核中':'可申请'
  if(r.choices.includes('approve'))return '待复核'
  return r.choices.includes('early')?'待签齐 · 可提前结案':'等待 IQC 处置'
}
