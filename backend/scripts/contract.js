import { z } from 'zod'
import { writeFileSync,readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { failure, paths, statuses, query } from '../src/contract.ts'
import { directoryApi,directoryError } from '../src/directory.ts'

const response = (description,type)=>({
  description,content:{'application/json':{schema:z.toJSONSchema(type)}}
})
const doc = {openapi:'3.1.0',info:{title:'GS-QMS',version:'1.0.0'},paths:{}}
for(const [kind,path] of Object.entries(paths)){
  doc.paths[path]={get:{
    operationId:kind,security:[],parameters:[], 'x-query-schema':z.toJSONSchema(query),
    responses:{200:response(kind,statuses[kind]),400:response('Invalid request',failure),
      ...(kind==='ready'?{503:response('Unavailable',failure)}:{}),
      default:response('Error',failure)}
  }}
}
for(const [name,route] of Object.entries(directoryApi)){
  const body=route.method==='GET'?{'x-query-schema':z.toJSONSchema(route.input)}:
    {requestBody:{required:true,content:{'application/json':{schema:z.toJSONSchema(route.input)}}}}
  doc.paths[route.path]={[route.method.toLowerCase()]:{
    operationId:'directory_'+name,'x-required-permission':'directory.import',
    description:'仅限有目录导入权限的管理员。身份依赖未接入时拒绝访问。',
    ...body,responses:{200:response(name,route.output),default:response('Error',directoryError)}
  }}
}
if(process.argv.includes('--write')) writeFileSync('openapi.json',JSON.stringify(doc,null,2)+'\n')
assert.deepEqual(JSON.parse(readFileSync('openapi.json','utf8')),doc,'OpenAPI drift')
const base = process.env.BASE_SHA
if(base){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'})
  if (git('ls-tree',base,'--','openapi.json')) {
    const old = JSON.parse(git('show',base+':backend/openapi.json'))
    for(const [path,item] of Object.entries(old.paths))
      assert.deepEqual(doc.paths[path],item,'Review compatibility before changing '+path)
  }
}

if(base){
  const modified=execFileSync('git',['diff','--no-renames','--diff-filter=MDT','--name-only',base,'--','migrations/'],{encoding:'utf8'})
  assert.equal(modified,'','Existing migrations must be immutable')
}
