import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {Client} from 'pg'
import {deny} from './authRoutes.ts'
import {stored,checkSchedule,type Draft,type Project} from './qeContract.ts'

export async function readProjects(db:Client,id?:string){
  const result=await db.query('select body from qe_project '+(id?'where id=$1 for update':'order by created_at,id'),id?[id]:[])
  return result.rows.map(row=>stored.parse(row.body))
}

export async function revise(db:Client,id:string,draft:Draft,prior?:Project){
  const old=prior?.phases??[]
  const refs=await db.query('select phase from qe_phase_reservation where project=$1 union select phase from qe_decision_reservation where project=$1',[id])
  if(!checkSchedule(old,prior?.current??0,draft.phases,refs.rows.map(r=>r.phase)))deny(409)
  const phases=draft.phases.map(s=>({...s,id:s.id??randomUUID(),end:old.find(p=>p.id===s.id)?.end??null}))
  const models=draft.models.map(m=>{
    const previous=prior?.models.find(v=>v.id===m.id)
    if(m.id&&!previous)deny(409)
    return {...m,id:m.id??randomUUID(),source:'手填' as const,original:previous?.original??m.name}
  })
  const changed=!prior||draft.lead!==prior.lead||!isDeepStrictEqual(draft.assist,prior.assist)
  return stored.parse({...draft,id,models,phases,current:prior?.current??0,version:(prior?.version??0)+1,
    membersVersion:(prior?.membersVersion??0)+Number(changed),
    stageVersion:(prior?.stageVersion??0)+Number(!isDeepStrictEqual(old,phases))})
}

export async function advance(db:Client,prior:Project){
  if(!prior.phases[prior.current+1])deny(409)
  const p=structuredClone(prior)
  const day=await db.query("select to_char(clock_timestamp() at time zone 'Asia/Shanghai','YYYY-MM-DD') as day")
  p.phases[p.current++].end=day.rows[0].day
  p.version++
  p.stageVersion++
  return p
}

export async function persist(db:Client,p:Project,prior?:Project){
  const items=[p,...p.models]
  for(const item of items){
    const previous=item===p?prior:prior?.models.find(v=>v.id===item.id)
    if(previous?.name===item.name)continue
    if(previous)await db.query('update identity_ref set name=$2 where id=$1',[item.id,item.name])
    else await db.query('insert into identity_ref(id,name) values($1,$2)',[item.id,item.name])
    await db.query('insert into original_ref(subject,original,source) values($1,$2,$3)',
      [item.id,item.name,item===p?'QE 项目手填':'QE 型号手填'])
  }
  if(!prior)await db.query('insert into qe_project(id,version,body) values($1,$2,$3)',[p.id,p.version,p])
  else if(!(await db.query('update qe_project set version=$2,body=$3 where id=$1 and version=$4',
    [p.id,p.version,p,prior.version])).rowCount)deny(409)
  if(prior?.membersVersion!==p.membersVersion){
    await db.query('delete from qe_member where project=$1',[p.id])
    await db.query('insert into qe_member select $1,member,member=$2 from unnest($3::uuid[]) member',
      [p.id,p.lead,[p.lead,...p.assist]])
  }
  if(prior?.stageVersion!==p.stageVersion){
    const phases=p.phases.map(s=>s.id)
    await db.query('delete from qe_phase_ref where project=$1 and phase<>all($2::uuid[])',[p.id,phases])
    await db.query('insert into qe_phase_ref select $1,phase from unnest($2::uuid[]) phase on conflict do nothing',[p.id,phases])
  }
}
