import type {Grant} from './permission.ts'

export const normalize=(code:string)=>code.trim().toLowerCase()

// A null list means unrestricted materials. An empty list grants nothing.
function materials(g:Grant){
  const parts=[g.defaults??[],g.limit].filter(limits=>limits.length)
  if(!parts.length)return null
  if(parts.some(part=>part.some(k=>!k.startsWith('item:'))))return []
  const items=parts.map(part=>part.map(k=>normalize(k.slice(5))))
  return items[0].filter(k=>items.every(set=>set.includes(k)))
}

// Every material involved in one action must be covered by the same grant.
export function authority<T extends Grant>(roles:T[],code?:string,related:string[]=[]){
  const required=(code===undefined?related:[code,...related]).map(normalize)
  const readers=roles.filter(g=>{
    if(!['iqc','leader'].includes(g.profile)||!g.features.some(f=>f.area==='ledger'&&f.ops.includes('view')))return false
    const allowed=materials(g)
    return allowed===null||allowed.length>0&&required.every(k=>allowed.includes(k))
  })
  const writers=readers.filter(g=>g.features.some(f=>f.area==='ledger'&&f.ops.includes('inspect')))
  const canCopy=code!==undefined&&writers.some(g=>{
    const allowed=materials(g)
    return allowed===null||allowed.some(k=>k!==normalize(code))
  })
  return {read:!!readers.length,write:!!writers.length,lead:writers.some(g=>g.profile==='leader'),writers,canCopy}
}
