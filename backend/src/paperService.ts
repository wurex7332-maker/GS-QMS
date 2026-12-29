import {randomUUID,hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {Client} from 'pg'
import type {Session} from './authContract.ts'
import {deny} from './authRoutes.ts'
import {grants} from './access.ts'
import {lockRequest} from './operations.ts'
import {matchesScope} from './permission.ts'
import {normalize,authority} from './inspectionScope.ts'
import {paperApi as api,plan,sheet,zone,deadline,beijingDay,calendarIssue,paperRight,type PaperAction,type Sheet} from './paperContract.ts'

type Active=Awaited<ReturnType<typeof grants>>
type Role=Active[number]
type Site={code:string,name:string,role_id:string}
type Ref=Pick<Sheet,'site'|'number'>
type Right=Parameters<typeof paperRight>[1]
type Row={id:string,body:Sheet,actor:string,author:string,started:Date,due:Date,calendar:number,saved?:Date}
type Issue={id:string,body:Sheet,actor:string,author:string,recorded_at:Date,note:string,answer:string|null,reviewer:string|null}

export function policyFor(active:Active,sites:Site[]){
  function allow(op:Right,site?:string,p?:Pick<Sheet,'code'|'supplierId'>){
    return active.find(g=>{
      if(!paperRight(g,op))return false
      if(op==='calendar')return true
      if(op==='start'&&!authority([g],p?.code).read)return false
      if(!sites.some(s=>s.role_id===g.id&&(!site||s.code===site)))return false
      if(![...g.defaults??[],...g.limit].every(k=>/^(item|supplier):/.test(k)))return false
      if(!p)return true
      const canonical=(keys:string[])=>keys.map(k=>k.startsWith('item:')?'item:'+normalize(k.slice(5)):k)
      const keys=['item:'+normalize(p.code),...(p.supplierId?['supplier:'+p.supplierId]:[])]
      return matchesScope(canonical(g.defaults??[]),keys)&&matchesScope(canonical(g.limit),keys)
    })
  }
  function requireRight(op:Right,site?:string,p?:Sheet){
    const g=allow(op,site,p)
    if(!g)deny(403)
    return g
  }
  return {allow,requireRight,sites}
}
type Policy=ReturnType<typeof policyFor>
function entry(r:Row){
  return {id:r.id,paper:r.body,waiting:false,by:r.author,calendar:r.calendar,started:r.started.toISOString(),
    due:r.due.toISOString(),saved:r.saved?.toISOString()??null}
}
function question(r:Issue,policy:Policy){
  return {id:r.id,paper:r.body,by:r.author,note:r.note,time:r.recorded_at.toISOString(),answer:r.answer,reviewer:r.reviewer,
    canResolve:!r.answer&&!!policy.allow('paperResolve',r.body.site,r.body),
    canStart:!!policy.allow('start',r.body.site,r.body)}
}
async function calendar(db:Client){
  const row=(await db.query('select * from iqc_calendar order by version desc limit 1')).rows[0]
  return row?{...plan.parse(row.body),version:Number(row.version),author:String(row.author),time:row.recorded_at.toISOString() as string}:null
}
async function clock(db:Client){
  return ((await db.query('select clock_timestamp() as time')).rows[0].time as Date).toISOString()
}
const batchSql='select s.body,s.actor,s.author,s.calendar,s.started,s.due,b.id,b.saved from iqc_batch b join iqc_paper_start s on s.id=b.start_id'
const arrivalSql='select a.* from iqc_arrival a where not exists(select 1 from iqc_batch b where b.site=a.site and b.number=a.number)'
const issueSql='select * from iqc_paper_issue'
async function home(db:Client,actor:Session,policy:Policy,sites:Site[],roles:Active,mine=new Set<string>()){
  const {allow}=policy
  const manage=!!allow('calendar')
  // Hash the current person's effective paper grants, not an administrative
  // revision. Changes to other members must not discard this person's input.
  const relevant=roles.filter(g=>paperRight(g,'view')||authority([g]).read).map(g=>JSON.stringify({
    read:paperRight(g,'view'),start:paperRight(g,'start'),resolve:paperRight(g,'paperResolve'),
    manage:paperRight(g,'calendar'),template:authority([g]).read,
    defaults:[...g.defaults??[]].sort(),limit:[...g.limit].sort(),
    sites:sites.filter(s=>s.role_id===g.id).map(s=>s.code).sort()
  }))
  const revision=hash('sha256',JSON.stringify([...new Set(relevant)].sort()))
  if(!manage&&!allow('view')){
    if(roles.some(g=>paperRight(g,'view'))){
      return {revision,sites:[],today:beijingDay(await clock(db)),manage:false,calendar:null,active:[],batches:[],pending:[],known:[]}
    }
    deny(403)
  }
  const visible=(p:Sheet)=>!!allow('view',p.site,p)
  const unique=new Map(sites.map(s=>[s.code,s.name]))
  const active=(await db.query<Row>('select * from iqc_paper_start where closed is null and actor=$1 order by started desc',[actor.person]))
    .rows.filter(r=>allow('start',r.body.site,r.body)).map(entry)
  const batches=(await db.query<Row>(batchSql+' order by b.saved desc')).rows.filter(r=>visible(r.body)).map(r=>{
    if(r.actor===actor.person)mine.add(r.id)
    return entry(r)
  })
  const issues=(await db.query<Issue>(issueSql+' where answer is null order by recorded_at')).rows
  const key=(p:Sheet)=>JSON.stringify([p.site,p.number])
  const waiting=new Set(issues.map(r=>key(r.body)))
  for(const r of active)r.waiting=waiting.has(key(r.paper))
  const known=(await db.query(arrivalSql+' order by a.site,a.number')).rows.map(r=>sheet.parse(r.body)).filter(visible)
    .map(paper=>({paper,canStart:!!allow('start',paper.site,paper),waiting:waiting.has(key(paper))}))
  const pending=issues.filter(r=>allow('paperResolve',r.body.site,r.body)||r.actor===actor.person&&visible(r.body))
    .map(r=>{
      if(r.actor===actor.person)mine.add(r.id)
      return question(r,policy)
    })
  for(const r of active)mine.add(r.id)
  return {revision,sites:[...unique].filter(([code])=>allow('view',code)).map(([code,name])=>({code,name,
    start:!!allow('start',code),resolve:!!allow('paperResolve',code)})),
    active,batches,known,pending,manage,calendar:await calendar(db),today:beijingDay(await clock(db))}
}
// Resolve only permitted materials. Never substitute a current name for a
// missing historic revision or for an inspection started without a template.
async function queue(db:Client,actor:Session,policy:Policy,sites:Site[],roles:Active){
  const mine=new Set<string>()
  const visible=await home(db,actor,policy,sites,roles,mine)
  const papers=[...visible.active,...visible.batches,...visible.pending].map(r=>r.paper)
  const pinned=papers.filter(p=>p.template&&authority(roles,p.code).read)
  const known=visible.known.map(r=>r.paper).filter(p=>authority(roles,p.code).read)
  const result=await db.query<{id:string,code_key:string,name:string}>(`
    select r.id,m.code_key,r.body->>'name' as name from iqc_revision r join iqc_material m on r.material=m.id
    where r.id=any($1::uuid[]) or m.code_key=any($2::text[]) order by r.version desc`,
    [pinned.map(p=>p.template),known.map(p=>normalize(p.code))])
  const names=[...pinned,...known].flatMap(({site,number,code,template})=>{
    const match=result.rows.find(r=>r.code_key===normalize(code)&&(!template||r.id===template))
    return match?[{site,number,code,template,name:match.name}]:[]
  })
  return {...visible,now:await clock(db),mine:[...mine],names}
}
async function find(db:Client,who:string,policy:Policy,ref:Ref){
  const args=[ref.site,ref.number]
  policy.requireRight('view',ref.site)
  const batch=(await db.query<Row>(batchSql+' where b.site=$1 and b.number=$2',args)).rows[0]
  const known=(await db.query(arrivalSql+' and a.site=$1 and a.number=$2',args)).rows[0]
  const start=(await db.query<Row>('select * from iqc_paper_start where site=$1 and number=$2 and actor=$3 and closed is null',[...args,who])).rows[0]
  const issue=(await db.query<Issue>(issueSql+' where site=$1 and number=$2 order by recorded_at desc limit 1',args)).rows[0]
  if(batch)policy.requireRight('view',ref.site,batch.body)
  if(known)policy.requireRight('view',ref.site,known.body)
  if(start)policy.requireRight('start',ref.site,start.body)
  const waiting=!!issue&&!issue.answer&&!!(start||known||policy.allow('view',ref.site,issue.body))
  return {batch:batch?entry(batch):null,known:known?.body??null,start:start?{...entry(start),waiting}:null,waiting,
    canStart:!!known&&!!policy.allow('start',ref.site,known.body),
    issue:issue&&policy.allow('view',ref.site,issue.body)&&
      (who===issue.actor||policy.allow('paperResolve',ref.site,issue.body))?question(issue,policy):null}
}
async function template(db:Client,active:Active,code:string){
  if(!authority(active,code).read)deny(403)
  const row=(await db.query(`select r.id,r.version,r.body from iqc_revision r join iqc_material m on m.id=r.material
    where m.code_key=$1 order by version desc limit 1`,[normalize(code)])).rows[0]
  if(!row)return null
  const {name,drawing,basis,revision,points}=row.body
  return {id:row.id as string,code,name,drawing,basis,revision,count:points.length,version:row.version as number}
}
async function choices(db:Client,active:Active,policy:Policy,site:string,code:string){
  const candidates=active.filter(g=>policyFor([g],policy.sites).allow('start',site))
  const detail=await template(db,candidates,code)
  const vendors=(await db.query('select id,name from iqc_vendor order by name,id')).rows
  const history=(await db.query<Row>(batchSql+' order by b.saved desc')).rows.filter(r=>policy.allow('view',r.body.site,r.body))
  // Deduplicate suggestions only. No archive association is inferred from text.
  const suppliers=new Map<string,{id:string|null,name:string,history:boolean}>()
  function add(id:string|null,name:string,preferred:boolean){
    if(!policy.allow('start',site,{code,supplierId:id}))return
    const old=suppliers.get(name)
    suppliers.set(name,{id:old&&old.id!==id?null:id,name,history:!!old?.history||preferred})
  }
  for(const v of vendors)add(v.id,v.name,false)
  for(const {body} of history)add(body.supplierId,body.supplier,normalize(body.code)===normalize(code))
  return {template:detail,suppliers:[...suppliers.values()].sort((a,b)=>Number(b.history)-Number(a.history))}
}
const eq=(a:Sheet,b:Sheet)=>isDeepStrictEqual(sheet.parse(a),sheet.parse(b))

// The auth transaction locks role administration and the session first. Lock the
// request and then the paper, even for records that do not yet have a batch ID.
export async function handlePaper(db:Client,actor:Session,kind:PaperAction,input:unknown,requestId:string){
  const active=await grants(db,actor)
  const sites=(await db.query<Site>('select s.code,s.name,r.role_id from iqc_site s join iqc_site_role r on r.site=s.code order by s.code')).rows
  const policy=policyFor(active,sites)
  const check=policy.requireRight
  const result=await execute()
  if(active.some(g=>g.until&&Date.parse(g.until)<=Date.now()))deny(403)
  return result

  async function execute(){
    if(kind==='paperQueue')return queue(db,actor,policy,sites,active)
    if(kind==='paperHome')return home(db,actor,policy,sites,active)
    if(kind==='paperFind')return find(db,actor.person,policy,api.paperFind.input.parse(input))
    if(kind==='paperChoices'){
      const {site,code}=api.paperChoices.input.parse(input)
      return choices(db,active,policy,site,code)
    }
    const cmd=api[kind].input.parse(input)
    if(!cmd.key.startsWith(actor.epoch+'.'))deny(409)
    const who=[actor.person,actor.account,cmd.key]
    await lockRequest(db,['paper',...who])
    const saved=(await db.query('select * from iqc_paper_event where actor=$1 and account=$2 and request_key=$3',who)).rows[0]
    const digest=hash('sha256',JSON.stringify([kind,cmd]))
    if(saved){
      if(saved.action==='paperCalendar')check('calendar')
      else if(saved.action==='void'){
        if(!policy.allow('calendar'))check('view')
      }
      else{
        const sql=saved.action==='paperSave'?batchSql+' where b.id=$1':
          ['paperResolve','paperRaise'].includes(saved.action)?issueSql+' where id=$1':'select body from iqc_paper_start where id=$1'
        const target=(await db.query(sql,[saved.result_id])).rows[0]
        if(!target)deny(403)
        check(saved.action==='paperResolve'?'paperResolve':'start',saved.site,target.body)
      }
      if(!('cancel' in cmd)&&saved.digest!==digest)deny(409)
      if(saved.action==='void')return {state:'void'}
      return {state:'done',action:saved.action,id:saved.result_id,requestId:saved.request_id}
    }
    async function commit(g:Role,id:string|null,site?:string){
      const action=id?kind:'void'
      await db.query(`insert into iqc_paper_event(actor,account,request_key,request_id,role_id,role_version,action,digest,result_id,site)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[...who,requestId,g.id,g.version,action,digest,id,site])
      return id?{state:'done',id,action,requestId}:{state:'void'}
    }
    if('cancel' in cmd){
      const g=policy.allow('calendar')??check('view')
      return cmd.cancel?commit(g,null):{state:'unknown'}
    }
    if('plan' in cmd){
      const g=check('calendar')
      await lockRequest(db,['company-calendar'])
      if(calendarIssue(cmd.plan)||!deadline(await clock(db),cmd.plan))deny(422)
      if(((await calendar(db))?.version??0)!==cmd.expected)deny(409)
      await db.query('insert into iqc_calendar(version,body,request_id,actor,author) values($1,$2,$3,$4,$5)',
        [cmd.expected+1,cmd.plan,requestId,actor.person,actor.name])
      return commit(g,requestId)
    }
    if('issueId' in cmd){
      const row=(await db.query<Issue>(issueSql+' where id=$1 for update',[cmd.issueId])).rows[0]
      if(!row)deny(403)
      const g=check('paperResolve',row.body.site,row.body)
      if(row.answer)deny(409)
      await db.query('update iqc_paper_issue set answer=$1,reviewer=$2,resolved_by=$3,resolved_at=clock_timestamp() where id=$4',
        [cmd.note,actor.name,actor.person,row.id])
      return commit(g,row.id,row.body.site)
    }
    const start='startId' in cmd?(await db.query<Row&{closed:string|null}>(
      'select * from iqc_paper_start where id=$1 and actor=$2',[cmd.startId,actor.person])).rows[0]:null
    const paper='paper' in cmd?cmd.paper:start?.body
    if(!paper)deny(403)
    const {site,number,code,supplierId}=paper
    const g=check('start',site,paper)
    await lockRequest(db,['iqc-paper',site,number])
    if(start?.closed)deny(409)
    if(kind==='paperDiscard'&&start){
      await db.query("update iqc_paper_start set closed='discarded' where id=$1",[start.id])
      return commit(g,start.id,site)
    }
    const args=[site,number]
    if((await db.query('select 1 from iqc_batch where site=$1 and number=$2',args)).rowCount)deny(409)
    const issue=(await db.query<Issue>(issueSql+' where site=$1 and number=$2 order by recorded_at desc limit 1',args)).rows[0]
    if(issue&&!issue.answer)deny(409)
    if(supplierId&&!(await db.query('select 1 from iqc_vendor where id=$1 and name=$2',[supplierId,paper.supplier])).rowCount)deny(422)
    const known=(await db.query('select * from iqc_arrival where site=$1 and number=$2',args)).rows[0]
    if(known){
      check('view',site,known.body)
      if(!eq({...known.body,template:paper.template},paper))deny(409)
    }
    if('note' in cmd){
      const id=randomUUID()
      await db.query('insert into iqc_paper_issue(id,site,number,body,actor,author,note) values($1,$2,$3,$4,$5,$6,$7)',
        [id,...args,paper,actor.person,actor.name,cmd.note])
      return commit(g,id,site)
    }
    if(issue&&!eq({...issue.body,template:paper.template},paper))deny(409)
    if(start){
      const id=randomUUID()
      await db.query('insert into iqc_batch(id,site,number,start_id,owner_id) values($1,$2,$3,$4,$5)',[id,...args,start.id,actor.person])
      await db.query(`update iqc_paper_start set closed=case when id=$3 then 'saved' else 'duplicate' end
        where site=$1 and number=$2 and closed is null`,[...args,start.id])
      return commit(g,id,site)
    }
    const existing=(await db.query<Row>('select * from iqc_paper_start where site=$1 and number=$2 and actor=$3 and closed is null',
      [...args,actor.person])).rows[0]
    if(existing){
      if(!eq({...paper,template:existing.body.template},existing.body))deny(409)
      return commit(g,existing.id,site)
    }
    const latest=await template(db,[g],code)
    if((latest?.id??null)!==paper.template)deny(409)
    const cal=await calendar(db)
    const started=await clock(db)
    const due=deadline(started,cal)
    if(!cal||!due)deny(422)
    const id=randomUUID()
    await db.query(`insert into iqc_paper_start(id,site,number,body,actor,author,account,started,due,zone,calendar,template,vendor,known,clarification)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [id,...args,paper,actor.person,actor.name,actor.account,started,due,zone,cal.version,paper.template,supplierId,known?.id,issue?.id])
    return commit(g,id,site)
  }
}
