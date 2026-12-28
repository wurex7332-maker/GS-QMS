import {operations} from '../../backend/src/permission.ts'

// Eligibility comes from the service. Qualify each operation independently,
// since an available attachment and an unwired action can share one row.
const availability={
  upload:'接口已接入',download:'接口已接入',measure:'查阅',
  print:'仅快照数据',export:'仅快照数据'
}
export function actionLabels(ops){
  return ops.filter(k=>k!=='view').map(k=>['maintain','raise','resolve','paperStart','paperResolve','calendar'].includes(k)?operations[k]:operations[k]+'（'+(availability[k]??'办理暂未接入')+'）')
}
