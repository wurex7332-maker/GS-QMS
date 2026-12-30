import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {existsSync,writeFileSync,unlinkSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {confirmFromConsole} from '../integration/browserApproval.js'
import {backend,location,onlyLocal,folder,regular,read,guard,PreviewError,version,atomic} from './paths.js'
import {load,localVault} from './vault.js'
import {verify,describe,openInstance} from './instance.js'

const vault=localVault()
const trial=process.env.GS_PREVIEW_TRIAL??''
const locate=name=>location(name,trial)
const home=join(backend,'tmp','env-01',trial||'manual')
const message=e=>e instanceof PreviewError?e.message:'实例未就绪或校验失败，请保留目录核对进程、端口、证书和版本'
async function waitFor(check,seconds){
  const end=Date.now()+seconds*1000
  while(Date.now()<end){
    if(await check())return
    await delay(250)
  }
  guard(false,'等待超时，未确认实例状态，禁止重复操作或清理')
}
async function status(loc){
  if(!existsSync(loc.dir))return
  const s=load(loc,vault)
  if(!s.pid)return
  await verify(loc,s)
  guard(Number.isSafeInteger(s.pid)&&s.pid>1)
  const shell=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  const test="$ErrorActionPreference='Stop';$c=Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort "+s.port+
    ";if($c.OwningProcess -ne "+s.pid+"){throw 'pid'};"+
    "$p=Get-CimInstance Win32_Process -Filter 'ProcessId="+s.pid+"';"+
    "if($p.ExecutablePath -ne $env:ENV_NODE -or $p.CommandLine -notlike '*preview/cli.js "+loc.name+" worker *'){throw 'worker'}"
  execFileSync(shell,['-NoProfile','-NonInteractive','-Command',test],{
    windowsHide:true,stdio:'pipe',env:{...process.env,ENV_NODE:process.execPath}})
  return s
}
async function worker(loc,id){
  guard(/^[0-9a-f-]{36}$/.test(id))
  const lock=join(home,loc.name+'.lock')
  guard(read(regular(lock),'utf8')===id)
  const reply=join(home,id)
  let handle
  try{
    handle=await openInstance(loc,vault)
    const {nonce}=handle.s
    const signal=join(loc.dir,'stop-'+nonce)
    let closing=false
    const close=async()=>{
      if(closing)return
      closing=true
      clearInterval(timer)
      try{await handle.close()}catch{process.exitCode=1}
    }
    const timer=setInterval(()=>{
      if(existsSync(signal)){
        if(read(regular(signal),'utf8')!==nonce)return
        unlinkSync(signal)
        void close()
      }
    },350)
    process.once('SIGINT',close)
    process.once('SIGTERM',close)
    atomic(reply,JSON.stringify({ok:true,changed:handle.changed}))
  }catch(e){
    atomic(reply,JSON.stringify({ok:false,reason:message(e)}))
    process.exitCode=1
  }
}
async function launch(loc,id){
  const shell=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  // No URL, credential, or user-controlled path on the service command line.
  execFileSync(shell,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Start-Process -FilePath $env:ENV_NODE -WorkingDirectory $env:ENV_BACKEND -ArgumentList 'preview/cli.js "+loc.name+" worker "+id+"' -WindowStyle Hidden"],
    {cwd:backend,env:{...process.env,ENV_NODE:process.execPath,ENV_BACKEND:backend},windowsHide:true,stdio:'pipe'})
  const reply=join(home,id)
  await waitFor(()=>existsSync(reply),240)
  const r=JSON.parse(read(regular(reply)))
  unlinkSync(reply)
  guard(r.ok,r.reason)
  const s=await status(loc)
  guard(s)
  if(r.changed)console.log('原端口被占用，已分配新地址，请重新确认此设备。')
  console.log(describe(loc,s))
}
async function command(loc,op,id){
  const s=await status(loc)
  if(op==='status'){
    if(!s)return console.log(loc.name,existsSync(loc.dir)?'已停止':'尚未创建')
    const rev=version()
    return console.log(describe(loc,s),rev.commit===s.rev.commit&&rev.source===s.rev.source?'已就绪':'正在运行旧版本，请核对后升级')
  }
  if(op==='confirm'){
    guard(s,'请先启动模块')
    console.log(describe(loc,s))
    return confirmFromConsole(loc.dir)
  }
  if(op==='plan'||op==='apply'){
    guard(!s,'请先停止本模块，保护使用中的会话')
    const p=await openInstance(loc,vault,op)
    console.log('缺项',p.missing,'保留现有状态',p.retained,'冲突',p.conflicts)
    guard(!p.conflicts.length,'存在冲突，本次未补缺')
    if(op==='apply')console.log('新增',p.missing.length)
    return
  }
  guard(['start','stop','restart'].includes(op),'支持 start、status、stop、restart、confirm、plan、apply')
  if(s&&op==='start'){
    const rev=version()
    guard(s.rev.source===rev.source,'原实例版本不同，请核对升级')
    return console.log(describe(loc,s))
  }
  if(s){
    if(op==='restart'){
      const rev=version()
      guard(rev.source===s.rev.source,'代码变化，保持原服务')
    }
    guard(/^[0-9a-f-]{36}$/.test(s.nonce))
    const signal=join(loc.dir,'stop-'+s.nonce)
    writeFileSync(signal,s.nonce,{flag:'wx',mode:0o600})
    await waitFor(()=>!existsSync(signal)&&!load(loc,vault).pid,90)
  }
  if(op==='stop')return console.log(loc.name,'已停止，保留原数据')
  return launch(loc,id)
}
async function run(){
  onlyLocal()
  const [name,op='start',token]=process.argv.slice(2)
  if(op==='worker')return worker(locate(name),token)
  guard(name&&!token&&(name!=='status'||op==='start'),'请选择模块或 status')
  for(const module of name==='status'?['iqc','qe']:[name]){
    const loc=locate(module),id=randomUUID()
    folder(home,true)
    const lock=join(home,module+'.lock')
    guard(!existsSync(lock),'本模块正在维护，或上次未确认完成')
    writeFileSync(lock,id,{flag:'wx',mode:0o600})
    try{await command(loc,name==='status'?'status':op,id)}
    finally{if(read(regular(lock),'utf8')===id)unlinkSync(lock)}
  }
}
run().catch(e=>{console.error(message(e));process.exitCode=1})
