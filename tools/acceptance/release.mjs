// Runtime installations are immutable. Only the builder runs npm, never the supervisor.
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {hash,randomUUID} from 'node:crypto'
import {join,relative,isAbsolute,sep,dirname} from 'node:path'
import {readFileSync,writeFileSync,realpathSync,lstatSync,existsSync,mkdirSync,
  readdirSync,copyFileSync,cpSync,renameSync} from 'node:fs'
import assert from 'node:assert/strict'
import {checkBundle,checksum} from './bundle.mjs'

export const digest=value=>hash('sha256',JSON.stringify(value))
export const json=file=>JSON.parse(readFileSync(file,'utf8'))
export const writeNew=(file,value)=>writeFileSync(file,JSON.stringify(value),{flag:'wx',flush:true})
export function directory(dir){
  assert.equal(realpathSync(dir),dir,'安装路径不能重定向')
  assert(lstatSync(dir).isDirectory(),'运行目录不存在')
  return dir
}
export function plain(path){
  const s=lstatSync(path)
  assert(s.isFile()&&s.nlink===1&&realpathSync(path)===path,'拒绝链接或共享文件')
  return path
}
export function inside(root,file){
  const rel=relative(root,file)
  return !!rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)
}

function tree(root){
  const files=[]
  for(const d of readdirSync(directory(root),{recursive:true,withFileTypes:true})){
    const f=join(d.parentPath,d.name)
    assert(inside(root,f)&&!d.isSymbolicLink(),'拒绝安装树中的链接')
    assert(d.isDirectory()||d.isFile(),'不是普通文件')
    if(d.isFile()){
      // All directory entries (including ancestors) are inspected, without
      // walking back to the volume root again for every file.
      assert.equal(lstatSync(f).nlink,1,'拒绝共享文件')
      files.push([relative(root,f).replaceAll('\\','/'),checksum(f)])
    }
  }
  files.sort(([a],[b])=>a<b?-1:a>b?1:0)
  return digest(files)
}

function installed(base,manifest){
  const modules=directory(join(base,'node_modules'))
  const lock=json(join(base,'package-lock.json'))
  const actual=json(join(modules,'.package-lock.json')).packages
  const expected=Object.entries(lock.packages).filter(([name,p])=>name&&!p.dev)
  assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies)
  assert.equal(Object.keys(actual).length,expected.length,'安装数量不匹配')
  return expected.map(([path,p])=>{
    assert.match(path,/^(?:node_modules\/(?:@[\w.-]+\/)?[\w.-]+\/)*node_modules\/(?:@[\w.-]+\/)?[\w.-]+$/)
    const target=join(base,path)
    assert(inside(modules,target)&&!path.split('/').some(x=>x==='.'||x==='..'),'依赖路径越界')
    const pkg=json(plain(join(target,'package.json')))
    const name=path.split('node_modules/').at(-1)
    assert(p.integrity&&pkg.name===name&&pkg.version===p.version&&
      actual[path]?.version===p.version&&actual[path].integrity===p.integrity,'依赖安装与受审锁不符')
    return {path,version:p.version,integrity:p.integrity}
  })
}

function migrationHistory(base){
  const folder=directory(join(base,'migrations'))
  const rows=readdirSync(folder).sort().map((name,i)=>{
    assert(/^\d{3}_[a-z_]+\.sql$/.test(name)&&Number(name.slice(0,3))===i+1,'迁移序列不连续')
    return {name,digest:hash('sha256',readFileSync(plain(join(folder,name)),'utf8').replaceAll('\r\n','\n'))}
  })
  assert(rows.length>0)
  return rows
}

export function labelOf(label){
  assert.match(label,/^device-[a-z0-9][a-z0-9-]{0,35}$/)
  return label
}

