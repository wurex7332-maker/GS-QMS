import { hash,randomUUID } from 'node:crypto'
import { readdir,readFile } from 'node:fs/promises'
import type { Client } from 'pg'
import { z } from 'zod'

export const checkTarget=z.strictObject({
  env:z.literal('test'),host:z.literal('127.0.0.1'),name:z.string().regex(/^qms_test_[a-f0-9]{32}$/)
}).parse
export type Target=ReturnType<typeof checkTarget>
export const identity=(name:string)=>({id:randomUUID(),name})
export const snapshot=(item:ReturnType<typeof identity>,source:string,code:string)=>
  ({id:item.id,original:item.name,source,code})

type Script={name:string,sql:string}
export async function scripts(){
  const root=new URL('../migrations/',import.meta.url)
  return Promise.all((await readdir(root)).sort().map(async name=>({
    name,sql:(await readFile(new URL(name,root),'utf8')).replaceAll('\r\n','\n')
  })))
}

export function pending(all:Script[],applied:{name:string,digest:string}[]){
  if(applied.length>all.length) throw Error('缺少迁移')
  return all.map(({name,sql},index)=>{
    if(!/^\d{3}_[a-z_]+\.sql$/.test(name)||Number(name.slice(0,3))!==index+1)
      throw Error('迁移乱序')
    const digest=hash('sha256',sql)
    if(index<applied.length && (applied[index].name!==name || applied[index].digest!==digest))
      throw Error('迁移校验失败')
    return {name,sql,digest}
  }).slice(applied.length)
}

// Caller owns a dedicated connection for the entire transaction.
export async function transaction<T>(db:Client,work:(db:Client)=>Promise<T>){
  await db.query('BEGIN')
  try {
    const value=await work(db)
    const result=await db.query('COMMIT')
    if(result.command!=='COMMIT') throw Error('事务未提交')
    return value
  } catch(error) {
    await db.query('ROLLBACK')
    throw error
  }
}

export async function migrate(db:Client,target:Target,all:Script[]){
  const {name}=checkTarget(target)
  const allowed=await db.query(`select 1 from pg_roles where rolname=current_user
    and current_user='qms_migrate' and session_user=current_user
    and not (rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls)
    and current_database()=$1 and inet_server_addr()='127.0.0.1'
    and has_schema_privilege('public','CREATE')`,[name])
  if(!allowed.rowCount) throw Error('迁移权限或目标不符')
  await transaction(db,async client=>{
    await client.query('set local search_path=public')
    await client.query('select pg_advisory_xact_lock(47182)')
    await client.query('create table if not exists migration_log(name text primary key,digest text not null,applied_at timestamptz not null default now())')
    const applied=await client.query('select name,digest from migration_log order by name')
    for(const script of pending(all,applied.rows)){
      await client.query(script.sql)
      await client.query('insert into migration_log(name,digest) values($1,$2)',[script.name,script.digest])
    }
  })
}
