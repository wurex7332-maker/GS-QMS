import { hash,randomUUID } from 'node:crypto'
import { mkdtemp,readFile,readdir,writeFile,realpath,lstat } from 'node:fs/promises'
import { join,dirname,basename,relative } from 'node:path'
import { tmpdir } from 'node:os'
import type { Client } from 'pg'
import { checkTarget,type Target } from './data.ts'

export const newTarget=()=>checkTarget({
  env:'test',host:'127.0.0.1',name:'qms_test_'+randomUUID().replaceAll('-','')
})

export async function verifyAdmin(admin:Client){
  const result=await admin.query(`select 1 from pg_roles where rolname=current_user
    and current_user='qms_test' and session_user=current_user and rolsuper
    and current_database()='postgres' and inet_server_addr()='127.0.0.1'`)
  if(!result.rowCount) throw Error('需要隔离实例管理连接')
}

// The fixture owns the whole cluster and stops writers before this offline copy.
// No overwrite, restore always creates a new database and sibling directory.
async function copy(admin:Client,source:Target,files:string,expected?:Record<string,string>){
  const {name}=checkTarget(source)
  await verifyAdmin(admin)
  const {rows}=await admin.query('show data_directory')
  const root=dirname(await realpath(rows[0].data_directory))
  const safeName=expected?/^versions-[a-zA-Z0-9]{6}$/:/^attachments$/
  if(relative(await realpath(tmpdir()),dirname(root))!=='' ||
    !/^gs-qms-test-[a-zA-Z0-9]{6}$/.test(basename(root)) ||
    !safeName.test(basename(files)) || (await lstat(files)).isSymbolicLink() ||
    relative(join(root,basename(files)),await realpath(files))!=='')
    throw Error('附件目录不符')
  const sourceDb=await admin.query(`select 1 from pg_database where datname=$1
    and pg_get_userbyid(datdba)='qms_migrate'`,[name])
  if(!sourceDb.rowCount) throw Error('恢复来源不符')
  const target=newTarget()
  const destination=await mkdtemp(join(dirname(files),'versions-'))
  const manifest:Record<string,string>={}
  for(const file of await readdir(files,{withFileTypes:true})){
    if(!file.isFile() || !/^[a-zA-Z0-9_-]+\.bin$/.test(file.name)) throw Error('附件版本无效')
    if((await lstat(join(files,file.name))).nlink!==1) throw Error('附件链接无效')
    const data=await readFile(join(files,file.name))
    const digest=hash('sha256',data)
    if(expected && expected[file.name]!==digest) throw Error('附件校验失败')
    const restored=join(destination,file.name)
    await writeFile(restored,data,{flag:'wx'})
    if(hash('sha256',await readFile(restored))!==digest) throw Error('附件还原校验失败')
    manifest[file.name]=digest
  }
  if(expected && Object.keys(expected).length!==Object.keys(manifest).length) throw Error('附件清单校验失败')
  await admin.query('create database '+target.name+' owner qms_migrate template '+name)
  if(!expected) await admin.query('alter database '+target.name+' allow_connections false')
  return {target,files:destination,manifest}
}
export const capture=(admin:Client,source:Target,files:string)=>copy(admin,source,files)
export const restore=(admin:Client,point:Awaited<ReturnType<typeof capture>>)=>
  copy(admin,point.target,point.files,point.manifest)
