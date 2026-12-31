import {join,dirname} from 'node:path'
import {get} from 'node:https'
import {X509Certificate,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readdirSync,rmdirSync,rmSync} from 'node:fs'
import {deviceFile} from '../integration/devices.js'
import {localApproval} from '../integration/browserApproval.js'
import {location,onlyLocal,guard,regular,checkedTree,protectDir,read,folder,version,sha,windows} from './paths.js'
import {load,checkpoint,persist,checkState} from './vault.js'
import {choosePort,startCluster,connection,owner,checkCluster} from './cluster.js'
import {compile,fingerprint,loadModule,identity} from './build.js'
import {provision,reconcile} from './bootstrap.js'
import {examples} from './examples.js'
import {seats} from './template.js'
import {cleanup} from './cleanup.js'

function sslTool(){
  const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe'
  const openssl=process.env.OPENSSL||(windows&&existsSync(gitSSL)?gitSSL:'openssl')
  try{execFileSync(openssl,['version'],{windowsHide:true,timeout:5000,stdio:'pipe'})}
  catch{guard(false,'请先安装 OpenSSL 或配置 OPENSSL 路径')}
  return openssl
}
function certificate(loc,openssl){
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','90','-subj','/CN=localhost',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',join(loc.dir,'key.pem'),'-out',join(loc.dir,'cert.pem')],
    {windowsHide:true,stdio:'pipe'})
}
function verifyFiles(loc,s){
  checkState(loc,s)
  guard(fingerprint(loc.build)===s.bundle.hash,'构建校验失败')
  checkedTree(loc.files)
  for(const name of ['key.pem','cert.pem']){
    guard(sha(read(regular(join(loc.dir,name))))===s[name],'证书配置不符')
  }
  guard(Date.parse(new X509Certificate(read(join(loc.dir,'cert.pem'))).validTo)>Date.now(),'试用证书过期')
}
function config(loc,s){
  return {QMS_ENV:'test',QMS_PORT:String(s.port),QMS_DATABASE:connection(s,'qms_run'),
    QMS_AUDIT_DATABASE:connection(s,'qms_audit_writer'),QMS_EPOCH:s.epoch,
    QMS_ATTACHMENTS:loc.files,QMS_CERT:join(loc.dir,'cert.pem'),QMS_KEY:join(loc.dir,'key.pem')}
}
export const origin=s=>'https://127.0.0.1:'+s.port
export function describe(loc,s){
  return identity(loc,s.rev)+'  '+origin(s)+'/#/auth'
}
export async function verify(loc,s){
  onlyLocal()
  verifyFiles(loc,s)
  checkCluster(loc,s)
  const cert=read(join(loc.dir,'cert.pem'))
  const probe=path=>new Promise((ok,no)=>{
    const req=get(origin(s)+path,{ca:cert,agent:false,timeout:6000},r=>{
      if(r.statusCode!==200||!r.socket.getPeerCertificate().raw.equals(new X509Certificate(cert).raw)){
        r.destroy();return no(Error('HTTPS'))
      }
      const data=[]
      r.on('data',v=>data.push(v));r.on('end',()=>ok(Buffer.concat(data)))
    })
    req.on('error',no);req.on('timeout',()=>req.destroy(Error('timeout')))
  })
  guard(JSON.parse(await probe('/api/v1/ready')).status==='ready'&&sha(await probe('/'))===s.bundle.index)
  await owner(loc,s,async()=>{})
}
function validateLocation(loc){
  onlyLocal()
  const expected=location(loc.name,loc.trial)
  for(const k of Object.keys(expected))guard(expected[k]===loc[k])
}
async function fresh(loc){
  const tool=sslTool()
  folder(dirname(loc.dir),true)
  mkdirSync(loc.dir,{mode:0o700})
  protectDir(loc.dir)
  folder(loc.files,true)
  const rev=version()
  const passwords=Object.fromEntries(['qms_test','qms_migrate','qms_audit_writer','qms_audit_reader','qms_run'].map(k=>[k,randomUUID()]))
  const previous=process.env.NODE_ENV
  let bundle
  try{bundle=await compile(loc,rev)}
  finally{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous}
  certificate(loc,tool)
  return {owner:loc.dir,module:loc.name,trial:loc.trial,rev,bundle,instance:randomUUID(),passwords,
    setup:'init',db:'qms_test_'+randomUUID().replaceAll('-',''),team:randomUUID(),epoch:randomUUID(),logins:{},people:{},
    'cert.pem':sha(read(join(loc.dir,'cert.pem'))),'key.pem':sha(read(join(loc.dir,'key.pem')))}
}

