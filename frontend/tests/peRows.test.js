import test from 'node:test'
import assert from 'node:assert/strict'
import {personalRows,personalSpan} from '../formal/peRows.js'

const first={id:'a',no:2,owner:{name:'甲'},cause:'轴心偏移',plan:'增加定位销',due:'2026-12-20',actual:''}
const second={id:'b',no:3,owner:{name:'甲'},cause:'尺寸过大',plan:'调整A',due:'2026-12-24',actual:'2026-12-25'}
const task={issue:'x',ordinal:0,serial:'1',project:'试用线轮 · 05',description:'侧板干涉',state:{items:[first,second],reasons:[]}}
const assigned={...task,issue:'y',serial:'2',state:{items:[],reasons:[{cause:'单独原因'}]}}
test('PE: group only the three common columns, keep both dates and independent progress',()=>{
  const {rows,issues,measures}=personalRows([task,assigned],'')
  assert.deepEqual([rows.length,issues,measures],[3,2,2])
  assert.deepEqual(rows.map(r=>r.status),['改善中','待验证','待分析'])
  assert.deepEqual(rows.map(r=>r.item?.due),['2026-12-20','2026-12-24',undefined])
  assert.deepEqual(rows.map(r=>r.item?.actual),['','2026-12-25',undefined])
  for(const columnIndex of [0,1,2]){
    assert.deepEqual(personalSpan({row:rows[0],columnIndex}),[2,1])
    assert.deepEqual(personalSpan({row:rows[1],columnIndex}),[0,0])
  }
  assert.deepEqual(personalSpan({row:rows[1],columnIndex:3}),[1,1])
  assert.equal(new Set(rows.map(r=>r.key)).size,3)
  assert.equal(rows[2].cause,'单独原因')
})
test('PE: match within each measure, keep original sequence and re-merge only visible results',()=>{
  for(const term of ['  尺寸 ','调整a','03']){
    const {rows,measures,issues}=personalRows([task],term)
    assert.deepEqual([rows.length,measures,issues],[1,1,1])
    assert.equal(rows[0].item.no,3)
    assert.deepEqual(personalSpan({row:rows[0],columnIndex:0}),[1,1])
  }
  assert.equal(personalRows([task],'侧板').measures,2)
  assert.equal(personalRows([task],'轴心 调整').issues,0)
  assert.equal(personalRows([assigned],'单独').measures,0)
  assert.equal(personalRows([assigned],'单独').issues,1)
  assert.equal(personalRows([task],'其他').rows.length,0)
  assert.equal(personalRows([{...task,progress:{a:'已提交'}}],'').rows[0].status,'已提交')
})
