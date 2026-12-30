import {randomUUID} from 'node:crypto'
import {checkpoint} from './vault.js'
import {sha,guard} from './paths.js'
import {loadModule} from './build.js'
import {owner} from './cluster.js'
import {seats,grantFor,validateSeats} from './template.js'

async function inspect(db,s,template){
  const plan={missing:[],retained:[],conflicts:[]}
  const saved=(await db.query('select * from preview_meta.seat')).rows
  const people=(await db.query('select person_id,org,external_id,name,inactive from directory_person')).rows
  const accounts=(await db.query('select id,person,phone,enabled,binding,duty from auth_account')).rows
  const roles=(await db.query('select body from role_template')).rows.map(r=>r.body)
  for(const row of template){
    const {key,external,name,phone,profile}=row
    const record=saved.find(r=>r.label===key)
    const person=people.find(p=>p.org==='PREVIEW'&&p.external_id===external)
    const account=accounts.find(a=>a.phone===phone)
    if(!record){
      if(person||account||s.logins[key]||roles.some(g=>g.name==='试用 · '+name))plan.conflicts.push(key)
      else plan.missing.push(key)
      continue
    }
    // The durable receipt, not current membership, distinguishes removal from first use.
    if(!person||!account||person.name!==name||person.person_id!==record.person||
       account.id!==record.account||account.person!==record.person||s.logins[key]?.phone!==phone){
      plan.conflicts.push(key)
      continue
    }
    const role=roles.find(g=>g.id===record.role_id)
    if(!account.enabled||person.inactive||profile&&(!role||role.profile!==profile||
       !role.members.some(m=>m.account===account.id&&m.person===record.person&&m.binding===account.binding&&
         (!m.until||Date.parse(m.until)>Date.now()))))plan.retained.push(key)
  }
  return plan
}

export async function provision(loc,s,mode,template,vault){
  validateSeats(template)
  guard(['init','plan','apply'].includes(mode))
  guard(loc.trial||template===seats)
  const {transaction}=await loadModule(loc,'dist/data')
  const {protect}=await loadModule(loc,'dist/accountPolicy')
  const {configuredRole,applicable}=await loadModule(loc,'dist/permission')
  const credentials={},people={},ids={}
  const plan=await owner(loc,s,db=>transaction(db,async c=>{
    const query=(sql,args)=>c.query(sql,args)
    await query('lock table preview_meta.seat in exclusive mode')
    const p=await inspect(c,s,template)
    if(mode==='plan'||p.conflicts.length||!p.missing.length)return p
    const missing=template.filter(row=>p.missing.includes(row.key))
    const batch=randomUUID(),actor=s.people.admin??randomUUID()
    if(mode==='init'){
      guard(!s.people.admin&&p.missing.includes('admin'))
      await query("insert into directory_department values ('PREVIEW','试用组',null)")
      await query("insert into iqc_site values ('ENV-A','试用甲厂')")
    }
    await query("insert into directory_import values($1,$2,$3,$4,$5,$5,$6,$6,0)",
      [batch,randomUUID(),actor,randomUUID(),s.instance,missing.length])
    for(const row of missing){
      const {key,external,name,phone,profile}=row
      const person=key==='admin'?actor:randomUUID()
      const pw=randomUUID()
      await query("insert into directory_person values($1,'PREVIEW',$2,$3,$4)",[person,external,name,batch])
      await query("insert into directory_membership(org,person_id,path,original_name,batch_id) values('PREVIEW',$1,'试用组',$2,$3)",[person,name,batch])
      const {rows:[a]}=await query('insert into auth_account(person,phone,secret,enabled,duty) values($1,$2,$3,true,$4) returning id,binding',
        [person,phone,await protect(pw),key==='admin'?'primary':null])
      const id=profile?randomUUID():null
      if(id){
        const role=configuredRole.parse(grantFor(row,{person,account:a.id,binding:a.binding,limit:[],until:null},id))
        guard(role.features.every(f=>f.ops.every(op=>applicable(role,f.area,op))))
        await query('insert into role_template(id,body) values($1,$2)',[id,role])
        if(['iqc','leader'].includes(profile))await query("insert into iqc_site_role values('ENV-A',$1)",[id])
        if(profile==='qe')await query("insert into qe_team_member values($1,'试用一组',$2)",[s.team,person])
        if(profile==='supervisor')await query("insert into qe_team_authority values($1,$2,$3)",[s.team,id,a.binding])
      }
      if(profile==='manager')await query("insert into auth_officer values($1,'quality')",[person])
      await query('insert into preview_meta.seat values($1,$2,$3,$4)',[key,person,a.id,id])
      credentials[key]={phone,pw}
      people[key]=person
      ids[key]=a.id
    }
    // Seal new secrets before COMMIT. A failed rename aborts this SQL transaction.
    s.pending={credentials,people,ids,template:sha(JSON.stringify(template)),mode}
    checkpoint(loc,vault,s)
    return p
  }))
  if(s.pending)await reconcile(loc,s,vault)
  return plan
}

// A crash after COMMIT leaves a sealed pending batch, never an unrecoverable password.
// Refuse mixed results; a rolled back transaction has no seat receipts.
export async function reconcile(loc,s,vault){
  if(!s.pending)return
  const {ids,credentials,people,template,mode}=s.pending
  const receipts=await owner(loc,s,async db=>(await db.query(
    'select label,account,person from preview_meta.seat where label=any($1::text[])',[Object.keys(ids)])).rows)
  if(receipts.length){
    guard(receipts.length===Object.keys(ids).length&&receipts.every(r=>
      r.account===ids[r.label]&&r.person===people[r.label]),'补缺回执不完整，保留原状态')
    Object.assign(s.logins,credentials)
    Object.assign(s.people,people)
    s.template=template
    if(mode==='init')s.setup='examples'
  }
  delete s.pending
  checkpoint(loc,vault,s)
}
