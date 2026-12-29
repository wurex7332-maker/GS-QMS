import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {inspectionSetup} from './inspectionSetup.js'
import {transaction} from '../dist/data.js'
import {recoverDraftFiles} from '../dist/draftService.js'
import {lockRequest} from '../dist/operations.js'
import {handleInitial,recoverInitialFiles} from '../dist/initialService.js'
import {initialApi} from '../dist/initialContract.js'

// Only disposable fixtures invoke the independent service before route integration.
// Get the actor from the normal QMS session. Never accept an identity from a test payload.
export async function initialSetup(t){
  const x=await inspectionSetup(t)
  const {accounts:[a,b,c,d],db,query,post,key,admin,quality}=x
  await query(await readFile(new URL('initial-design.sql',import.meta.url),'utf8'))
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
    const r=await x.app.inject({method:'GET',url:'/api/v1/auth/session',headers:{host:new URL(x.origin).host,...u.session}})
    assert.equal(r.statusCode,200)
    const client=await db.connect(db.target,'qms_run')
    const created=[]
    try{
      return await transaction(client,async()=>{
        await lockRequest(client,['auth','administration'])
        const res=await handleInitial(client,r.json(),kind,input,randomUUID(),db.files,created)
        return initialApi[kind]?initialApi[kind].output.parse(res):res
      })
    }catch(error){
      if(created.length)await (kind==='initialSubmit'?recoverInitialFiles:recoverDraftFiles)(client,db.files,created)
      throw error
    }finally{await client.end()}
  }
  return {...x,call,start,configure,a,b,c,d}
}
