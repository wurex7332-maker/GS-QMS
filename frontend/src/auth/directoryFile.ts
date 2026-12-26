import * as XLSX from '@e965/xlsx'

const fields=['来源组织标识','来源人员标识','姓名','部门路径']
export function readDirectory(bytes:ArrayBuffer){
  if(bytes.byteLength>2*1024*1024 || new Uint8Array(bytes)[0]!==80)
    throw Error('请选择不超过 2 MB 的 xlsx 文件')
  const wb=XLSX.read(bytes,{type:'array',cellFormula:true,sheetRows:502,bookVBA:true})
  if(wb.SheetNames.length!==1 || wb.SheetNames[0]!=='人员名单' || wb.vbaraw)
    throw Error('仅接收一张名为「人员名单」的工作表')
  const sheet=wb.Sheets['人员名单']
  const area=XLSX.utils.decode_range(sheet['!fullref']||sheet['!ref']||'A1')
  if(area.e.r<1 || area.e.r>500 || area.e.c!==3 || sheet['!merges']?.length)
    throw Error('请使用四列文本，填写 1 至 500 行，不要合并单元格')
  for(const key of Object.keys(sheet)){
    if(key.startsWith('!')) continue
    const pos=XLSX.utils.decode_cell(key)
    const cell=sheet[key]
    if(pos.c>3 || pos.r>area.e.r || cell.f || cell.F || cell.t!=='s')
      throw Error(key+' 请填写纯文本，不接受公式、数值或额外列')
  }
  const table=XLSX.utils.sheet_to_json<string[]>(sheet,{header:1,range:0,raw:true,blankrows:true,defval:''})
  if(!fields.every((label,i)=>table[0]?.[i]===label)) throw Error('首行应为 '+fields.join('、'))
  return table.slice(1).map(([org,external,name,path])=>({org,external,name,path}))
}
