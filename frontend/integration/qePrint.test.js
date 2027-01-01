import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright/test'

test('QE-08 long text and many rows survive A4 landscape paging and column groups',async t=>{
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1150,height:795}})
  const source=await readFile(new URL('../formal/qePrint.js',import.meta.url),'utf8')
  const rows=Array.from({length:50},(_,n)=>['1.'+(n+1),'样件说明 '+(n+1),'03',n===3?'多行中文'.repeat(980)+'末字':String(n),'试制','试验','其他','备注 '+(n+1)])
  const pages=await page.evaluate(async({source,rows})=>{
    const {printPages}=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})))
    printPages(document,{titles:['NO','问题点说明','措施序号','跟进内容','项目组','试制','其他','完成备注'],
      widths:[9,32,10,32,32,32,32,32],values:rows},{project:'横向多页',dataVersion:'12345678'})
    return [...document.querySelectorAll('section')].map(s=>({
      footer:s.querySelector('footer').textContent,
      bottom:s.querySelector('table').getBoundingClientRect().bottom<=s.querySelector('footer').getBoundingClientRect().top,
      labels:[...s.querySelectorAll('thead tr:last-child th')].map(t=>t.textContent),
      data:[...s.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(td=>td.textContent))
    }))
  },{source,rows})
  assert.ok(pages.length>=5)
  for(const [i,p] of pages.entries()){
    assert.equal(p.footer,'第 '+(i+1)+' 页 / 共 '+pages.length+' 页')
    assert.ok(p.bottom&&p.data.length)
    assert.deepEqual(p.labels.slice(0,3),['NO','问题点说明','措施序号'])
    assert.ok(p.data.every(r=>r[0]&&r[1]&&r[2]==='03'))
  }
  const block=pages.filter(p=>p.labels.includes('跟进内容')).flatMap(p=>p.data)
  assert.deepEqual(block.filter(r=>!r[0].includes('续')).map(r=>r[0]),rows.map(r=>r[0]))
  assert.equal(block.filter(r=>r[1].replace('（续）','')===rows[3][1]).map(r=>r[3]).join(''),rows[3][3])
  assert.equal(pages.at(-1).data.at(-1).at(-1),'备注 50')
  const pdf=await page.pdf({preferCSSPageSize:true})
  assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,pages.length)
})
