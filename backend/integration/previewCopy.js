import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {button,query,pair,login} from './previewSupport.js'
import {location,read,sha,windows} from '../preview/paths.js'
import {disposableVault,load,persist} from '../preview/vault.js'
import {openInstance,dispose,verify} from '../preview/instance.js'
import {owner} from '../preview/cluster.js'
import {seats} from '../preview/template.js'
import {provision} from '../preview/bootstrap.js'
import {existsSync,writeFileSync} from 'node:fs'
import {diagnostic,usingTrial} from './previewFailure.js'

async function isolatedTask(){
  const vault=disposableVault()
  const loc=location('iqc','test-'+randomUUID())
  const x=await openInstance(loc,vault,'start',seats.slice(0,-1))
  const expected=x.s.instance
  let proof
  await usingTrial(async()=>{
    proof={version:x.s.rev.source,db:sha(x.s.db),login:sha(x.s.logins.iqc.pw)}
    // This context and this DB are disposable. The two pilot tabs remain open.
    const browser=await chromium.launch({channel:process.env.QE_BROWSER||(windows?'msedge':'chrome')})
    await usingTrial(async()=>{
      const p=await browser.newPage({ignoreHTTPSErrors:true})
      p.setDefaultTimeout(15000)
      await pair(p,x)
      await login(p,x,'iqc',true)
      await expect(button(p,'开始来料检验')).toBeVisible()
      assert.equal((await query(x,'select * from iqc_paper_start')).length,0)
    },()=>browser.close())
    const {people}=x.s
    await query(x,'update auth_account set enabled=false where person=$1',[people.iqc2])
    for(const [id,patch] of [[people.qe2,{members:[]}],[people.engineering,{expired:true}],[people.pe,{features:[]}]]){
      const [{body}]=await query(x,"select body from role_template where body->'members'->0->>'person'=$1",[id])
      if(patch.expired)body.members[0].until='2020-01-01T00:00:00.000Z'
      else Object.assign(body,patch)
      await query(x,'update role_template set body=$1 where id=$2',[body,body.id])
    }
    const preserved=()=>query(x,'select body from role_template order by id')
    const original=await preserved()
    const collision={...seats.at(-1),phone:seats[1].phone}
    const conflict=await provision(loc,x.s,'apply',[seats[0],collision],vault)
    assert.deepEqual(conflict.conflicts,[collision.key])
    assert.deepEqual(await preserved(),original)
    await x.close()
    await assert.rejects(openInstance(loc,disposableVault()))
    assert.throws(()=>dispose(loc,vault,randomUUID()))
    const config=join(loc.pg,'postgresql.auto.conf')
    const originalConfig=read(config)
    await usingTrial(async()=>{
      writeFileSync(config,"data_directory = 'invalid-preview-sentinel'\n")
      await assert.rejects(openInstance(loc,vault),/数据库与实例不匹配/)
      assert.ok(!existsSync(join(loc.pg,'postmaster.pid')))
    },()=>writeFileSync(config,originalConfig))
    const before=load(loc,vault)
    // Fail the real post-start owner check before a handle can be returned.
    persist(loc,vault,{...before,instance:randomUUID()})
    await usingTrial(async()=>{
      await assert.rejects(openInstance(loc,vault,'plan'),/试用实例归属校验失败/)
      assert.ok(!existsSync(join(loc.pg,'postmaster.pid')))
    },()=>persist(loc,vault,before))
    const plan=await openInstance(loc,vault,'plan')
    assert.deepEqual(plan.missing,['purchase'])
    assert.deepEqual(plan.retained.sort(),['engineering','iqc2','qe2'])
    // Failing before commit rolls back. Failing after commit leaves the protected
    // batch available; the next run checks receipts rather than resetting the account.
    const fault=at=>{
      let count=0
      return {...vault,seal:data=>{
        if(++count===at)throw Error('injected credential write failure')
        return vault.seal(data)
      }}
    }
    await assert.rejects(openInstance(loc,fault(1),'apply'),/injected credential write failure/)
    assert.deepEqual((await openInstance(loc,vault,'plan')).missing,['purchase'])
    await assert.rejects(openInstance(loc,fault(2),'apply'),/injected credential write failure/)
    const prepared=load(loc,vault).pending.credentials.purchase.pw
    assert.ok(prepared)
    assert.deepEqual((await openInstance(loc,vault,'apply')).missing,[])
    const after=load(loc,vault)
    assert.ok(!after.pid&&!after.pgPid&&!after.pending&&after.logins.purchase.pw===prepared)
    assert.ok(before.logins.qe.pw===after.logins.qe.pw&&after.logins.purchase)
    const port=after.port
    const busy=createServer()
    busy.listen(port,'127.0.0.1')
    await once(busy,'listening')
    await usingTrial(async()=>{
      const running=await openInstance(loc,vault)
      await usingTrial(async()=>{
        assert.ok(running.changed&&running.s.port!==port&&busy.listening)
        const roles=await query(running,'select body from role_template order by id')
        assert.equal(roles.length,original.length+1)
        assert.deepEqual(roles.filter(r=>r.body.profile!=='purchase'),original)
        assert.equal((await query(running,'select enabled from auth_account where person=$1',[people.iqc2]))[0].enabled,false)
        await assert.rejects(owner(loc,{...running.s,db:'qms_test_'+randomUUID().replaceAll('-','')},()=>true))
        await assert.rejects(verify({...loc,dir:location('qe',loc.trial).dir},running.s))
        assert.equal((await query(running,'select * from qe_project')).length,1)
      },()=>running.close())
    },()=>busy.close())
    const restored=load(loc,vault)
    assert.throws(()=>persist(loc,vault,{...restored,pgPort:49270}))
  },()=>{if(x.s.pid)return x.close()},()=>dispose(loc,vault,expected))
  assert.ok(!existsSync(loc.dir))
  await new Promise((done,fail)=>process.send(proof,e=>e?fail(e):done()))
}
isolatedTask().catch(e=>{
  console.error('isolated trial failed',diagnostic(e))
  process.exitCode=1
}).finally(()=>process.disconnect())
