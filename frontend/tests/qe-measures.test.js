import test from 'node:test'
import assert from 'node:assert/strict'
import {rowsOf,criteria,filterRows} from '../formal/issueRows.js'
import {linesOf,changes} from '../formal/measureRows.js'

test('QE-03 同条命中、历史序号、改派和再次发生独立',()=>{
  const e={issue:'i',number:1,ordinal:0,version:1,action:'create',entry:{description:'线轮',grade:'B',models:[],values:{}}}
  const first={id:'a',no:1,owner:{name:'陈凯'},plan:'加垫片',due:'2026-12-10'}
  const second={id:'b',no:2,owner:{name:'小徐'},plan:'修模'}
  const history=[{...e,target:'a',version:2,after:{items:[first],category:'设计'}},
    {...e,target:'a',version:3,after:{items:[{...first,due:'2026-12-26',owner:{name:'小周'}},second],category:'设计'}}]
  const r=rowsOf([e,{...e,version:4,action:'repeat',ordinal:1}],history)
  assert.equal(r.length,2)
  assert.deepEqual(linesOf(r[0]).map(x=>x.measure.no),[2,1])
  assert.equal(linesOf(r[1])[0].measure,undefined)
  assert.equal(r[1].measureState.category,'设计')
  const later=rowsOf([e,{...e,version:2,action:'repeat',ordinal:1}],history.map(h=>({...h,ordinal:1})))
  assert.equal(later[0].measureState.category,'待判定')
  assert.equal(later[1].measureState.category,'设计')
  const filter=(name,query='')=>filterRows(r,{...criteria(),query,filters:{owner:{values:[name]},plan:{values:[],search:'垫片'}}},new Map())
  assert.equal(filter('小周').length,1)
  assert.equal(filter('小徐').length,0)
  assert.equal(filter('小周','修模').length,0)
  assert.equal(changes(history)[0].date,'2026-12-10 → 2026-12-26')
})
