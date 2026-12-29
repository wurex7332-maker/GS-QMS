import test from 'node:test'
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {emptyDraft,planUpgrade,applyUpgrade,readNumber,reportProgress,draftForm} from '../src/draftContract.ts'

function standard(id=randomUUID()){
  return {id,feature:randomUUID(),kind:'尺寸',name:'外径',original:'10±0.01',low:'9.99',high:'10.01',unit:'mm',spec:'',no:'01',
    tool:'CP',readingMode:'数值测量',previous:null,match:'new'}
}
const version=points=>({id:randomUUID(),revision:'A',drawing:'图 A',basis:'图纸',points})
test('IN-03 exact decimal, unilateral limits and blank samples remain distinct',()=>{
 const p=standard()
 assert.equal(readNumber(p,''),'待录入')
 assert.equal(readNumber(p,'10.0100'),'正常')
 assert.equal(readNumber(p,'10.0100000000000000000001'),'超差')
 assert.equal(readNumber({...p,low:'',high:'0'},'0'),'正常')
 assert.equal(readNumber({...p,low:'',high:'0'},'0.1'),'超差')
 assert.equal(readNumber({...p,high:'',low:'78'},'78.00'),'正常')
 assert.equal(readNumber({...p,high:'',low:''},'1'),'待核对')
 const v=emptyDraft(version([p]))
 v.points[0].values=['0.000','','  ','10.00','','0']
 assert.deepEqual(reportProgress(v),{filled:3,total:6})
 assert.deepEqual(draftForm.parse(v),v)
 assert.ok(!draftForm.safeParse({...v,owner:'forged'}).success)
 assert.ok(!draftForm.safeParse({...v,points:[v.points[0],v.points[0]]}).success)
})
test('IN-03 three-way change requires explicit choices and preserves incompatible or removed observations',()=>{
 const first=standard(),change=standard(),lost=standard(),a=version([first,change,lost])
 const b=version([{...first,id:randomUUID(),high:'10.02',name:'新名称'}, {...change,id:randomUUID(),unit:'μm'},standard()])
 const draft=emptyDraft(a)
 draft.points[0].high='10.03'
 draft.points[0].values[0]='10.0200'
 draft.points[1].values[0]='0'
 draft.points[2].remark='试装'
 draft.points.push({...emptyDraft(version([standard()])).points[0],previous:null,match:'new',name:'本批新增'})
 draft.decision='合格'
 const before=structuredClone(draft)
 const plan=planUpgrade(a,draft,b)
 assert.equal(plan.conflicts.length,1)
 assert.throws(()=>applyUpgrade(plan,{}))
 const next=applyUpgrade(plan,{[first.feature]:'latest'})
 assert.equal(next.points[0].values[0],'10.0200')
 assert.equal(next.points[0].high,'10.02')
 assert.equal(next.points[1].values[0],'')
 assert.equal(next.points[2].values[0],'')
 assert.equal(next.points.filter(p=>p.retained).length,2)
 assert.ok(next.points.some(p=>p.retained&&p.values[0]==='0'))
 assert.ok(next.points.some(p=>p.retained&&p.remark==='试装'))
 assert.ok(next.points.some(p=>!p.retained&&p.name==='本批新增'))
 assert.equal(next.decision,'')
 assert.equal(applyUpgrade(plan,{[first.feature]:'local'}).points[0].high,'10.03')
 assert.deepEqual(draft,before)
})
test('IN-03 same name or sequence is not a correspondence and deleting a local row is explicit',()=>{
 const x=standard(),y=standard(),base=version([x,y])
 const draft=emptyDraft(base)
 draft.points[0].values[0]='1.000'
 draft.points.pop()
 const latest=version([standard(),{...y,id:randomUUID(),low:'9'}])
 const plan=planUpgrade(base,draft,latest)
 assert.equal(plan.conflicts[0].key,y.feature)
 const result=applyUpgrade(plan,{[y.feature]:'local'})
 assert.equal(result.points.filter(p=>!p.retained).length,1)
 assert.ok(result.points.find(p=>p.retained&&p.values[0]==='1.000'))
 assert.equal(result.points[0].values[0],'')
})

test('IN-03 no implicit transfer, V3 cannot express new rights, second login is opt-in',async()=>{
  const {applicable,permissionApi}=await import('../src/permission.ts')
  const {labels}=await import('../integration/loginPicker.js')
  const {browserPasses}=await import('../integration/browserPasses.js')
  assert.equal(labels.iqc2,'IQC 检验员 2')
  const phone='10000000017'
  const standard=browserPasses({phones:{iqc:phone}})
  assert.equal(standard.choices.length,1)
  const pair=browserPasses({phones:{iqc:phone,iqc2:'10000000018'}})
  assert.deepEqual(pair.choices.map(c=>c[0]),['iqc','iqc2'])
  const grant={id:randomUUID(),profile:'iqc',name:'来料',version:0,members:[],
    features:[{area:'ledger',ops:['view','inspect','takeDraft']},{area:'templates',ops:['view']}]}
  assert.ok(applicable(grant,'ledger','takeDraft'))
  assert.ok(!applicable(grant,'ledger','transferDraft'))
  assert.ok(!applicable({...grant,features:grant.features.slice(0,1)},'ledger','takeDraft'))
  assert.ok(!applicable({...grant,profile:'qe'},'ledger','takeDraft'))
  const cmd={role:grant,key:randomUUID()+'.'+randomUUID(),confirmedBy:randomUUID(),reviewed:false}
  assert.ok(permissionApi.configureRoleV4.input.safeParse(cmd).success)
  assert.ok(!permissionApi.configureRoleV3.input.safeParse(cmd).success)
})

test('IN-03 conflict between changed drawing and latest revision is an explicit decision',()=>{
 const a=version([standard()])
 const draft=emptyDraft(a)
 draft.drawing='现场版本'
 const b={...version([{...a.points[0],id:randomUUID()}]),drawing:'新图',revision:'C'}
 const plan=planUpgrade(a,draft,b)
 assert.equal(plan.basisConflict,true)
 assert.throws(()=>applyUpgrade(plan,{}))
 assert.equal(applyUpgrade(plan,{basis:'latest'}).drawing,'新图')
 assert.equal(applyUpgrade(plan,{basis:'local'}).drawing,'现场版本')
 assert.equal(applyUpgrade(plan,{basis:'local'}).revision,'A')
})
