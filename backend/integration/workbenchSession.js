// Isolated interactive acceptance. All users, responsibilities and tasks live in this database only.
import {once} from 'node:events'
import {randomUUID,X509Certificate,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'
import {setup} from './access.js'

export async function prepare(t){
  const x=await setup(t)
  const {user,query,member,sample,save,object,add}=x
  const other=randomUUID()
  await query(`insert into directory_person(person_id,org,external_id,name,batch_id)
    select $1,org,'0005','测试5',batch_id from directory_person where person_id=$2`,[other,user])
  const qePhone='10000000006'
  const qe=await add(other,qePhone)
  const main=await member(user)
  await save({...sample(main,['view','sign']),name:'来料检验岗',profile:'iqc'})
  await save({...sample(main),name:'项目品质岗',profile:'qe',members:[main,await member(other)],
    features:[{area:'reports',ops:['view']},{area:'projects',ops:['view']}]})
  await object({progress:'测试批次 A · 待签核',result:'待核对'},
    {relations:{[user]:{iqc:['own','sign','todo:sign'],qe:['linked']}}})
  await object({progress:'测试批次 B · 已完成',result:'合格'},
    {keys:['supplier:B'],relations:{[other]:{qe:['linked']}}})
  await object({progress:'测试项目 A · 进行中'},{area:'projects',keys:['project:A'],
    relations:{[user]:{qe:['own']},[other]:{qe:['own']}}})
  if(process.env.STAT_PAGES==='1'){
    for(let i=0;i<20;i++)await object({progress:'分页样例 '+String(i+1).padStart(2,'0'),result:'合格'},
      {relations:{[user]:{iqc:['own']}}})
  }
  return {...x,qePhone,qe}
}

// Shared by the interactive desk and the controlled-download browser test.
export async function signIn(p,origin,number,password,name){
  await p.goto(origin+'/#/auth')
  await p.getByPlaceholder('请输入手机号').fill(number)
  await p.getByPlaceholder('请输入密码').fill(password)
  await p.getByRole('button',{name:'登录',exact:true}).click()
  await expect(p.locator('header.desk-bar')).toContainText(name)
  await expect(p.getByRole('heading',{name:'我的工作台'})).toBeVisible()
}

if(import.meta.main){
  let cleanup
  try{
    const {db,cleanups,origin,primary,pw,phone,pass,qePhone,qe}=await prepare({after:f=>{cleanup=f}})
    const cert=new X509Certificate(readFileSync(join(db.root,'cert.pem')))
    const spki=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64')
    const browser=await chromium.launch({headless:false,args:['--ignore-certificate-errors-spki-list='+spki],
      channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
    cleanups.unshift(()=>browser.close())
    const closed=[]
    for(const [number,password,name] of [[primary,pw,'测试0'],[qePhone,qe.pass,'测试5'],[phone,pass,'测试2']]){
      const ctx=await browser.newContext({viewport:null})
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
      const p=await ctx.newPage()
      closed.push(once(p,'close'))
      p.setDefaultTimeout(15000)
      await signIn(p,origin,number,password,name)
      if(number!==primary) await expect(p.getByRole('button',{name:'我的项目',exact:true})).toBeVisible()
      await p.bringToFront()
    }
    console.log('AUTH-03/04 READY',origin+'/#/auth','测试0 账号管理，测试5 单岗，测试2 兼岗。全部关闭时回收。')
    await Promise.all(closed)
  }finally{await cleanup?.()}
}
