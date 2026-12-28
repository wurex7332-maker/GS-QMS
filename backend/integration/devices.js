// Only imported by the loopback acceptance launcher. No QMS sessions or passwords here.
import {createPublicKey,randomUUID,verify} from 'node:crypto'
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const idle=90*86400000
export function deviceFile(directory,{seal,open}){
  const path=join(directory,'acceptance-devices.bin')
  const retired=id=>{
    if(!/^[0-9a-f-]{36}$/.test(id))throw Error('无效设备标识')
    return existsSync(join(directory,'revoked-'+id))
  }
  let cached,decoded
  return {
    read(){
      if(!existsSync(path))return []
      const blob=readFileSync(path)
      if(!cached?.equals(blob)){
        const parsed=JSON.parse(open(blob).toString('utf8'))
        if(!Array.isArray(parsed)||parsed.some(d=>!d.id||!d.key||!d.scope||!Number.isSafeInteger(d.used)))
          throw Error('本机授权记录损坏')
        cached=blob
        decoded=parsed
      }
      return structuredClone(decoded.filter(d=>!retired(d.id)))
    },
    retire(id){
      if(!retired(id))writeFileSync(join(directory,'revoked-'+id),'',{flag:'wx',mode:0o600})
    },
    write(rows){
      const data=seal(Buffer.from(JSON.stringify(rows)))
      const temp=path+'.'+randomUUID()+'.tmp'
      writeFileSync(temp,data,{flag:'wx',mode:0o600,flush:true})
      renameSync(temp,path)
      cached=undefined
    }
  }
}

function publicKey(spki){
  if(typeof spki!=='string'||spki.length!==124)return
  try{
    const key=createPublicKey({format:'der',type:'spki',key:Buffer.from(spki,'base64')})
    if(key.asymmetricKeyType==='ec'&&key.asymmetricKeyDetails?.namedCurve==='prime256v1'&&
       key.export({format:'der',type:'spki'}).toString('base64')===spki)return key
  }catch{/* Invalid pairing request. */}
}

// A trusted OS user approves the public key once. Each subsequent action
// requires a new server nonce and proof from that browser, scoped to this origin.
export function deviceAuthority({origin,scope,storage,now=Date.now}){
  let volatile=[]
  const store=storage??{read:()=>volatile,write:rows=>{volatile=rows}}
  const nonces=new Map()
  function find(id){
    const d=store.read().find(d=>d.id===id&&d.scope===scope)
    if(!d)return {error:'未授权或授权已撤销，请重新启用'}
    if(d.used>now()+60000||now()-d.used>=idle)return {error:'授权已过期或时钟异常，请核对时间并重新启用'}
    return {device:d}
  }
  return {
    validKey:spki=>!!publicKey(spki),
    enroll(id,key){
      if(!publicKey(key))throw Error('设备密钥无效')
      const rows=store.read().filter(d=>now()-d.used<idle&&!(d.scope===scope&&d.key===key))
      if(rows.length>=16)throw Error('授权已满，请在本机撤销旧设备')
      store.write([...rows,{scope,id,key,used:now()}])
    },
    active:id=>!!find(id).device,
    challenge(id){
      const {error}=find(id)
      if(error)return {error}
      for(const [k,v] of nonces)if(v.until<=now())nonces.delete(k)
      if(nonces.size>=128)return {error:'验证请求较多，请稍后重试'}
      const nonce=randomUUID()
      nonces.set(nonce,{id,until:now()+30000})
      return {nonce}
    },
    prove(action,{id,page,nonce,key,sequence,signature}){
      const challenge=nonces.get(nonce)
      nonces.delete(nonce)
      if(!challenge||challenge.id!==id||challenge.until<=now()||typeof signature!=='string'||
        typeof page!=='string'||!/^[0-9a-f-]{36}$/.test(page))return false
      const {device}=find(id)
      if(!device)return false
      const bytes=Buffer.from(JSON.stringify([origin,id,page,nonce,action,key??null,sequence??null]))
      const k=publicKey(device.key)
      return !!k&&verify('sha256',bytes,{key:k,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64'))
    },
    touch(id){
      const rows=store.read(),d=rows.find(d=>d.id===id&&d.scope===scope)
      if(!d||now()-d.used>=idle)return false
      d.used=now()
      store.write(rows)
      return true
    },
    revoke(id){
      store.retire?.(id)
      store.write(store.read().filter(d=>d.scope!==scope||d.id!==id))
    }
  }
}
