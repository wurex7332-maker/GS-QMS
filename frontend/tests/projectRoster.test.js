import test from 'node:test'
import assert from 'node:assert/strict'
import {projectSelection,qeRoster} from '../formal/projectRoster.js'

const members=[
  {id:'a',name:'林悦',external:'01'},{id:'b',name:'林悦',external:'02'},
  {id:'c',name:'陈静',external:'03'}
]
function row(id,lead,assist,phase='TR2'){
  return {supervised:true,members:members.filter(m=>m.id===lead||assist.includes(m.id)),
    project:{id,name:'星海',group:'一组',lead,assist,spec:'05',models:['甲','乙'],
      current:1,phases:[{name:'FOT'},{name:phase}]}}
}
const a=row('p1','a',['b','c'])
const b=row('p2','b',['a'],'客户确认')
const other={...row('p3','a',[]),supervised:false,project:{...a.project,id:'p3',group:'兼岗'}}

test('supervisor counts use project and person identities, not names, models or other roles',()=>{
  const result=qeRoster([a,a,b,other])
  assert.equal(result.total,2)
  assert.deepEqual(result.people.map(p=>[p.id,p.external,p.leads,p.assists,p.rows.length]),
    [['a','01',1,1,2],['b','02',1,1,2],['c','03',0,1,1]])
  assert.deepEqual(result.people[0].rows.map(r=>r.project.id),['p1','p2'])
  assert.deepEqual(qeRoster([other]),{total:0,people:[]})
})
test('filters combine current stage, group, project/spec and only actual member names',()=>{
  const rows=[a,b]
  const select=filter=>projectSelection(rows,filter)
  assert.deepEqual(select({stage:'TR2',group:'一组',search:' 陈静 '}),[a])
  assert.deepEqual(select({stage:'FOT'}),[])
  assert.deepEqual(select({group:'二组'}),[])
  assert.deepEqual(select({stage:'客户确认',search:'05'}),[b])
  assert.deepEqual(select({search:'星'}),rows)
  assert.deepEqual(select({search:'陈静',stage:'客户确认'}),[])
  const changed={...b,project:{...b.project,assist:[]}}
  assert.deepEqual(qeRoster([changed]).people.map(p=>p.id),['b'])
})
