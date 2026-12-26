import { randomBytes,scrypt,timingSafeEqual } from 'node:crypto'
import type { Command,Session } from './authContract.ts'
import { deny } from './authRoutes.ts'

function derive(secret:string,salt:string){
  return new Promise<Buffer>((resolve,reject)=>
    scrypt(secret,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},
      (error,key)=>error?reject(error):resolve(key)))
}
export async function protect(secret:string){
  const salt=randomBytes(16).toString('hex')
  return 's1:'+salt+':'+(await derive(secret,salt)).toString('hex')
}
export async function matches(secret:string,encoded:string){
  const [scheme,salt,digest]=encoded.split(':')
  const key=await derive(secret,salt||'invalid')
  return scheme==='s1' && digest.length===128 && timingSafeEqual(key,Buffer.from(digest,'hex'))
}
export function canLogin(row:{enabled:boolean,until:number|null,consumed:boolean}){
  return row.enabled && !row.consumed && (row.until===null || row.until>Date.now())
}
export function checkAction(admin:Pick<Session,'person'|'duty'>,cmd:Command,targetAdmin:boolean){
  const {action,basis,cover,confirmedBy,effectiveAt}=cmd
  const verify=action==='reset'||action==='changePhone'
  if(!admin.duty || admin.person.toLowerCase()===cmd.person.toLowerCase()) deny(403)
  if(admin.duty==='backup'){
    if(!(cover==='absent'||cover==='unreachable'||(cover==='peer'&&targetAdmin&&verify)||
      (cover==='risk'&&basis==='risk'))) deny(403)
  }else if(cover) deny(400)
  if((action==='create'||action==='changePhone')!==!!cmd.phone) deny(400)
  if(verify){
    if(basis!=='callback'&&basis!=='inPerson') deny(403)
  }else if(basis!=='quality' && !(action==='disable'&&(basis==='risk'||basis==='departure'))) deny(403)
  if(basis==='quality'||basis==='departure'){
    if(!confirmedBy || !effectiveAt || !(Date.parse(effectiveAt)<=Date.now())) deny(403)
  }else if(confirmedBy||effectiveAt) deny(400)
}
