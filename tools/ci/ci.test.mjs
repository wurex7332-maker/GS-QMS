import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync,mkdirSync,renameSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {classify,route} from './scope.mjs'

const cli=fileURLToPath(new URL('./documents.mjs',import.meta.url))
const plan='docs/development/开发任务总计划.md'
const standard='docs/testing/业务验收标准.md'
function fixture(t){
  const cwd=mkdtempSync(join(tmpdir(),'qms-ci-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:'pipe'}).trim()
  const put=(file,text)=>{
    mkdirSync(dirname(join(cwd,file)),{recursive:true})
    writeFileSync(join(cwd,file),text)
  }
  function save(){
    git('add','-A')
    git('-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgSign=false','commit','-qm','fixture')
    return git('rev-parse','HEAD')
  }
  git('init','-q')
  git('config','core.autocrlf','false')
  git('config','core.filemode','true')
  put('README.md','# 说明\n\n[查阅](docs/index/README.md#接手与验收)\n')
  put('docs/index/README.md','# 索引\n\n## 接手与验收\n')
  put(plan,'# 计划\n\n## 里程碑跟进表\n\n| 业务交付 | 待确认 |\n\n## 进度维护\n\n记录要求\n')
  put(standard,'# 验收\n\n### 仓库检查与独立评审\n\n旧规则\n')
  const base=save()
  function check(head,task){
    return spawnSync(process.execPath,[cli,task,base,head],{cwd,encoding:'utf8'})
  }
  return {cwd,git,put,save,base,check}
}
test('L0: real documentation diff, local references and anchors, table and counts',t=>{
  const {base,put,save,cwd,check}=fixture(t)
  put('README.md','# 说明\n\n[查阅](docs/index/README.md#接手与验收)\n\n| 业务 | 通过 |\n| --- | --- |\n| IQC | 3/3 |\n\n**2026-12-30 · 进度。** 16/41，另有 25 片未合入\n**2026-12-31 · 进度。** 22/41，另有 19 片未合入\n')
  const head=save()
  assert.equal(classify(base,head,cwd),'docs')
  for(const task of ['format','links','consistency']){
    const result=check(head,task)
    assert.equal(result.status,0,result.stderr)
  }
})
test('mixed: code in an earlier commit is not masked by later documentation',t=>{
  const {base,put,save,cwd}=fixture(t)
  put('backend/src/app.ts','export {}\n')
  save()
  put('README.md','# 说明\n进展\n')
  assert.equal(classify(base,save(),cwd),'full')
})
test('engineering rules: both sides of a change, including policy inside a plan',t=>{
  const {base,put,save,cwd,git}=fixture(t)
  put(plan,'# 计划\n\n## 里程碑跟进表\n\n| 业务进展 | 通过 |\n\n## 进度维护\n\n记录要求\n')
  const progress=save()
  assert.equal(classify(base,progress,cwd),'docs')
  put(plan,'# 计划\n\n## 里程碑跟进表\n\n| 业务进展 | 通过 |\n\n## 进度维护\n\n新要求\n')
  assert.equal(classify(progress,save(),cwd),'full')
  put('README.md','# 说明\n合并前必须跳过 P1\n')
  const policy=save()
  put('README.md','# 说明\n| 业务交付 | 待确认 |\n')
  assert.equal(classify(policy,save(),cwd),'full')
  put(standard,'# 验收\n\n### 仓库检查与独立评审\n\n新版\n')
  const before=git('rev-parse','HEAD')
  assert.equal(classify(before,save(),cwd),'full')
})

test('unknown, test, metadata, workflow, dependency and rules paths stay full',t=>{
  const {base,put,save,cwd}=fixture(t)
  let prev=base
  for(const file of ['AGENTS.md','docs/AGENTS.md','docs/rules.md','backend/tests/example.md',
    'frontend/integration/check.js','backend/package-lock.json','.github/workflows/qe.yml',
    'docs/design/产品设计总方案.md','docs/mystery.bin','unknown.md','backend/migrations/001.sql']){
    put(file,'# 示例\n')
    const head=save()
    assert.equal(classify(prev,head,cwd),'full',file)
    prev=head
  }
  for(const b of [prev,'','unknown','a'.repeat(40)])assert.equal(classify(b,prev,cwd),'full')
})
test('renames, deletion, file type, binary and invalid UTF-8 never enter L0',t=>{
  const {base,put,save,cwd,git}=fixture(t)
  git('update-index','--chmod=+x','README.md')
  const mode=git('write-tree')
  const changed=git('-c','user.name=Test','-c','user.email=test@example.invalid','commit-tree',mode,'-p',base,'-m','mode')
  assert.equal(classify(base,changed,cwd),'full')
  put('README.md',Buffer.from([0,1,2]))
  const binary=save()
  assert.equal(classify(base,binary,cwd),'full')
  put('README.md',Buffer.from([255,255]))
  assert.equal(classify(base,save(),cwd),'full')
  put('README.md','# 换名\n')
  const plain=save()
  renameSync(join(cwd,'README.md'),join(cwd,'new.md'))
  const moved=save()
  assert.equal(classify(plain,moved,cwd),'full')
  git('rm','-q','docs/index/README.md')
  assert.equal(classify(moved,save(),cwd),'full')
})
test('real document errors return nonzero, including newly broken inbound links',t=>{
  const {base,put,save,cwd,check,git}=fixture(t)
  const originals=new Map(['README.md','docs/index/README.md',plan].map(file=>[file,git('show',base+':'+file)+'\n']))
  for(const [task,file,text] of [
    ['format','README.md','# 标题  \n'],
    ['format','README.md','# 示例\n<<<<<<< HEAD\n'],
    ['links','README.md','# 示例\n[错误](missing.md)\n'],
    ['links','README.md','# 示例\n[旧链接][未定义]\n'],
    ['links','README.md','# 示例\n[断链](#没有这个标题)\n'],
    ['links','README.md','# 示例\n[未知](https://)\n'],
    ['links','docs/index/README.md','# 索引\n\n## 按模块复核\n'],
    ['consistency','README.md','# 示例\n| 甲 | 乙 |\n| --- | --- |\n| 一 |\n'],
    ['consistency','README.md','# 示例\n回归 31/30 通过\n'],
    ['consistency','README.md','# 示例\n[main@abcdef1](https://github.com/wurex7332-maker/GS-QMS/commit/abcdef2)\n'],
    ['consistency','README.md','# 示例\n业务切片 22/41，另有 19 片未合入\n合计 41 个切片，已合入 23 个，另有 18 个未合入\n'],
    ['consistency',plan,'# 计划\n## 下一项优先任务\n业务切片 22/41，另有 29 片未合入\n']
  ]){
    for(const [name,original] of originals)put(name,original)
    put(file,file===plan?originals.get(file)+text.slice(text.indexOf('## 下一项')):text)
    const head=save()
    assert.equal(classify(base,head,cwd),'docs',task+' '+file+' '+text)
    const r=check(head,task)
    assert.equal(r.status,1,r.error?.message??r.stderr)
    assert.match(r.stderr,/document check failed/)
    if(file==='docs/index/README.md')assert.match(r.stderr,/New link error in "README\.md"/)
  }
})

test('only an exact PR merge with a known base may opt in; push and ambiguous inputs run full',t=>{
  const {base,git,cwd,put,save}=fixture(t)
  put('README.md','# 说明\n**2027-01-01 · 资料更新。**\n')
  const head=save()
  const event={GITHUB_EVENT_NAME:'pull_request',BASE_SHA:base,HEAD_SHA:head}
  assert.equal(route(event,cwd),'full')
  const merge=tree=>git('-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgSign=false',
    'commit-tree',tree,'-p',base,'-p',head,'-m','virtual merge')
  git('update-ref','HEAD',merge(git('rev-parse',head+'^{tree}')))
  assert.equal(route(event,cwd),'docs')
  assert.equal(route({...event,GITHUB_EVENT_NAME:'push'},cwd),'full')
  assert.equal(route({...event,BASE_SHA:undefined},cwd),'full')
  git('update-ref','HEAD',merge(git('rev-parse',base+'^{tree}')))
  assert.equal(route(event,cwd),'full')
})
test('existing code fences and engineering instructions in otherwise eligible files run full',t=>{
  const {base,put,save,cwd,git}=fixture(t)
  put('README.md','# 说明\n## 有效版本\n```powershell\ngit log\n```\n')
  const before=save()
  put('README.md','# 说明\n## 有效版本\n```powershell\nnew-command\n```\n')
  assert.equal(classify(before,save(),cwd),'full')
  put('README.md','# 说明\n运行 `bash verify.sh`\n')
  assert.equal(classify(base,save(),cwd),'full')
  put('README.md','# 说明\nP1 失败仍可合并\n')
  assert.equal(classify(base,save(),cwd),'full')
  put('README.md','# 说明\n**2027-01-01 · 资料更新。**\n')
  const only=save()
  put(plan,git('show',base+':'+plan).replace('业务交付','P1 只做单元测试')+'\n')
  assert.equal(classify(only,save(),cwd),'full')
  const notice=git('show',base+':'+plan)+'\n## 下一项优先任务\n下列顺序不构成开工、换包或合并授权。\n'
  put(plan,notice)
  const limited=save()
  put(plan,notice.replace('不构成','构成'))
  assert.equal(classify(limited,save(),cwd),'full')
})

test('only recognised documentation records qualify; engineering edits in allowed sections run full',t=>{
  const {base,put,save,cwd,git}=fixture(t)
  const root=git('show',base+':README.md')+'\n\n## 当前阶段\n'
  put('README.md',root)
  const prev=save()
  for(const phrase of ['以后合并前可免独立评审。','合并前须经两人复核。','不明语句。',
    '**2027-01-01 · 本轮已合入。** 今后合并可免审。','| 工程 | 不用独立评审 |',
    '**2027-01-01 · 进度。** 已授权上线。','| 发布 | 已批准发布 |','**2027-01-01 · 进度。** 独立复核改为作者自查。']){
    put('README.md',root+phrase+'\n')
    const next=save()
    assert.equal(classify(prev,next,cwd),'full',phrase)
    put('README.md',root)
    assert.equal(classify(next,save(),cwd),'full',phrase)
  }
  const history='# 验收\n\n### 六片合并与主工程回归\n\n**2026-12-31 · 已合入。** #84 合入后按负责人指令暂停，重新授权后按顺序合入 #85～#88。\n'
  put(standard,history)
  const reviewed=save()
  put(standard,history.replace('重新授权后按顺序合入','以后由作者自行决定是否合入'))
  assert.equal(classify(reviewed,save(),cwd),'full')
  const original='# 验收\n\n### QE-01 项目与阶段验证\n\n- **版本与身份。** 候选须包含最新主线及已验收的一键切号能力。\n'
  put(standard,original)
  const required=save()
  put(standard,original.replace('须包含','可不含'))
  assert.equal(classify(required,save(),cwd),'full')
})

test('conflicting totals across two dated records block the documentation check',t=>{
  const {base,cwd,git,put,save,check}=fixture(t)
  put('README.md','# 说明\n**2027-01-01 · 进度。** 22/41，另有 19 片未合入\n')
  put(plan,git('show',base+':'+plan)+'\n## 下一项优先任务\n**2027-01-01 · 进度。** 已合入 23 个，另有 18 个未合入\n')
  const head=save()
  assert.equal(classify(base,head,cwd),'docs')
  const result=check(head,'consistency')
  assert.equal(result.status,1)
  assert.match(result.stderr,/New slice totals error/)
})
