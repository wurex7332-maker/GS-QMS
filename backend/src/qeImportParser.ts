import {dirname,join,sep} from 'node:path'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {hash} from 'node:crypto'
import {z} from 'zod'
import type {Source} from './qeImportContract.ts'
import {deny} from './authRoutes.ts'

const col=z.int().min(0).max(127),line=z.int().min(1).max(1048576)
const text=z.string().max(32767).regex(/^[^\u0000]*$/)
const dict=<T extends z.ZodType>(v:T)=>z.record(z.string().regex(/^\d{1,3}$/),v)
const cellRow=z.strictObject({line,values:z.array(text.nullable()).max(128),bad:z.array(col),
  inherited:dict(line),ends:dict(col),original:dict(text)})
const image=z.object({line,col,source:z.string().nullable(),digest:z.string().optional(),png:z.string().optional()})
const sheet=z.strictObject({name:text,binary:z.boolean(),rows:z.array(cellRow).max(160000),images:z.array(image).max(120)})
export type Sheet=z.infer<typeof sheet>
const root=fileURLToPath(new URL('.',import.meta.url))
const reads=['Worker','Read','Decode','Legacy','Archive'].map(name=>join(root,'qeImport'+name+'.js'))
// Resolve dependencies in this package or its installed ancestor (isolated builds).
function permissions(){
  const paths=new Set(reads)
  for(const name of ['@e965/xlsx','exceljs','jpeg-js','pngjs']){
    let dir=dirname(fileURLToPath(import.meta.resolve(name)))
    while(!dir.endsWith(sep+'node_modules')){
      if(dirname(dir)===dir)deny(503)
      dir=dirname(dir)
    }
    paths.add(dir+sep)
  }
  return [...paths].map(path=>'--allow-fs-read='+path)
}
let running=0

// Parse outside the application process, without its environment, credentials,
// writable paths, database connection or access to the attachment store.
function decode(bytes:Buffer,source:Source,timeout:number){
  return new Promise<Sheet>((resolve,reject)=>{
    const child=spawn(process.execPath,['--permission',...permissions(),
      '--max-old-space-size=192','qeImportWorker.js',source.extension,String(source.mapping.sheet)],
      {cwd:root,windowsHide:true,env:{},stdio:['pipe','pipe','ignore']})
    const chunks:Buffer[]=[]
    let size=0,failed=false
    const stop=()=>{failed=true;child.kill('SIGKILL')}
    const timer=setTimeout(stop,timeout)
    child.once('error',()=>{failed=true})
    child.stdin.on('error',stop)
    child.stdout.on('error',stop)
    child.stdout.on('data',(chunk:Buffer)=>{
      size+=chunk.length
      if(size>24*1024*1024)stop()
      else chunks.push(chunk)
    })
    child.once('close',code=>{
      clearTimeout(timer)
      if(failed||code!==0)return reject(Error('parse'))
      try{resolve(sheet.parse(JSON.parse(Buffer.concat(chunks).toString())))}
      catch{reject(Error('format'))}
    })
    child.stdin.end(bytes)
  })
}
export async function parseSheet(source:Source,timeout=10000){
  if(running>=2)deny(429)
  const bytes=Buffer.from(source.data,'base64')
  if(!bytes.length||bytes.length>50*1024*1024||bytes.toString('base64')!==source.data||
    hash('sha256',bytes)!==source.fileHash)deny(422)
  running++
  try{return await decode(bytes,source,Math.min(10000,timeout))}
  catch{deny(422)}
  finally{running--}
}
