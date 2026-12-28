import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {Readable} from 'node:stream'
import {finished} from 'node:stream/promises'
import ExcelJS from 'exceljs'

// Resolve from ExcelJS itself: a different hoisted copy must not satisfy the check.
const fromExcel = createRequire(import.meta.resolve('exceljs'))

test('SEC-01 ExcelJS resolves the reviewed fixes for both transitive dependencies', () => {
  assert.equal(fromExcel('unzipper/package.json').version, '0.12.5')
  assert.equal(fromExcel('uuid/package.json').version, '11.1.1')
})

test('SEC-01 ExcelJS writes an extended conditional format using UUID v4 and reads the workbook', async () => {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('示例')
  sheet.addRows([['项目', '读数'], ['虚构项', 12.25]])
  const rule = {type:'dataBar', gradient:false, cfvo:[{type:'min'}, {type:'max'}], color:{argb:'FF008899'}}
  sheet.addConditionalFormatting({ref:'B2:B2', rules:[rule]})
  const bytes = await book.xlsx.writeBuffer()
  assert.match(rule.x14Id, /^\{[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}\}$/)
  const replay = new ExcelJS.Workbook()
  await replay.xlsx.load(bytes)
  assert.equal(replay.getWorksheet('示例').getCell('B2').value, 12.25)
})

// Exercise the unzipper API that ExcelJS imports directly. The application itself
// uses Workbook.xlsx.load (JSZip), not the Node-only WorkbookReader.
test('SEC-01 unzipper Parse reads the workbook XML without extracting to disk', async () => {
  const book = new ExcelJS.Workbook()
  const rows = [['NO','问题点说明'], ['0001','虚构主问题'], ['1.1','虚构跟进']]
  book.addWorksheet('问题导入').addRows(rows)
  const bytes = await book.xlsx.writeBuffer()
  const parser = fromExcel('unzipper').Parse({forceStream:true})
  const entries = new Map()
  parser.on('data', entry => {
    if (['xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml'].includes(entry.path)) {
      entries.set(entry.path, entry.buffer())
    } else {
      entry.autodrain()
    }
  })
  const end = finished(parser)
  Readable.from([bytes]).pipe(parser)
  await end
  assert.match(String(await entries.get('xl/workbook.xml')), /问题导入/)
  assert.match(String(await entries.get('xl/worksheets/sheet1.xml')), /r="B3"/)
  assert.match(String(await entries.get('xl/sharedStrings.xml')), /虚构跟进/)
  const replay = new ExcelJS.Workbook()
  await replay.xlsx.load(bytes)
  assert.deepEqual(replay.getWorksheet('问题导入').getSheetValues().slice(1).map(row=>row.slice(1)), rows)
})
