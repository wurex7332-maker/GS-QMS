import type {Grant} from './permission.ts'

export const normalize=(code:string)=>code.trim().toLowerCase()

// Company standards do not belong to a supplier, workshop, project or batch.
// Default and individual item scopes must intersect on the very same grant.
export function authority<T extends Grant>(roles:T[],code?:string){
  const readers=roles.filter(g=>{
    if(!['iqc','leader'].includes(g.profile)||!g.features.some(f=>f.area==='ledger'&&f.ops.includes('view')))return false
    const parts=[g.defaults??[],g.limit].filter(limits=>limits.length)
    if(!parts.length)return true
    if(parts.some(part=>part.some(k=>!k.startsWith('item:'))))return false
    const items=parts.map(part=>part.map(k=>normalize(k.slice(5))))
    return (code?[normalize(code)]:items[0]).some(k=>items.every(s=>s.includes(k)))
  })
  const writers=readers.filter(g=>g.features.some(f=>f.area==='ledger'&&f.ops.includes('inspect')))
  return {read:!!readers.length,write:!!writers.length,lead:writers.some(g=>g.profile==='leader'),writers}
}
