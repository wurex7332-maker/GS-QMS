import {handleVoid,voidInfoFor} from './qeVoidService.ts'
import {voidApi,type VoidKind} from './qeVoidContract.ts'
import {handleMeasure,historyOf} from './qeMeasureService.ts'
import {hash,randomUUID} from 'node:crypto'
import type {Client} from 'pg'
import {grants} from './access.ts'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {lockRequest} from './operations.ts'
import type {Project} from './qeContract.ts'
import {projectDecisions} from './qeDecisionView.ts'
import {handleDecision} from './qeDecisionService.ts'
import {decisionApi,type DecisionAction,issueApi,measureApi,type MeasureAction,type IssueAction,type IssueChange,type Field,type Entry} from './qeIssueContract.ts'
import {saveImages,previewImage} from './qeIssueImages.ts'
import {columns,checkLayout,validateEntry,similarity} from './qeIssueRules.ts'
import {projectPolicy} from './qePolicy.ts'
import {readProjects} from './qeStore.ts'

import type {OutputAction} from './qeOutputContract.ts'
import type {ImportAction} from './qeImportContract.ts'
type Right='view'|'add'|'edit'|'manage'
function required(c:IssueChange):Right{
  switch(c.action){
    case 'settings':return c.fields?'manage':'view'
    case 'draft':case 'discard':case 'create':return 'add'
    default:return 'edit'
  }
}
// Use the original occurrence stage, even after a later edit. Only the
// latest entry of each occurrence participates in similarity searches.
const latest=`select distinct on(i.id,o.ordinal) i.project,i.id as issue,i.number,i.version,i.closed_at,e.snapshot,
  o.phase,o.ordinal from qe_effective_issue i join qe_occurrence o on o.issue=i.id
  join qe_issue_event e on e.issue=i.id and e.ordinal=o.ordinal
  where i.project=any($1::uuid[]) and ($2::boolean or o.ordinal=i.occurrence)
    and e.action in ('create','repeat','edit')
  order by i.id,o.ordinal,e.version desc`
const phaseName=(p:Project,id:string)=>p.phases.find(s=>s.id===id)!.name
function activeValues(values:Entry['values'],fields:Field[]){
  return Object.fromEntries(fields.flatMap(f=>f.active&&Object.hasOwn(values,f.id)?[[f.id,values[f.id]]]:[]))
}
async function readLedger(db:Client,actor:Session,p:Project,fields:Field[],fieldsVersion:number,canAdd:boolean){
  const layouts=await db.query('select * from qe_issue_layout where project=$1 and person=$2',[p.id,actor.person])
  const layout=layouts.rows[0]
  const rows=await db.query(`select e.issue,i.number,e.ordinal,e.version,e.phase,e.author,e.recorded_at,
    e.action,e.snapshot from qe_issue_event e join qe_issue i on i.id=e.issue
    where e.project=$1 order by i.number,e.version`,[p.id])
  const drafts=canAdd?(await db.query(`select id,version,body from qe_issue_draft
    where project=$1 and person=$2 and account=$3 order by id`,[p.id,actor.person,actor.account])).rows:[]
  return {id:p.id,version:p.version,membersVersion:p.membersVersion,stageVersion:p.stageVersion,
    phase:p.phases[p.current].name,models:p.models.map(({id,name})=>({id,name})),categories:p.categories,
    fields,fieldsVersion,layoutVersion:layout?.version??0,layout:layout?.columns??[],
    drafts:drafts.map(({id,version,body})=>({id,version,entry:{...body,values:activeValues(body.values,fields)}})),
    events:rows.rows.map(({phase,recorded_at,snapshot:{right:_,...snapshot},...e})=>({
      ...e,phase:phaseName(p,phase),at:recorded_at.toISOString(),
      entry:e.action==='progress'?snapshot:{...snapshot,values:activeValues(snapshot.values,fields)}
    }))}
}

