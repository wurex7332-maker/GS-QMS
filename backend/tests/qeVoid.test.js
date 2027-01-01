import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {projectPolicy} from '../src/qePolicy.ts'
import {permissionApi,supports} from '../src/permission.ts'
import {voidApi} from '../src/qeVoidContract.ts'

const id=randomUUID(),lead=randomUUID(),assistant=randomUUID()
const p={id,lead,assist:[assistant]}
const projects={area:'projects',ops:['view']}
const issues={area:'issues',ops:['view','voidIssue']}
const role={id:randomUUID(),name:'样例角色',version:0,profile:'qe',members:[],features:[projects,issues],defaults:['project:'+id]}
const db={query:async()=>({rows:[]})}

test('QE-06 no implied void, no cross-role combination or cross-project operation',async()=>{
  for(const person of [lead,assistant,randomUUID()]){
    const policy=await projectPolicy(db,person,randomUUID())
    const can=patch=>policy.issues({...role,limit:[],until:null,...patch},p,'voidIssue')
    assert.equal(can({}),[lead,assistant].includes(person))
    assert.equal(can({features:[projects]}),false)
    assert.equal(can({features:[issues]}),false)
    assert.equal(can({features:[projects,{area:'issues',ops:['view','add','edit']}]}),false)
    assert.equal(can({until:'2001-01-01T00:00:00Z'}),false)
    assert.equal(can({limit:['project:'+randomUUID()]}),false)
    for(const profile of ['manager','supervisor','pe'])assert.equal(can({profile}),false)
  }
  assert.equal(supports('qe','verify','voidIssue'),false)
})
test('QE-06 explicit authority and confirmed whole issue require new wire contracts',()=>{
  const key=randomUUID()+'.'+randomUUID()
  const configure={role,key,confirmedBy:randomUUID(),reviewed:true}
  assert.equal(permissionApi.configureRoleV4.input.safeParse(configure).success,false)
  assert.equal(permissionApi.configureRoleV5.input.safeParse(configure).success,true)
  const command={id,key,issue:randomUUID(),ordinal:1,expected:9,projectVersion:3,reason:'误录',confirmed:true,
    impact:{occurrences:2,measures:1,current:0,closed:true,assigned:false,planned:'复查'}}
  const valid=patch=>voidApi.issueVoid.input.safeParse({...command,...patch}).success
  assert.equal(valid({}),true)
  for(const patch of [{reason:' '},{confirmed:false},{impact:undefined},{onlyOrdinal:true},{author:'另一个人'},{at:new Date().toISOString()}])
    assert.equal(valid(patch),false)
})
