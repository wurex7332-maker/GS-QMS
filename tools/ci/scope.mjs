import {execFileSync} from 'node:child_process'
import {appendFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

// Only named documentation and business sections can opt in. New paths need review.
const plan='docs/development/开发任务总计划.md'
const record='docs/testing/业务验收标准.md'
const areas=new Map([
  ['README.md',/^(?:当前阶段|有效版本)?$/],
  ['docs/index/README.md',/^(?:接手与验收|按模块复核)?$/],
  [plan,/^(?:(?:里程碑跟进表|下一项优先任务|七阶段交付与验收)$|阶段 [345][ 　])/],
  [record,/^(?:(?:IN|QE|FLOW)-\d+\s|六片集中验收$|六片合并与主工程回归$)/]
])
// Constrain mixed-purpose files by section. Inspect old and new lines, including
// removals. Unrecognised engineering text and executable examples stay full.
const engineering=/agents\.md|\.github\/|qms-d10|timeout-minutes|工作流|分支保护|工程规则|门禁|时限|超时上限|(?:工程|开发|测试|评审|检查|合并|触发)(?:规范|规则|策略|要求|门槛|条件|流程)|总表更新|自动化测试|持续集成/iu
const permission=/(?:合并|开工|换包|发布|上线|部署|推送|接入|切换)(?:授权|许可)|(?:授权|批准|许可)(?:合并|开工|换包|发布|上线|部署|推送|接入|切换)/u
const directive=/(?<!无)跳过|豁免|绕过|强推|直推|放宽|有权合并|可直接合并|(?:禁止|调整|允许|取消|只需|无需|不用|不必|不再|必须|才可|才能|改为|不得|省略|忽略|禁用|仍可)[^。！？；]{0,25}(?:合并|测试|评审|审批|检查|断言|CI|P[01])|(?:合并|评审|审批|测试|断言|检查|CI|P[01])[^。！？；]{0,25}(?:禁止|必须|才可|才能|改为|不得|允许|无需|不再|只做|取消|仍可|省略|强制|作废)/iu
const automation=/\b(?:P[01]|CI|actions|workflow|merge|npm|npx|node|git|bash|pwsh|powershell|skip|bypass|timeout|allow|require|must)\b/iu
const commands=/`([^`\n]*)`/g
const code=/^(?: {4}|\t| {0,3}(?:~~~|`{3}|<(?!<<<<<<)|---$|\$ ))/
export function git(cwd,...args){
  const buf=execFileSync('git',['--no-replace-objects','-c','core.quotepath=false',...args],
    {cwd,stdio:'pipe',maxBuffer:8*1024*1024})
  return new TextDecoder('utf-8',{fatal:true}).decode(buf)
}
export function range(base,head,cwd){
  if(![base,head].every(id=>typeof id==='string'&&/^[0-9a-f]{40}$/.test(id))||base===head)throw Error('range')
  const raw=git(cwd,'diff','--no-ext-diff','--no-textconv','--no-renames','--raw','-z',base,head)
  const parts=raw.split('\0')
  if(parts.pop()!==''||!parts.length||parts.length%2)throw Error('diff')
  const result=[]
  for(let i=0;i<parts.length;i+=2){
    const path=parts[i+1]
    if(!areas.has(path)||!/^:100644 100644 [a-f0-9]+ [a-f0-9]+ M$/.test(parts[i]))throw Error('scope')
    result.push(path)
  }
  return result
}
function safeSections(text,path){
  let heading='',block=''
  return text.split('\n').map(line=>{
    line=line.replace(/\r$/,'')
    const fence=line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if(block){
      if(fence?.[0]===block[0]&&fence.length>=block.length&&line.trim()===fence)block=''
      return false
    }
    if(fence){block=fence;return false}
    const title=/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(line)
    if(title)heading=title[1].length===1?'':title[2]
    if(!areas.get(path).test(heading)||engineering.test(line)||permission.test(line)||directive.test(line)||code.test(line))return false
    if(path===plan&&heading!=='下一项优先任务'&&line.trim()&&!line.startsWith('|'))return false
    // Only strip historical run labels. A command, directive or policy change stays full.
    let plain=line.replace(/https?:\/\/[^)\s]*/g,'').replace(/\bCI (?:配套|和环境修复)单列/g,'')
    if(path===record){
      if(/^\| (?:切片及 PR|\[.*#\d+\])/.test(plain))
        plain=plain.replace(/最新 CI |CI-\d+|P0、P1 通过/g,'')
      if(/^\*\*(?:版本与验证|合并后专项)。\*\*/.test(plain)&&/\d+\/\d+/.test(plain)&&/通过/.test(plain))
        plain=plain.replace(/两端运行 `node --test --test-concurrency=1`，/g,'')
          .replace(/P[01] \d+\/\d+|（含 P0）|(?:前端|后端|两端) P[01](?=[，、])|CI (?=与独立复审)/g,'')
    }
    return !automation.test(plain)&&![...plain.matchAll(commands)].some(([,span])=>
      !/^\d+\/\d+$/.test(span)&&/[/\\]|\.(?:js|ts|vue|yaml|yml|sh|ps1|sql)$|^[a-z][\w-]*\s+/i.test(span))
  })
}
function inScope(cwd,base,head,path){
  const sides=[base,head].map(id=>{
    const text=git(cwd,'show',id+':'+path)
    if(text.includes('\0'))throw Error('binary')
    return safeSections(text,path)
  })
  const patch=git(cwd,'diff','--no-ext-diff','--no-textconv','--no-color','--no-renames','--text','-U0',base,head,'--',path)
  const hunks=[...patch.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)]
  return hunks.length>0&&hunks.every(h=>sides.every((lines,i)=>{
    const start=Number(h[1+2*i])-1,count=Number(h[2+2*i]??1)
    if(!count)return true
    return start>=0&&start+count<=lines.length&&lines.slice(start,start+count).every(Boolean)
  }))
}
export function classify(base,head,cwd=process.cwd()){
  try{
    const files=range(base,head,cwd)
    if(git(cwd,'merge-base',base,head).trim()!==base)return 'full'
    if(files.every(path=>inScope(cwd,base,head,path)))return 'docs'
  }catch{ /* Missing history, unrecognised modes or unreadable diff require full testing. */ }
  return 'full'
}
export function route(env,cwd=process.cwd()){
  const {GITHUB_EVENT_NAME:event,BASE_SHA:base,HEAD_SHA:head}=env
  if(event!=='pull_request'||classify(base,head,cwd)!=='docs')return 'full'
  try{
    if(git(cwd,'show','-s','--format=%P','HEAD').trim()===base+' '+head&&
       git(cwd,'rev-parse','HEAD^{tree}').trim()===git(cwd,'rev-parse',head+'^{tree}').trim())return 'docs'
  }catch{ /* A synthetic merge that cannot be verified never opts in. */ }
  return 'full'
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const mode=route(process.env)
  console.log(mode==='docs'?'L0 · documentation checks only':'Full P0 and P1')
  appendFileSync(process.env.GITHUB_OUTPUT,'mode='+mode+'\n')
}
