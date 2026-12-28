// Test launcher only. The production entry point has no dependency on this module.
import {randomUUID} from 'node:crypto'
import {localTarget,labels} from './loginPicker.js'

export function checkTestTarget(env){
  const db=new URL(env.QMS_DATABASE)
  const origin='https://127.0.0.1:'+env.QMS_PORT
  const modes=['test','development','acceptance']
  if(!modes.includes(env.QMS_ENV)||env.NODE_ENV==='production'||
    (process.env.QMS_ENV&&process.env.QMS_ENV!==env.QMS_ENV))throw Error('禁止启用测试账号')
  localTarget(origin)
  if(!['postgres:','postgresql:'].includes(db.protocol)||db.hostname!=='127.0.0.1'||
     db.username!=='qms_run'||!/^\/qms_test_[a-f0-9]{32}$/.test(db.pathname)||db.search||db.hash){
    throw Error('仅允许本机验收库')
  }
  return origin
}

export function browserPasses({phones,credential,approved,devices,now=Date.now}){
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
  function resume(id){
    for(const [cookie,s] of sessions){
      if(!active(sessions,cookie))continue
      if(s.id===id){s.end=now()+8*3600000;return cookie}
    }
    if(sessions.size>=16)throw Error('验收浏览器数量达到上限')
    const cookie=randomUUID()
    sessions.set(cookie,{id,pages:new Map(),end:now()+8*3600000})
    return cookie
  }
  return {
    resume,
    choices:[...seats.keys()].map(k=>[k,labels[k]]),
    begin(publicKey){
      if(devices&&!devices.validKey(publicKey))return null
      for(const key of pending.keys())active(pending,key)
      if(pending.size>=32)return null
      const id=randomUUID(),code=randomUUID().slice(0,8).toUpperCase()
      if([...pending.values()].some(p=>p.code===code))return null
      const started=now()
      pending.set(id,{publicKey,code,started,end:started+120000})
      return {id,code}
    },
    approve(id,previous){
      const entry=active(pending,id)
      if(!entry)return null
      for(const key of sessions.keys()){
        const current=active(sessions,key)
        if(current&&devices&&!devices.active(current.id))sessions.delete(key)
      }
      if(sessions.size>=16&&!sessions.has(previous))throw Error('验收浏览器数量达到上限')
      if(!approved(entry.code,entry.started))return null
      pending.delete(id)
      if(devices)devices.enroll(id,entry.publicKey)
      else sessions.delete(previous)
      return resume(id)
    },
    status(id,cookie,page='default'){
      const owner=session(id,cookie)
      return owner?{choices:this.choices,sequence:owner.pages.get(page)?.sequence??0,end:owner.end}:null
    },
    forget(id,cookie){
      if(session(id,cookie))sessions.delete(cookie)
    },
    issue(id,cookie,key,sequence,page='default'){
      const owner=session(id,cookie)
      if(!owner||!seats.has(key)||!Number.isSafeInteger(sequence)||typeof page!=='string'||
         !/^(?:default|[0-9a-f-]{36})$/.test(page))return null
      const pages=owner.pages
      if(sequence<=(pages.get(page)?.sequence??0))return null
      // Parallel tabs share approval, never a pending login. Bound per-browser state.
      pages.delete(page)
      if(pages.size>=32)pages.delete(pages.keys().next().value)
      const phone=seats.get(key),password='qs-test-'+randomUUID()
      pages.set(page,{sequence,ticket:{phone,password,key,end:now()+300000}})
      return {phone,password}
    },
    redeem(cookie,{phone,password}){
      const owner=active(sessions,cookie)
      if(!owner||devices&&!devices.active(owner.id))return null
      const page=[...owner.pages.values()].find(p=>p.ticket?.password===password)
      if(!page?.ticket)return null
      const ticket=page.ticket
      delete page.ticket
      if(ticket.end<=now()||phone!==ticket.phone)return null
      if(devices&&!devices.touch(owner.id))return null
      const record=credential(ticket.key)
      return record?.phone===phone&&typeof record.pw==='string'&&record.pw?record.pw:null
    }
  }
}
