import test from 'node:test'
import assert from 'node:assert/strict'
import {clone, createReport, demoBatches, key, stageInspection, takeOver} from '../src/iqc.js'
import {readBatchSnapshot, writeBatchSnapshot} from '../src/iqcStorage.js'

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
  assert.throws(() => readBatchSnapshot({getItem(){ throw Error('拒读') }}))
  for (const raw of ['', '{', 'null', '{}', '[null]', '[{"records":[]}]']) {
    store.raw = raw
    assert.throws(() => readBatchSnapshot(store))
    assert.equal(store.raw, raw)
  }
  assert.equal(store.writes, 0)
})

test('T38 无效结构或清除事件不替换有效快照，恢复后重试只写一次', () => {
  const raw = JSON.stringify(demoBatches())
  const store = memory(raw)
  const base = readBatchSnapshot(store)
  const next = draft(base)
  const id = base.rows[0].id
  const batch = base.rows[0]
  for (const data of [
    [batch,batch], [{...batch, supplier: 2}], [{...batch,records:null}],
    [{...batch,records:[null]}], [{...batch,draft:{record:{points:[null]}}}],
    [{...batch,records:[{id:'r',type:'初检',points:[{kind:'尺寸',name:'外径',values:null}]}]}],
    [{...batch,records:[{id:'r',type:'初检',points:[],actions:[null]}]}],
    [{...batch,createdAt:42}], [{...batch,records:[{...base.rows[2].records[0],time:{}}]}],
  ]) {
    store.raw = JSON.stringify(data)
    assert.throws(() => readBatchSnapshot(store, base, id))
    assert.throws(() => writeBatchSnapshot(store, base, next, id))
  }
  store.raw = null
  assert.throws(() => readBatchSnapshot(store, base, id))
  assert.throws(() => writeBatchSnapshot(store, base, next, id))
  assert.equal(store.writes, 0)
  store.raw = raw
  const failed = {...store, setItem(){throw Error('空间不足')}}
  assert.throws(() => writeBatchSnapshot(failed, base, next, id))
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
