import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches,clone,createReport,stageInspection,pendingLabel,stageRevoke,canRevokeRecheck,statusOf} from '../src/iqc.js'
const now='2026-12-23 15:00:00'
function save(b){
 const draft=createReport(b)
 draft.note='模拟记录'
 return stageInspection([b],b,draft,true,'iqc')[0]
}
test('IQC-T36 明确撤销自选草稿，防止重复或旧版本请求，保留原报告和撤销快照',()=>{
 const b=demoBatches()[3],saved=save(b),prior=clone(saved)
 const [next]=stageRevoke([saved],b.id,saved.draft,'iqc',now)
 assert.equal(statusOf(next),'待贴标')
 assert.deepEqual(next.records,b.records)
 assert.deepEqual(pendingLabel(next),pendingLabel(b))
 assert.deepEqual(next.revokedRechecks[0].draft,prior.draft)
 assert.equal(next.activity.at(-1).actor,'iqc')
 assert.equal(next.activity.at(-1).time,now)
 assert.deepEqual(saved,prior)
 for(const stale of [next,save(next),save(saved)])assert.throws(()=>stageRevoke([stale],b.id,prior.draft,'iqc',now))
})
test('IQC-T36 拒绝他人、非 IQC、初检、必需复检及无对应原单的草稿',()=>{
 const b=save(demoBatches()[3])
 for(const actor of ['qe','leader','iqc2','manager'])assert.throws(()=>stageRevoke([b],b.id,b.draft,actor,now))
 for(const cause of ['挑选','加工']){
   const mandatory=clone(b)
   mandatory.draft.record.recheck.cause=cause
   assert.equal(canRevokeRecheck(mandatory,'iqc'),false)
 }
 assert.equal(canRevokeRecheck(save(demoBatches()[0]),'iqc'),false)
 b.draft.record.recheck.from='other'
 assert.throws(()=>stageRevoke([b],b.id,b.draft,'iqc',now))
})
