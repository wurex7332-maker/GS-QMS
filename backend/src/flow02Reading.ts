import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import type {Roles} from './flow01Rules.ts'
import {live} from './flow01Rules.ts'
import {flow02Api} from './flow02Contract.ts'
import {readable,selectReport,source,type RecordRow} from './initialAccess.ts'
import {handleInitial} from './initialService.ts'
import {readingList,readingPhotos,samePart} from './partReading.ts'
import {signSummary} from './flow02Projection.ts'
import type {Sheet} from './paperContract.ts'

type ReadAction='flowSignLookup'|'flowSignPhotos'|'flowSignReport'|'flowSignSummary'

// No currentPaper bypass for draft owners. The scope comes only from the
// authorized referral and each historical record still needs its own grant.
async function read(db:Client,actor:Session,roles:Roles,paper:Sheet,action:ReadAction,
  input:unknown,requestId:string,root:string){
  if(action==='flowSignLookup')return {...await readingList(db,actor,roles,paper),hasSupplier:!!paper.supplierId}
  if(action==='flowSignPhotos')return readingPhotos(db,root,actor,roles,paper,flow02Api.flowSignPhotos.input.parse(input))
  if(action==='flowSignSummary')return signSummary(db,actor,roles,paper)
  const {id}=flow02Api.flowSignReport.input.parse(input)
  const {rows:[row]}=await db.query<RecordRow>(selectReport+source+' where r.id=$1',[id])
  if(!row||!samePart(paper,row)||!readable(roles,actor,row))deny(403)
  return handleInitial(db,actor,'initialRead',{id},requestId,root,[])
}

export async function signReading(db:Client,actor:Session,roles:Roles,paper:Sheet,action:ReadAction,
  input:unknown,requestId:string,root:string){
  const data=await read(db,actor,roles,paper,action,input,requestId,root)
  if(roles.some(g=>!live(g)))deny(403)
  return data
}
