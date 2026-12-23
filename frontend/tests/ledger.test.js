import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,issueNumber} from '../src/qe/model.js'
import {insertRows,ledgerTable,historyTable,previewRows,ledgerColumns,ledgerRow,headerChoices,matchHeader,inputHeaders} from '../src/qe/ledger.js'
import {columnGroups} from '../src/qe/printLedger.js'
import {makeBook,readExcel,readSheets,checkSize} from '../src/qe/workbook.js'
import {checkFile} from '../src/qe/workbook.js'
import {utils,write} from '@e965/xlsx'

test('新旧 Excel 都优先识别有效表头，权重匹配等级，分区重号不跨组挂接',async()=>{
  const p=seed().projects[0],book=utils.book_new()
  utils.book_append_sheet(book,utils.aoa_to_sheet([['问题描述'],['示例']]),'说明')
  const rows=[
    ['序号','问题点说明（图示）','权重','阶段','原因分析','对策','图片','负责人','实际完成'],
    ['1','第一项','A','FOT','变形','调整','','甲','已复查'],
    ['可靠性问题点'],
    ['1','第二项','B','TR','振动','改模'],
    ['1*1','','B','TR2','','复测'],
    ['APPROVED BY :']
  ]
  utils.book_append_sheet(book,utils.aoa_to_sheet(rows),'明细')
  for(const bookType of ['xls','xlsx','xlsm','xlsb']){
    const fileName='明细.'+bookType
    const data=write(book,{bookType,type:'buffer'})
    checkFile({name:fileName,size:data.length})
    const {results}=await readExcel(data,p,ledgerColumns(),fileName)
    assert.deepEqual(results.map(r=>[r.form.type,r.form.grade,r.reason]),[
      ['组装','A',''],['可靠性测试','B',''],['可靠性测试','B','']
    ])
    assert.equal(results[2].parent,results[1].parent)
    assert.notEqual(results[2].parent,results[0].parent)
  }
  assert.throws(()=>checkFile({name:'~$示例.xlsx',size:100}),/临时文件/)
  assert.throws(()=>checkFile({name:'错误.txt',size:100}),/Excel/)
})

const cols=[['models','涉及型号',120],['type','类别',95],['extra1','图号',110],['extra2','取消栏',100,false,true],['extra3','隐藏栏',120,true]]
test('短编号在不同项目、排序和筛选后不变，跟进序号按文本保存',()=>{
  const [rx,rs]=seed().projects
  assert.equal(issueNumber(rx.issues[0]),1)
  assert.equal(issueNumber(rs.issues[0]),1)
  assert.equal(issueNumber(rs.issues[9]),10)
  assert.equal(issueNumber(rs.issues[9],10),'10.10')
  const rows=[rx.issues[2],rx.issues[0]]
  assert.deepEqual(ledgerTable(rows,cols).values.map(r=>r[0]),[3,1])
  assert.deepEqual(historyTable(rows,rx).values.slice(-3).map(r=>r[0]),['1','1.1','1.2'])
})

