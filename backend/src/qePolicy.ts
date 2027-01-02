import type {Client} from 'pg'
import {applicable,matchesScope,needsReview,configuredRole,type Grant} from './permission.ts'
import type {Project} from './qeContract.ts'

type Source=Grant & {id?:string,until:string|null}
type Person={id:string,name:string,external:string}
type Team={team:string,person:string,label:string,roles:string[]}
type Subject=Pick<Project,'id'|'lead'|'assist'>
type Action='view'|'add'|'edit'

export async function projectPolicy(db:Client,person:string,account:string){
  const teams=(await db.query<Team>(`select m.*, array(select a.role_id from qe_team_authority a
    join auth_account b on b.binding=a.binding where b.id=$1 and b.person=$2 and b.enabled and a.team=m.team) roles
    from qe_team_member m`,[account,person])).rows
  const people=(await db.query<Person & {binding:string|null,account:string|null}>(`select d.person_id id,d.name,
    d.external_id as external,a.binding,a.id as account from directory_person d
    left join auth_account a on a.person=d.person_id and a.enabled and not d.inactive
    and a.valid_until is null order by d.name,d.person_id`)).rows
  const directory=new Map(people.map(({id,name,external})=>[id,{id,name,external}]))
  const valid=new Map(people.filter(p=>p.binding).map(p=>[p.binding,p]))
  const qualified=new Map<string,Source[]>()
  for(const row of (await db.query('select body from role_template')).rows){
    const role=configuredRole.parse(row.body)
    if(role.profile!=='qe')continue
    for(const m of role.members){
      const entry=valid.get(m.binding)
      if(entry?.id!==m.person||entry.account!==m.account)continue
      const list=qualified.get(m.person)??[]
      list.push({...role,limit:m.limit,until:m.until})
      qualified.set(m.person,list)
    }
  }
  const byLead=new Map<string,Team[]>()
  for(const team of teams){
    const list=byLead.get(team.person)??[]
    list.push(team)
    byLead.set(team.person,list)
  }
  function allows(g:Source,p:Subject,op:Action){
    if(g.until&&Date.parse(g.until)<=Date.now()||needsReview(g.defaults,g.limit))return false
    const ops=g.features.find(f=>f.area==='projects')?.ops
    if(!ops?.includes('view')||!ops.includes(op)||!applicable(g,'projects',op))return false
    const project='project:'+p.id
    const explicit=!!p.id&&(g.limit.includes(project)||!!g.defaults?.includes(project))
    const relevant=byLead.get(p.lead)??[]
    const managed=relevant.filter(t=>g.id&&t.roles.includes(g.id))
    const keys=[...(p.id?[project]:[]),...(g.profile==='supervisor'?managed:relevant).map(t=>'team:'+t.team)]
    if(!matchesScope(g.limit,keys)||!matchesScope(g.defaults??[],keys))return false
    if(g.profile==='manager')return op==='view'
    if(g.profile==='supervisor')return explicit||managed.length>0
    return g.profile==='qe'&&(person===p.lead||op==='view'&&p.assist.includes(person))
  }
  function eligible(id:string,p:Subject){
    const keys=[...(p.id?['project:'+p.id]:[]),...(byLead.get(p.lead)??[]).map(t=>'team:'+t.team)]
    return qualified.get(id)?.some(g=>(!g.until||Date.parse(g.until)>Date.now())&&!needsReview(g.defaults,g.limit)&&
      g.features.some(f=>f.area==='projects'&&f.ops.includes('view'))&&matchesScope(g.limit,keys)&&matchesScope(g.defaults??[],keys))
  }
  const candidates=(p:Subject)=>[...qualified.keys()].filter(id=>eligible(id,p))
  const potential=[...qualified.keys()].filter(id=>eligible(id,{id:'',lead:id,assist:[]}))
  const create=(g:Source)=>g.profile==='qe'?allows(g,{id:'',lead:person,assist:[]},'add'):
    potential.some(lead=>allows(g,{id:'',lead,assist:[]},'add'))
  const names=(ids:string[])=>ids.flatMap(id=>directory.get(id)??[])
  // A project relationship, issue operation and visible fields must all come
  // from this one effective grant. Other departments have no QE-02 duty edge.
  function issues(g:Source,p:Subject,action:'view'|'add'|'edit'|'manage'|'voidIssue'|'export'|'print'){
    if(!allows(g,p,'view'))return false
    const ops=g.features.find(f=>f.area==='issues')?.ops
    if(!ops?.includes('view'))return false
    if(action==='export'||action==='print')return ops.includes(action)&&applicable(g,'issues',action)
    if(action==='manage')return allows(g,p,'edit')
    return action==='view'||(g.profile==='qe'&&ops.includes(action)&&applicable(g,'issues',action))
  }
  function decision(g:Source,p:Subject,op:'view'|'verify'|'close'){
    if(!issues(g,p,'view'))return false
    const ops=g.features.find(f=>f.area==='verify')?.ops
    if(!ops?.includes('view'))return false
    if(op==='view')return true
    if(g.profile!=='qe'||!ops.includes('close')||!applicable(g,'verify','close'))return false
    return person===p.lead||p.assist.includes(person)
  }
  return {allows,issues,decision,candidates,create,names,eligible,qualified:[...qualified.keys()]}
}

export async function qeScopeNames(db:Client){
  const labels=new Map<string,string>()
  for(const {id,name} of (await db.query("select id,body->>'name' as name from qe_project")).rows)
    labels.set('project:'+id,name+' · '+id.slice(0,8))
  for(const {team,label} of (await db.query('select distinct team,label from qe_team_member')).rows)
    labels.set('team:'+team,label+' · '+team.slice(0,8))
  return labels
}