export async function handleIssue(db:Client,actor:Session,kind:Exclude<IssueAction,ImportAction|OutputAction>,input:unknown,
  requestId:string,root:string,paths:string[],source?:{role:string,phase:string}){
  if(Object.hasOwn(voidApi,kind))return handleVoid(db,actor,kind as VoidKind,input,requestId)
  if(Object.hasOwn(decisionApi,kind))return handleDecision(db,actor,kind as DecisionAction,input,requestId,root,paths)
  if(Object.hasOwn(measureApi,kind))return handleMeasure(db,actor,kind as MeasureAction,input,requestId,root,paths)
  const {person,account}=actor
  const cmd=issueApi[kind as Exclude<IssueAction,MeasureAction|DecisionAction|VoidKind|ImportAction|OutputAction>].input.parse(input)
  const policy=await projectPolicy(db,person,account)
  const roles=await grants(db,actor)
  const allowed=(p:Project,op:Right)=>roles.some(g=>policy.issues(g,p,op))
  // Resolve projects and field visibility before selecting any issue text.
  if(!('id' in cmd)||'description' in cmd){
    const projects=(await readProjects(db)).filter(p=>allowed(p,'view'))
    const byId=new Map(projects.map(p=>[p.id,p]))
    if('id' in cmd){
      const source=byId.get(cmd.id)
      if(!source||!allowed(source,'add'))deny(403)
    }
    const rows=(await db.query(latest,[[...byId.keys()],'description' in cmd])).rows
    if('description' in cmd){
      const items=rows.flatMap(r=>{
        const p=byId.get(r.project)!
        const {description,code}=r.snapshot
        const score=similarity(cmd.description,description)
        return score?[{score,ordinal:r.ordinal,project:p.id,name:p.name,spec:p.spec,issue:r.issue,number:r.number,version:r.version,
          description,phase:phaseName(p,r.phase),code}]:[]
      }).sort((a,b)=>Number(b.project===cmd.id)-Number(a.project===cmd.id)||b.score-a.score||a.number-b.number||b.ordinal-a.ordinal)
      const perIssue=items.filter((m,i)=>items.findIndex(x=>x.issue===m.issue)===i)
      if(projects.some(p=>!allowed(p,'view'))||!allowed(byId.get(cmd.id)!,'add'))deny(403)
      return {items:perIssue.slice(0,4).map(({score:_,...item})=>item)}
    }
    return {items:projects.filter(p=>allowed(p,'view')).map(p=>{
      const own=rows.filter(r=>r.project===p.id&&!r.closed_at)
      return {id:p.id,name:p.name,spec:p.spec,add:allowed(p,'add'),edit:allowed(p,'edit'),
        manage:allowed(p,'manage'),open:own.length,high:own.filter(r=>r.snapshot.grade==='A').length,
        recent:own.map(({issue,number,snapshot})=>({id:issue,number,grade:snapshot.grade,description:snapshot.description}))
          .sort((a,b)=>a.grade.localeCompare(b.grade)||b.number-a.number)}
    })}
  }
  const p=(await readProjects(db,cmd.id))[0]
  if(!p||!allowed(p,'view'))deny(403)
  if('file' in cmd){
    const result=await previewImage(db,root,p.id,cmd.file,person,account,allowed(p,'add'))
    if(!allowed(p,'view')||roles.some(g=>g.until&&Date.parse(g.until)<=Date.now()))deny(403)
    return result
  }
  const shared=(await db.query('select * from qe_issue_columns where project=$1',[p.id])).rows[0]
  const fields:Field[]=shared?.fields??[],fieldsVersion:number=shared?.version??0
  if(!('key' in cmd)){
    const add=allowed(p,'add')
    const result=await readLedger(db,actor,p,fields,fieldsVersion,add)
    const measures=kind==='issueRead'?[]:await historyOf(db,p)
    const now=p.phases[p.current],v5=kind==='issueReadV5',v4=kind==='issueReadV4'||v5
    const info=await voidInfoFor(db,actor,p)
    const inactive=new Set(info.voids.map(v=>v.issue))
    if(!v5)result.events=result.events.filter(e=>!inactive.has(e.issue))
    const visible=v5?measures:measures.filter(e=>!inactive.has(e.issue))
    const response=v4||kind==='issueReadV3'?{...result,measures:visible,...v5?info:{},...v4?{current:{id:now.id,name:now.name}}:{},
      ...await projectDecisions(db,actor,p,visible,result.events,v4,inactive as Set<string>)}:
      kind==='issueReadV2'?{...result,measures:visible}:result
    if(!allowed(p,'view')||add&&!allowed(p,'add'))deny(403)
    return response
  }
  const write=kind==='issueSave'?issueApi.issueSave.input.parse(input):issueApi.issueReceipt.input.parse(input)
  if(!write.key.startsWith(actor.epoch+'.'))deny(409)
  const who=[person,account,write.key]
  await lockRequest(db,['qeIssue',...who])
  const old=(await db.query(`select project,receipt,digest,role_id,action,snapshot->>'right' as permission
    from qe_issue_event where actor=$1 and account=$2 and request_key=$3`,who)).rows[0]
  const digest=hash('sha256',JSON.stringify(write))
  if(old){
    if(old.project!==p.id||!roles.some(g=>g.id===old.role_id&&policy.issues(g,p,old.permission)))deny(403)
    if('change' in write&&(old.action==='void'||digest!==old.digest))deny(409)
    return old.receipt
  }
  if('cancel' in write&&!write.cancel)return {state:'unknown'}
  const change='change' in write?write.change:null
  const right=change?required(change):'view'
  const role=roles.find(g=>(!source||g.id===source.role)&&policy.issues(g,p,right))
  if(!role)deny(403)
  if('change' in write&&(write.version!==p.version||write.membersVersion!==p.membersVersion||
    write.stageVersion!==p.stageVersion||write.fieldsVersion!==fieldsVersion))deny(409)
  const phase=source?.phase??p.phases[p.current].id
  let issue:string|null=null,ordinal:number|null=null,number:number|undefined
  let target=p.id,version=p.version,snapshot:object={}
  const action=change?.action??'void'
  if(change?.action==='settings'){
    if(!change.fields&&!change.layout)deny(422)
    const next=columns(fields,change.fields)
    if(change.fields){
      await db.query(`insert into qe_issue_columns values($1,1,$2)
        on conflict(project) do update set fields=$2,version=qe_issue_columns.version+1`,[p.id,JSON.stringify(next)])
      version=fieldsVersion+1
    }
    if(change.layout){
      checkLayout(next,change.layout)
      const current=(await db.query('select version from qe_issue_layout where project=$1 and person=$2',[p.id,person])).rows[0]
      if(change.layoutVersion!==(current?.version??0))deny(409)
      await db.query(`insert into qe_issue_layout values($1,$2,1,$3)
        on conflict(project,person) do update set columns=$3,version=qe_issue_layout.version+1`,
        [p.id,person,JSON.stringify(change.layout)])
      if(!change.fields)version=change.layoutVersion+1
    }
    snapshot={fields:change.fields?next:undefined,layout:change.layout}
  }else if(change){
    let previous:Entry|undefined
    if('draft' in change&&change.draft){
      const d=(await db.query(`select * from qe_issue_draft where id=$1 and project=$2 and person=$3 and account=$4 for update`,
        [change.draft.id,p.id,person,account])).rows[0]
      if(!d||d.version!==change.draft.version)deny(409)
      previous=d.body
      if(change.action!=='draft')await db.query('delete from qe_issue_draft where id=$1',[d.id])
    }
    if(change.action==='discard'){
      target=change.draft.id
      version=change.draft.version
    }else{
      if('issue' in change){
        const prior=(await db.query('select * from qe_issue where project=$1 and id=$2 for update',[p.id,change.issue])).rows[0]
        if(!prior||prior.closed_at||prior.version!==change.expected||!(await db.query("select 1 from qe_effective_issue where id=$1",[prior.id])).rowCount)deny(409)
        target=issue=change.issue
        number=prior.number
        if(action==='repeat')await db.query('delete from qe_decision_reservation where issue=$1',[issue])
        version=prior.version+1
        ordinal=Number(prior.occurrence)+Number(action==='repeat')
        if(action==='edit'){
          previous=(await db.query(`select snapshot from qe_issue_event where issue=$1 and ordinal=$2
            and action<>'progress' order by version desc limit 1`,[issue,ordinal])).rows[0].snapshot
        }
        await db.query('update qe_issue set version=$1,occurrence=$2 where id=$3',[version,ordinal,issue])
      }else if(change.action==='create'){
        target=issue=randomUUID()
        version=1
        ordinal=0
        number=(await db.query('select coalesce(max(number),0)+1 as next from qe_issue where project=$1',[p.id])).rows[0].next
        await db.query('insert into qe_issue(id,project,number,version,occurrence) values($1,$2,$3,1,0)',[issue,p.id,number])
      }
      if(action==='create'||action==='repeat'){
        await db.query(`insert into qe_occurrence(project,issue,ordinal,round_no,phase)
          select project,id,occurrence,round_no,$2 from qe_issue where id=$1`,[issue,phase])
      }
      if(change.action==='progress'){
        const images=await saveImages(db,root,paths,p.id,requestId,change.images,[],false)
        snapshot={description:change.description,images}
      }else{
        const entry=change.entry
        validateEntry(p,fields,entry,action==='draft')
        const images=await saveImages(db,root,paths,p.id,requestId,entry.images,previous?.images??[],
          action==='create'&&!!previous)
        // Private values unavailable at publication are not a public fact.
        const values=action==='create'?entry.values:{...previous?.values,...entry.values}
        if(change.action==='draft'){
          target=change.draft?.id??randomUUID()
          version=(change.draft?.version??0)+1
          const body={...entry,images,values}
          if(previous)await db.query('update qe_issue_draft set version=$2,body=$3 where id=$1',[target,version,body])
          else await db.query('insert into qe_issue_draft values($1,$2,$3,$4,1,$5)',[target,p.id,person,account,body])
          snapshot={draft:target}
        }else{
          const models=entry.models.map(id=>({id,name:p.models.find(m=>m.id===id)!.name}))
          snapshot={...entry,images,values,models}
        }
      }
    }
  }
  const receipt=change?{state:'done',action,requestId,id:target,version,number,ordinal:ordinal??undefined}:{state:'void'}
  await db.query(`insert into qe_issue_event(actor,account,request_key,request_id,author,digest,role_id,role_version,
    project,project_version,phase,issue,ordinal,version,action,snapshot,receipt)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [...who,requestId,actor.name,digest,role.id,role.version,p.id,p.version,phase,issue,ordinal,version,action,
      {right,...snapshot},receipt])
  if(!(await grants(db,actor)).some(g=>g.id===role.id&&policy.issues(g,p,right)))deny(403)
  return receipt
}
