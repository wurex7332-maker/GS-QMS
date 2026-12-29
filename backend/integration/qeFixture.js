import {randomUUID} from 'node:crypto'
import {setup} from './access.js'

export async function qeFixture(t){
  const x=await setup(t)
  const {user,member,query,sample,add,save}=x
  const people=[user]
  const accounts=[{session:x.session,phone:x.phone,pass:x.pass}]
  for(let i=1;i<5;i++){
    const id=randomUUID(),phone='1000000001'+i
    await query(`insert into directory_person(person_id,org,external_id,name,batch_id)
      select $1,org,$2,$3,batch_id from directory_person where person_id=$4`,[id,'Q'+i,'项目测试'+i,user])
    accounts.push({...await add(id,phone),phone})
    people.push(id)
  }
  const seats=await Promise.all(people.map(id=>member(id)))
  const features=[{area:'projects',ops:['view','add','edit']},{area:'issues',ops:['view']}]
  const role={...sample(seats[0]),profile:'qe',name:'QE 工程师',features,members:[seats[0],seats[1],seats[4]]}
  const supervisor={...sample(seats[2]),profile:'supervisor',name:'品质主管',features}
  await save(role)
  await save(supervisor)
  await save({...sample(seats[3]),profile:'manager',name:'品质经理',features:[{area:'projects',ops:['view']}]})
  const team=randomUUID()
  await query("insert into qe_team_member select $1,'授权测试团队',person from unnest($2::uuid[]) person",[team,people.slice(0,2)])
  await query('insert into qe_team_authority values($1,$2,$3)',[team,supervisor.id,seats[2].binding])
  const draft={name:'星海试制',group:'试制一组',spec:'05',lead:user,assist:[people[1]],engineer:'项目测试4',
    categories:['组装','可靠性测试','客户反馈','结构检查'],models:[{name:'甲'},{name:'乙'}],
    phases:['FOT','TR','SS','量产'].map(name=>({name,target:null}))}
  return {...x,accounts,people,seats,role,supervisor,draft}
}
