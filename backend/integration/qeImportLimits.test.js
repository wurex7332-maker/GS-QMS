import test from 'node:test'
import assert from 'node:assert/strict'
import {hash} from 'node:crypto'
import {write,utils} from '@e965/xlsx'
import jpeg from 'jpeg-js'
import {PNG} from 'pngjs'
import ExcelJS from 'exceljs'
import {parseSheet} from '../dist/qeImportParser.js'
import {png} from '../dist/attachments.js'
import {inspectLegacy} from '../dist/qeImportLegacy.js'
function run(raw,extension,timeout){
  const fileHash=hash('sha256',raw)
  return parseSheet({extension,data:raw.toString('base64'),fileHash,mapping:{sheet:0}},timeout)
}
function data(bookType){
 const wb=utils.book_new()
 utils.book_append_sheet(wb,utils.aoa_to_sheet([['问题','阶段'],['缺料','TR']]))
 return write(wb,{type:'buffer',bookType,compression:true})
}
test('D06 process readable file variants, BIFF record limits, malformed and deadline',async()=>{
 for(const ext of ['xls','xlsx','xlsm','xlsb']){
  const raw=data(ext),decoded=await run(raw,ext)
  assert.equal(decoded.rows.length,2)
  assert.equal(decoded.rows[1].values[0],'缺料')
  if(ext==='xls'){
   assert.ok(inspectLegacy(raw,{entries:2048,sheets:24,cells:160000,records:320000,expandedBytes:104857600}).records)
   assert.throws(()=>inspectLegacy(raw,{entries:100,sheets:2,cells:2,records:2000,expandedBytes:500000}))
  }
 }
 await assert.rejects(run(data('xlsx'),'xlsx',1) ,{authStatus:422})
 await assert.rejects(run(Buffer.alloc(200),'xls'))
 await assert.rejects(run(Buffer.alloc(50*1024*1024+1),'xls') ,{authStatus:422})
})
test('D06 binding of file, image, sheet and row to canonical bytes and original replacement',async()=>{
 const bitmap={width:80,height:60,data:Buffer.alloc(80*60*4,220)}
 const a=jpeg.encode(bitmap).data,b=PNG.sync.write(bitmap)
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('图片')
 ws.addRows([['问题点说明','图片'],['第一条'],['第二条'],['第三条']])
 for(const [n,[image,extension]]of [[a,'jpeg'],[b,'png'],[a,'png']].entries()){
   const ref=wb.addImage({buffer:image,extension})
   ws.addImage(ref,'B'+(n+2)+':B'+(n+2))
 }
 const raw=await wb.xlsx.writeBuffer()
 const {images}=await run(raw,'xlsx')
 assert.equal(images.length,3)
 assert.deepEqual(images.map(i=>i.line),[2,3,4])
 assert.deepEqual(images.map(i=>i.col),[1,1,1])
 for(const [i,image] of [a,b].entries()){
  assert.equal(images[i].source,hash('sha256',image))
  assert.equal(images[i].digest,hash('sha256',png(images[i].png)))
 }
 assert.notEqual(images[0].source,images[1].source)
 assert.equal(images[2].png,undefined)
})
