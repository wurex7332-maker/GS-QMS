import {randomUUID} from 'node:crypto'
import type {Project} from './qeContract.ts'
import type {ReviewWrite,DecisionWrite} from './qeIssueContract.ts'
import type {DecisionContext,DecisionGrant,DecisionHead} from './qeDecisionService.ts'
import {historyOf} from './qeMeasureService.ts'
import {decisionOf} from './qeDecisionRules.ts'
import {decisions,businessDay} from './qeDecisionView.ts'
import {currentReview,reviewDestination,validClosure} from './qeReviewRules.ts'
import {saveImages} from './qeIssueImages.ts'
import {deny} from './authRoutes.ts'

export function isReview(cmd:ReviewWrite|DecisionWrite):cmd is ReviewWrite{
  return ['reviewPlan','reviewPass','reviewCancel','reopen'].includes(cmd.change.action)
}

// The issue and project are already locked by the shared decision request handler.
// Record the confirmation against the closed occurrence; the new row starts empty of measures.
async function reopen(ctx:DecisionContext,p:Project,cmd:ReviewWrite,grant:DecisionGrant,version:number){
  const {db,actor,request}=ctx
  const {issue,ordinal,change}=cmd
  const phase=p.phases[p.current].id
  const previous=await db.query(`select snapshot from qe_issue_event where project=$1 and issue=$2 and ordinal=$3
    and action in ('create','repeat','edit') order by version desc limit 1`,[p.id,issue,ordinal])
  if(!previous.rowCount)deny(409)
  const {grade,category,models,part,code,values}=previous.rows[0].snapshot
  const entry={grade,category,models,part,code,values,description:change.reason,images:[],right:'view'}
  const updated=await db.query(`update qe_issue set occurrence=occurrence+1,round_no=round_no+1,version=$3,closed_at=null
    where project=$1 and id=$2 and closed_at is not null and version=$4 and occurrence=$5 returning number,round_no`,
    [p.id,issue,version,cmd.expected,ordinal])
  if(!updated.rowCount)deny(409)
  const {round_no,number}=updated.rows[0]
  await db.query('insert into qe_occurrence(project,issue,ordinal,round_no,phase) values($1,$2,$3,$4,$5)',
    [p.id,issue,ordinal+1,round_no,phase])
  // Internal event, no second client operation or independently replayable issue request.
  await db.query(`insert into qe_issue_event(request_id,actor,account,author,request_key,digest,role_id,role_version,
    project,project_version,phase,issue,ordinal,version,action,snapshot,receipt)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'repeat',$15,$16)`,
    [request,actor.person,actor.account,actor.name,'reopen:'+request,ctx.digest,grant.id,grant.version,
      p.id,p.version,phase,issue,ordinal+1,version,entry,
      {state:'done',requestId:request,action:'repeat',id:issue,number,ordinal:ordinal+1,version}])
}

export async function appendReview(ctx:DecisionContext,p:Project,cmd:ReviewWrite,grant:DecisionGrant,head:DecisionHead){
  const {db,actor,request}=ctx
  const {issue,ordinal,change:c}=cmd
  if(!head.closed_at||head.occurrence!==ordinal||head.version!==cmd.expected||p.version!==cmd.projectVersion)deny(409)
  const events=await decisions(db,p,issue,ordinal)
  const history=await historyOf(db,p,issue,ordinal)
  const state=decisionOf(history,events,p,await businessDay(db))
  if(state.block||!validClosure(events,state.basis,head.round_no))deny(409)
  const booking=currentReview(events)
  if(!reviewDestination(p,booking,c.action,'phase' in c?c.phase:undefined))deny(422)
  const selected=c.action==='reviewPlan'?p.phases.find(s=>s.id===c.phase):undefined
  const images=await saveImages(db,ctx.root,ctx.paths,p.id,request,c.images,[],false,'verification')
  const id=randomUUID(),version=head.version+1
  const body={reason:c.reason,images,...selected?{phase:selected.id,phaseName:selected.name}:{}}
  await db.query(`insert into qe_decision_event(id,request_id,project,issue,ordinal,round_no,phase,project_version,
    version,actor,account,author,role_id,role_version,action,body)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [id,request,p.id,issue,ordinal,head.round_no,p.phases[p.current].id,p.version,
      version,actor.person,actor.account,actor.name,grant.id,grant.version,c.action,body])
  await db.query('delete from qe_decision_reservation where issue=$1',[issue])
  if(selected)await db.query('insert into qe_decision_reservation values($1,$2,$3,$4)',[issue,p.id,selected.id,id])
  const closed=c.action!=='reopen'
  if(!closed)await reopen(ctx,p,cmd,grant,version+1)
  else if(!(await db.query('update qe_issue set version=$2 where id=$1 and version=$3 and closed_at is not null',
    [issue,version,head.version])).rowCount)deny(409)
  return {state:'done',requestId:request,id:issue,version:closed?version:version+1,closed,events:[id]}
}
