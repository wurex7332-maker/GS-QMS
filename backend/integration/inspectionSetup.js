import {randomUUID} from 'node:crypto'
import {setup} from './access.js'

// Only used by isolated P1 and the opt-in local acceptance session.
export async function inspectionSetup(t){
  const env=await setup(t)
  const {query,user,phone,pass,session,member,sample,add}=env
  const save=role=>env.post('configureRoleV2',{role:{defaults:[],...role},reviewed:false,key:env.key(),confirmedBy:env.quality},env.admin)
  const accounts=[]
  for(const [i,name] of ['检验甲','检验乙','组长丙','查阅丁'].entries()){
    const id=i?randomUUID():user
    const number=i?'1000000000'+(5+i):phone
    const site=i===1?'乙厂':'甲厂'
    if(i){
      await query('insert into directory_person(person_id,org,external_id,name,batch_id) select $1,org,$2,$3,batch_id from directory_person where person_id=$4',
        [id,'IN01-'+i,name,user])
    }else await query('update directory_person set name=$1 where person_id=$2',[name,id])
    await query("insert into directory_department values('TEST',$1,null) on conflict do nothing",[site])
    await query('insert into directory_membership(org,person_id,path,original_name,batch_id) select org,person_id,$1,name,batch_id from directory_person where person_id=$2',[site,id])
    const account=i?await add(id,number):{session,pass}
    const role={...sample(await member(id)),profile:i===2?'leader':'iqc',name:site+' · '+name,
      features:[{area:'ledger',ops:i===3?['view']:['view','inspect']},
        {area:'templates',ops:i===3?['view']:['view','maintain','raise',...(i===2?['resolve']:[])]}]}
    await save(role)
    accounts.push({...account,number,name,site,role:{...role,version:1}})
  }
  const point={kind:'尺寸',no:'01',name:'跳动',original:'↗0.02',low:'',high:'0.02',unit:'mm',tool:'DG',
    readingMode:'数值测量',spec:'',previous:null,match:'new'}
  const create=()=>({key:env.key(),mode:'new',code:'IN-100',name:'试验轴',basis:'图纸',drawing:'DW-100',revision:'A',
    version:0,copy:null,reason:'',points:[point],verified:true})
  return {...env,accounts,create,save}
}
