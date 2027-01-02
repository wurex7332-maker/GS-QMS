import {workerData,parentPort} from 'node:worker_threads'
import ExcelJS from 'exceljs'
import type {z} from 'zod'
import type {tables as output,outputStamp} from './qeOutputContract.ts'

async function workbook(tables:z.infer<typeof output>,stamp:z.infer<typeof outputStamp>){
  const book=new ExcelJS.Workbook()
  const day=new Date(stamp.cutoff).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'})
  const names=stamp.template?['问题导入','填写说明']:['问题台账','跟进记录']
  for(const [i,table] of [tables.ledger,tables.history!].entries()){
    if(!table.titles.length||table.widths.length!==table.titles.length||
       table.values.some(row=>row.length!==table.titles.length))throw Error('输出行列不一致')
    const sheet=book.addWorksheet(names[i],{
      views:[{state:'frozen',ySplit:2,xSplit:1}],
      pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0}
    })
    sheet.pageSetup.printTitlesRow='1:2'
    sheet.headerFooter.oddFooter='&C第 &P 页 / 共 &N 页'
    sheet.columns=table.widths.map(width=>({width,style:{numFmt:'@'}}))
    sheet.mergeCells(1,1,1,table.titles.length)
    sheet.getCell('A1').value=stamp.project+'　'+names[i]+'　'+day+'　'+stamp.dataVersion.slice(0,8)
    sheet.getRow(1).height=27
    sheet.addRow(table.titles).height=23
    for(const data of table.values){
      if(data.some(v=>v.length>32767))throw Error('单元格文字超过 Excel 上限，请缩小输出范围后核对。')
      sheet.addRow(data)
    }
    sheet.eachRow((row,n)=>row.eachCell({includeEmpty:true},(cell,k)=>{
      cell.font={name:'Microsoft YaHei',size:n===1?13:10,bold:n<=2,color:{argb:n===1?'FFFFFFFF':'FF193653'}}
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:n===1?'FF173C5C':n===2?'FFDCEAF9':n%2?'FFFFFFFF':'FFF2F7FC'}}
      cell.alignment={vertical:'middle',horizontal:k===1&&n!==1?'center':'left',wrapText:true}
    }))
    sheet.autoFilter={from:{row:2,column:1},to:{row:2,column:table.titles.length}}
  }
  return book.xlsx.writeBuffer()
}

if(parentPort){
  const bytes=await workbook(workerData.body,workerData.stamp)
  if(bytes.byteLength>24*1024*1024)throw Error('输出超限')
  parentPort.postMessage(Buffer.from(bytes).toString('base64'))
}
