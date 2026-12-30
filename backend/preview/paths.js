import {join,resolve,dirname,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {existsSync,lstatSync,realpathSync,mkdirSync,readFileSync,writeFileSync,renameSync,readdirSync} from 'node:fs'
import {randomUUID,hash} from 'node:crypto'
import {execFileSync} from 'node:child_process'

export const backend=realpathSync(fileURLToPath(new URL('..',import.meta.url)))
export const workspace=dirname(backend)
export const windows=process.platform==='win32'
export const sha=b=>hash('sha256',b)
export const read=readFileSync
export function guard(ok,message='试用实例归属校验失败'){
  if(!ok)throw new PreviewError(message)
}
export class PreviewError extends Error{}
export function checkModule(name){
  guard(name==='iqc'||name==='qe','请指定 iqc 或 qe')
  return name
}
export function onlyLocal(){
  guard(!Object.keys(process.env).some(k=>/^(QMS_|VITE_|PG(?:DATA|HOST|PORT|SERVICE|USER|PASSWORD|DATABASE|OPTIONS))/i.test(k))&&
    process.env.NODE_ENV!=='production','请在无生产或外部数据库配置的本机终端运行')
}
export function safePort(n){
  return Number.isSafeInteger(n)&&n>=1024&&n<=65535&&![5173,49270].includes(n)
}
export function uniquePorts(a,b){
  guard(safePort(a)&&safePort(b)&&a!==b,'端口保留、重复或无效')
}
// All paths descend from this checkout. Never resolve a user-supplied PGDATA or cleanup path.
export function folder(path,create=false){
  const rel=relative(backend,path)
  guard(rel&&!rel.startsWith('..')&&!isAbsolute(rel))
  let dir=backend
  for(const part of rel.split(/[\\/]/)){
    dir=join(dir,part)
    if(create&&!existsSync(dir))mkdirSync(dir,{mode:0o700})
    const st=lstatSync(dir)
    guard(st.isDirectory()&&!st.isSymbolicLink()&&realpathSync(dir)===dir)
  }
  return dir
}
export function regular(path){
  const s=lstatSync(path)
  guard(s.isFile()&&s.nlink===1&&!s.isSymbolicLink()&&realpathSync(path)===path)
  return path
}
export function checkedTree(path){
  folder(path)
  for(const f of readdirSync(path,{recursive:true,withFileTypes:true})){
    guard(!f.isSymbolicLink()&&(f.isDirectory()||f.isFile()))
    if(f.isFile())guard(lstatSync(join(f.parentPath,f.name)).nlink===1)
  }
}
export function location(name,trial=''){
  checkModule(name)
  guard(!trial||/^test-[0-9a-f-]{36}$/.test(trial))
  const dir=join(backend,'tmp','env-01',trial||'manual',name)
  return {dir,name,trial,pg:join(dir,'pg'),files:join(dir,'attachments'),build:join(dir,'bundle')}
}
export function protectDir(dir){
  folder(dir,true)
  if(windows){
    const sid=execFileSync(join(process.env.SystemRoot,'System32','whoami.exe'),['/user','/fo','csv','/nh'],{windowsHide:true,encoding:'utf8'}).match(/S-1-[0-9-]+/)?.[0]
    guard(sid)
    execFileSync(join(process.env.SystemRoot,'System32','icacls.exe'),[dir,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F','*S-1-5-18:(OI)(CI)F'],{stdio:'pipe',windowsHide:true})
  }
}
export function atomic(path,bytes){
  if(existsSync(path))regular(path)
  const tmp=path+'.'+randomUUID()
  writeFileSync(tmp,bytes,{flag:'wx',mode:0o600,flush:true})
  renameSync(tmp,path)
}
export function git(...args){
  return execFileSync('git',['--no-optional-locks','-c','core.quotepath=false',...args],{cwd:workspace,encoding:'utf8',windowsHide:true,stdio:'pipe'}).trimEnd()
}
export function version(){
  const commit=git('rev-parse','HEAD')
  guard(/^[0-9a-f]{40}$/.test(commit))
  // Include tracked edits and new source files, never ignored build or runtime directories.
  const inputs=['backend/preview','backend/src','backend/package*.json','backend/tsconfig.json','backend/migrations',
    'backend/integration/*.js','frontend/formal','frontend/src','frontend/public','frontend/package*.json','tools/acceptance']
  const paths=git('ls-files','-z','--cached','--others','--exclude-standard','--',...inputs)
    .split('\0').filter(p=>p&&p!=='backend/preview/seats.json'&&!p.endsWith('.test.js')&&!p.endsWith('.md')).sort()
  const content=paths.map(p=>[p,existsSync(resolve(workspace,p))?sha(read(regular(resolve(workspace,p)))):null])
  return {commit,source:sha(JSON.stringify(content))}
}
