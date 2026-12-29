// Local harness only. Run from the reviewed tooling checkout with a separate
// business checkout and a pinned local registration source outside Git.
import {execFileSync} from 'node:child_process'
import {readFileSync as read,writeFileSync as write,readdirSync,mkdirSync,existsSync,realpathSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {hash} from 'node:crypto'
import assert from 'node:assert/strict'
import {login,inspection,workbench} from './hooks.mjs'

const repo=resolve(import.meta.dirname,'../..')
const git=(cwd,...args)=>execFileSync('git',args,{cwd,windowsHide:true,encoding:'utf8'}).trim()
const helpers=['browserAcceptance','browserApproval','browserPasses','browserUi','loginPicker','devices','windowsDevices']
const prototype=['index.html','Application.vue','Requests.vue','Login.vue','model.js','flow.js','vite.config.js']
export const checksum=file=>hash('sha256',read(file))
function put(root,path,data){
  const dst=join(root,path)
  mkdirSync(dirname(dst),{recursive:true})
  write(dst,data,{flag:'wx'})
}
export function digestFiles(root,files){
  return hash('sha256',JSON.stringify(files.map(f=>[f,checksum(join(root,f))])))
}
export function checkBundle(dir){
  const meta=JSON.parse(read(join(dir,'release.json')))
  for(const id of [meta.business,meta.helper])assert.match(id,/^[a-f0-9]{40}$/)
  assert.match(meta.assets,/^[a-f0-9]{12}$/)
  const files=readdirSync(dir,{recursive:true,withFileTypes:true})
  assert.ok(files.every(f=>!f.isSymbolicLink()))
  const names=files.filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(dir.length+1).replaceAll('\\','/')).filter(f=>f!=='release.json').sort()
  assert.equal(digestFiles(dir,names),meta.digest)
  return meta
}
export function build({business,prototypeDir,tag,offline=false}){
  assert.notEqual(process.env.NODE_ENV,'production')
  assert.match(tag,/^[a-z0-9][a-z0-9-]{0,35}$/)
  const root=realpathSync(business)
  for(const cwd of [root,repo]){
    assert.equal(git(cwd,'remote','get-url','origin'),'https://github.com/wurex7332-maker/GS-QMS.git')
    assert.equal(git(cwd,'status','--porcelain','--','frontend','backend','tools/acceptance'),'','请先提交待验证的代码')
  }
  const id=git(root,'rev-parse','HEAD'),helper=git(repo,'rev-parse','HEAD')
  const dir=join(repo,'tmp','accept-'+tag)
  assert.ok(!existsSync(dir),'请使用新的验收构建名称')
  mkdirSync(dir,{recursive:true})
  const run=(cmd,args,cwd=dir)=>execFileSync(cmd,args,{cwd,windowsHide:true,stdio:'inherit'})
  run('git',['archive','--format=tar','--output='+join(dir,'source.tar'),id,'backend','frontend'],root)
  run('tar',['-xf','source.tar'])
  function npm(args){
    if(process.platform==='win32')run('powershell.exe',['-NoProfile','-NonInteractive','-Command','npm.cmd '+args.join(' ')+';exit $LASTEXITCODE'])
    else run('npm',args)
  }
  for(const name of ['frontend','backend'])npm(['--prefix',name,'ci','--no-audit','--no-fund',...(offline?['--offline']:[])])
  npm(['--prefix','backend','run','build'])
  const official=JSON.parse(read(join(dir,'backend/dist/assets.json')))
  for(const f of Object.keys(official)){
    const data=read(join(dir,'frontend/formal/dist',f))
    for(const marker of ['/_accept/','申请开通账号','启用本机测试账号','data-qms-exit','qs-test-'])assert.ok(!data.includes(marker))
  }
  const proto=join(dir,'frontend/registration-demo')
  const settings=JSON.parse(read(join(prototypeDir,'settings.json')))
  assert.match(settings.receivingSite,/^[a-zA-Z0-9_-]{1,48}$/)
  const original=digestFiles(prototypeDir,[...prototype,'settings.json'])

  for(const f of prototype)put(proto,f,read(join(prototypeDir,f)))
  const formal=join(dir,'frontend/formal')
  const src=f=>read(join(formal,f),'utf8').replaceAll('\r\n','\n')
  const paper=existsSync(join(formal,'PaperDialog.vue'))
  write(join(proto,'Login.vue'),login(read(join(proto,'Login.vue'),'utf8'),src('Login.vue')))
  write(join(formal,'Workbench.vue'),workbench(src('Workbench.vue'),paper))
  if(paper)write(join(formal,'PaperDialog.vue'),inspection(src('PaperDialog.vue')))
  const saved=process.env.VITE_IQC_RECEIVING_SITE
  process.env.VITE_IQC_RECEIVING_SITE=settings.receivingSite
  try{run(process.execPath,['frontend/node_modules/vite/bin/vite.js','build','frontend/registration-demo'])}
  finally{
    if(saved===undefined)delete process.env.VITE_IQC_RECEIVING_SITE
    else process.env.VITE_IQC_RECEIVING_SITE=saved
  }
  const bundle=join(dir,'backend/tmp/acceptance'),out=join(proto,'dist')
  const manifest={}
  for(const f of ['index.html',...readdirSync(join(out,'assets')).sort().map(n=>'assets/'+n)]){
    if(f!=='index.html')assert.match(f,/^assets\/[\w.-]+\.(css|js)$/)
    manifest[f]=checksum(join(out,f))
    put(bundle,'frontend/formal/dist/'+f,read(join(out,f)))
  }
  const chunks=Object.keys(manifest).filter(f=>f.endsWith('.js')).map(f=>read(join(out,f),'utf8')).join('')
  for(const marker of ['申请开通账号','开通申请','data-qms-exit','data-qms-entry','检验模板管理'])assert.ok(chunks.includes(marker),marker)
  if(paper){
    const draft=existsSync(join(formal,'DraftEditor.vue'))
    const required=draft?['myAccessV4','assignRolesV4','draftDesk','draftSave']:['myAccessV3','assignRolesV3']
    for(const symbol of [settings.receivingSite,'paperQueue','workbenchV2',...required])
      assert.ok(chunks.includes(symbol),'需复核原有来料接线 '+symbol)
    assert.ok(chunks.includes('switch-user')||chunks.includes('onSwitchUser'))
  }
  for(const f of readdirSync(join(dir,'backend/dist')).filter(f=>f.endsWith('.js')))
    put(bundle,'backend/dist/'+f,read(join(dir,'backend/dist',f)))
  put(bundle,'backend/package.json',read(join(dir,'backend/package.json')))
  put(bundle,'backend/dist/assets.json',JSON.stringify(manifest))
  for(const n of helpers){
    const f='backend/integration/'+n+'.js'
    put(bundle,f,read(join(repo,f)))
  }
  const assets=hash('sha256',JSON.stringify(manifest)).slice(0,12)
  put(bundle,'source.txt',id+' '+assets)
  const files=readdirSync(bundle,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
    .map(f=>join(f.parentPath,f.name).slice(bundle.length+1).replaceAll('\\','/')).sort()
  const meta={business:id,helper,assets,prototype:original,digest:digestFiles(bundle,files)}
  put(bundle,'release.json',JSON.stringify(meta))
  assert.deepEqual(checkBundle(bundle),meta)
  return meta
}
if(import.meta.main){
  const [business,prototypeDir,tag,flag]=process.argv.slice(2)
  console.log('验收候选包',build({business,prototypeDir,tag,offline:flag==='--offline'}))
}
