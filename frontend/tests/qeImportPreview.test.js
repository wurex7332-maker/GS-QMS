import test from 'node:test'
import assert from 'node:assert/strict'
import {write,utils} from '@e965/xlsx'
import ExcelJS from 'exceljs'
import {checkFile,maxBytes,inspectArchive} from '../formal/qeImport/archive.js'
import {readWorkbook} from '../formal/qeImport/read.js'
import {fieldsFor,chooseSheet,matchHeader,candidates} from '../formal/qeImport/mapping.js'
import {preview,previewDigest} from '../formal/qeImport/preview.js'
import {previewSession} from '../formal/qeImport/session.js'

// Synthetic limits for this isolated fixture only.
const budget={timeMs:15000,cells:50000,sheets:8,images:5,entries:150,expandedBytes:8*1024*1024}
const project={id:'X',version:1,stageVersion:1,membersVersion:1,fieldsVersion:1,day:'2026-12-26',current:1,
  phases:[{name:'FOT',id:'s1'},{name:'TR',id:'s2'},{name:'SS',id:'s3'}],models:[{name:'甲',id:'a'}],
  categories:['组装','可靠性测试'],responsibilities:['设计'],descriptions:[],
  fields:[{label:'样件号',id:'sample',active:true},{label:'旧字段',id:'old',active:false}]}
