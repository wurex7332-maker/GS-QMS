import {read,utils,SSF} from '@e965/xlsx'
import ExcelJS from 'exceljs'
import {checkFile,checkBudget,inspectArchive} from './archive.js'

export async function digest(bytes){
  const result=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(result),n=>n.toString(16).padStart(2,'0')).join('')
}

function checkColumn(index){
  if(!Number.isInteger(index)||index<0||index>=128)throw Error('工作表超过 128 列，请缩减后重试')
}

function readRows(sheet,counts,book){
  const lines=new Map()
  function charge(n){
    counts.cells-=n
    if(counts.cells<0)throw Error('工作簿数据或合并区域过大')
  }
  for(const [address,cell] of Object.entries(sheet)){
    if(address.startsWith('!')||!cell)continue
    const {r,c}=utils.decode_cell(address)
    checkColumn(c)
    charge(1)
    const invalid=!!cell.f||!!cell.F||cell.t==='e'
    if(!invalid&&(cell.t==='z'||cell.v==null))continue
    const line=r+1
    if(!lines.has(line))lines.set(line,{line,values:[],bad:[],inherited:{},ends:{},original:{}})
    const row=lines.get(line)
    if(invalid)row.bad.push(c)
    const date=cell.t==='n'&&cell.z&&SSF.is_date(cell.z)
    const source=String(cell.w??cell.v??'')
    row.original[c]=source
    row.values[c]=date?SSF.format('yyyy-mm-dd',cell.v,{date1904:!!book.Workbook?.WBProps?.date1904}):source.trim()
  }
  const rows=[...lines.values()].filter(r=>r.bad.length||r.values.some(Boolean)).sort((a,b)=>a.line-b.line)
  const down=new Map()
  for(const {s,e} of sheet['!merges']??[]){
    checkColumn(s.c);checkColumn(e.c)
    if(s.r>e.r||s.c>e.c||s.r<0)throw Error('合并范围异常')
    charge((e.r-s.r+1)*(e.c-s.c+1))
    const top=lines.get(s.r+1)
    if(!top)continue
    if(e.c>s.c)top.ends[s.c]=e.c
    if(e.r===s.r)continue
    const ranges=down.get(s.c)??[]
    ranges.push({top,end:e.r+1})
    down.set(s.c,ranges)
  }
  // Retain the source row of each inherited value. Do not synthesize empty rows.
  for(const [col,ranges] of down){
    let cursor=0,last=0
    for(const {top,end} of ranges.sort((a,b)=>a.top.line-b.top.line)){
      if(top.line<=last)throw Error('合并范围重叠，请核对原表')
      last=end
      while(cursor<rows.length&&rows[cursor].line<=end){
        const row=rows[cursor++]
        if(row.line<=top.line)continue
        if(row.values[col]&&row.values[col]!==top.values[col])throw Error('合并区域含冲突内容')
        row.inherited[col]=top.line
        row.values[col]=top.values[col]
        row.original[col]=top.original[col]
        if(top.bad.includes(col))row.bad.push(col)
      }
    }
  }
  return rows
}

// Decode inside the cancellable worker. Do not expose the original image
// to the component or consider a filename extension evidence of a valid image.
async function thumbnail(pic){
  let bitmap
  try{
    const type='image/'+(pic.extension==='jpg'?'jpeg':pic.extension)
    bitmap=await createImageBitmap(new Blob([pic.buffer],{type}))
    const ratio=Math.min(1,180/bitmap.width,120/bitmap.height)
    const surface=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*ratio)),Math.max(1,Math.round(bitmap.height*ratio)))
    surface.getContext('2d').drawImage(bitmap,0,0,surface.width,surface.height)
    return await surface.convertToBlob({type:'image/png'})
  }catch{return null}
  finally{bitmap?.close()}
}
async function addPictures(buffer,sheets,budget,count){
  const xml=new ExcelJS.Workbook()
  await xml.xlsx.load(buffer)
  const media=new Map()
  let remaining=budget.images
  for(const ws of xml.worksheets){
    const target=sheets.find(s=>s.name===ws.name)
    if(!target)throw Error('图片工作表无法核对')
    for(const ref of ws.getImages()){
      if(--remaining<0)throw Error('图片引用过多，请拆分文件')
      const anchor=ref.range?.tl
      const pic=xml.getImage(ref.imageId)
      if(!anchor)throw Error('存在无法定位的图片，请核对原表')
      if(!media.has(ref.imageId)){
        const valid=pic?.buffer&&['png','jpeg','jpg','gif','webp'].includes(pic.extension)
        media.set(ref.imageId,valid?await thumbnail(pic):null)
      }
      target.images.push({line:anchor.nativeRow+1,col:anchor.nativeCol,thumbnail:media.get(ref.imageId)})
    }
  }
  if(media.size!==count)throw Error('图片数量与行定位不一致，请核对原表')
}

export async function readWorkbook(file,budget){
  const extension=checkFile(file)
  checkBudget(budget)
  const buffer=await file.arrayBuffer()
  if(buffer.byteLength!==file.size)throw Error('文件长度已变化，请重新选择')
  const first=new Uint8Array(buffer,0,Math.min(buffer.byteLength,8))
  const old=extension==='xls',binary=old||extension==='xlsb'
  let archive
  if(old){
    if(!([208,207,17,224,161,177,26,225].every((v,i)=>v===first[i])||
      first[0]===9&&[0,2,4,8].includes(first[1])))throw Error('文件与扩展名不一致')
    if(buffer.byteLength>budget.expandedBytes)throw Error('旧工作簿过大')
  }else{
    archive=await inspectArchive(buffer,budget)
    if(archive.xml===archive.binary||archive.binary!==binary)throw Error('文件与扩展名不一致')
  }
  const book=read(buffer,{type:'array',cellFormula:true,cellHTML:false,bookVBA:false,cellNF:true,sheetStubs:true})
  if(!book.SheetNames.length||book.SheetNames.length>budget.sheets)throw Error('工作表为空或超过解析上限')
  const counts={cells:budget.cells}
  const sheets=book.SheetNames.map(name=>({name,binary,rows:readRows(book.Sheets[name],counts,book),images:[]}))
  if(!binary&&archive.images)await addPictures(buffer,sheets,budget,archive.images)
  return {fileHash:await digest(buffer),sheets}
}
