import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { resources } from './resources.js'
import { newTarget, verifyAdmin } from '../dist/recovery.js'
import { checkTarget } from '../dist/data.js'

export async function database(t){
  const clients=new Set()
  let admin
  const env=await resources(t,async()=>{
    try { await disconnect() } finally { await admin?.end() }
  })
  admin=new pg.Client({connectionString:env.url})
  await admin.connect()
  async function disconnect(){
    for(const client of clients) {
      await client.end()
      clients.delete(client)
    }
  }
  await verifyAdmin(admin)
  const roles=new Map()
  for(const role of ['qms_migrate','qms_run','qms_audit_writer','qms_audit_reader']){
    const password=randomUUID()
    await admin.query("create role "+role+" login password '"+password+"'")
    roles.set(role,password)
  }
  function connectionString(target,role){
    const {name}=checkTarget(target)
    const url=new URL(env.url)
    url.pathname='/'+name
    url.username=role
    url.password=roles.get(role)
    return url.href
  }
  async function connect(target,role){
    const db=new pg.Client({connectionString:connectionString(target,role)})
    await db.connect()
    clients.add(db)
    return db
  }
  async function create(){
    const target=newTarget()
    await admin.query('create database '+target.name+' owner qms_migrate')
    const owner=await connect(target,'qms_migrate')
    await owner.query('revoke create on schema public from public')
    const run=await connect(target,'qms_run')
    return {target,owner,run}
  }
  return {...env,admin,connect,connectionString,disconnect,create,...await create()}
}
