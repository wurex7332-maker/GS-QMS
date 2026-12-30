import test from 'node:test'
import assert from 'node:assert/strict'
import {attachDrafts,paperRows} from '../formal/paperRows.js'

test('IN-04 submitted batches leave draft state, gate report access by ID, never offer draft actions',()=>{
  const batches=['one','two','three'].map(id=>({id,paper:{number:id,lot:'重复',site:'A',received:'2026-12-01'}}))
  const home={batches,sites:[],names:[],mine:[],known:[],active:[],pending:[]}
  const drafts=batches.map(({id})=>({id,canEdit:true,canTake:true,canTransfer:true,saved:'time'}))
  const reports=[{id:'a',batch:'one',status:'待贴标',decision:'合格'},
    {id:null,batch:'two',status:'待处置',decision:'不合格'}]
  const rows=paperRows(attachDrafts(home,drafts,reports))
  assert.deepEqual(rows.map(r=>r.status),['待贴标','待处置','草稿'])
  assert.equal(rows[0].action,'查看报告')
  assert.equal(rows[1].action,'')
  assert.equal(rows[2].action,'继续检验')
  for(const row of rows.slice(0,2)){
    assert.ok(!row.draft?.canEdit&&!row.draft?.canTake&&!row.draft?.canTransfer&&!row.draft?.saved)
  }
  assert.equal(drafts[0].canEdit,true)
})
