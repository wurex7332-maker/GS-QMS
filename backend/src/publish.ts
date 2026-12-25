import { hash } from 'node:crypto'
import { isAbsolute, join, relative, sep } from 'node:path'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { z } from 'zod'

const inventory=z.record(z.string().regex(/^(index\.html|assets\/[\w-]+\.(js|css))$/),z.hash('sha256'))
function contains(parent:string,child:string){
  const path=relative(parent,child)
  return !isAbsolute(path) && path!=='..' && !path.startsWith('..'+sep)
}

// Publish only the verified build bytes. No request-time path resolution.
export async function publicFiles(root:string,privatePaths:string[],manifest:unknown){
  const base=await realpath(root)
  for(const path of privatePaths){
    const target=await realpath(path)
    if(contains(base,target)||contains(target,base)) throw Error('发布与私有路径重叠')
  }
  const entries=inventory.parse(manifest)
  if(!entries['index.html']) throw Error('缺少入口')
  return Promise.all(Object.entries(entries).map(async ([name,digest])=>{
    const file=join(base,name)
    const stat=await lstat(file)
    if(!stat.isFile() || stat.nlink!==1 || relative(file,await realpath(file))!=='')
      throw Error('静态文件路径无效')
    const data=await readFile(file)
    if(hash('sha256',data)!==digest) throw Error('静态文件与构建清单不一致')
    const type=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'
    return {name,data,type}
  }))
}
