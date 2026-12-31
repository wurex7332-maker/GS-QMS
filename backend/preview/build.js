import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {copyFileSync,cpSync,readdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {backend,workspace,checkedTree,guard,read,folder,sha,version} from './paths.js'
import {workbench,inspection} from '../../tools/acceptance/hooks.mjs'

export function identity(loc,rev){
  return '提前试用 · '+loc.name.toUpperCase()+' · '+(loc.name==='iqc'?'FLOW-01':'QE-04')+
    ' · '+rev.commit.slice(0,7)+' / '+rev.source.slice(0,8)
}
export function fingerprint(path){
  checkedTree(path)
  const files=readdirSync(path,{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
    .map(e=>join(e.parentPath,e.name).slice(path.length+1)).sort()
  return sha(JSON.stringify(files.map(f=>[f,sha(read(join(path,f)))])))
}
export function loadModule(loc,path){
  return import(pathToFileURL(join(loc.build,'backend',path+'.js')).href)
}
export async function compile(loc,rev){
  const {build}=await import('../../frontend/node_modules/vite/dist/node/index.js')
  const output=folder(join(loc.build,'frontend','formal','dist'),true)
  const server=folder(join(loc.build,'backend'),true)
  const root=join(workspace,'frontend','formal')
  const dist=join(server,'dist')
  execFileSync(process.execPath,[join(backend,'node_modules/typescript/bin/tsc'),'--outDir',dist],
    {cwd:backend,windowsHide:true,stdio:'pipe'})
  cpSync(join(backend,'migrations'),join(server,'migrations'),{recursive:true})
  const helper=folder(join(server,'integration'),true)
  for(const name of ['browserAcceptance','browserPasses','devices','browserUi','loginPicker']){
    copyFileSync(join(backend,'integration',name+'.js'),join(helper,name+'.js'))
  }
  // Only the separate test build gets the existing switch hooks and a visible version.
  await build({root,logLevel:'error',envDir:false,publicDir:false,
    build:{outDir:output,emptyOutDir:false},plugins:[{
      name:'module-preview',enforce:'pre',
      transform(source,id){
        if(!id.endsWith('.vue'))return
        const text=source.replaceAll('\r\n','\n')
        if(resolve(id)===join(root,'Workbench.vue'))return workbench(text,true)
        if(resolve(id)===join(root,'PaperDialog.vue'))return inspection(text)
      }
    }]})
  const index=join(output,'index.html')
  const label=identity(loc,rev)
  const banner='<aside style="position:fixed;bottom:3px;left:6px;z-index:3000;background:#123350;color:white;font:12px/20px system-ui;padding:0 8px;border-radius:4px;pointer-events:none">'+label+'</aside>'
  writeFileSync(index,read(index,'utf8').replace('</body>',banner+'</body>'))
  const manifest={}
  for(const name of ['index.html',...readdirSync(join(output,'assets')).map(n=>'assets/'+n)]){
    manifest[name]=sha(read(join(output,name)))
  }
  writeFileSync(join(dist,'assets.json'),JSON.stringify(manifest))
  guard(version().source===rev.source&&version().commit===rev.commit,'构建期间版本变化')
  return {hash:fingerprint(loc.build),index:manifest['index.html']}
}
