import assert from 'node:assert/strict'
import {join} from 'node:path'
import {hash} from 'node:crypto'
import {readFileSync as read,readdirSync} from 'node:fs'

export const checksum=file=>hash('sha256',read(file))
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
