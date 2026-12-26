import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { service } from '../src/service.ts'

const phone='10000000001', password=randomUUID(), person=randomUUID(), csrf=randomUUID()
const headers={host:'test.local',origin:'https://test.local','x-qms-client':'web'}
test('AUTH-02 denies missing provider, forged identity and foreign origin',async t=>{
  const app=service(async()=>{})
  t.after(()=>app.close())
  const send=(payload,h=headers)=>app.inject({url:'/api/v1/auth/login',method:'POST',headers:h,payload})
  assert.equal((await send({phone,password})).statusCode,503)
  assert.equal((await app.inject({url:'/api/v1/auth/password',method:'POST',headers,
    payload:{password:' '.repeat(15)+'x'}})).statusCode,400)
  assert.equal((await send({phone,password,admin:true})).statusCode,400)
  assert.equal((await send({phone,password},{...headers,origin:'https://other.local'})).statusCode,403)
})

test('AUTH-02 login and logout use a secure opaque cookie and bind writes to the session',async t=>{
  const session={person,name:'测试甲',account:randomUUID(),csrf,duty:null,restricted:false,epoch:randomUUID()}
  let token
  const app=service(async()=>{},undefined,undefined,{async run(kind,ctx,input){
    if(kind==='login' && input.password===password){
      token=randomUUID()
      return {data:session,cookie:token}
    }
    if(token && ctx.cookie===token && kind==='session') return {data:session}
    if(token && ctx.cookie===token && ctx.csrf===csrf && kind==='logout'){
      token=null
      return {data:{done:true},cookie:null}
    }
    throw Object.assign(Error(),{authStatus:401})
  }})
  t.after(()=>app.close())
  const post=(path,payload,h=headers)=>app.inject({method:'POST',url:'/api/v1/auth/'+path,headers:h,payload})
  const r=await post('login',{phone,password})
  assert.equal(r.statusCode,200)
  assert.deepEqual(r.json(),session)
  const set=r.headers['set-cookie']
  for(const part of ['__Host-qms=','HttpOnly','Secure','SameSite=Strict','Path=/']) assert.ok(set.includes(part))
  assert.ok(!r.body.includes(token))
  const h={...headers,cookie:set.split(';')[0]}
  const read=()=>app.inject({url:'/api/v1/auth/session',headers:h})
  assert.deepEqual((await read()).json(),session)
  assert.notEqual((await post('logout',{},h)).statusCode,200)
  const end=await post('logout',{},{...h,'x-qms-csrf':csrf})
  assert.match(end.headers['set-cookie'],/Max-Age=0/)
  assert.equal((await read()).statusCode,401)
})
