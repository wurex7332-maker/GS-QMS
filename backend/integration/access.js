import {randomUUID} from 'node:crypto'
import {fixture} from './authSession.js'
import {protect} from '../dist/accountPolicy.js'
import assert from 'node:assert/strict'

export async function setup(t,launch){
  const cleanups=[]
  t.after(async()=>{for(const f of cleanups) await f()})
  const env=await fixture(cleanups,launch)
  const {origin,app,primary,backup,pw,peerPassword,query,user,phone,quality,epoch}=env
  async function post(path,body,actor={},expected=200){
    const r=await app.inject({url:'/api/v1/auth/'+path,method:'POST',payload:body,
      headers:{host:new URL(origin).host,origin,'x-qms-client':'web',...actor}})
    assert.equal(r.statusCode,expected,path+' '+(r.statusCode===200?'unexpected success':r.body))
    if(path==='login')return {cookie:r.headers['set-cookie'].split(';')[0],'x-qms-csrf':r.json().csrf}
    return r.json()
  }
  const login=(phone,password)=>post('login',{phone,password})
  const admin=await login(primary,pw),peer=await login(backup,peerPassword)
  async function add(person,number){
    const pass=randomUUID()
    await query('insert into auth_account(person,phone,secret,enabled) values($1,$2,$3,true)',[person,number,await protect(pass)])
    return {session:await login(number,pass),pass}
  }
  const {session,pass}=await add(user,phone)
  const key=()=>epoch+'.'+randomUUID()
  const roles=()=>post('roles',{},admin)
  const save=(role,who=admin,expected=200)=>post('saveRole',{role,key:key(),confirmedBy:quality,
    ...(who===peer?{cover:'absent'}:{})},who,expected)
  async function member(person,last){
    const {account,binding}=(await roles()).people.find(p=>p.person===person&&(!last||p.masked.endsWith(last)))
    return {person,account,binding,limit:[],until:null}
  }
  const sample=(m,ops=['view'])=>({id:randomUUID(),name:'角色'+randomUUID().slice(0,8),profile:'purchase',
    features:[{area:'reports',ops}],members:[m],version:0})
  async function object(fields,extra={}){
    const id=randomUUID()
    await query('insert into access_object(id,facts) values($1,$2)',[id,{formal:true,area:'reports',
      keys:['supplier:A'],relations:{[user]:{purchase:['responsible','upload']}},fields,...extra}])
    return id
  }
  return {...env,admin,peer,post,key,roles,member,save,session,pass,sample,object,add,login,cleanups}
}
