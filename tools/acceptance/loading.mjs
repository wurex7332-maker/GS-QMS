import assert from 'node:assert/strict'
import {isBuiltin,registerHooks} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {realpathSync} from 'node:fs'
import {hash} from 'node:crypto'
import {inside} from './release.mjs'

// The supervisor also uses common maintenance tools. Restrict only imports
// originating in the business package or in its own dependency graph.
const guards=new Map()
function guardImports({pkg,lib,digest}){
  const prior=guards.get(pkg)
  if(prior){
    assert.equal(prior.digest,digest,'禁止复用不同版本的模块缓存')
    return prior.loaded
  }
  const loaded=new Set()
  const local=p=>inside(pkg,p)||inside(lib,p)
  registerHooks({resolve(name,context,next){
    const result=next(name,context)
    if(!context.parentURL?.startsWith('file:')||isBuiltin(result.url))return result
    if(!local(fileURLToPath(context.parentURL)))return result
    assert(result.url.startsWith('file:'),'禁止运行目录以外的模块')
    const path=realpathSync(fileURLToPath(result.url))
    assert(local(path),'运行时检测到外部依赖')
    loaded.add(path)
    return result
  }})
  guards.set(pkg,{digest,loaded})
  return loaded
}

// A worker starts a separate JS environment. Verify the real parser and
// renderer together without reading a user's workbook, DB or attachments.
async function workerProbe(get){
  const {renderExcel}=await get('dist/qeOutputService')
  const {parseSheet}=await get('dist/qeImportParser')
  const make=value=>({titles:['列'],widths:[20],values:[[value]]})
  const stamp={operation:'export',project:'启动验证',cutoff:new Date().toISOString(),dataVersion:'preflight'}
  const {excel}=await renderExcel({stamp,body:{ledger:make('ledger'),history:make('history')}})
  const fileHash=hash('sha256',Buffer.from(excel,'base64'))
  for(const [sheet,word] of ['ledger','history'].entries()){
    const r=await parseSheet({data:excel,fileHash,extension:'xlsx',mapping:{sheet}})
    assert(r.rows.some(row=>row.values.includes(word)),'工作簿往返校验失败')
  }
}

export async function loadRuntime(checked){
  assert(!process.env.NODE_PATH&&!process.env.NODE_OPTIONS,'请清除外部模块加载设置')
  const loaded=guardImports(checked)
  const get=name=>import(pathToFileURL(join(checked.pkg,'backend',name+'.js')).href)
  const {windowsDevices}=await get('integration/windowsDevices')
  const {startBrowserAcceptance}=await get('integration/browserAcceptance')
  const {localApproval,confirmFromConsole}=await get('integration/browserApproval')
  const workers=checked.receipt.migrations.some(m=>m.name==='027_qe_import.sql')
  if(workers)await workerProbe(get)
  assert([...loaded].some(f=>inside(checked.lib,f)),'未取得本版本的依赖加载证据')
  return {windowsDevices,startBrowserAcceptance,localApproval,confirmFromConsole,
    provenance:{digest:checked.digest,entries:checked.receipt.paths,workers,loaded:[...loaded].sort()}}
}