const fields=fieldsFor(project.fields)
function file(type='xlsx',rows=[['样件问题'],['NO','问题描述','发现阶段','样件号'],['1','间隙大','TR','05']]){
  const wb=utils.book_new()
  utils.book_append_sheet(wb,utils.aoa_to_sheet([['说明']]),'说明')
  utils.book_append_sheet(wb,utils.aoa_to_sheet(rows),'问题')
  return new File([write(wb,{type:'array',bookType:type,compression:true})],'测试.'+type)
}
const rowsOf=rows=>({rows:rows.map((values,i)=>({line:i+1,values,bad:[],inherited:{},ends:{}})),images:[]})
const opts=()=>({header:1,start:2,stages:new Map(),links:{}})
test('QE-07 file size, temporary file, format and bounded inflation',async()=>{
  assert.equal(checkFile({size:maxBytes,name:'A.XLSM'}),'xlsm')
  assert.throws(()=>checkFile({size:maxBytes+1,name:'a.xls'}),/50 MB/)
  assert.throws(()=>checkFile({size:12,name:'~$x.xlsx'}))
  assert.throws(()=>checkFile({size:12,name:'a.txt'}))
  await assert.rejects(readWorkbook(new File(['wrong'],'a.xlsx'),budget))
  await assert.rejects(readWorkbook(new File([file('xlsb')],'a.xlsx'),budget))
  const book=file()
  const data=await book.arrayBuffer()
  for(const [key,value] of [['entries',1],['sheets',1],['expandedBytes',64],['cells',1]]){
    await assert.rejects(readWorkbook(book,{...budget,[key]:value}))
  }
  await assert.rejects(inspectArchive(data.slice(0,-3),budget))
  const {expanded}=await inspectArchive(data,budget)
  await inspectArchive(data,{...budget,expandedBytes:expanded})
  await assert.rejects(inspectArchive(data,{...budget,expandedBytes:expanded-1}))
})
test('QE-07 Excel variants, candidate sheet, aliases and original leading zero text',async()=>{
  for(const type of ['xls','xlsx','xlsm','xlsb']){
    const {sheets,fileHash}=await readWorkbook(file(type),budget)
    assert.equal(fileHash.length,64)
    assert.equal(chooseSheet(sheets,fields),1)
    const sheet=sheets[1]
    assert.equal(sheet.binary,['xls','xlsb'].includes(type))
    assert.equal(candidates(sheet.rows,fields)[0].line,2)
    const config={...opts(),header:2,start:3}
    const r=preview(sheet,config,project)
    assert.equal(r.eligible,1)
    assert.equal(r.rows[0].raw['extra:sample'],'05')
    assert.equal(r.rows[0].phaseId,'s2')
    assert.equal(r.map[1].method,'近义匹配')
  }
})
test('QE-07 reject ambiguous history and stages, keep original names and dates, never sign',()=>{
  const sheet=rowsOf([
    ['编号','问题现象','阶段','实际完成','完成备注','验证人','预计完成'],
    ['1','未对齐','TR','2026/12/24','试装完成','旧姓名','2027-2-1'],
    ['1.1','旧记录','TR'],['1*2','旧明细','TR'],['2','两阶段','FOT/TR'],
    ['3','待核','测试阶段'],['4','后续','SS'],['5','异常','TR','2026-02-30'],
    ['6','未来','TR','2026-12-27'],['7','备注','FOT','完成两件'],
    ['8','未对齐','FOT'],['8','相同号','TR']
  ])
  const opt=opts()
  opt.stages.set('FOT/TR','s1')
  const q=preview(sheet,opt,project)
  assert.equal(q.eligible,2)
  const [first]=q.rows
  assert.equal(first.actual,'2026-12-24')
  assert.equal(first.due,'2027-02-01')
  assert.equal(first.raw.verifier,'旧姓名')
  assert.equal(first.raw.note,'试装完成')
  assert.equal(first.raw.actual,'2026/12/24')
  assert.equal('closed' in first,false)
  assert.ok(q.rows.slice(1,3).every(r=>r.errors.some(e=>e.includes('旧编号'))))
  assert.ok(q.rows[3].errors.length)
  assert.equal(q.rows[4].phaseId,null)
  assert.equal(q.rows[5].phaseId,null)
  assert.ok(q.rows[6].errors.length&&q.rows[7].errors.length)
  assert.equal(q.rows[8].actual,'')
  assert.ok(q.rows[9].errors.length&&q.rows[10].errors.length)
  opt.stages.set('测试阶段','s1')
  assert.equal(preview(sheet,opt,project).eligible,3)
})
test('QE-07 mapping cannot silently merge, inactive fields excluded, changed inputs invalidate digest',async()=>{
  const sheet=rowsOf([['说明一','问题描述','等级','旧字段'],['左','右','B','保留']])
  const options=opts()
  const compute=async(p=project,o=options,f='abc')=>previewDigest(f,0,o,p,preview(sheet,o,p))
  const prior=await compute()
  assert.equal(matchHeader(sheet.rows[0],fields).at(-1).key,'')
  assert.throws(()=>preview(sheet,{...options,keys:{3:'extra:old'}},project),/失效/)
  options.keys={0:'title'}
  assert.throws(()=>preview(sheet,options,project),/重复/)
  options.combine=true
  assert.equal(preview(sheet,options,project).rows[0].raw.title,'左\n右')
  const combined=await compute()
  assert.notEqual(prior,combined)
  assert.notEqual(combined,await compute(project,options,'def'))
  for(const key of ['id','version','membersVersion','fieldsVersion','stageVersion'])assert.notEqual(combined,await compute({...project,[key]:2}))
  assert.throws(()=>preview(sheet,{...options,start:1},project))
  const count=n=>rowsOf([['问题描述'],...Array.from({length:n},(_,i)=>['问题'+i])])
  assert.equal(preview(count(500),opts(),project).eligible,500)
  assert.throws(()=>preview(count(501),opts(),project),/500/)
})
test('QE-07 merged details, duplicate references, image placement, formula and column boundary',async()=>{
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('测试')
  ws.addRows([['NO','问题点说明','','原因分析'],['1','侧盖磨损','','侧盖尺寸偏差'],['','','','另一明细'],['2','公式','',{formula:'2+2',result:4}]])
  ws.mergeCells('B1:C1')
  ws.mergeCells('A2:A3')
  ws.mergeCells('B2:B3')
  const id=wb.addImage({base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',extension:'png'})
  ws.addImage(id,'C2:C2')
  ws.addImage(id,'D3:D3')
  const make=async()=>new File([await wb.xlsx.writeBuffer()],'demo.xlsx')
  const input=await make()
  await assert.rejects(readWorkbook(input,{...budget,images:1}),/引用过多/)
  const {sheets:[sheet]}=await readWorkbook(input,budget)
  const o=opts(),result=preview(sheet,o,project)
  assert.equal(result.map[1].col,'B–C')
  assert.equal(result.rows[1].raw.title,'侧盖磨损')
  assert.match(result.rows[1].errors.join(),/合并明细/)
  assert.match(result.rows[2].errors.join(),/公式/)
  assert.equal(result.links[0].field,'pictures')
  assert.equal(result.links[1].state,'待核对')
  assert.equal(result.unresolved,2) // No image decoder in the Node worker fixture.
  sheet.images[0].thumbnail=new Blob(['synthetic preview'])
  sheet.images[1].thumbnail=new Blob(['synthetic preview'])
  o.links[1]={line:2,field:'causeImages'}
  assert.equal(preview(sheet,o,project).unresolved,0)
  ws.getCell(2,128).value='边界'
  await readWorkbook(await make(),budget)
  ws.getCell(2,129).value='超限'
  await assert.rejects(readWorkbook(await make(),budget),/128/)
})
test('QE-07 cancelled, replaced, failed or timed-out work cannot publish stale state',async()=>{
  let state
  const workers=[]
  const session=previewSession(next=>{state=next},()=>{
    const worker={postMessage(){},terminate(){this.stopped=true}}
    workers.push(worker)
    return worker
  })
  const input=file()
  session.open([input],budget)
  session.open([input],budget)
  assert.equal(workers[0].stopped,true)
  workers[0].onmessage({data:{book:'旧'}})
  assert.equal(state.busy,true)
  workers[1].onerror()
  assert.match(state.error,/读取失败/)
  session.open([input],budget);session.clear()
  workers[2].onmessage({data:{book:'已取消'}})
  assert.deepEqual(state,{})
  session.open([input],budget)
  workers[3].onmessage({data:{book:'最新'}})
  assert.equal(state.book,'最新')
  await new Promise(resolve=>{
    const timed=previewSession(next=>{if(next.error){assert.match(next.error,/超时/);resolve()}},()=>({postMessage(){},terminate(){}}))
    timed.open([input],{...budget,timeMs:1})
  })
})

test('QE-07 preserve cell display and original whitespace; footer cannot silently discard later records',async()=>{
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('试产')
  ws.addRows([['编号','问题点说明','实际完成日期','验证人','完成备注'],['1','对位偏差',new Date('2026-12-20T00:00:00Z'),' 甲 ',' 原文 '],
    ['备注','',''],['2','厚度偏差','12/25/2026'],['3','后续记录','已改样','','','','无表头文字']])
  ws.getCell('C2').numFmt='mm/dd/yyyy'
  const {sheets}=await readWorkbook(new File([await wb.xlsx.writeBuffer()],'格式.xlsx'),budget)
  const {rows}=preview(sheets[0],opts(),project)
  assert.equal(rows[0].actual,'2026-12-20')
  assert.equal(rows[0].original.actual[0].text,'12/20/2026')
  assert.equal(rows[0].original.verifier[0].text,' 甲 ')
  assert.equal(rows[0].original.note[0].text,' 原文 ')
  assert.match(rows[1].errors.join(),/表尾/)
  assert.match(rows[2].errors.join(),/日期无效/)
  assert.equal(rows[3].raw.title,'后续记录')
  assert.ok(rows[3].warnings.includes('存在无表头的内容'))
})
test('QE-07 mixed phase marks cannot become a single stage through manual aliases',()=>{
  for(const name of ['FOT／TR','FOT＋TR','FOT→TR','FOT至TR','FOT与TR','FOT和TR']){
    const o=opts()
    o.stages.set(name,'s2')
    const r=preview(rowsOf([['问题点说明','阶段'],['试制',name]]),o,project).rows[0]
    assert.equal(r.phaseId,null)
    assert.match(r.errors.join(),/阶段歧义/)
  }
})

test('QE-07 recognizes standalone legacy source labels and preserves conflicting action types for review',()=>{
  const row={line:1,values:['原表 NO','原验证人','原表实际完成','实际完成原文','原表验证人','对策类型','措施类型'],ends:{},bad:[]}
  assert.deepEqual(matchHeader(row,fields).map(m=>m.key),['no','verifier','actual','actual','verifier','method','method'])
})

test('QE-07 annotated legacy identity, phase and category still map to the protected keys',()=>{
  const row={values:['ＮＯ（旧编号）*','阶段（发现/验证）','问题类别（旧表）','原验证阶段：'],ends:{}}
  assert.deepEqual(matchHeader(row,fields).map(x=>x.key),['no','phase','type','verification'])
})
