// Imported exclusively by the local acceptance launcher. No registration
// path in the production server, no secret in the HTML or in the picker API.
import {buildApp} from '../dist/main.js'
import {browserPasses,checkTestTarget} from './browserPasses.js'
import {mount} from './loginPicker.js'
import {browserUi} from './browserUi.js'

const cookieName='__Host-qms-accept='
function cookie(req){
  const found=req.headers.cookie?.split(/;\s*/).filter(x=>x.startsWith(cookieName))
  return found?.length===1?found[0].slice(cookieName.length):''
}

export async function startBrowserAcceptance(env,options){
  const origin=checkTestTarget(env)
  const host=new URL(origin).host
  const passes=browserPasses(options)
  const {app,port}=await buildApp(env)
  const matches=req=>req.protocol==='https'&&req.ip==='127.0.0.1'&&req.headers.host===host
  const trusted=req=>matches(req)&&req.headers.origin===origin&&req.headers['x-qms-client']==='web'&&
    req.headers['sec-fetch-site']==='same-origin'&&req.headers['content-type']==='application/json'
  const client='('+browserUi.toString()+')('+mount.toString()+')'
  const denied=reply=>reply.code(403).send({error:'本机验收未启用'})
  const setCookie=(reply,value,age)=>reply.header('set-cookie',cookieName+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age)

  // Serve verified assets unchanged to the normal readiness probe. Only
  // a top-level document in the isolated harness receives the extra script.
  app.addHook('onSend',async (req,reply,payload)=>{
    if(req.method!=='GET'||req.url!=='/'||reply.statusCode!==200||!matches(req)||
      req.headers['sec-fetch-dest']!=='document')return payload
    reply.header('x-frame-options','DENY')
    return payload.toString().replace('</body>','<script src="/_accept/picker.js"></script></body>')
  })
  app.get('/_accept/picker.js',async(req,reply)=>{
    if(!matches(req)||req.headers['sec-fetch-site']!=='same-origin')return denied(reply)
    return reply.type('text/javascript; charset=utf-8').send(client)
  })
  app.post('/_accept/:action',{bodyLimit:512},async(req,reply)=>{
    if(!trusted(req))return denied(reply)
    const {id,key,sequence,page}=req.body??{}
    const binding=cookie(req)
    switch(req.params.action){
      case 'begin':return passes.begin()??denied(reply)
      case 'check':{
        const current=passes.status(id,binding,page)
        if(current)return current
        let accepted
        try{accepted=passes.approve(id,binding)}catch{return reply.code(429).send({error:'本机确认暂不可用'})}
        if(!accepted)return {waiting:true}
        setCookie(reply,accepted,28800)
        return passes.status(id,accepted,page)
      }
      case 'issue':return passes.issue(id,binding,key,sequence,page)??denied(reply)
      case 'forget':
        if(!passes.status(id,binding))return denied(reply)
        passes.forget(id,binding)
        setCookie(reply,'',0)
        return {done:true}
      default:return denied(reply)
    }
  })

  // Resolve a one-use masked value before the original schema, rate limit,
  // password comparison, account state check, audit and session creation.
  app.addHook('preValidation',async(req,reply)=>{
    if(req.method!=='POST'||req.url!=='/api/v1/auth/login'||
       typeof req.body?.password!=='string'||!/^qs-test-[0-9a-f-]{36}$/.test(req.body.password))return
    const reject=()=>reply.code(403).send({code:'FORBIDDEN',requestId:req.id,message:'请重新选择测试账号或手动登录'})
    if(!trusted(req))return reject()
    let secret
    try{secret=passes.redeem(cookie(req),req.body)}catch{return reject()}
    if(!secret)return reject()
    req.body.password=secret
  })
  await app.listen({host:'127.0.0.1',port})
  return app
}
