import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publicFiles } from '../dist/publish.js'

test('private paths, links and unlisted content cannot enter the public set',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gs-qms-publish-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const site=join(root,'site'), files=join(root,'files'), key=join(root,'key')
  await mkdir(site)
  await mkdir(files)
  await writeFile(key,'private')
  await writeFile(join(site,'index.html'),'ok')
  await writeFile(join(site,'extra.txt'),'private')
  const manifest={'index.html':'2689367b205c16ce32ed4200942b8b8b1e262dfc70d9bc9fbc77c49699a4f1df'}
  const read=(dir,secret=key)=>publicFiles(site,[dir,secret],manifest)
  await assert.rejects(read(site))
  await assert.rejects(read(root))
  await assert.rejects(read(files,join(site,'extra.txt')))
  const alias=join(root,'alias')
  await symlink(site,alias,'junction')
  await assert.rejects(read(alias))
  assert.deepEqual((await read(files)).map(f=>f.name),['index.html'])
  await writeFile(join(site,'index.html'),'changed')
  await assert.rejects(read(files))
})
