// Imported exclusively by the local acceptance launcher. No registration
// path in the production server, no secret in the HTML or in the picker API.
import {buildApp} from '../dist/main.js'
import {browserPasses,checkTestTarget} from './browserPasses.js'
import {mount} from './loginPicker.js'
import {deviceAuthority} from './devices.js'
import {browserUi,sessionGate} from './browserUi.js'

function cookie(req,cookieName){
  const found=req.headers.cookie?.split(/;\s*/).filter(x=>x.startsWith(cookieName))
  return found?.length===1?found[0].slice(cookieName.length):''
}

export async function startBrowserAcceptance(env,options){
  const origin=checkTestTarget(env)
  const host=new URL(origin).host
  if(String(env.QMS_PORT)==='49270'&&!options.storage)throw Error('统一验收入口要求本机授权存储')
  const devices=deviceAuthority({origin,scope:origin+new URL(env.QMS_DATABASE).pathname,
    storage:options.storage,now:options.now})
  const passes=browserPasses({...options,devices})
  const {app,port}=await buildApp(env)
  const renewal=new WeakMap()
  const matches=req=>req.protocol==='https'&&req.ip==='127.0.0.1'&&req.headers.host===host
  const trusted=req=>matches(req)&&req.headers.origin===origin&&req.headers['x-qms-client']==='web'&&
    req.headers['sec-fetch-site']==='same-origin'&&req.headers['content-type']==='application/json'
  const client='('+browserUi.toString()+')('+mount.toString()+','+sessionGate.toString()+')'
  // Cookies are shared across ports. Translate only this instance's session
  // at the local harness boundary, including sign-out and directory requests.
  const cookieName='__Host-qms-accept-'+port+'='
  const local='__Host-qms-local-'+port+'='
  const product='__Host-qms='
  app.addHook('onRequest',async req=>{
    const value=cookie(req,local)
    req.headers.cookie=[value&&product+value,cookieName+cookie(req,cookieName)].filter(Boolean).join('; ')
  })
  const denied=reply=>reply.code(403).send({error:'本机验收未启用'})
  const setCookie=(reply,value,age)=>reply.header('set-cookie',cookieName+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age)

  // Serve verified assets unchanged to the normal readiness probe. Only
  // a top-level document in the isolated harness receives the extra script.
  app.addHook('onSend',async (req,reply,payload)=>{
    const header=reply.getHeader('set-cookie')
    if(typeof header==='string'&&header.startsWith(product)){
      reply.removeHeader('set-cookie')
      reply.header('set-cookie',local+header.slice(product.length))
    }
    // Only renew a completed, successful QMS login. Never rewrite its result.
    if(renewal.has(req)&&reply.statusCode===200){
      try{devices.touch(renewal.get(req))}
      catch{console.error('验收设备续期失败，请检查本机授权存储')}
      renewal.delete(req)
    }
    if(req.method!=='GET'||req.url.split('?')[0]!=='/'||reply.statusCode!==200||!matches(req)||
      req.headers['sec-fetch-dest']!=='document')return payload
    reply.header('x-frame-options','DENY')
    return payload.toString().replace('</body>','<div id="qms-helper-status" role="status" style="position:fixed;bottom:0;right:0;background:white;color:#754600;z-index:2500">验收辅助加载中，若未恢复请刷新或联系本机管理员</div><script src="/_accept/picker.js"></script></body>')
  })
  app.get('/_accept/picker.js',async(req,reply)=>{
    if(!matches(req)||req.headers['sec-fetch-site']!=='same-origin')return denied(reply)
    return reply.type('text/javascript; charset=utf-8').send(client)
  })
  app.post('/_accept/:action',{bodyLimit:1024},async(req,reply)=>{
    if(!trusted(req))return denied(reply)
    const body=req.body??{}
    const {id,key,sequence,page}=body
    const action=req.params.action
    try{
      if(action==='begin')return passes.begin(body.publicKey)??denied(reply)
      if(action==='check')return {approved:Boolean(passes.approve(id))}
      if(action==='challenge')return devices.challenge(id)
      if(!['resume','issue','forget'].includes(action)||!devices.prove(action,body))return denied(reply)
      const binding=passes.resume(id)
      if(action==='forget'){
        devices.revoke(id)
        passes.forget(id,binding)
        setCookie(reply,'',0)
        return {done:true}
      }
      if(action==='issue'){
        const ticket=passes.issue(id,binding,key,sequence,page)
        if(!ticket)return denied(reply)
        setCookie(reply,binding,28800)
        return ticket
      }
      return passes.status(id,binding,page)
    }catch{
      return reply.code(503).send({error:'设备授权记录无法使用，请检查本机保护存储'})
    }
  })

  // Resolve a one-use masked value before the original schema, rate limit,
  // password comparison, account state check, audit and session creation.
  app.addHook('preValidation',async(req,reply)=>{
    if(req.method!=='POST'||req.url!=='/api/v1/auth/login'||
       typeof req.body?.password!=='string'||!/^qs-test-[0-9a-f-]{36}$/.test(req.body.password))return
    const reject=(message='验收凭证已失效，请重新选择角色或手动登录')=>reply.code(403).send({code:'FORBIDDEN',requestId:req.id,message})
    if(!trusted(req))return reject()
    let secret
    try{secret=passes.redeem(cookie(req,cookieName),req.body,id=>renewal.set(req,id))}catch{return reject('本机凭据暂不可用，请检查验收存储或手动登录')}
    if(!secret)return reject()
    req.body.password=secret
  })
  await app.listen({host:'127.0.0.1',port})
  return app
}
