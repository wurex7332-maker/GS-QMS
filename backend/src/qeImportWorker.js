import {readWorkbook} from './qeImportRead.js'
import {inspectLegacy} from './qeImportLegacy.js'
const limits={entries:2048,sheets:24,cells:160000,images:120,expandedBytes:100*1024*1024,timeMs:10000,records:320000}
const chunks=[]
let size=0
try{
  for await(const chunk of process.stdin){
    size+=chunk.length
    if(size>50*1024*1024)throw Error()
    chunks.push(chunk)
  }
  const data=Buffer.concat(chunks)
  const ext=process.argv[2]
  if(ext==='xls')inspectLegacy(data,limits)
  const book=await readWorkbook(new File([data],'input.'+ext),limits)
  const sheet=book.sheets[Number(process.argv[3])]
  if(!sheet)throw Error()
  const output=JSON.stringify(sheet)
  if(Buffer.byteLength(output)>24*1024*1024)throw Error()
  process.stdout.write(output)
}catch{
  process.exitCode=1
}
