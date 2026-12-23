import {thumbnail} from './imageFile.js'
import ExcelJS from 'exceljs'
import {bestSheet,historyTable,inputHeaders,ledgerTable,previewRows} from './ledger.js'
import {projectLabel,today} from './model.js'

function sheet(book,name,title,table){
  const ws=book.addWorksheet(name,{
    views:[{state:'frozen',ySplit:2,xSplit:1}],
    pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:2'}
  })
  ws.pageSetup.printTitlesRow='1:2'
  ws.headerFooter.oddFooter='&C第 &P 页 / 共 &N 页'
  ws.columns=table.widths.map(width=>({width}))
  ws.mergeCells(1,1,1,table.titles.length)
  ws.getCell('A1').value=title
  ws.getRow(1).height=29
  ws.addRow(table.titles).height=24
  ws.addRows(table.values)
  ws.eachRow((row,n)=>{
    row.eachCell({includeEmpty:true},(cell,k)=>{
      cell.font={name:'Microsoft YaHei',size:n===1?13:10,bold:n<=2,color:{argb:n===1?'FFFFFFFF':'FF193653'}}
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:n===1?'FF173C5C':n===2?'FFDCEAF9':n%2?'FFFFFFFF':'FFF2F7FC'}}
      cell.alignment={vertical:'middle',horizontal:k===1&&n!==1?'center':'left',wrapText:true}
      if(n>1)cell.border={bottom:{style:'thin',color:{argb:'FFDBE5F0'}}}
    })
  })
  ws.autoFilter={from:{row:2,column:1},to:{row:2,column:table.titles.length}}
  return ws
}
export function makeBook(p,rows,columns,template=false){
  const book=new ExcelJS.Workbook()
  const title=projectLabel(p)+'　'+today()
  if(template){
    const titles=inputHeaders(columns)
    const ws=sheet(book,'问题导入',title+'　主问题必填问题点说明，跟进可用 1.1、1.2',{titles,widths:titles.map((_,i)=>[10,42,10,15,36,36,14,16,30,14][i]||18),values:[]})
    for(const name of ['NO','料号','实际完成']){
      if(titles.includes(name))ws.getColumn(titles.indexOf(name)+1).numFmt='@'
    }
    const help=book.addWorksheet('填写说明')
    help.columns=[{width:24},{width:85}]
    help.addRows([['项目名称',p.name||projectLabel(p)],['规格',p.spec||''],['项目组',p.group],['项目工程师',p.engineer],['当前阶段',p.phases[p.stage]],['NO','主问题可留空。追加跟进时先列出主问题 1，后续使用 1.1、1.2 或 1*1、1*2。'],['问题点说明','主问题必填。相同描述跳过，不覆盖既有记录。'],['阶段',p.phases.slice(0,p.stage+1).join('、')+'，留空使用当前阶段'],['实际完成、验证人','保留原文，仍须 QE 验证，导入不结案。'],['类别',p.categories.join('、')],['等级','A、B 或 C，空白为 B'],['涉及型号',p.models.join('、')+'，多个用顿号分隔，留空默认全部'],['图片','将标准内嵌图放在问题点说明、原因分析、对策或验证人对应行列。'],['其他','每次最多 500 行，单文件不超过 50 MB。']])
  }else{
    const table=ledgerTable(rows,columns)
    sheet(book,'问题台账',title+'　问题点跟进台账　'+table.values.length+' 行',table)
    sheet(book,'跟进记录',title+'　跟进记录',historyTable(rows,p))
  }
  return book
}
export async function downloadExcel(p,rows,columns,template){
  const file=makeBook(p,rows,columns,template)
  const data=await file.xlsx.writeBuffer()
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
  const prefix=projectLabel(p).replace(/[\\/:*?"<>|]/g,'_').slice(0,60)
  a.download=prefix+'-'+(template?'问题导入模板':'问题点跟进台账')+'-'+today()+'.xlsx'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export const MAX_BYTES=50*1024*1024
export function checkSize(size){
  if(size>MAX_BYTES)throw Error('请选择不超过 50 MB 的 Excel 文件')
}
export function checkFile(file){
  checkSize(file.size)
  if(!/\.xls[xmb]?$/i.test(file.name)||file.name.startsWith('~$'))throw Error('请选择 Excel 工作簿（.xls、.xlsx、.xlsm、.xlsb），不要选择临时文件')
}
function columnName(n){
  let label=''
  for(;n;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label
  return label
}
function applyMerges(rows,merges){
  const byLine=new Map(rows.map(r=>[r.line,r]))
  for(const [top,left,bottom,right] of merges){
    if(right>=128)throw Error('合并区域超过 128 列')
    const master=byLine.get(top)
    if(!master)continue
    if(right>left){
      master.ranges[left]=columnName(left+1)+'–'+columnName(right+1)
      ;(master.ends??={})[left]=right
    }
    if(bottom===top)continue
    // 只向已有明细行带入原值，不为合并区域生成空白问题。
    for(const row of rows){
      if(row.line<=top||row.line>bottom)continue
      ;(row.inherited??={})[left]=top
      row.values[left]=master.values[left]
      if(master.bad.includes(left))row.bad.push(left)
    }
  }
  return rows
}

async function embedded(ws){
  const images=[]
  const cache=new Map()
  for(const ref of ws.getImages()){
    const anchor=ref.range?.tl
    const image=ws.workbook.getImage(ref.imageId)
    const item={line:(anchor?.nativeRow??-1)+1,col:anchor?.nativeCol??-1}
    if(!cache.has(ref.imageId)){
      let url=''
      try{
        const type='image/'+(image.extension==='jpg'?'jpeg':image.extension)
        if(!['image/png','image/jpeg','image/webp','image/gif'].includes(type))throw Error()
        if(typeof document!=='undefined'){
          url=await thumbnail(new Blob([image.buffer],{type}))
        }else url='data:'+type+';base64,'+image.buffer.toString('base64')
      }catch{ /* 保留失败位置，在预览中明确处理 */ }
      cache.set(ref.imageId,url)
    }
    item.url=cache.get(ref.imageId)
    images.push(item)
  }
  return images
}

async function readSheet(ws){
  const rows=[]
  ws.eachRow((row,line)=>{
    const values=[],ranges=[],bad=[]
    row.eachCell((cell,n)=>{
      if(n>128)throw Error('当前工作表超过 128 列，请缩减后重试')
      if(cell.isMerged&&cell.master!==cell){
        if(cell.master.row===line){
          const start=cell.master.col
          ranges[start-1]=columnName(start)+'–'+columnName(n)
        }
        return
      }
      if(cell.type===ExcelJS.ValueType.Formula||cell.type===ExcelJS.ValueType.Error)bad.push(n-1)
      values[n-1]=cell.value instanceof Date?cell.value.toISOString().slice(0,10):cell.text.trim()
      ranges[n-1]=columnName(n)
    })
    if(values.some(Boolean)||bad.length)rows.push({line,values,ranges,bad})
  })
  const merges=ws.model.merges.map(range=>{
    const [a,b]=range.split(':').map(address=>ws.getCell(address))
    return [a.row,a.col-1,b.row,b.col-1]
  })
  return {name:ws.name,rows:applyMerges(rows,merges),images:await embedded(ws)}
}
async function readBinaryExcel(buffer){
  const {read,utils,SSF}=await import('@e965/xlsx')
  const book=read(buffer,{type:'array',cellFormula:true,cellHTML:false,bookVBA:false,cellNF:true})
  return book.SheetNames.map(name=>{
    const sheet=book.Sheets[name], lines=new Map()
    if(!sheet)return {name,rows:[]}
    for(const [address,cell] of Object.entries(sheet)){
      if(address.startsWith('!')||cell.t==='z')continue
      const {r,c}=utils.decode_cell(address)
      if(c>=128)throw Error('工作表超过 128 列，请缩减后重试')
      if(!lines.has(r))lines.set(r,{line:r+1,values:[],ranges:[],bad:[]})
      const row=lines.get(r)
      if(cell.f||cell.t==='e')row.bad.push(c)
      const isDate=cell.t==='n'&&cell.z&&SSF.is_date(cell.z)
      row.values[c]=isDate?SSF.format('yyyy-mm-dd',cell.v,{date1904:!!book.Workbook?.WBProps?.date1904}):String(cell.w??cell.v??'').trim()
      row.ranges[c]=columnName(c+1)
    }
    const rows=[...lines.values()].filter(r=>r.bad.length||r.values.some(Boolean)).sort((a,b)=>a.line-b.line)
    const merges=(sheet['!merges']||[]).map(({s,e})=>[s.r+1,s.c,e.r+1,e.c])
    return {name,rows:applyMerges(rows,merges),images:[],binary:true}
  })
}
export async function readSheets(buffer,fileName=''){
  checkSize(buffer.byteLength)
  const magic=new Uint8Array(buffer).slice(0,4)
  const ole=magic[0]===0xd0&&magic[1]===0xcf
  const zip=magic[0]===0x50&&magic[1]===0x4b
  const biff=magic[0]===9&&[0,2,4,8].includes(magic[1])
  if(!zip&&!ole&&!biff)throw Error('文件内容不是可识别的 Excel 工作簿，请用 Excel 另存为 .xlsx')
  if(ole||biff||/\.xlsb$/i.test(fileName)){
    try{return await readBinaryExcel(buffer)}
    catch{throw Error('无法读取二进制 Excel，请检查文件是否加密，或另存为 .xlsx')}
  }
  const book=new ExcelJS.Workbook()
  try{await book.xlsx.load(buffer)}catch{throw Error('无法读取工作簿，请另存为未加密的 .xlsx 文件后重试')}
  if(!book.worksheets.length)throw Error('未找到工作表')
  const sheets=[]
  for(const ws of book.worksheets)sheets.push(await readSheet(ws))
  return sheets
}
export async function readExcel(buffer,p,columns,fileName=''){
  const sheets=await readSheets(buffer,fileName)
  const sheet=sheets[bestSheet(sheets,columns)]
  return previewRows(sheet.rows,p,columns,{images:sheet.images})
}
