import {pendingAction} from './pending.ts'

export function targetsFor(visible,selected){
  const byBatch=new Map(visible.map(r=>[r.id,r.initial?.labeling]))
  if(!selected.length||new Set(selected.map(r=>r.id)).size!==selected.length)throw Error('请选择未重复的待贴标批次')
  return selected.map(r=>{
    const active=byBatch.get(r.id),old=r.initial?.labeling
    if(!active?.target||active.stage!=='待贴标'||old?.stage!=='待贴标'||!old.target||
       old.target.expected!==active.target.expected||old.target.label!==active.target.label||
       active.target.batch!==r.id)throw Error('所选批次或标签已变化，请重新核对')
    return {...active.target}
  })
}
export function applyLabelStates(rows,items){
  const map=new Map(items.map(s=>[s.report,s]))
  for(const r of rows){
    const state=map.get(r.id)
    if(!state||state.outcome!==(r.decision==='合格'?'合格':r.effective??null))throw Error('报告或处置已变化，请重新读取')
    r.status=state.stage
    r.labeling=state
  }
}

export const labelKey=Symbol('iqc-label')
export function requestFor(actor){
  return pendingAction({
    getItem:k=>history.state?.[k]??null,
    setItem:(k,v)=>history.replaceState({...history.state,[k]:v},''),
    removeItem(k){const next={...history.state};delete next[k];history.replaceState(next,'')}
  },['label',actor.person,actor.account,actor.epoch].join('.'))
}

export async function labelRecovery(tracker,call,cancel){
  const ref=tracker.read()
  try{return await tracker.lookup(({key})=>call('labelReceipt',{key,cancel}))}
  catch(e){
    if(e.status!==403)throw e
    const outcome=await call('labelOutcome',{key:ref.key,cancel})
    if(!outcome.settled)return {state:'unknown'}
    tracker.rejected(ref)
    return {state:'settled'}
  }
}
