// Isolated test-only provisioning. Never imported by the HTTPS application.
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {database} from './database.js'
import {port} from './resources.js'
import {migrate,scripts} from '../dist/data.js'
import {start} from '../dist/main.js'
import {protect} from '../dist/accountPolicy.js'

import {chromium} from '../../frontend/node_modules/playwright/test.mjs'

export async function fixture(cleanups,launch=start){
  const db=await database({after:f=>cleanups.unshift(f)}),sql=await scripts()
  await migrate(db.owner,db.target,sql.slice(0,5))
  await migrate(db.owner,db.target,sql)
  const query=(s,args)=>db.owner.query(s,args)
  assert.equal((await query("select to_regclass('auth_account') as name")).rows[0].name,'auth_account')
  const [a,b,user,quality,hr]=Array.from({length:5},()=>randomUUID())
  const batch=randomUUID(),pw=randomUUID(),epoch=randomUUID()
  await query("insert into directory_import values($1,$2,$3,'key','digest','source',5,5,0)",[batch,randomUUID(),a])
  for(const [i,id] of [a,b,user,quality,hr].entries()){
    await query("insert into directory_person values($1,'TEST',$2,$3,$4)",[id,'000'+i,'测试'+i,batch])
  }
  await query("insert into directory_department values('TEST','测试组',null)")
  await query("insert into directory_membership(org,person_id,path,original_name,batch_id) select org,person_id,'测试组',name,batch_id from directory_person")
  const peerPassword=randomUUID()
  const primary='10000000001',backup='10000000002',phone='10000000003'
  for(const [person,number,duty] of [[a,primary,'primary'],[b,backup,'backup']]){
    await query('insert into auth_account(person,phone,secret,enabled,duty) values($1,$2,$3,true,$4)',
      [person,number,await protect(person===a?pw:peerPassword),duty])
  }
  await query("insert into auth_officer values($1,'quality'),($2,'departure')",[quality,hr])
  const key=join(db.root,'key.pem'),cert=join(db.root,'cert.pem')
  execFileSync(process.env.OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes',
    '-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost'],{stdio:'pipe'})
  const address=await port(),origin='https://127.0.0.1:'+address
  const app=await launch({QMS_ENV:'test',QMS_PORT:String(address),QMS_DATABASE:db.connectionString(db.target,'qms_run'),
    QMS_AUDIT_DATABASE:db.connectionString(db.target,'qms_audit_writer'),QMS_EPOCH:epoch,
    QMS_ATTACHMENTS:db.files,QMS_KEY:key,QMS_CERT:cert})
  cleanups.unshift(()=>app.close())

  return {db,query,a,b,user,quality,hr,pw,peerPassword,epoch,primary,backup,phone,address,origin,app}
}

if(import.meta.main){
  const cleanups=[]
  try{
    const {origin,primary,pw}=await fixture(cleanups)
    const browser=await chromium.launch({headless:false,channel:process.env.QE_BROWSER||
      (process.platform==='win32'?'msedge':'chrome')})
    cleanups.unshift(()=>browser.close())
    const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:null})
    page.setDefaultTimeout(15000)
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
    await page.goto(origin+'/#/auth')
    await page.getByPlaceholder('请输入手机号').fill(primary)
    await page.getByPlaceholder('请输入密码').fill(pw)
    console.log('AUTH-02 仅限虚构数据，关闭此页回收测试库。',page.url())
    await once(page,'close')
  }finally{
    for(const close of cleanups) await close()
  }
}
