import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {permissionApi} from '../src/permission.ts'

test('AUTH-03 account changes cannot submit scopes, templates or arbitrary targets per role',()=>{
  const change={id:randomUUID(),version:1,wasAssigned:false,assigned:true,until:null}
  const input={person:randomUUID(),account:randomUUID(),binding:randomUUID(),changes:[change],
    key:randomUUID()+'.'+randomUUID(),confirmedBy:randomUUID()}
  const valid=data=>permissionApi.assignRoles.input.safeParse(data).success
  assert.ok(valid(input))
  for(const changes of [[],[{...change,limit:[]}],[{...change,account:input.account}],[{...change,features:[]}]]){
    assert.equal(valid({...input,changes}),false)
  }
})
