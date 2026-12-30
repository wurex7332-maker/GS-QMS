import type {Client} from 'pg'
import {storage,verified} from './attachments.ts'
import type {MeasureChange,MeasureState} from './qeIssueContract.ts'
import {saveImages} from './qeIssueImages.ts'
import {deny} from './authRoutes.ts'

export async function prepareImages(db:Client,root:string,paths:string[],project:string,request:string,
  state:MeasureState,change:MeasureChange){
  const keep=(input:string[],prior:string[]=[])=>saveImages(db,root,paths,project,request,input,prior,false,true)
  if(change.action==='cause')change.images=await keep(change.images)
  if(change.action!=='save')return
  const old=state.items.find(m=>m.id===change.target)
  for(const k of ['causeImages','images','noteImages'] as const)change.form[k]=await keep(change.form[k],old?.[k])
}

export function includesFile(state:MeasureState,id:string){
  return state.items.some(a=>a.images.includes(id)||a.causeImages.includes(id)||a.noteImages.includes(id))||
    state.reasons.some(c=>c.images.includes(id))
}
export async function readMeasureFile(db:Client,root:string,project:string,issue:string,ordinal:number,file:string,
  personal?:MeasureState){
  // PE may preview the current problem photo and images on this person's own live rows only.
  const attached=(await db.query(`select f.* from qe_measure_image f join qe_measure_event e using(project,request_id)
    where e.project=$1 and e.issue=$2 and e.ordinal=$3 and f.id=$4`,[project,issue,ordinal,file])).rows[0]
  if(attached&&personal&&!includesFile(personal,file))deny(403)
  const picture=attached??(personal&&(await db.query(`select f.* from qe_issue_image f
    join lateral (select snapshot from qe_issue_event where issue=$2 and ordinal=$3
      and action in ('create','repeat','edit') order by version desc limit 1) e on true
    where f.project=$1 and f.id=$4 and f.retired_at is null and (e.snapshot->'images') ? f.id::text`,
    [project,issue,ordinal,file])).rows[0])
  if(!picture)deny(403)
  return {data:'data:image/png;base64,'+(await verified(await storage(db,root),picture)).toString('base64')}
}
