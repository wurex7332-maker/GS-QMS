// Only the new IQC manual preview. No real assignments in migrations or shared
// identity templates. Re-entering an interrupted bootstrap reuses its evidence.
import {randomUUID} from 'node:crypto'
import {guard} from './paths.js'

export async function flowExamples(s,as,owner){
  const {rows:[reference]}=await owner(db=>db.query(`select r.id,b.site from iqc_initial_report r
    join iqc_batch b on b.id=r.batch where b.site='ENV-A' and b.number='REF-02'
    and r.actor=$1 and r.conclusion='不合格' and r.snapshot->'paper'->>'code'='ENV-100'`,[s.people.iqc]))
  guard(reference)
  const material='item:ENV-100'
  const names={area:'reports',formal:true,keys:[material],names:{[material]:'ENV-100 · 试用轴'},fields:{},relations:{}}
  // A scope label only. There are no generic business or access relations here.
  await owner(db=>db.query('insert into access_object(id,facts) values($1,$2) on conflict(id) do nothing',[s.instance,names]))
  await as('admin',async post=>{
    const {people,roles,managers}=await post('roleOptionsV4')
    guard(managers.some(m=>m.person===s.people.manager))
    for(const key of ['engineering','qe','iqc2']){
      const users=people.filter(p=>p.person===s.people[key])
      guard(users.length===1)
      const {account,person,binding}=users[0]
      const member={person,account,binding,limit:[],until:null}
      let role
      if(key==='iqc2'){
        const eligible=roles.filter(g=>g.profile==='iqc'&&g.members.some(m=>m.account===account&&m.binding===binding)
          &&g.features.some(f=>f.area==='ledger'&&f.ops.includes('inspect')&&f.ops.includes('takeDraft')))
        guard(eligible.length===1)
        role=eligible[0].id
      }else{
        const name='试用签核 · ENV-100 · '+(key==='qe'?'QE':'工程')
        const prior=roles.find(r=>r.name===name)
        role=prior?.id??randomUUID()
        if(prior)guard(prior.profile===key&&prior.members.length===1&&prior.members[0].binding===binding&&
          prior.defaults?.length===1&&prior.defaults[0]===material)
        else await post('configureRoleV4',{key:s.epoch+'.'+role,confirmedBy:s.people.manager,reviewed:false,
          role:{id:role,name,profile:key,version:0,defaults:[material],members:[member],
            features:[{area:'reports',ops:['view','sign']}]}})
      }
      const seat=key==='iqc2'?'take':key
      const report=seat==='take'?reference.id:null
      await owner(db=>db.query(`insert into iqc_flow_duty
        (id,seat,site,code_key,report,person,account,binding,role_id,active,valid_from)
        select $1,$2,$3,'env-100',$4,$5,$6,$7,$8,true,clock_timestamp()
        where not exists(select from iqc_flow_duty where seat=$2 and role_id=$8)`,
        [randomUUID(),seat,reference.site,report,person,account,binding,role]))
    }
  })
}
