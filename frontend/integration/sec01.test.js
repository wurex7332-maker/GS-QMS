import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {expect} from 'playwright/test'
import ExcelJS from 'exceljs'
import {seed} from '../src/qe/model.js'
import {withApp} from './app.js'

test('SEC-01 QE 浏览器模板、带图跟进、取消、导出和重复预览', async () => {
  await withApp(async ({page,q,click,data}) => {
    await page.coverage.startJSCoverage({resetOnNavigation:false})
    const title = '模拟工序复核项'
    const current = async () => (await data()).projects.find(p=>p.code==='NX').issues
    const download = async label => {
      const [file] = await Promise.all([page.waitForEvent('download'), click(label)])
      assert.match(file.suggestedFilename(), /\.xlsx$/)
      return readFile(await file.path())
    }
    const dialog = page.getByRole('dialog',{name:'Excel 导入预览'})
    const pick = buffer => dialog.locator('input[type=file]').setInputFiles({
      name:'虚构样例.xlsx', mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer
    })
    const cancel = async () => {
      await dialog.getByRole('button',{name:'取消',exact:true}).click()
      await expect(dialog).toBeHidden()
    }
    await q('.qcards section').filter({hasText:'NX ·'}).getByRole('button',{name:/进入台账/}).click()
    const before = await data()
    const count = (before ?? seed()).projects.find(p=>p.code==='NX').issues.length
    await click('Excel 导入')
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(await download('下载导入模板'))
    assert.deepEqual(book.worksheets.map(s=>s.name), ['问题导入','填写说明'])
    const sheet = book.getWorksheet('问题导入')
    assert.ok(sheet.getCell('B1').isMerged)
    assert.equal(sheet.getCell('B2').text, '问题点说明')
    sheet.addRow(['1',title,'B','','样例原因','首次措施'])
    sheet.addRow(['1.1','','B','','','复核措施'])
    const image = book.addImage({extension:'png',
      base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='})
    sheet.addImage(image,'B3:B3')
    sheet.addImage(image,'F4:F4')
    const bytes = await book.xlsx.writeBuffer()
    await pick(Buffer.from('invalid workbook'))
    await expect(dialog.getByRole('alert')).toContainText('不是可识别的 Excel')
    await pick(bytes)
    await expect(dialog.locator('.caption').filter({hasText:'问题点台账预览'})).toContainText(/1 个问题.*1 条跟进/)
    await expect(dialog.locator('.image-map summary')).toContainText('已关联 2 张')
    await cancel()
    assert.deepEqual(await data(),before)
    await click('Excel 导入')
    await pick(bytes)
    await expect(dialog.locator('.image-map summary')).toContainText('已关联 2 张')
    const confirm = dialog.getByRole('button',{name:'确认导入 2 条'})
    await expect(confirm).toBeVisible()
    if (await dialog.locator('.import-review').isVisible()) await dialog.locator('.import-review').click()
    await confirm.click()
    await expect(dialog).toBeHidden()
    const issues = await current()
    assert.equal(issues.length,count+1)
    const added = issues.find(i=>i.title===title)
    assert.deepEqual(added.actions.map(a=>a.plan),['首次措施','复核措施'])
    assert.equal(added.pictures.length,1)
    assert.equal(added.actions[0].images.length,0)
    assert.equal(added.actions[1].images.length,1)
    const output = await download('下载')
    const replay = new ExcelJS.Workbook()
    await replay.xlsx.load(output)
    assert.deepEqual(replay.worksheets.map(s=>s.name), ['问题台账','跟进记录'])
    assert.ok(replay.getWorksheet('问题台账').getColumn(2).values.includes(title))
    await click('Excel 导入')
    await pick(output)
    await expect(dialog.locator('.el-table__row').filter({hasText:title}).first()).toContainText('相同描述，已跳过')
    await cancel()
    assert.equal((await current()).length,count+1)

    // ExcelJS 4.4.0 embeds UUID in the browser build. Count the actual generator
    // body, not its enclosing factory (which creates v3 and v5 at module load).
    const scripts = await page.coverage.stopJSCoverage()
    const marker = 'Namespace must be array-like'
    const bundle = scripts.find(s=>s.source?.includes(marker) && s.source.includes('x14Id'))
    assert.ok(bundle, 'Recheck ExcelJS browser UUID coverage when changing the bundle')
    const hits = token => {
      const i = bundle.source.indexOf(token)
      assert.ok(i >= 0, 'Missing coverage marker: '+token)
      const enclosing = bundle.functions.map(f=>f.ranges[0])
        .filter(r=>r.startOffset<=i && i<r.endOffset)
        .sort((a,b)=>(a.endOffset-a.startOffset)-(b.endOffset-b.startOffset))
      assert.ok(enclosing.length>1, 'Missing function coverage: '+token)
      return enclosing[0].count
    }
    assert.ok(hits('xlsx.load(')>0)
    assert.ok(hits('xlsx.writeBuffer(')>0)
    assert.equal(hits(marker),0, 'QE must not invoke the embedded UUID v3/v5 generator')
  })
})
