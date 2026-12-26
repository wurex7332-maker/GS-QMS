import test from 'node:test'
import assert from 'node:assert/strict'
import * as xlsx from '@e965/xlsx'
import {readDirectory} from '../src/auth/directoryFile.ts'
const headers=['来源组织标识','来源人员标识','姓名','部门路径']
const row=['ORG-DEMO','0001','员工甲','品质部/检验组']
function book(input,header=headers){
  const wb=xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(wb,xlsx.utils.aoa_to_sheet([header,input]),'人员名单')
  return xlsx.write(wb,{type:'buffer',bookType:'xlsx'})
}
test('AUTH-01 Excel text identifiers survive; extra columns, numbers and formulas fail closed',()=>{
  assert.deepEqual(readDirectory(book(row)),[{org:'ORG-DEMO',external:'0001',name:'员工甲',path:'品质部/检验组'}])
  assert.throws(()=>readDirectory(book([...row,'admin'],[...headers,'角色'])))
  assert.throws(()=>readDirectory(book([row[0],1,...row.slice(2)])))
  assert.throws(()=>readDirectory(book([...row.slice(0,3),{t:'s',v:'cached',f:'A1'}])))
})
