import { readFile, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import serveStatic from '@fastify/static'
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

export async function start(env:NodeJS.ProcessEnv){
  const c=config(env)
  const root=fileURLToPath(new URL('../../frontend/formal/dist/',import.meta.url))
  await readFile(join(root,'index.html'))
  const tls={key:await readFile(c.QMS_KEY),cert:await readFile(c.QMS_CERT)}
  const pool=new pg.Pool({connectionString:c.QMS_DATABASE,connectionTimeoutMillis:2500,query_timeout:2500})
  pool.on('error',()=>console.error('数据库连接中断'))
  const app=service(async()=>{
    await pool.query('SELECT 1')
    await verifyStorage(c.QMS_ATTACHMENTS)
  },tls)
  app.addHook('onClose',async()=>pool.end())
  await app.register(serveStatic,{root,wildcard:false})
  await app.listen({host:'127.0.0.1',port:c.QMS_PORT})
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
