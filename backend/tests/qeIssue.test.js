import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {issueApi} from '../src/qeIssueContract.ts'
import {columns,checkLayout,similarity,validateEntry} from '../src/qeIssueRules.ts'
import {projectPolicy} from '../src/qePolicy.ts'

test('QE-02 follows the prototype pair threshold, without single-character prompts',()=>{
  assert.equal(similarity('线','线轮'),0)
  assert.equal(similarity('线轮与侧板干涉','线轮和侧板有干涉'),3)
  assert.equal(similarity('主齿轮啮合卡滞','不同现象'),0)
  assert.equal(similarity('AB CD','ａｂＣＤ'),3)
})
test('QE-02 settings never merge business identity with personal visibility',()=>{
  const fields=columns([],[{label:'批次',active:true}])
  const [old]=fields
  assert.throws(()=>columns(fields,[]))
  assert.throws(()=>columns(fields,[old,{label:'批次',active:true}]))
  assert.throws(()=>columns(fields,[{...old,id:randomUUID()}]))
  const off=columns(fields,[{...old,active:false}])
  assert.equal(columns(off,fields)[0].id,old.id)
  assert.throws(()=>checkLayout(fields,[{name:'hidden-internal-field'}]))
  const model=randomUUID()
  const entry={description:'异常',models:[model],category:'组装',values:{[old.id]:'T01'}}
  const p={models:[{id:model}],categories:['组装']}
  validateEntry(p,fields,entry,false)
  assert.throws(()=>validateEntry(p,off,entry,false))
  assert.throws(()=>validateEntry(p,fields,{...entry,description:'　 '},false))
  validateEntry(p,fields,{...entry,description:''},true)
})
test('QE-02 rejects client numbering and distinguishes progress from occurrence data',()=>{
  const cmd={key:randomUUID()+'.'+randomUUID(),id:randomUUID(),version:1,membersVersion:1,stageVersion:1,
    fieldsVersion:0,change:{issue:randomUUID(),expected:1,action:'progress',description:'复测',images:[]}}
  const parse=c=>issueApi.issueSave.input.safeParse(c).success
  assert.ok(parse(cmd))
  for(const change of [{number:2},{ordinal:1},{action:'repeat'},{description:'   '},{actor:randomUUID()}])
    assert.equal(parse({...cmd,change:{...cmd.change,...change}}),false)
})
test('QE-02 one role must carry the scope, project, issue feature and current duty',async()=>{
  const policy=await projectPolicy({query:async()=>({rows:[]})},'user','account')
  const p={id:'a',lead:'other',assist:['user']}
  const project={area:'projects',ops:['view','edit']}
  const issue={area:'issues',ops:['view','edit','add']}
  const role={profile:'qe',features:[project,issue],limit:[],until:null}
  assert.equal(policy.issues(role,p,'edit'),true)
  assert.equal(policy.issues(role,p,'manage'),false)
  for(const r of [{features:[project]},{features:[issue]},{limit:['project:b']},{profile:'supervisor'},
    {until:'2020-01-01T00:00:00Z'},{defaults:['team:elsewhere']}])
    assert.equal(policy.issues({...role,...r},p,'add'),false)
  assert.equal(policy.issues({...role,profile:'manager'},p,'edit'),false)
})
