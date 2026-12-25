import { hash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { publicFiles } from '../dist/publish.js'
const root='../frontend/formal/dist'
const manifest={}
for(const path of await readdir(root,{recursive:true,withFileTypes:true})){
  if(path.isDirectory()) continue
  if(!path.isFile()) throw Error('Unexpected artifact')
  const name=path.parentPath.replaceAll('\\','/').slice(root.length+1)
  const file=name?name+'/'+path.name:path.name
  manifest[file]=hash('sha256',await readFile(root+'/'+file))
}
await publicFiles(root,[],manifest)
await writeFile('dist/assets.json',JSON.stringify(manifest))
