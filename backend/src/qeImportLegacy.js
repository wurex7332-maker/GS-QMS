import {CFB} from '@e965/xlsx'
const requireValid=value=>{if(!value)throw Error('旧表结构、加密或资源限制不支持，请分表另存为 xlsx')}
export function inspectLegacy(raw,budget){
  let data=raw
  if(raw.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1'){
    requireValid(raw.length>=512)
    const sector=2**raw.readUInt16LE(30)
    requireValid([512,4096].includes(sector)&&raw.length%sector===0)
    const count=raw.length/sector-1
    const directory=raw.readUInt32LE(48)
    requireValid(directory<count&&raw.readUInt32LE(44)<=count&&raw.readUInt32LE(64)<=count&&raw.readUInt32LE(72)<=count)
    const contents=CFB.read(raw,{type:'buffer'})
    let total=0
    requireValid(contents.FileIndex.length<=budget.entries)
    for(const item of contents.FileIndex){
      if(item.type!==2)continue
      total+=item.size
      requireValid(item.size>=0&&total<=budget.expandedBytes&&item.size===item.content?.length)
    }
    const sources=contents.FileIndex.filter(s=>s.type===2&&/^(Workbook|Book)$/i.test(s.name))
    requireValid(sources.length===1)
    data=Buffer.from(sources[0].content)
  }
  let records=0,sheets=0,cells=0,pos=0
  for(;pos+4<=data.length;){
    const op=data.readUInt16LE(pos),size=data.readUInt16LE(pos+2)
    if(op===0&&size===0)break
    requireValid(size<=data.length-pos-4&&++records<=budget.records&&op!==0x2f)
    if(op===0x85)requireValid(++sheets<=budget.sheets)
    if([0x0203,0x0204,0x0205,0x0006,0x00fd,0x027e,0x00bd,0x00be].includes(op)){
      requireValid(size>=4&&data.readUInt16LE(pos+6)<128)
      const columns=[0x00bd,0x00be].includes(op)?data.readUInt16LE(pos+size+2)-data.readUInt16LE(pos+6)+1:1
      requireValid(columns>=1&&columns<=128)
      cells+=columns
      requireValid(cells<=budget.cells)
    }
    if(op===0x00e5){
      requireValid(size>=2)
      const ranges=data.readUInt16LE(pos+4)
      requireValid(2+ranges*8<=size)
      for(let i=0;i<ranges;i++){
        const p=pos+6+8*i
        const rows=data.readUInt16LE(p+2)-data.readUInt16LE(p)+1
        const cols=data.readUInt16LE(p+6)-data.readUInt16LE(p+4)+1
        requireValid(rows>0&&cols>0&&cols<=128)
        cells+=rows*cols
        requireValid(cells<=budget.cells)
      }
    }
    pos+=4+size
  }
  requireValid(records>0&&data.subarray(pos).every(v=>v===0))
  return {records,sheets,cells}
}
