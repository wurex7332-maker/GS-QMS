import {hash} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {normalize} from './inspectionScope.ts'
import {currentRule} from './flow02Rules.ts'
import {resolveSeats,signingGrant,type CaseState,type SigningScope,type Nomination,type Roles,type Signer} from './flow01Rules.ts'

type Pinned=Nomination & {name:string,expires:Date|null}
const eligible=`select d.id as assignment,d.seat as profile,d.person,d.account,d.binding,d.role_id as role,
  p.name,d.valid_until as expires from iqc_flow_duty d
  join auth_account a on a.id=d.account and a.person=d.person and a.binding=d.binding
  join directory_person p on p.person_id=d.person
  where d.active and d.valid_from<=clock_timestamp() and
  (d.valid_until is null or d.valid_until>clock_timestamp()) and
  a.enabled and not p.inactive and a.valid_until is null`

// No fallback to the first account, QE project team or a matching name.
export function rosterKey(seats:Signer[]){
  return hash('sha256',JSON.stringify(seats.map(s=>[s.assignment,s.profile,s.person,s.account,s.binding,s.role,s.grant.version])))
}

export async function designated(db:Client,actor:Session,state:SigningScope):Promise<Signer[]>{
  const p=state.paper
  // Check multiplicity before filtering ineligible accounts. A second
  // conflicting assignment must not silently substitute for the named signer.
  const targets=await db.query(`select id from iqc_flow_duty where active and site=$1 and code_key=$2
    and seat in ('engineering','qe') and (vendor is null or vendor=$3)
    and valid_from<=clock_timestamp() and (valid_until is null or valid_until>clock_timestamp())
    order by seat,id`,[p.site,normalize(p.code),p.supplierId])
  if(targets.rows.length!==2)deny(409)
  const rows=(await db.query<Pinned>(eligible+' and d.id=any($1::uuid[])',[targets.rows.map(r=>r.id)])).rows
  const seats:Signer[]=[]
  for(const row of rows){
    const roles=await grants(db,{...actor,person:row.person,account:row.account,name:row.name})
    const role=roles.find(g=>signingGrant(g,row,state))
    if(!role)deny(409)
    const expiry=row.expires?.toISOString()
    const until=expiry&&(!role.until||expiry<role.until)?expiry:role.until
    seats.push({...row,grant:{...role,until}})
  }
  return resolveSeats(seats)
}

export async function takeoverDuty(db:Client,actor:Session,state:CaseState,roles:Roles){
  const {paper:p}=state
  const {rows}=await db.query<{assignment:string,role:string,expires:Date|null}>(eligible+`
    and d.seat='take' and d.report=$1 and d.site=$2 and d.code_key=$3
    and (d.vendor is null or d.vendor=$4) and d.person=$5 and d.account=$6
    and d.role_id=any($7::uuid[])`,[state.report,p.site,normalize(p.code),p.supplierId,
    actor.person,actor.account,roles.map(g=>g.id)])
  if(rows.length!==1)deny(403)
  return rows[0]
}

// A task is pinned to the exact request, account, binding, role and actual
// person. Recheck that original duty; a new mapping never moves a prior task.
export async function assignedSeats(db:Client,actor:Pick<Session,'person'|'account'>){
  const rows=await db.query<Pinned & CaseState & {source:string,rule:string,active:string}>(`select d.*,t.report,t.source,r.batch,s.rule,
    (select rule from iqc_sign_rule where valid_from<=clock_timestamp() order by valid_from desc limit 1) as active,
    r.snapshot->'paper' paper from (${eligible}) d
    join iqc_flow_task t on t.duty=d.assignment join iqc_initial_report r on r.id=t.report
    join iqc_flow_duty original on original.id=t.duty
    join iqc_sign_round s on s.source=t.source and s.report=t.report
    where t.person=$1 and t.account=$2 and original.site=r.snapshot->'paper'->>'site'
      and original.code_key=lower(btrim(r.snapshot->'paper'->>'code'))
      and (original.vendor is null or original.vendor::text=r.snapshot->'paper'->>'supplierId')
      and not exists(select 1 from iqc_purchase_event h where h.report=t.report and h.action='early')
      and not exists(select 1 from iqc_sign_vote v where v.source=t.source and v.seat=t.seat)
      and not exists(select 1 from iqc_flow_duty other where other.id<>t.duty
        and other.site=original.site and other.code_key=original.code_key and other.seat=t.seat
        and (other.vendor is null or other.vendor::text=r.snapshot->'paper'->>'supplierId')
        and other.active and other.valid_from<=clock_timestamp()
        and (other.valid_until is null or other.valid_until>clock_timestamp()))
    order by t.source,t.seat`,[actor.person,actor.account])
  return rows.rows.filter(row=>!row.expires||row.expires.getTime()>Date.now())
}

export async function pendingSeats(db:Client,actor:Session,active:Roles){
  const rows=await assignedSeats(db,actor)
  return rows.filter(row=>active.some(g=>signingGrant(g,row,row))).map(row=>({
      report:row.report,batch:row.batch,source:row.source,seat:row.profile,paused:!currentRule(row)
    }))
}
