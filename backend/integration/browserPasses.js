// Test launcher only. The production entry point has no dependency on this module.
import {randomUUID} from 'node:crypto'
import {loginTarget,labels} from './loginPicker.js'

export function checkTestTarget(env){
  const db=new URL(env.QMS_DATABASE)
  const origin='https://127.0.0.1:'+env.QMS_PORT
  loginTarget(env.QMS_ENV,origin)
  if(!['postgres:','postgresql:'].includes(db.protocol)||db.hostname!=='127.0.0.1'||
     db.username!=='qms_run'||!/^\/qms_test_[a-f0-9]{32}$/.test(db.pathname)||db.search||db.hash){
    throw Error('仅允许本机验收库')
  }
  return origin
}

export function browserPasses({phones,credential,approved,now=Date.now}){
  const pending=new Map(),sessions=new Map()
  const seats=new Map(Object.entries(phones))
  for(const [key,phone] of seats){
    if(!Object.hasOwn(labels,key)||!/^1[0-9]{10}$/.test(phone))throw Error('验收名单无效')
  }
  if(!seats.size||new Set(seats.values()).size!==seats.size)throw Error('缺少或重复验收账号')
  function active(map,key){
    const item=map.get(key)
    if(item&&item.end>now())return item
    map.delete(key)
  }
  function session(id,cookie){
    const item=active(sessions,cookie)
    return item&&item.id===id?item:null
  }
  return {
    choices:[...seats.keys()].map(k=>[k,labels[k]]),
    begin(){
      for(const key of pending.keys())active(pending,key)
      if(pending.size>=32)return null
      const id=randomUUID(),code=randomUUID().slice(0,8).toUpperCase()
      if([...pending.values()].some(p=>p.code===code))return null
      const started=now()
      pending.set(id,{code,started,end:started+120000})
      return {id,code}
    },
    approve(id,previous){
      const entry=active(pending,id)
      if(!entry)return null
      for(const key of sessions.keys())active(sessions,key)
      if(sessions.size>=16&&!sessions.has(previous))throw Error('验收浏览器数量达到上限')
      if(!approved(entry.code,entry.started))return null
      pending.delete(id)
      sessions.delete(previous)
      const cookie=randomUUID()
      sessions.set(cookie,{id,sequence:0,end:now()+8*3600000})
      return cookie
    },
    status(id,cookie){
      const owner=session(id,cookie)
      return owner?{choices:this.choices,sequence:owner.sequence}:null
    },
    forget(id,cookie){
      if(session(id,cookie))sessions.delete(cookie)
    },
    issue(id,cookie,key,sequence){
      const owner=session(id,cookie)
      if(!owner||!seats.has(key)||!Number.isSafeInteger(sequence)||sequence<=owner.sequence)return null
      owner.sequence=sequence
      const phone=seats.get(key),password='qs-test-'+randomUUID()
      owner.ticket={phone,password,key,end:now()+300000}
      return {phone,password}
    },
    redeem(cookie,{phone,password}){
      const owner=active(sessions,cookie)
      const ticket=owner?.ticket
      if(!ticket||ticket.password!==password)return null
      delete owner.ticket
      if(ticket.end<=now()||phone!==ticket.phone)return null
      const record=credential(ticket.key)
      return record?.phone===phone&&typeof record.pw==='string'&&record.pw?record.pw:null
    }
  }
}
