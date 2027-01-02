// Adopt an already reviewed installation of the *same* legacy program. This
// operation never migrates a schema, changes roles or restores a database.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,renameSync,writeFileSync} from 'node:fs'
import {hash} from 'node:crypto'
import {checkBundle} from './bundle.mjs'
import {approved,directory,labelOf,plain,writeNew} from './release.mjs'
import {prepareRelease} from './fence.mjs'
import {checkpoint} from './checkpoint.mjs'
import {claim,requireCurrent,authorizeNow} from './approval.mjs'
import {exclusive,checkLease,compatible,monitor,selected,sameData} from './switch.mjs'

function original(base){
  const file=plain(join(base,'acceptance-active.json'))
  const raw=readFileSync(file)
  const pointer=JSON.parse(raw)
  requireCurrent(base,pointer)
  const {label,meta}=pointer
  assert.deepEqual(pointer,{label,meta},'非原始指针')
  const root=directory(join(directory(join(base,'backend')),labelOf(label)))
  assert.deepEqual(checkBundle(root),meta,'原包与指针不符')
  const next=approved(base,label).pointer
  assert.deepEqual(next.meta,meta,'首次转换禁止变更业务或辅助')
  return {file,raw,pointer,next}
}

async function prepare(base,guard,source,host,pid,lease){
  const state=await guard.observe()
  const owner=state.service
  assert(sameData(state,state)&&Number.isSafeInteger(pid)&&pid>0&&owner?.pid===pid&&
    typeof owner.boot==='string'&&owner.boot&&owner.label===source.pointer.label&&
    owner.digest===source.pointer.meta.digest,'旧服务、停写或基线未核准')
  compatible(source.next,state)
  const point=structuredClone(await host.restorePoint(lease))
  assert(point?.verified===true&&/^[a-f0-9]{64}$/.test(point.digest)&&sameData(state,point.state),
    '缺少完全匹配的独立恢复点')
  assert.deepEqual(original(base),source)
  assert.deepEqual(await guard.observe(),state,'旧服务状态变化')
  return {owner,point,state}
}

export async function convertLegacy(base,expectedPid,host){
  assert.notEqual(process.env.NODE_ENV,'production')
  for(const key of ['identify','freeze','observe','stop','start','verify','prepareRelease','restorePoint']){
    assert.equal(typeof host?.[key],'function','缺少值守适配器方法 '+key)
  }
  return exclusive(base,async(lease,hold,clear)=>{
    const source=original(base)
    const {raw,file,pointer,next}=source
    const guard=monitor(base,lease,host)
    hold()
    assert.equal(await host.freeze(lease),lease,'无法确认独占')
    let owner,point,state,advance
    try{
      ;({owner,point,state}=await prepare(base,guard,source,host,expectedPid,lease))
      advance=claim(base,'convert',pointer,next,lease,point.digest)
    }catch(error){
      if(!guard.uncertain()){
        const authorize=()=>{assert.deepEqual(original(base),source);return ()=>assert.deepEqual(original(base),source)}
        await prepareRelease(base,lease,host,authorize,guard)
        clear(authorize)
      }
      throw error
    }

    // An interruption retains the fence, source bytes and progress evidence.
    // The operator must verify the actual listener and M04 recovery point.
    const record=join(base,'conversion-'+lease)
    const prior=hash('sha256',raw)
    function retained(){
      assert(readFileSync(plain(record)).equals(raw),'留存原件不符')
    }
    function mark(step){
      retained()
      writeNew(record+'.'+step,{lease,step,restorePoint:point.digest,prior,target:next.digest})
    }
    writeFileSync(record,raw,{flag:'wx',flush:true})
    mark('verified')
    guard.stopping()
    await host.stop(owner,lease)
    await guard.stopped()
    mark('stopped')
    assert.deepEqual(original(base),source)
    assert.deepEqual(await host.restorePoint(lease),point)
    checkLease(base,lease)
    const tmp=record+'.next'
    writeNew(tmp,next)
    assert(readFileSync(plain(file)).equals(raw),'指针冲突')
    retained()
    advance.commit(pointer,next,()=>renameSync(tmp,file))
    mark('converted')
    try{
      assert.deepEqual(selected(base).pointer,next)
      const authorize=()=>{retained();return authorizeNow(base,next,advance)}
      checkpoint(base,lease,next,state,advance,point.digest,prior)
      const result=await guard.launch(next,authorize)
      checkLease(base,lease)
      advance.check(next)
      mark('healthy')
      await prepareRelease(base,lease,host,authorize,guard)
      clear(authorize)
      return result
    }catch(error){
      // The unbound legacy layout has no verified automatic rollback path.
      await guard.quiesce(next)
      throw error
    }
  })
}