test('兼容原八列模板及自定义列，校验、取消、去重、原值及下载复读',async()=>{
  const p=seed().projects[0]
  const book=makeBook(p,[],cols,true)
  const sheet=book.worksheets[0]
  sheet.getRow(2).values=['问题描述','类别','等级','涉及型号','零件名称','料号','负责人','责任类别','图号']
  const row=['模拟故障','组装','A','RX-100、RX-200','侧板','00017','陈凯','设计','V1']
  sheet.addRow(row)
  sheet.addRow(row)
  sheet.addRow([p.issues[0].title])
  sheet.addRow(['无效型号','组装','B','XYZ'])
  sheet.addRow(['等级不对','组装','F'])
  sheet.addRow(['','组装'])
  sheet.addRow([{formula:'1+1',result:2}])
  const {results}=await readExcel(await book.xlsx.writeBuffer(),p,cols)
  assert.equal(results.length,7)
  assert.equal(results.filter(r=>!r.reason).length,1)
  assert.equal(p.issues.length,8)
  insertRows(p,results,p.lead)
  assert.equal(p.issues.length,9)
  const last=p.issues.at(-1)
  assert.equal(last.number,'00017')
  assert.equal(last.extra.extra1,'V1')
  const output=makeBook(p,[last],cols)
  const saved=new book.constructor()
  await saved.xlsx.load(await output.xlsx.writeBuffer())
  for(const s of saved.worksheets){
    assert.equal(s.pageSetup.printTitlesRow,'1:2')
    assert.equal(s.pageSetup.paperSize,9)
    assert.equal(s.pageSetup.orientation,'landscape')
  }
  assert.equal(saved.worksheets[0].columnCount,5)
  assert.equal(saved.worksheets[0].getCell('E3').value,'V1')
  assert.equal((await readExcel(await output.xlsx.writeBuffer(),p,cols)).results[0].reason,'相同描述，已跳过')
})
test('50 MB 边界、日期及完成备注分列、同一工作表两套表头及合并列',async()=>{
  checkSize(50*1024*1024)
  assert.throws(()=>checkSize(50*1024*1024+1),/50 MB/)
  const p=seed().projects[0],columns=ledgerColumns()
  const labels=['NO','问题点说明','等级','阶段','原因分析','对策','负责人','预计完成','实际完成日期','完成备注','验证人']
  assert.deepEqual(inputHeaders(columns),labels)
  assert.deepEqual(ledgerTable([],columns).titles,labels)
  const book=makeBook(p,[],columns,true)
  const ws=book.worksheets[0]
  assert.deepEqual(ws.getRow(2).values.slice(1),labels)
  ws.getRow(2).values=['问题描述','类别','等级','涉及型号','零件名称','料号','负责人','责任类别']
  ws.getRow(5).values=['序号','问题描述','严重等级','试产阶段','原因分析',null,null,'改善措施',null,'责任人','计划完成日期','实际完成','验证人']
  ws.getRow(6).values=[1,'模拟问题','B','样品','尺寸偏差',null,null,'修模',null,'甲',new Date('2026-04-15'),'5-8号装配2PCS\n无异常','乙']
  for(const n of [5,6]){ws.mergeCells('E'+n+':G'+n);ws.mergeCells('H'+n+':I'+n)}
  const source=(await readSheets(await book.xlsx.writeBuffer()))[0].rows
  assert.deepEqual(headerChoices(source,columns).map(c=>c.line),[5,2])
  const map=matchHeader(source.find(r=>r.line===5),columns)
  assert.equal(map.length,10)
  assert.equal(map[4].col,'E–G')
  assert.equal(map[5].col,'H–I')
  const preview=previewRows(source,p,columns)
  assert.deepEqual(preview.unknown,['样品'])
  assert.throws(()=>insertRows(p,preview.results,p.lead),/核对阶段/)
  const checked=previewRows(source,p,columns,{stages:new Map([['样品','TR']])})
  insertRows(p,checked.results,p.lead)
  const i=p.issues.at(-1),r=ledgerRow(i,p)
  assert.deepEqual([r.phase,r.cause,r.plan,r.owner,r.due,r.actual,r.note,r.verifier,r.state],['TR','尺寸偏差','修模','甲','2026-04-15','','5-8号装配2PCS\n无异常','乙','改善中'])
  assert.ok(!i.events[0].verified&&!i.events[0].confirmed)
})
test('1.1 与 1*2 只关联同批次主问题，保留已有项目记录',()=>{
  const p=seed().projects[0],before=JSON.stringify(p.issues[0])
  const source=[['NO','问题点说明','阶段','对策'],['1','新问题','FOT','先复核'],['1.1','','TR','改模'],['1*2','复测记录','TR2','跟进'],['2.1','','TR2','孤立记录']].map((values,i)=>({values,line:i+1}))
  const {results}=previewRows(source,p,[])
  assert.match(results[3].reason,/主问题/)
  insertRows(p,results,p.lead)
  assert.equal(JSON.stringify(p.issues[0]),before)
  assert.equal(p.issues.length,9)
  assert.deepEqual(p.issues.at(-1).events.map(e=>e.stage),[0,1,2])
  assert.equal(ledgerRow(p.issues.at(-1),p).plan,'跟进')
  assert.deepEqual(historyTable([p.issues.at(-1)],p).values.map(r=>r[0]),['9','9.1','9.2'])
})
test('不识别或歧义表头不导入，超宽分栏持续携带编号和描述',()=>{
  const p=seed().projects[0]
  assert.throws(()=>previewRows([{values:['类别']}],p,cols),/问题描述/)
  assert.throws(()=>previewRows([{values:['问题描述','问题点']}],p,cols),/重复/)
  const groups=columnGroups([8,36,19,38,38,38,38,38,38,38])
  assert.ok(groups.length>1)
  assert.ok(groups.every(g=>g[0]===0&&g[1]===1))
  assert.deepEqual(groups.flatMap(g=>g.slice(2)),[2,3,4,5,6,7,8,9])
})
