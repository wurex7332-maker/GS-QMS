import test from 'node:test'
import assert from 'node:assert/strict'
import {criteria,filterRows,rowsOf} from '../formal/issueRows.js'
import {linesOf} from '../formal/measureRows.js'
import {outputRows,outputTable} from '../formal/qeOutputRows.js'

const labels=new Map([['model','改名后的型号']])
const authorized=[{name:'description',label:'问题点说明'},{name:'plan',label:'对策'},
  {name:'owner',label:'负责人'},{name:'cause',label:'原因分析'},{name:'verifier',label:'验证人'},
  {name:'field',label:'样件号'}, {name:'note',label:'完成备注',visible:false}]
function event(ordinal,version,action,description){
  return {issue:'p',ordinal,number:7,version,phase:ordinal?'TR':'FOT',author:'QE',
    action,entry:{description,part:'前盖',code:'05',category:'组装',grade:'B',
      models:[{id:'model',name:'旧型号'}],values:{field:'05'},images:[]}}
}
function measure(no,owner,cause,plan){
  return {id:'m'+no,no,owner:{name:owner},cause,plan,actual:'2026-12-24',due:'2026-12-23',note:'不可输出备注'}
}
function example(){
  const items=[measure(1,'甲','装配','加垫片'),
    {...measure(2,'甲','错误','已撤销'),disposition:{reason:'取消'}},
    measure(3,'乙','尺寸','换模'),
    {...measure(4,'乙','偏移','已被替代'),disposition:{reason:'替代',replacement:'m3'}}]
  const after={items,assigned:null,reasons:[],category:'设计'}
  return rowsOf([event(0,1,'create','首轮'),event(0,2,'progress','普通跟进'),
    event(1,3,'repeat','第二次发生'),event(1,4,'edit','第二次发生（更正）')],
    [{issue:'p',ordinal:1,version:5,after}],
    [{issue:'p',ordinal:1,version:6,read:true,steps:[{target:'m3',status:'有效控制',check:'v'}],
      events:[{id:'v',body:{verifier:'核验员',evidence:'内部签核依据'}}]}])
}
const where=values=>({...criteria(),filters:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{values:[v]}]))})
test('QE-08 same measure intersection, retain all context lines only on screen',()=>{
  const rows=example(),before=structuredClone(rows)
  const filters=where({owner:'甲',plan:'加垫片'})
  const context=filterRows(rows,filters,labels)
  assert.equal(context.length,1)
  assert.equal(linesOf(context[0]).length,2)
  const selected=outputRows(context,filters,labels,authorized)
  assert.deepEqual(selected.map(r=>[r.serial,r.sequence,r.measureId,r.cells.owner,r.cells.plan]),
    [['7.1','01','m1','甲','加垫片']])
  for(const q of [where({owner:'甲',plan:'换模'}),where({owner:'乙',cause:'装配'}),
    {...criteria(),query:'尺寸 加垫片'},where({plan:'已撤销'}),where({plan:'已被替代'})])
    assert.equal(outputRows(rows,q,labels,authorized).length,0)
  assert.deepEqual(rows,before)
})
test('QE-08 stable occurrence/measure numbers across gaps, no measures keep one row, no hidden fields',()=>{
  const rows=example(),q=criteria()
  const out=outputRows(rows,q,labels,authorized)
  assert.deepEqual(out.map(o=>[o.serial,o.sequence]),[['7',''],['7.1','03'],['7.1','01']])
  assert.equal(out[1].cells.verifier,'核验员')
  assert.equal(out[2].cells.verifier,'')
  const table=outputTable(out,authorized)
  assert.deepEqual(table.titles,['NO','问题点说明','措施序号','对策','负责人','原因分析','验证人','样件号'])
  assert.deepEqual(table.values[1],['7.1','第二次发生（更正）','03','换模','乙','尺寸','核验员','05'])
  assert.deepEqual(table.values[0],['7','首轮','','','','','','05'])
  assert.doesNotMatch(JSON.stringify(out),/不可输出备注|已被替代|已撤销|内部签核依据/)
  assert.deepEqual(outputTable(out,authorized),table)
  assert.equal(outputRows(rows,{...q,query:'7'},labels,authorized).length,1)
  assert.equal(outputRows(rows,{...q,query:'7.1'},labels,authorized).length,2)
  assert.equal(outputRows(rows,{...q,query:'改名后的型号'},labels,authorized).length,3)
})
test('QE-08 without active measures keep one genuine blank, never promote old measure fields',()=>{
  const rows=example(),r=rows[1]
  r.measureState.items.forEach(m=>{m.disposition={reason:'已取消'}})
  const out=outputRows([r],where({owner:''}),labels,authorized)
  assert.equal(out.length,1)
  assert.equal(out[0].measureId,null)
  assert.equal(out[0].cells.plan,'')
  assert.equal(outputRows([r],where({plan:'换模'}),labels,authorized).length,0)
  assert.deepEqual(outputRows([],criteria(),labels,authorized),[])
})
test('QE-08 scoped input excludes out-of-scope issues, switching projections never reuses previous values',()=>{
  const rows=example(),q=criteria()
  const one=outputRows([rows[1]],q,labels,authorized)
  const two=outputRows([rows[0]],q,labels,authorized.slice(0,2))
  assert.equal(one.length,2)
  assert.equal(two.length,1)
  assert.equal(two[0].cells.owner,undefined)
  assert.doesNotMatch(JSON.stringify(two),/第二次|换模|核验员/)
  assert.throws(()=>outputRows([{...rows[0],writing:true}],q,labels,authorized))
  assert.throws(()=>outputRows(linesOf(rows[1]),q,labels,authorized))
  assert.throws(()=>outputRows(rows,q,labels,[]))
})

test('QE-08 never re-expand just the first child supplied by a view or propagate signed details on lost access',()=>{
  const group=example()[1]
  const [head]=linesOf(group)
  assert.throws(()=>outputRows([head],criteria(),labels,authorized))
  group.decision.read=false
  assert.deepEqual(outputRows([group],where({status:'有效控制'}),labels,authorized),[])
  assert.deepEqual(outputRows([group],{...criteria(),query:'有效控制'},labels,authorized),[])
  assert.deepEqual(outputRows([group],{...criteria(),query:'核验员'},labels,authorized),[])
  assert.deepEqual(outputRows([group],where({verifier:'核验员'}),labels,authorized),[])
  const rows=outputRows([group],criteria(),labels,authorized)
  assert.ok(rows.every(line=>line.cells.verifier===''))
  assert.doesNotMatch(JSON.stringify(rows),/核验员|内部签核依据/)
})
test('QE-08 intersecting filters on identical text keep the original responsible person and serial',()=>{
  const [original,group]=example()
  group.measureState.items[2].plan='加垫片'
  const filter=where({plan:'加垫片',owner:'乙'})
  const set=outputRows([group,original],filter,labels,authorized)
  assert.equal(set.length,1)
  assert.equal(set[0].serial,'7.1')
  assert.equal(set[0].sequence,'03')
  assert.equal(set[0].cells.owner,'乙')
  assert.deepEqual(outputTable(set,authorized).values[0].slice(0,5),['7.1','第二次发生（更正）','03','加垫片','乙'])
  assert.deepEqual(outputTable(outputRows([original],criteria(),labels,authorized),authorized).values[0],
    ['7','首轮','','','','','05'])
})
