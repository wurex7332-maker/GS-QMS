import {progress} from './disposition.js'
import {demoBatches, key, recoverReview} from './iqc.js'

export class BatchStorageError extends Error {}
const conflict = '其他标签页已更新本批记录，当前输入已保留。请返回列表核对后继续。'
const text = value => typeof value === 'string' && value.trim().length > 0
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const optionalList = (list, valid) => list == null || (Array.isArray(list) && list.every(valid))
const stringsWhenPresent = (item, names) => names.every(k => item[k] == null || typeof item[k] === 'string')
const validEvent = e => object(e) && stringsWhenPresent(e, ['time','type','actor','note','detail','reason']) &&
  (!['组长转交','接手工作'].includes(e.type) || text(e.time))
const batchId = id => id.trim().toLowerCase()

// 重新解析快照会生成新对象。仅当批次的完整内容未变，旧输入才能继续用于该批。
export const sameBatch = (a,b) => a === b || JSON.stringify(a) === JSON.stringify(b)

function validPoint(p) {
  return object(p) && text(p.kind) && typeof p.name === 'string' &&
    stringsWhenPresent(p, ['original','unit']) && Array.isArray(p.values) &&
    p.values.every(v => v == null || typeof v === 'string' ||
      (p.kind === '螺纹' && object(v)) || (p.kind !== '外观' && typeof v === 'number'))
}

function validSorting(data) {
  return object(data) && Array.isArray(data.lines) && data.lines.every(line =>
    object(line) && stringsWhenPresent(line,['category','description','note','pointName']))
}

// 只校验页面读取所需的结构。草稿允许缺项，旧报告不要求补填新字段。
function validReport(r) {
  return object(r) && text(r.id) && text(r.type) && Array.isArray(r.points) &&
    r.points.every(validPoint) && stringsWhenPresent(r, ['time','basis','note','decision']) &&
    optionalList(r.actions, validEvent) &&
    (r.recheck == null || (object(r.recheck) && stringsWhenPresent(r.recheck,['from','cause']))) &&
    (r.plan == null || (object(r.plan) && stringsWhenPresent(r.plan,['type','result','note']))) &&
    (r.visual == null || (object(r.visual) && stringsWhenPresent(r.visual,['amount','note','decision']) &&
      optionalList(r.visual.photos, object))) &&
    (r.sorting == null || validSorting(r.sorting))
}

function validate(rows) {
  if (!Array.isArray(rows)) throw new BatchStorageError('本机批次列表格式错误。')
  const ids = new Set()
  for (const b of rows) {
    if (!object(b) || ![b.id,b.code,b.name,b.supplier,b.date].every(text) ||
        ids.has(batchId(b.id)) || !stringsWhenPresent(b, ['createdAt','dueAt','owner']) ||
        !Array.isArray(b.records) || !b.records.every(validReport) || !optionalList(b.activity, validEvent) ||
        (b.currentReportId != null && (!text(b.currentReportId) ||
          !b.records.some(r => r.id === b.currentReportId && progress(r).decision?.review))) ||
        !optionalList(b.revokedRechecks, entry => object(entry) && validReport(entry.draft?.record)) ||
        (b.draft != null && (!text(b.draft.savedAt) || !validReport(b.draft.record) ||
          typeof b.draft.record.basis !== 'string'))) {
      throw new BatchStorageError('本机批次或检验记录格式错误。')
    }
    ids.add(batchId(b.id))
  }
}

// raw 是上次成功读取或写入的原文。失败时由调用方保留原快照和编辑中的表单。
export function readBatchSnapshot(storage, base, editingId) {
  const raw = storage.getItem(key)
  if (base && raw === base.raw) return base
  if (raw === null) {
    if (base) throw new BatchStorageError('本机批次存储已被清除，请恢复原记录。')
    return {raw, rows:demoBatches()}
  }
  let rows
  try { rows = JSON.parse(raw) }
  catch { throw new BatchStorageError('本机批次数据无法解析。') }
  validate(rows)
  rows = rows.map(recoverReview)
  if (editingId) {
    const matches = b => batchId(b.id) === batchId(editingId)
    const original = base.rows.find(matches)
    const index = rows.findIndex(matches)
    if (!sameBatch(original,rows[index])) throw new BatchStorageError(conflict)
    // 另一页只改了其他批次。保留本批对象引用，不重建录入中的报告。
    if (original) rows[index] = original
  }
  return {raw, rows}
}

// 调用方在同源写锁内执行读、核对和写入。仅单批报告允许合入异批更新。
export function writeBatchSnapshot(storage, base, rows, editingId) {
  if (!base) throw new BatchStorageError('请先读取本机批次。')
  const latest = readBatchSnapshot(storage, base, editingId)
  if (latest !== base) {
    if (!editingId) throw new BatchStorageError('其他标签页已更新列表，请重新读取并核对。')
    const edited = rows.find(b => b.id === editingId)
    if (!edited) throw new BatchStorageError(conflict)
    rows = latest.rows.some(b => b.id === editingId)
      ? latest.rows.map(b => b.id === editingId ? edited : b)
      : [edited, ...latest.rows]
  }
  validate(rows)
  const raw = JSON.stringify(rows)
  storage.setItem(key, raw)
  return {raw, rows}
}
