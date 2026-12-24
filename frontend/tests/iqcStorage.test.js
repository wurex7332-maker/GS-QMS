import test from 'node:test'
import assert from 'node:assert/strict'
import {clone, createReport, demoBatches, key, resumeReport, stageInspection, takeOver} from '../src/iqc.js'
import {BatchStorageError, readBatchSnapshot, writeBatchSnapshot} from '../src/iqcStorage.js'

function memory(raw = null) {
  return {
    raw, writes: 0,
    getItem(name) { assert.equal(name, key); return this.raw },
    setItem(name, value) { assert.equal(name, key); this.raw = value; this.writes++ },
  }
}
function draft(base, index = 0, note = '录入中') {
  const b = base.rows[index]
  return stageInspection(base.rows, b, {...createReport(b), note}, true, 'iqc')
}

test('T38 首次无记录只展示样例，拒读或损坏时不初始化、不回写', () => {
  const store = memory()
  assert.deepEqual(readBatchSnapshot(store).rows, demoBatches())
  assert.throws(() => readBatchSnapshot({getItem(){ throw Error('拒读') }}), /拒读/)
  for (const [raw,error] of [['',/无法解析/], ['{',/无法解析/], ['null',/列表格式错误/],
    ['{}',/列表格式错误/], ['[null]',/检验记录格式错误/], ['[{"records":[]}]',/检验记录格式错误/]]) {
    store.raw = raw
    assert.throws(() => readBatchSnapshot(store), error)
    assert.equal(store.raw, raw)
  }
  assert.equal(store.writes, 0)
})

function rejectsCorruption(mutate) {
  const raw = JSON.stringify(draft({rows:demoBatches()}))
  const store = memory(raw)
  const base = readBatchSnapshot(store)
  const next = draft(base, 1)
  const id = base.rows[1].id
  const bad = clone(base.rows)
  mutate(bad[0], bad)
  assert.deepEqual(bad[1], base.rows[1])
  const invalid = error => error instanceof BatchStorageError && error.message === '本机批次或检验记录格式错误。'
  // 同时覆盖本地候选、首次加载和异批更新。不能用同批冲突代替结构校验。
  assert.throws(() => writeBatchSnapshot(store, base, bad), invalid)
  store.raw = JSON.stringify(bad)
  assert.throws(() => readBatchSnapshot(store), invalid)
  assert.throws(() => readBatchSnapshot(store, base, id), invalid)
  assert.throws(() => writeBatchSnapshot(store, base, next, id), invalid)
  assert.equal(store.writes, 0)
  assert.equal(store.raw, JSON.stringify(bad))
  assert.equal(base.raw, raw)
  assert.equal(JSON.stringify(base.rows), raw)
}

test('T38 首读和异批写入拒绝损坏的列表项、报告、草稿和事件', () => {
  for (const mutate of [
    (b,rows)=>rows.push(b), b=>b.supplier=2, b=>b.records=null, b=>b.records=[null],
    b=>b.draft.record.points=[null], b=>b.draft.record.points=[{kind:'尺寸',name:'外径',values:null}],
    b=>b.draft.record.actions=[null], b=>b.createdAt=42, (b,rows)=>rows[2].records[0].time={},
  ]) {
    rejectsCorruption(mutate)
  }
})

test('T38 数字处置说明、异常的外观和挑选文本均不得读入或随另一批写回', () => {
  rejectsCorruption(b=>b.draft.record.plan={type:'self',note:42})
  rejectsCorruption(b=>b.draft.record.plan=[])
  rejectsCorruption(b=>b.draft.record.basis=null)
  rejectsCorruption(b=>b.draft.record.recheck={cause:[]})
  rejectsCorruption(b=>b.draft.record.sorting={lines:[{category:42}]})
  rejectsCorruption(b=>b.draft.record.visual={special:true,amount:42})
  const rows = draft({rows:demoBatches()})
  rows[0].draft.record.plan = {type:'self',note:'原有处置意见'}
  const saved = readBatchSnapshot(memory(JSON.stringify(rows)))
  assert.match(resumeReport(saved.rows[0]).note, /原有处置意见/)
})

test('T38 转交和接手履历必须有时间，缺失、空白及错误类型均拒绝', () => {
  for(const type of ['组长转交','接手工作']){
    for(const time of [undefined,null,'  ',42]){
      rejectsCorruption(b=>b.activity=[{type,time,actor:'iqc2'}])
    }
  }
})

test('T38 清除事件不替换有效快照，恢复后重试只写一次', () => {
  const raw = JSON.stringify(demoBatches())
  const store = memory(raw)
  const base = readBatchSnapshot(store)
  const next = draft(base)
  const id = base.rows[0].id
  store.raw = null
  assert.throws(() => readBatchSnapshot(store, base, id), /已被清除/)
  assert.throws(() => writeBatchSnapshot(store, base, next, id), /已被清除/)
  assert.equal(store.writes, 0)
  store.raw = raw
  const failed = {...store, setItem(){throw Error('空间不足')}}
  assert.throws(() => writeBatchSnapshot(failed, base, next, id), /空间不足/)
  assert.equal(base.raw, raw)
  assert.equal(JSON.stringify(base.rows), raw)
  writeBatchSnapshot(store, base, next, id)
  assert.equal(store.writes, 1)
  assert.equal(readBatchSnapshot(store).rows[0].draft.record.note, '录入中')
})

test('T38 同一批已变更或转交后拒绝旧请求，重新读取不能让旧稿取得写权限', () => {
  const store = memory()
  const base = readBatchSnapshot(store)
  const id = base.rows[0].id
  const saved = writeBatchSnapshot(store, base, draft(base), id)
  const other = clone(saved.rows)
  other[0] = takeOver(other[0], 'iqc2', '2026-12-24 12:00:00')
  const changed = writeBatchSnapshot(store, saved, other)
  assert.throws(() => readBatchSnapshot(store, saved, id), /其他标签页/)
  assert.throws(() => writeBatchSnapshot(store, saved, draft(saved), id), /其他标签页/)
  assert.throws(() => writeBatchSnapshot(store, base, base.rows), /其他标签页/)
  assert.equal(store.raw, changed.raw)
  assert.equal(store.writes, 2)
})

test('T38 异批更新即使早于通知也不丢失，未保存新批次拒绝同号冲突', () => {
  const store = memory()
  const a = readBatchSnapshot(store)
  const b = readBatchSnapshot(store)
  writeBatchSnapshot(store, a, draft(a, 0, '甲'), a.rows[0].id)
  const refreshed = readBatchSnapshot(store, b, b.rows[1].id)
  assert.equal(refreshed.rows[1], b.rows[1])
  const result = writeBatchSnapshot(store, b, draft(b, 1, '乙'), b.rows[1].id)
  assert.deepEqual(result.rows.slice(0,2).map(x=>x.draft.record.note), ['甲','乙'])
  const extra = {...result.rows[0],id:'QA-NEW'}
  const inserted = writeBatchSnapshot(store, result, [extra,...result.rows], extra.id)
  assert.throws(() => writeBatchSnapshot(store, result,
    [{...extra,id:'qa-new'}, ...result.rows], 'qa-new'), /其他标签页/)
  assert.equal(store.raw, inserted.raw)
})
