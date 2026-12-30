import {randomUUID} from 'node:crypto'
import {builtins,type Entry,type Field,type Layout,type IssueChange} from './qeIssueContract.ts'
import type {Project} from './qeContract.ts'
import {deny} from './authRoutes.ts'

function unique(list:string[]){return new Set(list).size===list.length}
type Settings=Extract<IssueChange,{action:'settings'}>
export function columns(old:Field[],input:Settings['fields']){
  if(!input)return old
  const fields=input.map(f=>({...f,id:f.id??randomUUID()}))
  if(!unique(fields.map(f=>f.id))||!unique(fields.map(f=>f.label.normalize('NFKC').toLowerCase())))deny(422)
  // Retirement never removes the definition, changes the label or reuses its ID.
  if(input.some(f=>f.id?!old.some(o=>o.id===f.id&&o.label===f.label):!f.active)||
    old.some(o=>!input.some(f=>f.id===o.id)))deny(409)
  return fields
}
export function checkLayout(fields:Field[],layout:Layout){
  const keys=new Set<string>([...builtins,...fields.map(f=>f.id)])
  if(!unique(layout.map(c=>c.name))||layout.some(c=>!keys.has(c.name)))deny(422)
}

export function validateEntry(p:Project,fields:Field[],e:Entry,draft:boolean){
  if(!draft&&(!e.description.trim()||!e.models.length||!e.category))deny(422)
  if(!unique(e.models)||e.models.some(id=>!p.models.some(m=>m.id===id))||
    e.category&&!p.categories.includes(e.category))deny(422)
  if(Object.keys(e.values).some(id=>!fields.some(f=>f.active&&f.id===id)))deny(422)
}

function normalize(s:string){
  return s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]+/gu,'')
}
// Overlap of adjacent text pairs handles reordered Chinese fragments without
// an external index or any result cached across users.
export function similarity(query:string,description:string){
  const a=normalize(query),b=normalize(description)
  if(a.length<2||b.length<2)return 0
  const pairs=(s:string)=>new Set(Array.from({length:s.length-1},(_,i)=>s.slice(i,i+2)))
  const x=pairs(a),y=pairs(b)
  const overlap=[...x].filter(pair=>y.has(pair)).length
  return overlap>=Math.max(1,x.size*0.35)?overlap:0
}
