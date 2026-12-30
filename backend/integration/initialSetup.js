import {inspectionSetup} from './inspectionSetup.js'
import {authApi,authError} from '../dist/authContract.js'

export async function initialSetup(t){
  const x=await inspectionSetup(t)
  const {accounts:[a,b,c,d],query,post,key,admin,quality}=x
  await query("insert into iqc_site values ('A','收货甲厂'),('B','收货乙厂')")
  const configure=role=>post('configureRoleV4',{role:{defaults:[],...role},key:key(),confirmedBy:quality,reviewed:false},admin)
  for(const u of [a,b,c,d]){
    await query("insert into iqc_site_role values ('A',$1)",[u.role.id])
    const ops=u===c?['view','paperStart','calendar','takeDraft','transferDraft']:u===d?['view']:['view','inspect','takeDraft']
    const features=[{area:'ledger',ops},u.role.features[1],{area:'reports',ops:['view']}]
    const role={...u.role,features}
    const result=await configure(role)
    u.role={...role,version:result.version}
  }
  const {today}=await post('paperHome',{},a.session)
  const day=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10)
  await post('paperCalendar',{expected:0,plan:{from:day(-2),to:day(90),week:[0,1,2,3,4,5,6],on:[],off:[],notice:'虚构日历'},key:key()},c.session)
  async function start(u,number,supplier='虚构甲',code='NEW'){
    const {template}=await post('paperChoices',{site:'A',code},u.session)
    const paper={site:'A',number,code,lot:'批号相同',quantity:600,received:today,template:template?.id??null,supplier,supplierId:null}
    return (await post('paperStart',{key:key(),paper},u.session)).id
  }
  async function call(u,kind,input={}){
    const r=await x.app.inject({method:'POST',url:'/api/v1/auth/'+kind,payload:input,
      headers:{host:new URL(x.origin).host,origin:x.origin,'x-qms-client':'web',...u.session}})
    if(r.statusCode!==200){
      const problem=authError.parse(r.json())
      throw Object.assign(Error(kind+' '+problem.code),{authStatus:r.statusCode,requestId:problem.requestId})
    }
    return authApi[kind].output.parse(r.json())
  }
  return {...x,call,start,configure,a,b,c,d}
}
