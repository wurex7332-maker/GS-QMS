import pg from 'pg'
import EmbeddedPostgres from 'embedded-postgres'
import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {cleanup} from './cleanup.js'
import {sha,guard,read,regular,folder,windows,safePort,checkedTree,onlyLocal} from './paths.js'
import {checkState} from './vault.js'
import {loadModule} from './build.js'

export async function choosePort(preferred,except){
  for(let i=0;i<20;i++){
    const n=i===0&&preferred?preferred:0
    if(n)guard(safePort(n))
    const socket=createServer()
    try{
      socket.listen(n,'127.0.0.1')
      await once(socket,'listening')
      const port=socket.address().port
      if(safePort(port)&&port!==except)return port
    }catch(e){if(!['EADDRINUSE','EACCES'].includes(e.code))throw e}
    finally{if(socket.listening)await new Promise(done=>socket.close(done))}
  }
  guard(false,'无可用的本机端口')
}
export function connection(s,role){
  guard(safePort(s.pgPort)&&/^qms_test_[a-f0-9]{32}$/.test(s.db))
  const url=new URL('postgres://127.0.0.1:'+s.pgPort+'/'+(role==='qms_test'?'postgres':s.db))
  url.username=role
  url.password=s.passwords[role]
  return url.href
}
function systemId(loc){
  return read(regular(join(loc.pg,'global','pg_control'))).subarray(0,8).toString('hex')
}
function clusterFiles(loc){
  return sha(JSON.stringify(['postgresql.conf','postgresql.auto.conf','pg_hba.conf','pg_ident.conf'].map(name=>
    sha(read(regular(join(loc.pg,name)))))))
}
function inspectCluster(loc,s,expectedPid){
  checkState(loc,s)
  folder(loc.pg)
  guard(s.system===systemId(loc),'数据库实例标识不符')
  return postmaster(loc,s,read(regular(join(loc.pg,'postmaster.pid')),'utf8'),expectedPid)
}
export function postmaster(loc,s,text,expectedPid){
  const lines=text.split(/\r?\n/)
  guard(lines[1]&&resolve(lines[1])===loc.pg&&Number(lines[3])===s.pgPort&&lines[5]==='127.0.0.1')
  const pid=Number(lines[0])
  guard(Number.isSafeInteger(pid)&&pid>1&&(!s.pgPid||s.pgPid===pid))
  guard(expectedPid===undefined||pid===expectedPid)
  const status=lines[7]?.trim()
  guard(status==='starting'||status==='ready')
  return {pid,status,childBound:expectedPid!==undefined}
}
export function checkCluster(loc,s){
  const {pid,status}=inspectCluster(loc,s)
  guard(status==='ready')
  return pid
}
export async function database(loc,s,role,task){
  checkCluster(loc,s)
  const c=new pg.Client({connectionString:connection(s,role),connectionTimeoutMillis:4000,statement_timeout:15000})
  let result
  try{
    await c.connect()
    const {rows:[r]}=await c.query("select inet_server_addr() host,inet_server_port() port,current_database() db,current_user who")
    guard(r.host==='127.0.0.1'&&r.port===s.pgPort&&r.who===role&&r.db===(role==='qms_test'?'postgres':s.db))
    result=await task(c)
  }catch(e){await cleanup([()=>c.end()],e)}
  await c.end()
  return result
}
export async function owner(loc,s,fn){
  return database(loc,s,'qms_migrate',async db=>{
    const {rows}=await db.query('select instance,root from preview_meta.owner')
    guard(rows.length===1&&rows[0].instance===s.instance&&rows[0].root===loc.dir)
    const {pending,scripts}=await loadModule(loc,'dist/data')
    guard(!pending(await scripts(),(await db.query('select name,digest from migration_log order by name')).rows).length,'需单独迁移')
    return fn(db)
  })
}
async function create(loc,s){
  const {verifyAdmin}=await loadModule(loc,'dist/recovery')
  const {migrate,scripts,checkTarget}=await loadModule(loc,'dist/data')
  const target=checkTarget({env:'test',host:'127.0.0.1',name:s.db})
  await database(loc,s,'qms_test',async c=>{
    await verifyAdmin(c)
    for(const role of ['qms_run','qms_migrate','qms_audit_reader','qms_audit_writer']){
      const value=s.passwords[role]
      guard(/^[0-9a-f-]{36}$/.test(value))
      await c.query("create role "+role+" login password '"+value+"'")
    }
    await c.query('create database '+target.name+' owner qms_migrate')
  })
  await database(loc,s,'qms_migrate',async db=>{
    await db.query('revoke create on schema public from public')
    await migrate(db,target,await scripts())
    await db.query('create schema preview_meta; create table preview_meta.owner(instance uuid primary key, root text not null); create table preview_meta.seat(label text primary key, person uuid unique, account uuid unique, role_id uuid unique)')
    await db.query('insert into preview_meta.owner values($1,$2)',[s.instance,loc.dir])
  })
}
export async function startCluster(loc,s,first){
  onlyLocal()
  checkState(loc,s)
  guard(!s.pgPid&&!s.pid)
  guard(!existsSync(join(loc.pg,'postmaster.pid')),'数据库仍在运行或上次未安全退出')
  if(!first){
    checkedTree(loc.pg)
    guard(s.system===systemId(loc)&&s.clusterFiles===clusterFiles(loc),'数据库与实例不匹配')
  }else guard(!existsSync(loc.pg))
  if(existsSync(join(loc.dir,'postgres.log')))regular(join(loc.dir,'postgres.log'))
  const cluster=new EmbeddedPostgres({databaseDir:loc.pg,port:s.pgPort,user:'qms_test',password:s.passwords.qms_test,
    persistent:true,initdbFlags:['--locale=C','--encoding=UTF8'],authMethod:'scram-sha-256',
    postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{}})
  const ctl=windows?(await import('@embedded-postgres/windows-x64')).pg_ctl:null
  const run=(...args)=>execFileSync(ctl,['-D',loc.pg,'-w','-t','45',...args],{windowsHide:true,stdio:'ignore'})
  if(first){
    await cluster.initialise()
    s.system=systemId(loc)
    s.clusterFiles=clusterFiles(loc)
  }
  if(windows)run('start','-l',join(loc.dir,'postgres.log'),'-o','-h 127.0.0.1 -p '+s.pgPort+' -c log_statement=none -c log_min_error_statement=panic')
  else await cluster.start().catch(e=>{throw e??Error('数据库启动进程提前退出')})
  const inspect=()=>{
    if(!windows){
      const child=cluster.process
      guard(child?.pid&&child.exitCode===null&&child.signalCode===null)
      return inspectCluster(loc,s,child.pid)
    }
    return inspectCluster(loc,s)
  }
  return adoptCluster(s,inspect,async()=>{
    if(windows)run('stop','-m','fast')
    else await cluster.stop()
    guard(!existsSync(join(loc.pg,'postmaster.pid')))
  },async()=>{
    if(first)await create(loc,s)
    await owner(loc,s,async()=>{})
  })
}
export async function adoptCluster(s,inspect,shutdown,initialize){
  async function stop(startupFailure=false){
    const {status,childBound}=inspect()
    // Only a still-owned spawned child can be retired during startup.
    // pg_ctl has no child handle here, so it always requires a pinned ready PID.
    guard(startupFailure&&childBound||s.pgPid&&status==='ready')
    await shutdown()
    delete s.pgPid
  }
  try{
    // Postgres emits the startup log before publishing ready in postmaster.pid.
    // Only wait on a verified starting instance. Never retry a failed identity check.
    const deadline=performance.now()+4000
    let observed=inspect()
    s.pgPid=observed.pid
    while(observed.status==='starting'){
      guard(performance.now()<deadline,'数据库尚未就绪')
      await delay(10)
      observed=inspect()
    }
    await initialize()
    return ()=>stop()
  }catch(e){await cleanup([()=>stop(true)],e)}
}
