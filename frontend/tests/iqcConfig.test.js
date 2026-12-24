import test from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches, point, createReport} from '../src/iqc.js'
import {readVersions, templateStore, saveVersion, startBatch, catalog, publish} from '../src/iqcTemplate.js'
import {readCalendar, calendarKey, startClock, deadline} from '../src/iqcMetrics.js'

const time='2026-12-24 10:00:00'
const batch=demoBatches()[0]
const p=point(1,'外径','9','11','千分尺')
const [entry]=saveVersion([], {...batch,original:batch.code,points:[p]},'iqc',time)
const calendar={off:['2026-12-25'],on:['2026-12-26']}
function memory(key,raw) {
  return {getItem(k){assert.equal(k,key);return raw}, setItem(){assert.fail('读取不得写回')}}
}
const versions=raw=>readVersions(memory(templateStore,raw))
const days=raw=>readCalendar(memory(calendarKey,raw))

function rejectStored(list,reason){
  const raw=JSON.stringify(list)
  const store=memory(templateStore,raw)
  assert.throws(()=>readVersions(store),reason)
  const form={...batch,original:batch.code,drawing:'修订版',points:[p]}
  assert.throws(()=>publish(list,form,'iqc',store),reason)
  assert.equal(store.getItem(templateStore),raw)
}

test('T39 已发布模板拒绝错误新件标记，旧版缺省与 false 仍带出检验点和依据',()=>{
  for(const isNew of [true,'false','true',1,0,null,{},[]]){
    rejectStored([{...entry,isNew}],/新件标记/)
  }
  for(const isNew of [undefined,false]){
    const list=versions(JSON.stringify([{...entry,isNew}]))
    const current=catalog(list).find(t=>t.code===batch.code)
    const report=createReport(startBatch(batch,current))
    assert.equal(report.templateVersion,1)
    assert.equal(report.points.length,1)
    assert.equal(report.basis,entry.drawing)
  }
  assert.equal(catalog([]).find(t=>t.code==='GS-1002').isNew,true)
})

test('T39 读取和发布均拦截内置、历史及自建料号的大小写冲突',()=>{
  const lower={...entry,code:entry.code.toLowerCase(),version:2}
  const own={...entry,code:'QA-a'}
  rejectStored([lower],/料号/)
  rejectStored([entry,lower],/料号/)
  rejectStored([own,{...own,code:'qa-A',version:2}],/料号/)
  rejectStored([{...entry,code:' GS-1001 '}],/料号/)
  const current=versions(JSON.stringify([own,{...own,drawing:'版本二',version:2}]))
  const found=catalog(current).filter(t=>t.code==='QA-a')
  assert.equal(found.length,1)
  assert.equal(found[0].version,2)
  assert.equal(found[0].drawing,'版本二')
  assert.throws(()=>saveVersion(current,{...own,code:'qa-A',points:[p]},'iqc',time),/料号已存在/)
})

test('T39 缺少存储键时采用初始配置，空字符串、损坏 JSON 和空值均不能冒充未配置',()=>{
  assert.deepEqual(versions(null),[])
  assert.deepEqual(days(null),{off:[],on:[]})
  for(const raw of ['','{','null','false','42']){
    assert.throws(()=>versions(raw),/模板/)
    assert.throws(()=>days(raw),/日历/)
  }
  const denied={getItem(){throw Error('拒读')}}
  assert.throws(()=>readVersions(denied))
  assert.throws(()=>readCalendar(denied))
})

test('T39 一项坏模板即阻止整组进入，拒绝数字料号、错误类型、重复版本或无效履历',()=>{
  for(const patch of [{code:42},{code:' '},{name:1},{drawing:[]},{version:'3'},{version:0},
    {time:null},{changes:{}},{changes:[null]},{standardPoints:[]},{standardPoints:null}]){
    const bad={...entry,version:2,...patch}
    assert.throws(()=>versions(JSON.stringify([entry,bad])),/模板/)
  }
  assert.throws(()=>versions(JSON.stringify([entry,entry])),/模板/)
})

test('T39 检验点缺失、名称或量具类型错误、无效读数和重复点均在读取时拒绝',()=>{
  for(const points of [[null],[{}],[{...p,kind:'螺纹',name:42}],[{...p,kind:'未知'}],
    [{...p,tool:[]}],[{...p,unit:4}],[{...p,low:{}}],[{...p,readingMode:'未知'}],
    [{...p,id:null}],[p,p],[p,{...p,id:2,standardKey:'point-1'}]]){
    assert.throws(()=>versions(JSON.stringify([{...entry,standardPoints:points}])),/模板/)
  }
})

test('T39 合法版本、未记差异的旧模板及空外观要求均可用，保留单边限值和既有批次',()=>{
  const v2={...entry,version:2,changes:undefined,standardPoints:[
    point(1,'跳动','','0.02'),{...point(2,'外观'),kind:'外观'}, {...point(3,'M3'),kind:'螺纹'}]}
  const saved=versions(JSON.stringify([entry,v2]))
  assert.equal(startBatch(batch,saved[1]).templateVersion,2)
  assert.equal(saved[1].standardPoints[0].high,'0.02')
  const draft={...batch,draft:{record:{templateVersion:1}}}
  assert.equal(startBatch(draft,saved[1]),draft)
})

test('T39 工作日历必须是两组有效日期，拒绝非数组、无效日期及休息补班冲突',()=>{
  for(const data of [{},[],{off:[],on:1},{off:1,on:[]},{off:'',on:[]},{off:[]},
    {off:[null],on:[]},{off:['2026-02-29'],on:[]},{on:['2026-12-34'],off:[]},
    {off:['2026-12-24'],on:['2026-12-24']}]){
    assert.throws(()=>days(JSON.stringify(data)),/日历/)
  }
})

test('T39 已有初检截止不重置，新建初检使用有效的休息日与补班日',()=>{
  const c=days(JSON.stringify(calendar))
  assert.equal(deadline(time,c),'2026-12-28 10:00:00')
  const adjusted=days(JSON.stringify({off:[],on:['2026-12-26']}))
  const opened=startClock(batch,'iqc',time,adjusted)
  assert.equal(opened.dueAt,'2026-12-26 10:00:00')
  assert.equal(startClock(opened,'iqc',time,c),opened)
  assert.equal(deadline('2028-02-28 09:00:00',days('{"off":["2028-02-29"],"on":[]}')),'2028-03-02 09:00:00')
})
