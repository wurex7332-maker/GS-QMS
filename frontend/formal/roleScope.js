export const dimensions={project:'项目',document:'单据',supplier:'供应商',team:'团队',customer:'客户',item:'料号',batch:'来料批次',workshop:'车间',issue:'问题'}
export const conditions={
  manager:'不得代签工程或 QE 意见。复核按单据资格判断。',
  leader:'仅本人及所辖班组，按批次职责办理。',
  supervisor:'仅所辖团队和项目，不能代替项目 QE 验证与结案。',
  pe:'仅本人负责的改善事项，不可代办他人措施、验证或结案。',
  iqc:'仅本人检验与处置，跨岗关联记录只读。',
  qe:'按项目职责办理，来料签核须指定本人。'
}
export function condition(profile){
  return conditions[profile]||'按本人职责和单据关系核验，不扩大可查字段。'
}
export function recommendation(profile,d){
  if(d==='supplier')return ['qe','supervisor','manager'].includes(profile)?'沿用项目范围，不限供应商':'按实际职责及关联记录'
  if(d==='project')return ({manager:'全公司项目',qe:'本人参与的项目',pe:'本人负责改善的项目',supervisor:'所管项目'})[profile]||'按项目关系'
  if(d==='document')return ({manager:'全部已授权单据',qe:'项目问题及指定签核单',pe:'本人负责的改善单',iqc:'本人经办与共同待检'})[profile]||'按单据关系'
  return '按实际职责及关联记录'
}
