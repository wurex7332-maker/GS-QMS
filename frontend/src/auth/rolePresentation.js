import {modules,requires} from './catalog.js'
export {modules,togglePermission} from './catalog.js'
export const suggestions={
  engineer:['本人负责改善的项目','项目工程待办','本人负责的改善单'],
  iqc:['按项目关系','本人检验待办','本人经办与共同待检'],
  qe:['本人参与的项目','QE 工程师待办','项目问题及指定签核单'],
  supervisor:['所管项目','品质主管待办','所管项目问题'],
  leader:['按项目关系','IQC 班组待办','班组及本人经办批次'],
  engineering:['按项目关系','工程签核待办','指定签核单'],
  buyer:['按项目关系','采购申请待办','来料异常报告'],
  manager:['全公司项目','按成员实际岗位','全部已授权单据'],
  reader:['按项目关系','按成员实际岗位','按单据关系']
}
export const limits={
  engineer:'仅本人负责的改善事项，不可代办他人措施、验证或结案。',
  manager:'采购特别申请提前结案须说明原因和处置结果。不得代签工程或 QE 意见。',
  supervisor:'项目管理不授予项目 QE 的验证与结案资格。',
  qe:'按项目职责办理，来料签核须指定本人。'
}
export function permissionRows(role,choice,collapsed=[]){
  return modules.flatMap(group=>{
    const rows=group.items.map(([label,ops])=>{
      const cells=Object.entries(ops).map(([id,title])=>({id,title,label:label+' · '+title,
        checked:choice.includes(id),parent:requires[id]}))
      return {id:cells[0].id,label,cells}
    })
    const header={id:'group-'+group.id,group:group.id,label:group.name}
    return collapsed.includes(group.id)?[header]:[header,...rows]
  })
}
export function canAddMember(person,role,db){
  const account=db.users[person.id]
  return !!account&&!account.roles.includes(role)
}
