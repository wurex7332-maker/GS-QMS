// Test-only provider. No test credentials or routes are mounted by the production entry.
import { chromium } from '../../frontend/node_modules/playwright/test.mjs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { database } from './database.js'
import { migrate,scripts } from '../dist/data.js'
import { service } from '../dist/service.js'

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { request } from 'node:https'

export async function isolatedDirectory(t){
  const db=await database(t)
  const sql=await scripts()
  await migrate(db.owner,db.target,sql.slice(0,4))
  await migrate(db.owner,db.target,sql)
  const actor={person:randomUUID(),epoch:randomUUID(),allowed:true}
  const clients=[db.run,await db.connect(db.target,'qms_run')]
  const writers=await Promise.all(clients.map(()=>db.connect(db.target,'qms_audit_writer')))
  const available=[0,1]
  const directory={
    async acquire(){
      const n=available.shift()
      assert.notEqual(n,undefined)
      return {db:clients[n],audit:writers[n],release(){available.push(n)}}
    },
    identify:()=>({...actor}),authorize:async()=>actor.allowed
  }
  return {db,actor,directory}
}

export async function connectBrowser(p,url,db,directory,dropReply=()=>false){
  const secret=randomUUID()
  const key=join(db.root,'key.pem'),cert=join(db.root,'cert.pem')
  execFileSync(process.env.OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes',
    '-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'pipe'})
  const ca=readFileSync(cert)
  const api=service(async()=>{}, {key:readFileSync(key),cert:ca},{
    ...directory,identify:req=>req.headers.authorization===secret?directory.identify():null
  })
  const origin=await api.listen({host:'127.0.0.1',port:0})
  const base=new URL(url).origin
  try{
    // This context alone forwards to the real isolated Fastify server and PostgreSQL.
    await p.route('**/api/v1/directory/**',async route=>{
      const incoming=route.request()
      const target=new URL(incoming.url())
      if(target.origin!==base || new URL(p.url()).origin!==base) return route.abort()
      const path=target.pathname+target.search
      const reply=await new Promise((resolve,reject)=>{
        const req=request(origin+path,{ca,method:incoming.method(),
          headers:{authorization:secret,'content-type':'application/json'}},res=>{
          let body=''
          res.on('data',d=>{body+=d})
          res.on('end',()=>resolve({status:res.statusCode,contentType:'application/json',body}))
        })
        req.on('error',reject)
        req.end(incoming.postData())
      })
      if(path.endsWith('/confirm') && reply.status===200 && dropReply()){
        return route.abort('failed')
      }
      await route.fulfill(reply)
    })
  }catch(error){
    await api.close()
    throw error
  }
  return ()=>api.close()
}

// Optional hands-on verification using the same test-only connection as P1.
if(import.meta.main){
  const cleanups=[]
  try{
    const {db,directory}=await isolatedDirectory({after:fn=>cleanups.unshift(fn)})
    const browser=await chromium.launch({headless:false,channel:process.env.QE_BROWSER||
      (process.platform==='win32'?'msedge':'chrome')})
    cleanups.unshift(()=>browser.close())
    const p=await browser.newPage()
    const url='http://127.0.0.1:5173/'
    cleanups.unshift(await connectBrowser(p,url,db,directory))
    await p.goto(url+'?auth=1#/auth')
    console.log('仅限此窗口使用虚构名单，关闭窗口结束联调。')
    await once(p,'close')
  }finally{
    for(const close of cleanups) await close()
  }
}
