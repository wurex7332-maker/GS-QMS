import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspectionSetup} from './inspectionSetup.js'
import {chromium,expect} from '../../frontend/node_modules/playwright/test.mjs'

test('IN-01 模板与来料权限隔离、回执撤权及旧客户端保护',async t=>{
  const {accounts:[a,b,c,d],admin,post,create,key,quality}=await inspectionSetup(t)
  const configure=async (u,ops,status=200)=>{
    const role={...u.role,defaults:[],features:ops?[{area:'templates',ops}]:u.role.features.filter(f=>f.area==='ledger')}
    const r=await post('configureRoleV2',{role,key:key(),confirmedBy:quality,reviewed:false},admin,status)
    if(status===200)u.role={...role,version:r.version}
  }
  const inspect=(u,kind,input={},status)=>post(kind,input,u.session,status)
  const d0=create()
  await inspect(a,'templatePublish',d0)
  await configure(b,null)
  assert.equal((await inspect(b,'templateAccess')).read,false)
  await inspect(b,'templateReadV2',{code:d0.code},403)
  await inspect(b,'templatePublish',{...create(),code:'X'},403)
  await configure(a,['view','resolve'],400)
  await configure(c,['resolve'],400)
  await configure(a,['view','raise'])
  await configure(c,['view','resolve'])
  const member=a.role.members[0]
  const mine=await inspect(a,'myAccessV2')
  assert.deepEqual(mine.items.map(r=>[r.area,r.ops,r.count]),[['templates',['view','raise'],1]])
  for(const role of [a.role,undefined]){
    const result=await post('previewAccessV2',{account:member.account,person:member.person,role},admin)
    assert.deepEqual(result.items,mine.items)
  }
  assert.deepEqual((await inspect(a,'workbenchV2')).menu,['templates'])
  assert.deepEqual((await inspect(a,'records',{area:'ledger'})).rows,[])
  const assignment={account:member.account,person:member.person,binding:member.binding,
    changes:[{id:a.role.id,version:a.role.version,wasAssigned:true,assigned:true,until:null}]}
  const preview=await post('previewAssignmentsV2',assignment,admin)
  assert.deepEqual(preview.items,mine.items)
  await post('assignRoles',{...assignment,key:key(),confirmedBy:quality},admin,409)
  const old=(await post('roleOptions',{},admin)).roles.find(r=>r.id===a.role.id)
  assert.deepEqual(old.features,[])
  await post('configureRole',{role:old,key:key(),confirmedBy:quality,reviewed:false},admin,409)
  const issue={key:key(),code:d0.code,note:'版本待核对',issue:null}
  await inspect(c,'templateCheck',issue,403)
  await inspect(d,'templateCheck',issue,403)
  const pending=await inspect(a,'templateCheck',issue)
  const resolution={...issue,key:key(),note:'图纸已核对',issue:pending.id}
  await inspect(a,'templateCheck',resolution,403)
  await inspect(c,'templatePublish',{...create(),code:'X'},403)
  await inspect(c,'templateCheck',resolution)
  for(const [u,cmd] of [[a,issue],[c,resolution]]){
    const ref={key:cmd.key,cancel:false}
    assert.equal((await inspect(u,'templateReceipt',ref)).state,'done')
    await configure(u,['view','maintain'])
    await inspect(u,'templateCheck',cmd,403)
    await inspect(u,'templateReceipt',ref,403)
    await inspect(u,'templateReceipt',{...ref,cancel:true},403)
  }
  const change={...create(),code:'X'}
  await inspect(a,'templatePublish',change)
  await configure(a,['view','raise'])
  await inspect(a,'templateReceipt',{key:change.key,cancel:false},403)
  await inspect(a,'templatePublish',change,403)
  await inspect(a,'templateListV2')
  await configure(a,['view'])
  assert.equal((await inspect(a,'templateReadV2',{code:'X'})).raise,false)
})

test('IN-01 角色管理独立勾选、权限预览、仅模板组长核实与个人权限表',async t=>{
  const {accounts:[a,,c],origin,primary,pw,cleanups,post,admin,create,key}=await inspectionSetup(t)
  const data=create()
  await post('templatePublish',data,a.session)
  await post('templateCheck',{code:data.code,key:key(),issue:null,note:'图号不清'},a.session)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  cleanups.unshift(()=>browser.close())
  const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:768}})
  p.setDefaultTimeout(12000)
  const press=name=>p.getByRole('button',{name,exact:true}).click()
  const login=async (phone,password)=>{
    await p.getByPlaceholder('请输入手机号').fill(phone)
    await p.getByPlaceholder('请输入密码').fill(password)
    await press('登录')
    await expect(p.getByRole('button',{name:'退出登录'})).toBeVisible()
  }
  await p.goto(origin+'/#/auth')
  await login(primary,pw)
  await press('账号管理')
  await press('角色管理')
  await press(a.role.name)
  const box=label=>p.getByRole('checkbox',{name:'检验模板 · '+label,exact:true})
  await expect(box('核实来源歧义')).toHaveCount(0)
  await press(c.role.name)
  await expect(box('核实来源歧义')).toBeChecked()
  const row=p.locator('.feature').filter({hasText:'检验模板'})
  await row.getByText('查看',{exact:true}).click()
  await expect(row.locator('.is-checked.el-checkbox')).toHaveCount(0)
  await row.getByText('核实来源歧义',{exact:true}).click()
  await expect(box('查看')).toBeChecked()
  await p.locator('.feature').filter({hasText:'来料台账'}).getByText('查看',{exact:true}).click()
  await press('数据范围')
  await expect(p.locator('.role-preview')).toContainText('核实来源歧义')
  await press('保存配置')
  await p.getByText('请选择确认人',{exact:true}).click()
  await p.getByRole('option',{name:'测试3'}).click()
  await press('确认保存')
  await expect(p.getByText('授权已保存',{exact:true})).toBeVisible()
  const stored=await post('roleOptionsV2',{},admin)
  assert.deepEqual(stored.roles.find(r=>r.id===c.role.id).features,[{area:'templates',ops:['view','resolve']}])
  await press('退出登录')
  await login(c.number,c.pass)
  await press('我的权限')
  const details=p.getByRole('dialog',{name:'我的权限'})
  await expect(details).toContainText('检验模板')
  await expect(details).toContainText('核实来源歧义')
  await expect(details).not.toContainText('来料台账')
  await expect(details).not.toContainText('新建、编辑、复制')
  await p.keyboard.press('Escape')
  await press('检验模板管理')
  await expect(p.getByLabel('模板品名')).toBeDisabled()
  await press('查看来源歧义')
  await p.getByPlaceholder('填写核实依据、受控编号和版本').fill('核对受控图纸 A 版')
  await press('确认核实依据')
  await expect(p.getByText('来源核实记录（2）',{exact:true})).toBeVisible()
  await expect(p.getByRole('button',{name:'核对变更'})).toHaveCount(0)
})
