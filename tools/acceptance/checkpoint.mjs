import assert from 'node:assert/strict'
import {join} from 'node:path'
import {lstatSync} from 'node:fs'
import {ledgerOf,writeEvidence} from './approval.mjs'
import {digest,json,plain} from './release.mjs'
import {checkLease} from './fence.mjs'

export function noteRisk(base,lease){
  checkLease(base,lease)
  const file=join(ledgerOf(base),'uncertain-'+lease)
  if(!lstatSync(file,{throwIfNoEntry:false}))writeEvidence(base,file,{lease})
}

// This is evidence, not a recovery authorization. Never store connection
// strings, request bodies, or the host's entire observation.
export function checkpoint(base,lease,target,initial,grant,point,original=null){
  checkLease(base,lease)
  const {database,schema,data,protection,service,epoch}=initial
  const record={lease,target:digest(target),database,schema,data,protection,
    boot:service.boot,priorEpoch:epoch??null,approval:grant.approval,name:grant.name,kind:grant.kind,point,original,
    consumed:digest(json(plain(join(ledgerOf(base),'used-'+grant.approval))))}
  writeEvidence(base,join(ledgerOf(base),'target-'+lease+'-'+record.target),record)
}

export function frozenRecord(base,lease,pointer){
  checkLease(base,lease)
  const ledger=ledgerOf(base)
  assert(!lstatSync(join(ledger,'uncertain-'+lease),{throwIfNoEntry:false}),'存在未排除的风险')
  const target=digest(pointer)
  const record=json(plain(join(ledger,'target-'+lease+'-'+target)))
  assert(record.lease===lease&&record.target===target&&record.database===pointer.database&&
    record.schema===pointer.schema&&/^[a-f0-9]{64}$/.test(record.point),'缺少可验证的冻结记录')
  assert(/^[a-f0-9-]{36}$/.test(record.approval))
  const consumed=json(plain(join(ledger,'used-'+record.approval)))
  assert.equal(consumed.lease,lease)
  assert.equal(digest(consumed),record.consumed)
  return record
}
