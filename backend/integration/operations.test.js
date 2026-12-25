import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import ts from 'typescript'
import Fastify from 'fastify'
import { readFile } from 'node:fs/promises'
import { chromium } from '../../frontend/node_modules/playwright/test.mjs'
import { database } from './database.js'
import { scripts,migrate } from '../dist/data.js'
import { operate } from '../dist/operations.js'

test('two sessions, replay, cancellation, lost response, expiration and freeze',async t=>{
  const db=await database(t)
  await migrate(db.owner,db.target,await scripts())
  const a=db.run,b=await db.connect(db.target,'qms_run')
  const target=randomUUID(),epoch=randomUUID(),person=randomUUID()
  const audit=await db.connect(db.target,'qms_audit_writer')
  const otherAudit=await db.connect(db.target,'qms_audit_writer')
  const ctx=()=>({audit,person,epoch,requestId:randomUUID(),authorize:async()=>true,ttlSeconds:3600})
  const ref=()=>({key:epoch+'.'+randomUUID(),operation:'adjust'})
  const input={...ref(),target,version:0,related:1,value:'private'}
  await db.owner.query('insert into object_version(id,related) values($1,1)',[target])
  const counts=async()=> (await db.owner.query(`select version,
    (select count(*)::int from operation_fact) facts,(select count(*)::int from operation_event) events,
    (select count(*)::int from operation_receipt where state='done') receipts from object_version`)).rows[0]
  const [first,second]=await Promise.all([operate(a,ctx(),'submit',input),operate(b,{...ctx(),audit:otherAudit},'submit',input)])
  assert.deepEqual(first,second)
  assert.deepEqual(await counts(),{version:1,facts:1,events:2,receipts:1})
  await assert.rejects(operate(a,ctx(),'submit',{...input,value:'different'}),{statusCode:409})
  const key={operation:input.operation,key:input.key}
  assert.deepEqual(await operate(b,ctx(),'void',key),first)
  const restricted={...ctx(),authorize:async(_db,mode,_op,id)=>mode!=='lookup'||id!==target}
  for(const mode of ['submit','lookup','void']){
    await assert.rejects(operate(a,{...restricted,requestId:randomUUID()},mode,mode==='submit'?input:key),{statusCode:403})
  }
  assert.deepEqual(await counts(),{version:1,facts:1,events:2,receipts:1})
  await assert.rejects(operate(a,{...ctx(),authorize:async()=>false},'lookup',key),{statusCode:403})
  assert.equal((await operate(a,{...ctx(),person:randomUUID()},'lookup',key)).state,'unknown')
  const canceled=ref()
  // Hold the first transaction after it owns the key, then start the late submission.
  const acquired=Promise.withResolvers(),release=Promise.withResolvers()
  const cancel=operate(b,{...ctx(),audit:otherAudit,authorize:async()=>{
    acquired.resolve()
    await release.promise
    return true
  }},'void',canceled)
  await Promise.race([acquired.promise,cancel])
  const late=assert.rejects(operate(a,ctx(),'submit',{...input,...canceled,version:1}),/VOID/)
  release.resolve()
  assert.equal((await cancel).state,'void')
  await late
  await assert.rejects(operate(a,ctx(),'submit',{...input,...ref()}),/VERSION/)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  try{
    const page=await browser.newPage()
    const source=ts.transpileModule(await readFile('../frontend/formal/pending.ts','utf8'),
      {compilerOptions:{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext}}).outputText
    const api=Fastify()
    t.after(()=>api.close())
    api.post('/api/v1/operations/lookup',req=>operate(b,ctx(),'lookup',req.body))
    api.post('/api/v1/fixture',req=>operate(a,ctx(),'submit',req.body))
    await page.route('https://qms.invalid/**',async route=>{
      const req=route.request()
      if(req.method()!=='POST') return route.fulfill({contentType:'text/html',body:'<main></main>'})
      const url=new URL(req.url()).pathname
      const reply=await api.inject({method:'POST',url,payload:req.postDataJSON()})
      if(url.endsWith('/fixture') && reply.statusCode===200) return route.abort('failed')
      return route.fulfill({status:reply.statusCode,contentType:'application/json',body:reply.body})
    })
    async function load(){
      await page.addScriptTag({type:'module',content:source+';window.item=pendingAction(localStorage,"'+person+'")'})
      await page.waitForFunction(()=>window.item)
    }
    await page.goto('https://qms.invalid/')
    await load()
    await assert.rejects(page.evaluate(({epoch,target})=>window.item.send('adjust',epoch,
      {target,version:1,related:1,value:'private'},v=>fetch('/api/v1/fixture',
        {method:'POST',body:JSON.stringify(v)})),{epoch,target}),/Failed to fetch/)
    const stored=await page.evaluate(()=>JSON.stringify(localStorage))
    assert.doesNotMatch(stored,/private|target|related/)
    await page.reload()
    await load()
    const result=await page.evaluate(()=>window.item.lookup(async v=>
      (await fetch('/api/v1/operations/lookup',{method:'POST',body:JSON.stringify(v)})).json()))
    assert.equal(result.version,2)
    assert.equal(await page.evaluate(()=>localStorage.length),0)
  }finally{await browser.close()}
  await db.owner.query("update operation_receipt set expires_at=now() where request_key=$1",[key.key])
  await assert.rejects(operate(a,ctx(),'submit',input),/EXPIRED/)
  assert.equal((await db.owner.query('select result from operation_receipt where request_key=$1',[key.key])).rows[0].result,null)
  const restored={...ctx(),epoch:randomUUID()}
  await assert.rejects(operate(b,restored,'void',key),/GENERATION/)
  await db.owner.query('update object_version set frozen=true')
  await assert.rejects(operate(b,{...restored,requestId:randomUUID()},'submit',{...input,version:2,key:restored.epoch+'.'+randomUUID()}),/FROZEN/)
  assert.deepEqual(await counts(),{version:2,facts:2,events:4,receipts:2})
  t.diagnostic(JSON.stringify(await counts()))
})
