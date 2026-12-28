import { readFile, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { publicFiles } from './publish.ts'
import { authService,directoryAccess } from './authService.ts'
import { config,service } from './service.ts'

async function verifyStorage(directory:string) {
  const name=join(directory,'.probe-'+randomUUID())
  const file=await open(name,'wx+',0o600)
  try {
    await file.write('1')
    const data=Buffer.alloc(1)
    await file.read(data,0,1,0)
    if(data.toString()!=='1') throw Error('附件校验失败')
  } finally {
    await file.close()
    await unlink(name)
  }
}

export async function buildApp(env:NodeJS.ProcessEnv){
  const c=config(env)
  const root=fileURLToPath(new URL('../../frontend/formal/dist/',import.meta.url))
  const manifest=JSON.parse(await readFile(new URL('./assets.json',import.meta.url),'utf8'))
  const files=await publicFiles(root,[c.QMS_ATTACHMENTS,c.QMS_KEY,c.QMS_CERT],manifest)
  const tls={key:await readFile(c.QMS_KEY),cert:await readFile(c.QMS_CERT)}
  const pool=new pg.Pool({connectionString:c.QMS_DATABASE,connectionTimeoutMillis:2500,query_timeout:2500})
  pool.on('error',()=>console.error('数据库连接中断'))
  const writer=c.QMS_AUDIT_DATABASE?new pg.Pool({connectionString:c.QMS_AUDIT_DATABASE,
    connectionTimeoutMillis:2500,query_timeout:2500}):undefined
  writer?.on('error',()=>console.error('审计连接中断'))
  const app=service(async()=>{
    await pool.query('SELECT 1')
    await verifyStorage(c.QMS_ATTACHMENTS)
  },tls,writer&&c.QMS_EPOCH?directoryAccess(pool,writer,c.QMS_EPOCH):undefined,
    writer&&c.QMS_EPOCH?authService(pool,writer,c.QMS_EPOCH,c.QMS_ATTACHMENTS):undefined)
  if(writer) app.addHook('onClose',async()=>writer.end())
  app.addHook('onClose',async()=>pool.end())
  for(const {name,data,type} of files){
    app.get(name==='index.html'?'/':'/'+name,async (_req,reply)=>
      reply.type(type+'; charset=utf-8').send(data))
  }
  return {app,port:c.QMS_PORT}
}

export async function start(env:NodeJS.ProcessEnv){
  const {app,port}=await buildApp(env)
  await app.listen({host:'127.0.0.1',port})
  return app
}

if(import.meta.main) {
  try {
    const app=await start(process.env)
    for(const sig of ['SIGINT','SIGTERM']) process.once(sig,()=>void app.close())
  } catch {
    console.error('启动失败，请检查配置、证书、静态产物及端口')
    process.exitCode=1
  }
}
