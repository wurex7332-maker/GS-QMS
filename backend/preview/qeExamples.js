import {guard} from './paths.js'

// Initial QE-03 example only. The original template and all its accounts
// are retained. Re-entry after an interrupted bootstrap uses the same keys.
export async function qeExamples(s,as){
  const roleName='QE 试用 · 本项目改善'
  const project=await as('qe',async post=>{
    const {rows}=await post('qeProjects')
    guard(rows.length===1&&rows[0].project.lead===s.people.qe&&rows[0].project.assist.includes(s.people.qe2))
    return rows[0].project
  })
  const {id}=project
  const key=n=>s.epoch+'.'+id.slice(0,-4)+String(n).padStart(4,'0')
  const members=await as('admin',async post=>{
    const {roles,people,managers}=await post('roleOptionsV4')
    guard(managers.some(m=>m.person===s.people.manager))
    const members=['pe','purchase'].map(k=>{
      const found=people.filter(a=>a.person===s.people[k])
      guard(found.length===1)
      const {account,person,binding}=found[0]
      guard(person!==s.people.admin&&roles.every(r=>!r.members.some(m=>m.person===person)||
        r.profile==='pe'||k==='purchase'&&r.profile==='purchase'))
      return {account,person,binding,limit:['project:'+id],until:null}
    })
    guard(members[0].person!==members[1].person)
    const role={id:project.id,name:roleName,version:0,profile:'pe',defaults:['project:'+id],
      members,features:[{area:'improvement',ops:['view','add','edit']}]}
    await post('configureRoleV4',{role,reviewed:false,key:key(1),confirmedBy:s.people.manager})
    return members
  })
  await as('qe',async post=>{
    const {items}=await post('measureOwners',{id})
    guard(members.every(m=>items.some(o=>o.ref===m.binding)))
    const ref=n=>({ref:members[n].binding})
    const issue=async(n,description,part)=>{
      const entry={description,part,grade:'B',code:'DEMO-0'+n,category:'组装',
        models:project.models.map(m=>m.id),images:[],values:{}}
      const r=await post('issueSave',{id,version:1,membersVersion:1,stageVersion:1,fieldsVersion:0,
        key:key(10*n),change:{action:'create',entry}})
      return (expected,change)=>post('measureSave',{id,issue:r.id,ordinal:0,role:'qe',
        expected,projectVersion:1,key:key(10*n+expected),change})
    }
    const adjust=await issue(1,'收线受力时，线轮擦碰侧板','侧板')
    const inputs={note:'',images:[],causeImages:[],noteImages:[]}
    await adjust(1,{action:'save',owner:ref(1),category:'设计',form:{...inputs,
      kind:'临时',cause:'装配间隙不稳定',plan:'逐件复核装配间隙',due:'2026-12-16',actual:'2026-12-15',note:'已全检 30 件'}})
    await adjust(2,{action:'save',owner:ref(0),form:{...inputs,
      kind:'永久',cause:'侧板定位不足',plan:'增加侧板定位销',due:'2026-12-20',actual:''}})
    const assign=await issue(2,'摇臂回位缓慢','回位弹簧')
    await assign(1,{action:'assign',owner:ref(0)})
  })
}
