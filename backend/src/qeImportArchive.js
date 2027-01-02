export const maxBytes=50*1024*1024
export function checkFile(file){
  if(!file||!Number.isSafeInteger(file.size)||file.size<=0)throw Error('请选择非空的 Excel 工作簿')
  if(file.size>maxBytes)throw Error('请选择不超过 50 MB 的 Excel 文件')
  const suffix=/\.(xls[xmb]?)$/i.exec(file.name)
  if(!suffix||file.name.startsWith('~$'))throw Error('请选择 .xls、.xlsx、.xlsm 或 .xlsb 工作簿，不支持临时文件')
  return suffix[1].toLowerCase()
}

// Resource budgets come from the host, not from workbook metadata.
export function checkBudget(budget){
  for(const k of ['expandedBytes','sheets','images','entries','cells','timeMs']){
    if(!Number.isSafeInteger(budget?.[k])||budget[k]<1)throw Error('缺少文件解析安全限制')
  }
}
const invalid=()=>{throw Error('工作簿结构异常或加密，请另存为普通 Excel 文件')}
const excessive=()=>{throw Error('工作簿解压后过大，请拆分文件')}
async function verifyLength(source,method,size){
  if(!method){if(source.length!==size)invalid();return}
  const stream=new Blob([source]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader=stream.getReader()
  let actual=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      actual+=value.byteLength
      if(actual>size){await reader.cancel();excessive()}
    }
  }finally{reader.releaseLock()}
  if(actual!==size)invalid()
}

// Only regular single-disk, unencrypted STORE/DEFLATE workbooks. Validate both
// directory totals and streamed bytes before the spreadsheet library allocates.
export async function inspectArchive(buffer,budget){
  checkBudget(budget)
  if(buffer.byteLength>maxBytes)excessive()
  const view=new DataView(buffer),bytes=new Uint8Array(buffer)
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true)
  let end=bytes.length-22
  const min=Math.max(0,end-65535)
  while(end>=min&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==bytes.length))end--
  if(end<min||u32(end+4)||u16(end+8)!==u16(end+10))invalid()
  const count=u16(end+10),directory=u32(end+16)
  if(!count||count===65535||directory+u32(end+12)!==end)invalid()
  if(count>budget.entries)throw Error('工作簿文件项过多')
  let pos=directory,total=0,sheets=0,images=0
  const names=new Set(),parts=[],decoder=new TextDecoder('utf-8',{fatal:true})
  for(let i=0;i<count;i++){
    if(pos+46>end||u32(pos)!==0x02014b50)invalid()
    const flags=u16(pos+8),method=u16(pos+10),packed=u32(pos+20),size=u32(pos+24)
    const n=u16(pos+28),local=u32(pos+42)
    const next=pos+46+n+u16(pos+30)+u16(pos+32)
    if(next>end||!n||flags&1||![0,8].includes(method)||u16(pos+34))invalid()
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+n)).toLowerCase()
    if(names.has(name)||name.startsWith('/')||name.includes('\\')||name.includes('\0')||
      name.split('/').some(v=>v==='.'||v==='..'))invalid()
    names.add(name)
    if(/^xl\/worksheets\/[^/]+\.(xml|bin)$/.test(name)&&++sheets>budget.sheets)throw Error('工作表过多，请拆分文件')
    if(/^xl\/media\/[^/]+$/.test(name)&&++images>budget.images)throw Error('图片数量过多，请拆分文件')
    total+=size
    if(total>budget.expandedBytes)excessive()
    if(local+30>directory||u32(local)!==0x04034b50||u16(local+6)!==flags||
       u16(local+8)!==method||u16(local+26)!==n)invalid()
    const offset=local+30+n+u16(local+28)
    if(offset+packed>directory||!bytes.subarray(pos+46,pos+46+n).every((b,j)=>b===bytes[local+30+j]))invalid()
    if(!(flags&8)&&(u32(local+18)!==packed||u32(local+22)!==size))invalid()
    parts.push({local,offset,packed,method,size})
    pos=next
  }
  if(pos!==end)invalid()
  let last=0
  for(const part of parts.sort((a,b)=>a.local-b.local)){
    if(part.local<last)invalid()
    last=part.offset+part.packed
    await verifyLength(bytes.subarray(part.offset,last),part.method,part.size)
  }
  return {sheets,images,expanded:total,xml:names.has('xl/workbook.xml'),binary:names.has('xl/workbook.bin')}
}
