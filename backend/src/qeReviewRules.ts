import type {Project} from './qeContract.ts'
import type {SignedEvent} from './qeDecisionRules.ts'

type ProjectStage=Pick<Project,'current'|'phases'>
type Basis=NonNullable<SignedEvent['body']['basis']>

export function validClosure(events:SignedEvent[],basis:Basis,round:number){
  const closures=events.filter(e=>e.action==='close')
  const closed=closures[0]
  if(closures.length!==1||!closed.account||!closed.actor||!closed.author.trim()||closed.round!==round||
    events.some(e=>e.action==='reopen'))return false
  const recorded=closed.body.basis
  if(!recorded||!basis.length||basis.length!==recorded.length)return false
  const approvals=new Map(events.filter(e=>e.action==='verify'&&e.round===round&&e.version<closed.version)
    .map(e=>[e.id,e]))
  const byTarget=new Map(recorded.map(r=>[r.target,r]))
  return basis.every(b=>{
    const r=byTarget.get(b.target),e=approvals.get(b.verification)
    return r?.revision===b.revision&&r.verification===b.verification&&e?.target===b.target&&e.revision===b.revision
  })
}

export function currentReview(events:SignedEvent[]){
  const last=events.at(-1)
  return last?.action==='reviewPlan'&&last.account&&last.body.phase?last:undefined
}

// Arrival is based on the live position of the stable phase, not a label or a due date.
export function reviewDestination(p:ProjectStage,booking:SignedEvent|undefined,action:string,phase?:string){
  if(action==='reopen')return true
  if(action==='reviewPlan')return p.phases.findIndex(s=>s.id===phase)>=p.current
  if(!booking)return false
  if(action==='reviewCancel')return true
  const index=p.phases.findIndex(s=>s.id===booking.body.phase)
  return action==='reviewPass'&&index>=0&&index<=p.current
}
