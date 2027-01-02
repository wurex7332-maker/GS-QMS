import test from 'node:test'
import assert from 'node:assert/strict'
import {projectRows,stampOf,digest} from '../src/qeOutputRows.ts'
import {projectPolicy} from '../src/qePolicy.ts'
import {history} from '../src/qeOutputHistory.ts'
const q={mode:'all',filters:{},query:''}
const item=(id,no,owner,plan)=>({id,no,plan,cause:'调整',owner:{name:owner}})
const items=[item('m1',1,'甲','加垫'),{...item('m2',2,'甲','错误'),disposition:{reason:'取消'}},item('m3',3,'乙','修模')]
const first={issue:'x',ordinal:0,action:'create',phase:'FOT',number:1,version:1,author:'主测',at:'2027-01-01T00:00:00Z',
  entry:{description:'虚构样件',models:[],category:'组装',grade:'B',values:{}}}
const later={...first,ordinal:1,action:'repeat',version:2}
const b={id:'p',version:1,layoutVersion:0,fieldsVersion:0,models:[],fields:[],events:[first,later],
  layout:['phase','author','time','category','grade','models','part','code','cause','due','actual','note','status','responsibility'].map(name=>({name,visible:false})),
  measures:items.map((m,n)=>({...later,label:'措施',target:m.id,version:3+n,after:{items}})),
  decisions:[first,later].map(e=>({...e,steps:[{target:'m3',check:'check'}],
    events:[{...e,id:'check',target:'m3',action:'verify',version:6,body:{verifier:'验证员'}}]})),voids:[]}
const columns=['description','owner','plan','verifier'].map((name,i)=>({name,label:['问题点说明','负责人','对策','验证人'][i],width:114}))
const run=(ids,filter,check=true)=>projectRows(b,{columns,filter:{...q,...filter},selection:digest(ids),source:stampOf(b)},check)
const where=(owner,plan)=>({filters:{owner:{values:[owner]},plan:{values:[plan]}}})
test('QE-08 same row intersections, historic context, missing measures, authorized output',async()=>{
  const all=run([['1',null],['1.1','m3'],['1.1','m1']],{})
  assert.deepEqual(all.ledger.values.map(row=>row[2]),['','03','01'])
  assert.throws(()=>run([['1.1','m3']],where('甲','修模')),{authStatus:409})
  const result=run([['1.1','m1']],where('甲','加垫'))
  assert.equal(result.ledger.values.length,1)
  const h=await history({query:async()=>({rows:[]})},result.matched,'p',true)
  assert.equal(h.values.length,2)
  assert.doesNotMatch(JSON.stringify(h),/乙|修模|错误|验证员/)
  const masked=run([['1.1','m3']],{query:'修模'},false)
  assert.ok(!masked.ledger.titles.includes('验证人'))
  assert.ok(!JSON.stringify(masked.ledger).includes('验证员'))
  assert.throws(()=>run([],{filters:{verifier:{values:['验证员']}}},false),{authStatus:403})
})
test('QE-08 role, project and output permissions stay on a single grant',async()=>{
  const policy=await projectPolicy({query:async()=>({rows:[]})},'a','account')
  const p={lead:'b',assist:['a'],id:'p'}
  const role={profile:'qe',limit:[],features:[{area:'projects',ops:['view']},{area:'issues',ops:['view','print']}]}
  assert.ok(policy.issues(role,p,'print'))
  assert.ok(!policy.issues(role,p,'export'))
  assert.ok(!policy.issues({...role,profile:'manager'},p,'print'))
  assert.ok(!policy.issues({...role,limit:['project:other']},p,'print'))
  assert.ok(!policy.issues({...role,features:role.features.slice(1)},p,'print'))
  assert.ok(policy.issues({...role,profile:'supervisor',limit:['project:p']},p,'print'))
})

test('QE-08 empty shared columns on old issues match the blank option',()=>{
  const book={...b,fields:[{id:'extra',label:'补充',active:true}]}
  const filter={...q,filters:{extra:{values:[''],search:''}}}
  const out=projectRows(book,{columns:[...columns,{name:'extra',label:'补充',width:110}],filter,source:stampOf(book),
    selection:digest([['1',null],['1.1','m3'],['1.1','m1']])},true)
  assert.deepEqual(out.ledger.values.map(v=>v.at(-1)),['','',''])
})
