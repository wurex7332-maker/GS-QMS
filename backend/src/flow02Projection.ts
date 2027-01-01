import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {mayReadOpinions,readable,selectReport,source,type RecordRow} from './initialAccess.ts'
import {normalize} from './inspectionScope.ts'
import {currentPaper,samePart} from './partReading.ts'
import {policyFor} from './paperService.ts'
import type {Sheet} from './paperContract.ts'
import {queue,signatureTasks} from './flow01Read.ts'
import {signingSeats} from './flow01Contract.ts'
import type {Roles,Sites} from './flow01Rules.ts'
import {flow02Api} from './flow02Contract.ts'

type Row=RecordRow & {effective:string|null,progress:string,authors:string|null}
type Projection='flowTasksV2'|'flowSignTrace'|'flowSummaryV2'|'flowQueueV2'|'flowQueueV3'

export async function signSummary(db:Client,actor:Session,roles:Roles,paper?:Sheet){
  const rows=await db.query<Row>(selectReport+`,p.effective,p.progress,
    case when p.effective='特采' and p.reviewed is not null then p.reviewer
      when p.effective='特采' then (select string_agg(v.author,'、' order by v.seat)
      from iqc_sign_vote v join iqc_sign_round s using(source) where s.report=r.id and v.result='特采') end authors`+
    source+` join iqc_purchase_progress p on p.report=r.id where r.conclusion='不合格'`+
    (paper?" and lower(btrim(r.snapshot->'paper'->>'code'))=$1":''),paper?[normalize(paper.code)]:[])
  return {items:rows.rows.filter(r=>(!paper||samePart(paper,r))&&readable(roles,actor,r))
    .map(r=>({report:r.id,status:r.progress,effective:r.effective,
      waiverBy:r.authors&&mayReadOpinions(actor,roles,r)?r.authors:''}))}
}

export async function trace(db:Client,actor:Session,roles:Roles,report:string){
  const {rows:[r]}=await db.query<RecordRow & {rule:string,source:string,ended:boolean}>(selectReport+
    ',s.source,s.rule,p.ended'+source+' join iqc_sign_round s on s.report=r.id join iqc_purchase_progress p on p.report=r.id where r.id=$1',[report])
  if(!r||!readable(roles,actor,r))deny(403)
  const visible=mayReadOpinions(actor,roles,r)
  const {rows}=await db.query(`select seat,author,recorded_at as at,result,note,effective,basis
    from iqc_sign_vote where source=$1 order by first_id nulls first`,[r.source])
  return {rule:r.rule,effective:rows[1]?.effective??null,basis:visible?rows[1]?.basis??null:null,
    opinions:visible?rows.map(({seat,author,at,result,note})=>({seat,author,at:at.toISOString(),result,note})):[],
    waiting:visible&&!r.ended?signingSeats.filter(s=>!rows.some(v=>v.seat===s)):[]}
}

export async function signProjection(db:Client,actor:Session,roles:Roles,action:Projection,input:unknown){
  if(action==='flowTasksV2')return signatureTasks(db,actor,roles)
  if(action==='flowSignTrace')return trace(db,actor,roles,flow02Api[action].input.parse(input).report)
  const sites=(await db.query<Sites[number]>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code')).rows
  if(action==='flowQueueV2'||action==='flowQueueV3')return queue(db,actor,roles,sites,true,action==='flowQueueV3')
  const {startId}=flow02Api.flowSummaryV2.input.parse(input)
  const paper=startId?await currentPaper(db,actor,startId,policyFor(roles,sites)):undefined
  return signSummary(db,actor,roles,paper)
}
