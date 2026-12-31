// Checks operate on committed blobs, not workflow inputs interpreted as paths.
import {posix} from 'node:path'
import {git,range} from './scope.mjs'

const cwd=process.cwd()
const [task,base,head]=process.argv.slice(2)
function requireDoc(condition){
  if(!condition)throw Error('invalid document')
}
function snapshot(id){
  const entries=git(cwd,'ls-tree','-rz',id).split('\0').filter(Boolean)
  const files=new Set(entries.filter(l=>l.startsWith('100644 ')||l.startsWith('100755 '))
    .map(l=>l.slice(l.indexOf('\t')+1)))
  const docs=new Map()
  for(const path of files){
    if(!path.endsWith('.md'))continue
    const text=git(cwd,'show',id+':'+path).replaceAll('\r\n','\n')
    const body=text.replace(/^ {0,3}(`{3,}|~{3,}).*?^ {0,3}\1[ \t]*$/gms,'')
    const anchors=new Set()
    for(const [,title] of body.matchAll(/^#{1,6}[ \t]+(.+)$/gm)){
      const slug=title.trim().replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
        .toLowerCase().replace(/[^\p{L}\p{M}\p{N} _-]/gu,'').replaceAll(' ','-')
      let name=slug
      for(let n=1;anchors.has(name);n++)name=slug+'-'+n
      anchors.add(name)
    }
    docs.set(path,{text,body,anchors})
  }
  return {files,docs}
}
function format(paths){
  git(cwd,'-c','core.whitespace=cr-at-eol','diff','--check',base,head,'--',...paths)
  for(const path of paths){
    const text=git(cwd,'show',head+':'+path).replaceAll('\r\n','\n')
    requireDoc(text.trim()&&text.endsWith('\n')&&!/[\0\r]/.test(text))
    requireDoc(!/^(?:<<<<<<<|=======|>>>>>>>|#{1,6}[^#\s])/m.test(text))
    let block=''
    for(const line of text.split('\n')){
      const fence=line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
      if(fence&&!block)block=fence
      else if(block&&line.trim()===block)block=''
    }
    requireDoc(!block)
  }
}
// Validate repo paths against the exact tree, including references from unchanged pages.
// External links are checked for valid syntax only. Never fetch arbitrary URLs from a PR.
function validTarget(from,raw,{files,docs}){
  try{
    if(!raw||/[\s\\]/.test(raw)||raw.startsWith('//')||raw.endsWith('#'))return false
    if(/^https?:\/\//i.test(raw)){
      decodeURI(raw)
      const u=new URL(raw)
      return !!u.hostname&&!u.username&&!u.password
    }
    if(/^mailto:[^@]+@[^@]+$/.test(raw))return true
    if(/^[a-z][a-z0-9+.-]*:/i.test(raw))return false
    if(/%(?![0-9a-f]{2})/i.test(raw))return false
    const [url,fragment]=raw.split(/#(.*)/s)
    const name=decodeURIComponent(url.split('?')[0])
    const path=name?posix.normalize(posix.join(name.startsWith('/')?'':posix.dirname(from),name)).replace(/^\//,''):from
    if(!files.has(path))return !fragment&&[...files].some(f=>f.startsWith(path.replace(/\/$/,'')+'/'))
    if(!fragment)return true
    if(!path.endsWith('.md'))return /^L\d+(?:-L\d+)?$/.test(fragment)
    return docs.get(path).anchors.has(decodeURIComponent(fragment))
  }catch{return false}
}
function checkLinks(db,bad){
  for(const [path,{body}] of db.docs){
    const text=body.replace(/`[^`\n]*`/g,'')
    for(const [,raw] of text.matchAll(/\]\(([^)\n]*)\)/g)){
      const target=raw.trim().replace(/\s+"[^"]*"$/,'').replace(/^<(.+)>$/,'$1')
      if(!validTarget(path,target,db))bad(path,'link',target)
    }
    const labels=new Set()
    const label=s=>s.trim().toLowerCase().replace(/\s+/g,' ')
    for(const [,id,target] of text.matchAll(/^ {0,3}\[([^\]\n]+)\]:[ \t]*(\S+)/gm)){
      labels.add(label(id))
      if(!validTarget(path,target,db))bad(path,'definition',target)
    }
    for(const [,name,id] of text.matchAll(/\[([^\]\n]+)\]\[([^\]\n]*)\]/g)){
      if(!labels.has(label(id||name)))bad(path,'undefined reference',id||name)
    }
    for(const line of text.split('\n')){
      if(/\]\([^)]*$/.test(line))bad(path,'unclosed link',line)
    }
  }
}
function checkConsistency(db,bad){
  // Compare totals for the same reporting date, preserving earlier milestones.
  const totals=new Map()
  for(const [path,{body}] of db.docs){
    let width=0
    for(const line of body.split('\n')){
      if(/^\s*\|/.test(line)){
        const cells=line.replace(/`[^`]*`/g,'').replace(/\\\|/g,'').trim().split('|')
        if(!width)width=cells.length
        if(cells.at(-1)!==''||width!==cells.length)bad(path,'table',line)
      }else width=0
      for(const [,done,total] of line.matchAll(/(?<![\d/])(\d+)\/(\d+)(?![\d/])/g)){
        if((Number(done)>Number(total)||Number(total)===0)&&/通过|测试|回归|单测|P[01]/.test(line))bad(path,'count',line)
      }
      for(const [,label,sha] of line.matchAll(/\[`?(?:main@|主线 )?([a-f0-9]{7,40})`?\]\(https:\/\/github\.com\/wurex7332-maker\/GS-QMS\/commit\/([a-f0-9]+)\)/g)){
        if(!sha.startsWith(label))bad(path,'commit',line)
      }
      const period=line.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]??'undated'
      const totalForPeriod=value=>{
        if(!totals.has(period))totals.set(period,new Set())
        totals.get(period).add(value)
      }
      for(const [,done,total,left] of line.matchAll(/(\d+)\/(\d+)\s*[，,]\s*另有 (\d+) 片未合入/g)){
        if(Number(done)+Number(left)!==Number(total))bad(path,'remaining slices',line)
        totalForPeriod(done+'/'+total)
      }
      const counts=line.match(/已合入 (\d+) 个，另有 (\d+) 个未合入/)
      if(counts){
        const sum=Number(counts[1])+Number(counts[2])
        const declared=line.match(/(\d+) 个切片/)
        if(declared&&Number(declared[1])!==sum)bad(path,'total slices',line)
        totalForPeriod(counts[1]+'/'+sum)
      }
    }
  }
  for(const [period,counts] of totals){
    if(counts.size>1)bad('docs','slice totals',[period,...counts].join(','))
  }
}
// Existing unrelated Markdown debt is not a reason to fail a new documentation PR.
function errors(id,check){
  const result=new Map()
  check(snapshot(id),(path,kind,value)=>{
    const key=JSON.stringify([path,kind,value])
    result.set(key,(result.get(key)??0)+1)
  })
  return result
}
try{
  const paths=range(base,head,cwd)
  if(task==='format')format(paths)
  else{
    requireDoc(task==='links'||task==='consistency')
    const check=task==='links'?checkLinks:checkConsistency
    const before=errors(base,check)
    for(const [key,count] of errors(head,check)){
      if(count>(before.get(key)??0)){
        const [path,kind]=JSON.parse(key)
        console.error('New '+kind+' error in '+JSON.stringify(path))
        throw Error('inconsistent')
      }
    }
  }
  console.log('L0 '+task+' passed for '+paths.length+' changed document(s)')
}catch{
  console.error('document check failed: '+task)
  process.exitCode=1
}