export async function openInstance(loc,vault,mode='start',template=seats){
  validateLocation(loc)
  const first=!existsSync(loc.dir)
  guard(mode==='start'||!first,'请先启动试用环境')
  guard(loc.trial||template===seats)
  const s=first?await fresh(loc):load(loc,vault)
  guard(!s.pid&&!s.pgPid,'已有实例或未安全退出，拒绝重复启动')
  if(!first)verifyFiles(loc,s)
  const now=version()
  guard(s.rev.source===now.source,'代码发生变化，需核对升级，已保留原试用实例')
  const prior=s.port
  s.port=await choosePort(prior)
  s.pgPort=await choosePort(s.pgPort,s.port)
  verifyFiles(loc,s)
  const stop=await startCluster(loc,s,first)
  let app,retire,stopping=false
  const closeApp=async()=>{
    retire?.()
    await app?.close()
  }
  try{
    const cfg=config(loc,s)
    if(first)checkpoint(loc,vault,s)
    await reconcile(loc,s,vault)
    if(mode!=='start'){
      guard(!s.setup,'请先完成初次启动')
      const plan=await provision(loc,s,mode,template,vault)
      stopping=true
      await stop()
      return plan
    }
    if(s.setup==='init'){
      const plan=await provision(loc,s,'init',template,vault)
      guard(!plan.conflicts.length&&s.setup==='examples')
    }
    if(s.setup==='examples'){
      await examples(loc,s,cfg)
      delete s.setup
      checkpoint(loc,vault,s)
    }
    const {startBrowserAcceptance}=await loadModule(loc,'integration/browserAcceptance')
    const phones=Object.fromEntries(Object.entries(s.logins).map(([k,v])=>[k,v.phone]))
    app=await startBrowserAcceptance(cfg,{phones,credential:key=>s.logins[key],
      storage:deviceFile(loc.dir,vault),approved:localApproval(loc.dir)})
    retire=trackPreconnects(app.server)
    await verify(loc,s)
    s.pid=process.pid
    s.nonce=randomUUID()
    persist(loc,vault,s)
    return {loc,s,app,changed:Boolean(prior&&prior!==s.port),async close(){
      const current=load(loc,vault)
      guard(current.pid===process.pid&&current.nonce===s.nonce)
      if(loc.trial)await cleanup([closeApp,stop])
      else{
        await closeApp()
        await stop()
      }
      delete s.pid
      delete s.nonce
      persist(loc,vault,s)
    }}
  }catch(e){
    await cleanup([closeApp,()=>{if(!stopping&&s.pgPid)return stop()}],e)
  }
}
export function dispose(loc,vault,instance){
  validateLocation(loc)
  guard(loc.trial&&loc.dir===location(loc.name,loc.trial).dir)
  const s=load(loc,vault)
  guard(s.instance===instance&&!s.pid&&!s.pgPid&&!existsSync(join(loc.pg,'postmaster.pid')))
  checkedTree(loc.dir)
  guard(s.system===read(join(loc.pg,'global','pg_control')).subarray(0,8).toString('hex'))
  rmSync(loc.dir,{recursive:true,maxRetries:4})
  if(!readdirSync(dirname(loc.dir)).length)rmdirSync(dirname(loc.dir))
}

// An Edge tab can leave speculative TLS connections half-closed indefinitely.
// Track only this server's sockets with zero HTTP bytes. The first byte (even
// an incomplete header) transfers responsibility to the normal request drain.
export function trackPreconnects(server){
  const unused=new Set()
  let draining=false
  function forget(socket){unused.delete(socket)}
  server.on('secureConnection',socket=>{
    if(draining){socket.destroy();return}
    unused.add(socket)
    const release=()=>forget(socket)
    socket.once('data',release)
    socket.once('close',release)
  })
  server.prependListener('request',req=>forget(req.socket))
  return ()=>{
    draining=true
    for(const socket of unused)socket.destroy()
    unused.clear()
  }
}
