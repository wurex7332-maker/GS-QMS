import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

export async function resources(t){
  const root=await mkdtemp(join(tmpdir(),'gs-qms-test-'))
  const files=join(root,'attachments')
  const password=randomUUID()
  const dbPort=await port()
  const cluster=new EmbeddedPostgres({
    databaseDir:join(root,'pg'), port:dbPort, user:'qms_test', password,
    initdbFlags:['--locale=C','--encoding=UTF8'], postgresFlags:['-h','127.0.0.1'],
    authMethod:'scram-sha-256', onLog:()=>{}
  })
  let started=false
  // pg_ctl starts the Windows server with a restricted token.
  const win=process.platform==='win32'
  async function control(...args){
    const {pg_ctl}=await import('@embedded-postgres/windows-x64')
    execFileSync(pg_ctl,['-D',join(root,'pg'),'-w','-t','20',...args],{windowsHide:true,stdio:"ignore"})
  }
  async function stop(){
    if(started) {
      if(win) await control('stop','-m','fast')
      else await cluster.stop()
    }
    started=false
  }
  t.after(async()=>{
    await stop()
    await rm(root,{force:true,recursive:true,maxRetries:4})
  })
  await mkdir(files)
  await cluster.initialise()
  if(win) await control('start','-l',join(root,'postgres.log'),'-o','-h 127.0.0.1 -p '+dbPort)
  else await cluster.start()
  started=true
  return {root,files,stop,url:'postgres://qms_test:'+password+'@127.0.0.1:'+dbPort+'/postgres'}
}
