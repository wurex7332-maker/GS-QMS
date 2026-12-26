// 角色模板只提供初始勾选项，编辑时所有业务角色共享同一份目录。
export const modules=[
  {id:'projects',name:'QE 项目问题',items:[
    ['我的项目',{projects:'查看'}],
    ['问题台账',{issues:'查看',register:'登记',follow:'跟进',exportLedger:'导出 / 打印'}],
    ['验证清单',{verify:'查看',close:'验证与结案'}],
    ['项目管理',{create:'新增',manage:'编辑与分配'}]
  ]},
  {id:'personal',name:'项目工程 · PE',items:[
    ['本人改善措施',{myView:'查看',actions:'填写',editAction:'编辑'}],
    ['本人验证反馈',{feedback:'查看'}],
    ['本人已结问题',{myHistory:'查看'}]
  ]},
  {id:'incoming',name:'来料检验',items:[
    ['来料台账',{ledger:'查看',inspect:'检验与处置'}],
    ['历史报告',{reports:'查看'}],
    ['班组管理',{team:'管理与转交'}],
    ['指定报告签核',{sign:'签署意见'}],
    ['采购特别申请',{apply:'提交申请'}],
    ['品质经理复核',{review:'复核与改判'}]
  ]},
  {id:'boards',name:'品质看板',items:[
    ['来料品质看板',{iqcBoard:'查看'}],
    ['项目问题看板',{qeBoard:'查看'}]
  ]}
]
export const labels=Object.fromEntries(modules.flatMap(m=>m.items.flatMap(([label,ops])=>
  Object.entries(ops).map(([k,v])=>[k,label+' · '+v]))))
export const requires={inspect:'ledger',register:'issues',follow:'issues',exportLedger:'issues',
  close:'verify',actions:'myView',editAction:'myView',feedback:'myView',myHistory:'myView',
  create:'projects',manage:'issues',team:'inspect'}
export const recommended=()=>({projects:null,jobs:null,docs:null,incoming:null})
export const documents={
  ledger:'来料批次',reports:'检验历史',sign:'指定签核单',apply:'来料异常报告',
  review:'采购特别申请',issues:'项目问题',verify:'验证记录',myView:'个人改善单'
}
export const docType={inspect:'ledger',team:'ledger',register:'issues',follow:'issues',exportLedger:'issues',
  close:'verify',actions:'myView',editAction:'myView',feedback:'myView',myHistory:'myView'}
export function togglePermission(choice,id,on){
  if(on){
    const pre=requires[id]
    return [...new Set([...(pre?togglePermission(choice,pre,true):choice),id])]
  }
  return choice.filter(k=>{
    for(let key=k;key;key=requires[key])if(key===id)return false
    return true
  })
}
