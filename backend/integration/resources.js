import { mkdtemp, mkdir, rm, lstat, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, basename, resolve } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import EmbeddedPostgres from 'embedded-postgres'
import { execFileSync } from 'node:child_process'

export async function port(){
  const socket = createServer().listen(0,'127.0.0.1')
  await once(socket,'listening')
  const number=socket.address().port
  await new Promise(resolve=>socket.close(resolve))
  return number
}

export function checkCleanup(root){
  if(dirname(resolve(root))!==resolve(tmpdir()) || !/^gs-qms-test-[a-zA-Z0-9]{6}$/.test(basename(root)))
    throw Error('拒绝清理非测试目标')
}

export async function shutdown(beforeStop,stop){
  try { await beforeStop() } finally { await stop() }
}

export async function resources(t, beforeStop=async()=>{}){
  const root=await mkdtemp(join(tmpdir(),'gs-qms-test-'))
  const files=join(root,'attachments')
  const password=randomUUID()
  const dbPort=await port()
  const cluster=new EmbeddedPostgres({
    databaseDir:join(root,'pg'), port:dbPort, user:'qms_test', password,
    initdbFlags:['--locale=C','--encoding=UTF8'], postgresFlags:['-h','127.0.0.1'],
    authMethod:'scram-sha-256', onLog:()=>{}
  })
  let started=false, uncertain=false
  // pg_ctl starts the Windows server with a restricted token.
  const win=process.platform==='win32'
  async function control(...args){
    const {pg_ctl}=await import('@embedded-postgres/windows-x64')
    execFileSync(pg_ctl,['-D',join(root,'pg'),'-w','-t','50',...args],{windowsHide:true,stdio:"ignore"})
  }
  async function stop(){
    if(started) {
      if(win) await control('stop','-m','fast')
      else await cluster.stop()
    }
    started=false
  }
  t.after(async()=>{
    await shutdown(beforeStop,stop)
    if(uncertain) throw Error('未确认测试实例已停止，保留目录 '+root)
    checkCleanup(root)
    if((await lstat(root)).isSymbolicLink()) throw Error('拒绝清理目录链接')
    await rm(root,{force:true,recursive:true,maxRetries:4})
  })
  await mkdir(files)
  await cluster.initialise()
  if(win) {
    const log=join(root,'postgres.log')
    try { await control('start','-l',log,'-o','-h 127.0.0.1 -p '+dbPort) }
    catch(error){
      console.error((await readFile(log,'utf8').catch(()=> '无启动日志')).slice(-800))
      started=await lstat(join(root,'pg','postmaster.pid')).then(()=>true,()=>false)
      uncertain=!started
      throw error
    }
  }
  else await cluster.start()
  started=true
  return {root,files,stop,url:'postgres://qms_test:'+password+'@127.0.0.1:'+dbPort+'/postgres'}
}
