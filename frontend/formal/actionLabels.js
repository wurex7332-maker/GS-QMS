import {operations} from '../../backend/src/permission.ts'

// Eligibility comes from the service. Qualify each operation independently,
// since an available attachment and an unwired action can share one row.
const availability={
  upload:'接口已接入',download:'接口已接入',measure:'查阅',
  print:'仅快照数据',export:'仅快照数据'
}
export function actionLabels(ops,area,profile){
  if(area==='issues')return ops.filter(k=>k!=='view').map(k=>k==='add'?'登记问题':k==='edit'?'跟进、再次发生与改善措施':operations[k])
  if(area==='purchase')return ops.filter(k=>k==='add'||k==='edit').map(k=>k==='add'?'采购特别申请':'品质经理复核')
  if(area==='verify')return ops.includes('close')?['验证与结案（须核对当前项目职责及有效依据）']:[]
  if(area==='improvement')return ops.filter(k=>k==='add'||k==='edit').map(k=>k==='add'?'填写本人措施':'编辑本人措施')
  if(area==='projects')return ops.filter(k=>k==='add'||k==='edit').map(k=>k==='add'?'建立项目':'维护项目及阶段')
  return ops.filter(k=>k!=='view').map(k=>area==='reports'&&k==='sign'&&['engineering','qe'].includes(profile)?'签核（仅本人指定待办）':area==='ledger'&&k==='inspect'?'检验与处置（限本批经办）':['maintain','raise','resolve','paperStart','paperResolve','calendar','takeDraft','transferDraft','voidIssue'].includes(k)?operations[k]:operations[k]+'（'+(availability[k]??'办理暂未接入')+'）')
}
