import test from 'node:test'
import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
import {withApp} from './app.js'
import {createReport,demoBatches,key,newVisual,point} from '../src/iqc.js'
import {accounts,applyAction} from '../src/disposition.js'

const date='2026-12-24 '
const photo=(caption,file='fit')=>({caption,src:'/iqc-'+file+'-example.png'})
const visual=(photos=[],failed=false)=>({...newVisual(500),actual:'50',defects:failed?'1':'0',
  decision:failed?'不合格':'合格',note:photos[0]?.caption||'',photos})
const dimension=(i,value='10.01',count=5)=>({
  ...point(i,i===1?'外径':'位置'+i,'9','11','千分尺'),no:String(i).padStart(2,'0'),values:Array(count).fill(value)
})

function printBatch(tag){
  const b={...demoBatches()[0],id:'QA42-'+tag,qty:500,owner:'iqc',records:[]}
  const first={...createReport(b),basis:'T42-A',decision:'合格',time:date+'09:10:00',
    inspector:accounts.iqc,inspectorId:'iqc',note:'初检保留',visual:visual(),points:[dimension(1),dimension(2)]}
  if(tag==='STD'){
    first.points=Array.from({length:7},(_,i)=>dimension(i+1,'10.'+(11+i)))
    b.records.push(first)
  }else if(tag==='DRAFT'){
    first.visual=visual([photo('原图保留')])
    b.records.push(first)
    const record={...createReport(b),basis:'QA-DRAFT',decision:'不合格',points:[dimension(1,'10.12')],
      visual:visual([photo('未提交图片','shoulder')],true)}
    record.points[0].values[2]=''
    b.draft={record,savedAt:date+'10:20:00'}
  }else{
    const album=tag==='ALBUM'
    const photos=[photo('初检原图-A')]
    if(album)photos.push(photo('初检图二','shoulder'),photo('初检图三'))
    const points=Array.from({length:album?40:23},(_,i)=>({...dimension(i+1),
      values:Array.from({length:i<3?9:5},(_,j)=>i===0&&j===1?'12':'10.'+((i+1)*10+j))}))
    function mark(record,result,time){
      const decided=applyAction(record,'iqc',{type:'self',result,note:'原处置'},date+time)
      return applyAction(decided,'iqc',{type:'label'},date+time)
    }
    b.records.push(mark({...first,points,decision:'不合格',inspector:accounts.iqc2,inspectorId:'iqc2',
      visual:visual(photos,true)},'加工','09:30:00'))
    b.records.push(mark({...createReport(b),time:date+'11:01:00',basis:'T42-B',inspector:accounts.iqc,
      inspectorId:'iqc',decision:'不合格',points:[dimension(1,'11.3',7),dimension(2,'10.26')],
      visual:visual([photo('复检原图-B','shoulder')],true),note:'复检一保留'},'挑选','11:06:00'))
    b.records.push({...createReport(b),time:date+'12:01:00',basis:'T42-C',inspector:accounts.iqc2,
      inspectorId:'iqc2',decision:'合格',points:[dimension(1,'10.339',8),dimension(2,'10.259')],
      sorting:{sorted:'500',bad:'3',lines:[{category:'尺寸不良',pointId:1,pointName:'01 · 外径',description:'偏大',count:'3'}]},
      visual:visual([photo('复检原图-C')]),note:'复检二通过'})
    b.owner='iqc2'
  }
  return b
}

// 读取 Chromium 打印生成的 PDF 页对象，排除 /Pages 页树节点，不能只数预览 DOM。
function printedPages(pdf){
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-')
  return pdf.toString('latin1').match(/<<\s*\/Type\s*\/Page\b/g)?.length??0
}

// 按检验轮次分组，每张附件页最多两图。ALBUM 的初检三图占两页。
for(const [tag,photos,attachmentPages] of [
  ['IQC-DEMO-004',0,0],['STD',0,0],['DRAFT',2,2],['LONG',3,3],['ALBUM',5,4]
]){
  test('IQC-T42 · '+tag+' 浏览器打印与报告预览页数一致',()=>withApp(async({page,url,button})=>{
    const batch=tag==='IQC-DEMO-004'?null:printBatch(tag)
    const id=batch?.id??tag
    const snapshot=()=>page.evaluate(k=>localStorage.getItem(k),key)
    if(batch)await page.evaluate(([k,b])=>localStorage.setItem(k,JSON.stringify([b])),[key,batch])
    await page.goto(url+'#/iqc/workbench')
    if(batch)await page.reload()
    const before=await snapshot()
    if(!batch)await button(id).click()
    else if(batch.draft){
      await button('继续检验').click()
      await page.getByLabel('外径 样板1',{exact:true}).fill('10.856')
    }else{
      await button('历史报告查询').click()
      await button('查看报告').click()
    }
    await button(batch?.draft?'打印草稿':'打印完整报告').click()
    const paper=page.getByRole('article',{name:'IQC 检验报告打印版'})
    await expect(paper).toBeVisible()
    await expect(paper.locator('figure img')).toHaveCount(photos)
    await paper.evaluate(async el=>{
      await document.fonts.ready
      await Promise.all([...el.querySelectorAll('img')].map(img=>img.decode()))
    })
    const sheets=paper.locator('.sample-sheet')
    const count=await sheets.count()
    const attachments=sheets.filter({has:page.locator('figure')})
    await expect(attachments).toHaveCount(attachmentPages)
    if(!photos)assert.equal(count,1)
    if(batch?.draft){
      assert.equal(count,3)
      await expect(paper).toContainText('10.856')
      await expect(paper.locator('.draft-banner')).toHaveCount(count)
    }else await expect(paper.locator('.draft-banner')).toHaveCount(0)
    if(batch?.records.length===3){
      assert.ok(count>1+attachmentPages,'长表应有正文续页')
      await expect(paper).toContainText('样板 9')
      for(const record of batch.records)await expect(paper).toContainText(record.id)
      await expect(sheets.last()).toContainText('复检原图-C')
    }
    for(let i=0;i<count;i++){
      const sheet=sheets.nth(i)
      await expect(sheet).toContainText('第 '+(i+1)+' / '+count+' 页')
      await expect(sheet).toContainText(id)
      await expect(sheet.locator('tbody tr,figure').first()).toBeVisible()
      const status=sheet.locator('.paper-status')
      await expect(sheet).not.toContainText(/未放行|入库资格|可办理入库|暂不可入库/)
      await expect(status).toContainText(batch?.draft?'本轮结论待正式提交':'待贴合格标')
      await expect(status).not.toContainText('本批检验已完成')
    }
    const pdf=await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true})
    assert.equal(printedPages(pdf),count,id+' 浏览器打印页数应与预览一致')
    assert.equal(await snapshot(),before)
  }))
}
