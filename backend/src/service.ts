import { mountAuth,type AuthProvider } from './authRoutes.ts'
import Fastify from 'fastify'
import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { failure, paths, query, statuses } from './contract.ts'
import { directoryApi } from './directory.ts'
import { directoryHandler, type DirectoryAccess } from './directoryService.ts'

const settings = z.strictObject({
  QMS_ENV:z.enum(['test','development','acceptance','production']),
  QMS_DATABASE:z.url({protocol:/^postgres(ql)?$/}).refine(value=>{
    const db = new URL(value)
    return Boolean(db.hostname && db.username && db.password && db.pathname.length>1 && !db.search && !db.hash)
  }),
  QMS_EPOCH:z.uuid().optional(),
  QMS_AUDIT_DATABASE:z.url({protocol:/^postgres(ql)?$/}).optional(),
  QMS_ATTACHMENTS:z.string().refine(isAbsolute),
  QMS_KEY:z.string().trim().min(1),
  QMS_CERT:z.string().trim().min(1),
  QMS_PORT:z.coerce.number().int().min(1).max(65535)
})
export function config(env: NodeJS.ProcessEnv) {
  const values = Object.entries(env).filter(([key])=>/^(QMS_|VITE_)/i.test(key))
  const result = settings.safeParse(Object.fromEntries(values))
  if (!result.success) throw Error('服务配置无效')
  const {QMS_DATABASE,QMS_AUDIT_DATABASE,QMS_EPOCH}=result.data
  if(!!QMS_EPOCH!==!!QMS_AUDIT_DATABASE) throw Error('缺少审计连接或恢复代次')
  if(QMS_AUDIT_DATABASE){
    const a=new URL(QMS_AUDIT_DATABASE),b=new URL(QMS_DATABASE)
    if(a.host!==b.host || a.pathname!==b.pathname || !a.password || a.search || a.hash ||
      a.username!=='qms_audit_writer' || b.username!=='qms_run') throw Error('账号服务连接配置无效')
  }
  return result.data
}

export function service(check:()=>Promise<void>, tls?:{key:Buffer,cert:Buffer}, directory?:DirectoryAccess, auth?:AuthProvider) {
  const app = Fastify({https:tls ?? null,requestIdHeader:false,genReqId:()=>randomUUID(),exposeHeadRoutes:false})
  app.addHook('onRequest', async (_req, reply)=> {reply.header('cache-control','no-store')})
  app.setErrorHandler((err, req, reply)=>{
    const bad = err instanceof Error && 'statusCode' in err && Number(err.statusCode) < 500
    return reply.code(bad ? 400 : 500).send(failure.parse({
      code:bad?'INVALID_REQUEST':'INTERNAL_ERROR', message:bad?'请求格式错误':'服务异常', requestId:req.id
    }))
  })
  app.setNotFoundHandler((req,reply)=>reply.code(404).send(failure.parse({
    code:'NOT_FOUND',message:'未找到资源',requestId:req.id
  })))
  for (const kind of ['live','ready'] as const) {
    app.get(paths[kind],async (req,reply)=>{
      if (!query.safeParse(req.query).success) return reply.code(400).send(failure.parse({
        code:'INVALID_REQUEST',message:'请求参数无效',requestId:req.id
      }))
      if (kind==='ready') {
        try { await check() }
        catch { return reply.code(503).send(failure.parse({
          code:'UNAVAILABLE',message:'服务暂未就绪',requestId:req.id
        })) }
      }
      return statuses[kind].parse({status:kind})
    })
  }
  const handler=directoryHandler(directory)
  for(const route of Object.values(directoryApi)){
    app.route({method:route.method,url:route.path,handler})
  }
  mountAuth(app,auth)
  return app
}
