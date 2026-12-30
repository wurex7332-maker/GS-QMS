// Fictional identities only. Each database creates its own person, account and grant IDs.
export const seats=[
  ['admin','试用管理员'],['iqc','检验甲','iqc'],['iqc2','检验乙','iqc'],
  ['leader','检验组长','leader'],['qe','品质甲','qe'],['qe2','品质乙','qe'],
  ['supervisor','品质主管','supervisor'],['manager','品质经理','manager'],
  ['pe','项目工程','pe'],['engineering','工程签核','engineering'],['purchase','采购员','purchase']
].map(([key,name,profile],i)=>({key,name,profile,external:'ENV-'+key,phone:String(10001000101+i)}))

const operations={
  iqc:{ledger:'view inspect takeDraft',templates:'view maintain raise',reports:'view'},
  leader:{ledger:'view paperStart paperResolve calendar takeDraft transferDraft',templates:'view maintain raise resolve',reports:'view'},
  qe:{projects:'view add edit',issues:'view add edit'},
  supervisor:{projects:'view add edit',issues:'view'},
  manager:{projects:'view',issues:'view',reports:'view',ledger:'view'},
  pe:{improvement:'view edit'},engineering:{reports:'view sign'},purchase:{purchase:'view add'}
}
export function grantFor(seat,member,id){
  return {id,version:1,name:'试用 · '+seat.name,profile:seat.profile,defaults:[],members:[member],
    features:Object.entries(operations[seat.profile]).map(([area,value])=>({area,ops:value.split(' ')}))}
}
