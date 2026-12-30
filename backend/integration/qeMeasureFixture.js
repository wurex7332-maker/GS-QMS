import {qeFixture} from './qeFixture.js'
import {randomUUID} from 'node:crypto'
export const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
export const form={kind:'永久',cause:'定位不足',plan:'增加侧板定位销',due:'2026-12-20',actual:'',note:'',images:[],causeImages:[],noteImages:[]}
export async function measureFixture(t){
  const x=await qeFixture(t)
  const {accounts,people,role,draft,post,save,sample,member,add,query,key}=x
  const [a,b,boss,manager,other]=accounts.map(u=>u.session)
  await save({...role,version:1,features:[role.features[0],{area:'issues',ops:['view','add','edit']}]})
  const {id}=await post('qeCreate',{key:key(),project:draft},a)
  const engineers=[]
  for(const [n,name] of ['工程甲','工程乙'].entries()){
    const person=randomUUID(),phone='1000000002'+n
    await query(`insert into directory_person(person_id,org,external_id,name,batch_id)
      select $1,org,$2,$3,batch_id from directory_person where person_id=$4`,[person,'M'+n,name,people[0]])
    const account=await add(person,phone)
    const seat={...await member(person),limit:['project:'+id]}
    engineers.push({...account,person,phone,name,seat,ref:seat.binding})
  }
  const peRole={...sample(engineers[0].seat),name:'项目工程',profile:'pe',
    features:[{area:'improvement',ops:['view','add','edit']}],members:engineers.map(e=>e.seat)}
  await save(peRole)
  const read=()=>post('issueReadV2',{id},a)
  const book=await read()
  const entry={description:'收线受力时擦碰侧板',grade:'B',category:'组装',models:book.models.map(m=>m.id),
    part:'侧板',code:'SP-012',values:{},images:[image]}
  const issueSave=(change,actor=a,status=200)=>post('issueSave',{key:key(),id,version:1,membersVersion:1,
    stageVersion:1,fieldsVersion:0,change},actor,status)
  const {id:issue}=await issueSave({action:'create',entry})
  const cmd=(expected,change,role='qe')=>({id,issue,ordinal:0,key:key(),role,change,expected,projectVersion:1})
  const send=(c,user=a,status=200)=>post('measureSave',c,user,status)
  const tasks=async user=>(await post('measureTasks',{},user)).items
  const [one,two]=engineers
  return {...x,read,id,issue,cmd,send,issueSave,entry,tasks,a,b,boss,manager,other,peRole,one,two}
}
