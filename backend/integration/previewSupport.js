import assert from 'node:assert/strict'
import {expect} from '../../frontend/node_modules/playwright/test.mjs'
import {confirmBrowser} from './browserApproval.js'
import {labels} from './loginPicker.js'
import {origin} from '../preview/instance.js'
import {owner} from '../preview/cluster.js'

const button=(p,name)=>p.getByRole('button',{name,exact:true})
const click=(p,name)=>button(p,name).click()
const field=(p,name)=>p.getByLabel(name,{exact:true})
const picker=p=>p.getByRole('combobox',{name:'模拟账号'})
const url=x=>origin(x.s)+'/#/auth'
const query=(x,sql,args)=>owner(x.loc,x.s,async db=>(await db.query(sql,args)).rows)
async function pair(p,x){
  await p.goto(url(x))
  await expect(p.getByText(/提前试用/)).toContainText(x.loc.name.toUpperCase())
  await click(p,'启用本机测试账号')
  const note=p.getByText(/本机确认码 [A-F0-9]{8}/)
  confirmBrowser(x.loc.dir,(await note.innerText()).match(/[A-F0-9]{8}/)[0])
  await expect(picker(p)).toBeVisible()
}
async function choose(p,k,first=false){
  await click(p,first?'选择角色':'切换账号')
  await click(p.getByRole('dialog',{name:'切换测试账号'}),labels[k])
}
async function login(p,x,k,first=false){
  const reply=p.waitForResponse(r=>r.url()===origin(x.s)+'/api/v1/auth/login')
  reply.catch(()=>{})
  await choose(p,k,first)
  if(first){
    await expect(p.getByText('已填入，请点击登录')).toBeVisible()
    assert.ok(await p.getByPlaceholder('请输入手机号').inputValue()===x.s.logins[k].phone)
    assert.ok((await p.getByPlaceholder('请输入密码').inputValue()).startsWith('qs-test-'))
    await click(p,'登录')
  }
  const r=await reply
  assert.equal(r.status(),200)
  assert.ok((await r.json()).person===x.s.people[k])
  await expect(button(p,'切换账号')).toBeVisible()
}

export {button,click,field,picker,url,query,pair,choose,login}