// The lock, its resolved inventory, the program and the complete file tree are
// covered by one external review digest. A release.json by itself never suffices.
export function inspectRelease(home,label){
  const base=directory(join(directory(home),'backend'))
  const pkg=directory(join(base,labelOf(label)))
  const contents=tree(base)
  const meta=checkBundle(pkg)
  const manifest=json(join(base,'package.json'))
  assert.equal(checksum(join(base,'package.json')),checksum(join(pkg,'backend','package.json')))
  const dependencies=installed(base,manifest)
  const migrations=migrationHistory(base)
  const entries=['main','../integration/browserAcceptance']
  if(migrations.some(r=>r.name==='027_qe_import.sql'))entries.push('qeImportWorker','qeWorkbook')
  const paths={}
  for(const name of entries){
    const entry=plain(join(pkg,'backend','dist',name+'.js'))
    const require=createRequire(entry)
    const mapped={}
    for(const dep of Object.keys(manifest.dependencies)){
      assert.match(dep,/^(?:@[\w.-]+\/)?[\w.-]+$/)
      const own=join(base,'node_modules',dep)
      assert(inside(join(base,'node_modules'),own))
      const path=realpathSync(require.resolve(dep))
      assert(inside(own,path),'禁止上级或外部依赖')
      mapped[dep]=relative(base,path).replaceAll('\\','/')
    }
    paths[relative(base,entry).replaceAll('\\','/')]=mapped
  }
  const receipt={format:1,label,meta,platform:[process.platform,process.arch,process.version],
    pkg:checksum(join(base,'package.json')),lock:checksum(join(base,'package-lock.json')),
    dependencies,paths,migrations,schema:digest(migrations),contents}
  return {receipt,digest:digest(receipt),pkg,lib:join(base,'node_modules')}
}

export function packageRelease(archive,label,{offline=false}={}){
  labelOf(label)
  const source=join(directory(archive),'backend')
  const bundle=join(source,'tmp','acceptance')
  checkBundle(bundle)
  const home=join(archive,'installation')
  mkdirSync(home)
  const base=join(home,'backend')
  mkdirSync(base)
  for(const f of ['package.json','package-lock.json'])copyFileSync(plain(join(source,f)),join(base,f))
  const copy={recursive:true,force:false,errorOnExist:true}
  cpSync(join(source,'migrations'),join(base,'migrations'),copy)
  cpSync(bundle,join(base,label),copy)
  const args=['ci','--omit=dev','--ignore-scripts','--no-bin-links','--no-audit','--no-fund']
  if(offline)args.push('--offline')
  const options={cwd:base,windowsHide:true,stdio:'pipe'}
  if(process.platform==='win32'){
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','npm.cmd '+args.join(' ')+';exit $LASTEXITCODE'],options)
  }else execFileSync('npm',args,options)
  const {receipt,digest}=inspectRelease(home,label)
  writeNew(join(archive,'review.json'),{receipt,digest})
  return {receipt,digest}
}

// The protected approvals directory is populated independently by the reviewer,
// outside the staged installation. The builder and activation tool cannot enroll it.
export function approved(base,label,source){
  labelOf(label)
  const root=join(directory(base),'releases',label)
  const file=join(directory(join(base,'approvals')),label+'.json')
  const trust=json(plain(file))
  assert(trust.root===root&&trust.label===label&&typeof trust.database==='string'&&trust.database.trim(),'未绑定本机目标')
  const actual=inspectRelease(source??root,label)
  assert.equal(actual.digest,trust.digest,'与独立核准摘要不符')
  const {meta,schema}=actual.receipt
  return {...actual,pointer:{label,meta,root,digest:actual.digest,schema,database:trust.database}}
}

export function stageRelease(base,source,label){
  const target=approved(base,label,source)
  const root=target.pointer.root
  const releases=directory(dirname(root))
  assert(!existsSync(root)&&!inside(source,releases)&&!inside(releases,source),'禁止覆盖或嵌套')
  const temp=join(releases,'.staging-'+randomUUID())
  mkdirSync(temp)
  cpSync(join(source,'backend'),join(temp,'backend'),{recursive:true,force:false,errorOnExist:true})
  assert.deepEqual(approved(base,label,temp).pointer,target.pointer)
  renameSync(temp,root)
  assert.deepEqual(approved(base,label).pointer,target.pointer)
  return target.pointer
}
