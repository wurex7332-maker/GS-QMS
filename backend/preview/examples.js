import {randomUUID} from 'node:crypto'
import {signExamples} from './signExamples.js'
import {flowExamples} from './flowExamples.js'
import {verificationExamples} from './verificationExamples.js'
import {qeExamples} from './qeExamples.js'
import {owner} from './cluster.js'
import {guard} from './paths.js'
import {loadModule} from './build.js'

// Only at initial setup, through the same login and business routes as the UI.
export async function examples(loc,s,config){
  const done=await owner(loc,s,async db=>(await db.query(
    'select exists(select from iqc_calendar) calendar,exists(select from iqc_revision) template,exists(select from qe_project) project')).rows[0])
  const {buildApp}=await loadModule(loc,'dist/main')
  const {app}=await buildApp(config)
  const host='127.0.0.1:'+s.port
  async function as(key,fn){
    const {phone,pw}=s.logins[key]
    const headers={host,origin:'https://'+host,'x-qms-client':'web'}
    async function post(kind,payload={}){
      const response=await app.inject({method:'POST',url:'/api/v1/auth/'+kind,payload,headers})
      guard(response.statusCode===200,'试用样例校验未通过 '+kind+' '+response.statusCode)
      const body=response.json()
      if(kind==='login'){
        headers.cookie=[response.headers['set-cookie']].flat()[0].split(';')[0]
        headers['x-qms-csrf']=body.csrf
      }
      return body
    }
    const actor=await post('login',{phone,password:pw})
    try{return await fn(post,()=>actor.epoch+'.'+randomUUID())}
    finally{await post('logout')}
  }
  try{
    if(!done.calendar)await as('leader',async(post,key)=>{
      const {today}=await post('paperHome')
      const day=i=>new Date(Date.parse(today)+i*86400000).toISOString().slice(0,10)
      await post('paperCalendar',{key:key(),expected:0,plan:{from:day(-2),to:day(365),
        week:[0,1,2,3,4,5,6],on:[],off:[],notice:'虚构样例日历'}})
    })
    if(!done.template)await as('iqc',async(post,key)=>{
      await post('templatePublish',{key:key(),mode:'new',code:'ENV-100',name:'试用轴',basis:'图纸',drawing:'DW-100',revision:'A',
        version:0,copy:null,reason:'',verified:true,points:[{kind:'尺寸',no:'01',name:'跳动',original:'≤0.02',
          low:'',high:'0.02',unit:'mm',tool:'DG',readingMode:'数值测量',spec:'',previous:null,match:'new'}]})
    })
    // Only the new IQC manual preview receives the IN-05 reading examples.
    // Disposable ENV-01 isolation trials retain their empty business baseline.
    if(loc.name==='iqc'&&!loc.trial){
      const use=fn=>owner(loc,s,fn)
      const seeded=await use(async db=>(await db.query('select 1 from iqc_reading_feed limit 1')).rowCount)
      if(!seeded){
        const {installReadings}=await import('../integration/partSamples.js')
        await as('iqc',(post,key)=>installReadings(use,loc.files,post,key,'ENV-100'))
      }
      await flowExamples(s,as,use)
      const {emptyDraft}=await loadModule(loc,'dist/draftContract')
      await as('iqc',(post,key)=>signExamples(use,post,key,emptyDraft))
    }
    if(!done.project)await as('qe',async(post,key)=>{
      await post('qeCreate',{key:key(),project:{name:'试用线轮',group:'试用一组',spec:'05',lead:s.people.qe,
        assist:[s.people.qe2],engineer:'项目工程',categories:['组装','结构检查'],models:[{name:'甲'}],
        phases:['FOT','TR','SS','量产'].map(name=>({name,target:null}))}})
    })
    if(loc.name==='qe'&&!loc.trial){
      await qeExamples(s,as)
      await verificationExamples(s,as)
    }
  }finally{await app.close()}
}
