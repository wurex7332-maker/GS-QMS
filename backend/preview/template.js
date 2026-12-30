import template from './seats.json' with {type:'json'}
import {labels} from '../integration/loginPicker.js'
import {guard} from './paths.js'

export const seats=template
export function validateSeats(rows){
  guard(rows.length>0&&rows.some(r=>r.key==='admin'),'缺少模板管理员')
  for(const field of ['key','name','phone','external']){
    guard(new Set(rows.map(r=>r[field])).size===rows.length,'模板标识冲突')
  }
  for(const {key,name,phone,external,profile} of rows){
    const expected={admin:undefined,iqc2:'iqc',qe2:'qe'}
    guard(profile===(Object.hasOwn(expected,key)?expected[key]:key),'身份与岗位不匹配')
    guard(Object.hasOwn(labels,key)&&/^1[0-9]{10}$/.test(phone)&&/^ENV-[a-z0-9]+$/.test(external)&&
      typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=25&&
      (key==='admin'?profile===undefined:Object.hasOwn(operations,profile)),'账号模板或选择器不匹配')
  }
}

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
