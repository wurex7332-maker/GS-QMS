import {guard} from './paths.js'

// Only the new module-specific instance. Scope both signers to one fictional project.
export async function verificationExamples(s,as){
  const project=await as('qe',async post=>(await post('qeProjects')).rows[0].project)
  const {id}=project
  const key=n=>s.epoch+'.'+id.slice(0,-4)+'4'+String(n).padStart(3,'0')
  const engineer=await as('admin',async post=>{
    const {roles,people}=await post('roleOptionsV4')
    const members=[s.people.qe,s.people.qe2].map(person=>{
      const entries=people.filter(a=>a.person===person)
      guard(entries.length===1&&roles.some(g=>g.profile==='qe'&&g.members.some(m=>m.person===person)))
      return {person,account:entries[0].account,binding:entries[0].binding,limit:['project:'+id],until:null}
    })
    guard(members[0].person!==members[1].person&&members[0].person===project.lead&&project.assist.includes(members[1].person))
    const role={id:project.phases[0].id,name:'试用 · 本项目验证与结案',version:0,profile:'qe',defaults:['project:'+id],
      members,features:[{area:'projects',ops:['view']},{area:'issues',ops:['view']},{area:'verify',ops:['view','close']}]}
    await post('configureRoleV4',{role,key:key(1),confirmedBy:s.people.manager,reviewed:false})
    const pe=people.filter(a=>a.person===s.people.pe)
    guard(pe.length===1)
    return pe[0].binding
  })
  await as('qe',async post=>{
    for(const [i,description] of ['侧盖轴承松动','摇臂紧固后有异响','摇臂锁紧垫片松动'].entries()){
      const entry={description,part:'侧盖',grade:i?'B':'A',code:'TRIAL-'+i,category:'组装',models:project.models.map(m=>m.id),images:[],values:{}}
      const registered=await post('issueSave',{key:key(10+i),id,version:1,membersVersion:1,stageVersion:1,fieldsVersion:0,
        change:{action:'create',entry}})
      const ref={id,issue:registered.id,ordinal:0,projectVersion:1}
      const result=await post('measureSave',{...ref,role:'qe',key:key(20+i),expected:1,change:{
        action:'save',owner:{ref:engineer},form:{kind:'永久',cause:i?'预紧力过大':'轴承孔偏大',
          plan:i?'调整紧固扭矩':'修正轴承孔尺寸',due:'2026-12-25',actual:'2026-12-24',note:'试样复测',
          images:[],noteImages:[],causeImages:[]}}})
      if(!i)continue
      const signed=await post('verifySave',{...ref,expected:result.version,key:key(30+i),change:{action:'verify',
        target:result.target,verifier:'试制验证员',evidence:i===1?'复测 30 件无异响。':'复测 30 件无松动。',
        result:'有效控制',close:i===2,images:[],next:null}})
      if(i===2)await post('reviewSave',{...ref,expected:signed.version,key:key(42),change:{
        action:'reviewPlan',phase:project.phases[0].id,reason:'抽检下一批样件',images:[]}})
    }
  })
}
