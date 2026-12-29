import {operations} from '../../backend/src/permission.ts'

// Eligibility comes from the service. Qualify each operation independently,
// since an available attachment and an unwired action can share one row.
const availability={
  upload:'接口已接入',download:'接口已接入',measure:'查阅',
  print:'仅快照数据',export:'仅快照数据'
}
export function actionLabels(ops,area){
  if(area==='projects')return ops.filter(k=>k==='add'||k==='edit').map(k=>k==='add'?'建立项目':'维护项目及阶段')
  return ops.filter(k=>k!=='view').map(k=>['maintain','raise','resolve','paperStart','paperResolve','calendar','takeDraft','transferDraft'].includes(k)?operations[k]:operations[k]+'（'+(availability[k]??'办理暂未接入')+'）')
}
