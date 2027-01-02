import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import vue from '@vitejs/plugin-vue'
import {chromium,expect} from 'playwright/test'
import ExcelJS from 'exceljs'
import {write,utils} from '@e965/xlsx'

// Ephemeral component test only. No QMS connection, upload, credentials or persistent files.
async function harness(t){
  const root=fileURLToPath(new URL('../',import.meta.url))
  const id=root.replaceAll('\\','/')+'preview-fixture.js'
  const fixture={
    name:'qe-import-fixture',
    resolveId(source){if(source==='qe-preview-fixture')return id},
    load(path){
      if(path!==id)return
      return `import {createApp,ref} from 'vue'
        import 'element-plus/dist/index.css'
        import Dialog from './formal/qeImport/QeImportPreview.vue'
        const project={id:'p',version:1,fieldsVersion:1,stageVersion:1,membersVersion:1,
          name:'试制样件',spec:'05',current:1,phases:[{name:'FOT',id:'a'},{name:'TR',id:'b'}],
          models:[{name:'甲',id:'m'}],categories:['组装'],fields:[],responsibilities:['设计'],descriptions:[],day:'2026-12-26'}
        const budget={timeMs:15000,cells:50000,sheets:8,images:5,entries:150,expandedBytes:8388608}
        import {h} from 'vue'
        createApp({setup(){
          const active=ref(true)
          return ()=>active.value?h(Dialog,{project,budget,modelValue:true,'onUpdate:modelValue':v=>active.value=v}):
            h('button',{onClick:()=>active.value=true},'重新预览')
        }}).mount('#app')`
    }
  }
  const result=await build({root,configFile:false,envFile:false,publicDir:false,logLevel:'error',plugins:[vue(),fixture],
    build:{write:false,rollupOptions:{input:'qe-preview-fixture'}}})
  const assets=new Map(result.output.map(a=>['/'+a.fileName,a]))
  const main=result.output.find(a=>a.isEntry)
  const styles=result.output.filter(a=>a.fileName.endsWith('.css')).map(a=>'<link rel="stylesheet" href="/'+a.fileName+'">').join('')
  const server=createServer((req,res)=>{
    const a=assets.get(req.url)
    if(req.url==='/'){
      res.setHeader('Content-Type','text/html;charset=utf-8')
      return res.end(styles+'<div id="app"></div><script type="module" src="/'+main.fileName+'"></script>')
    }
    if(!a){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript')
    res.end(a.code??a.source)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  return 'http://127.0.0.1:'+server.address().port+'/'
}
function make(type){
  const book=utils.book_new()
  utils.book_append_sheet(book,utils.aoa_to_sheet([['样件跟进表'],['编号','问题描述','阶段','根因','对策','实际完成','验证人'],
    ['1','前盖间隙','TR','主轴偏心','调整尺寸','2026-12-22','原验证人甲'],
    ['1.1','旧跟进号','TR'],['2','阶段歧义','FOT/TR'],['3','未知阶段','试制甲'],['4','日期错误','TR','','','2026-02-30']]),'试制')
  return write(book,{bookType:type,type:'buffer',compression:true})
}
test('QE-07 local preview only: real worker, choose, remap, drag, retry and cancel without sending files',async t=>{
  const url=await harness(t)
  const browser=await chromium.launch({channel:process.env.QE_BROWSER||(process.platform==='win32'?'msedge':'chrome')})
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:1440,height:768}})
  const unexpected=[],errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',route=>{
    const req=route.request()
    if(req.method()==='GET'&&req.url().startsWith(url))return route.continue()
    unexpected.push(req.method());return route.abort()
  })
  await p.goto(url)
  const pick=async(name,buffer)=>p.locator('input[type=file]').setInputFiles({name,mimeType:'application/octet-stream',buffer})
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  const text=p.locator('.preview')
  await pick('error.xlsx',Buffer.from('invalid'))
  await expect(text).toContainText('工作簿结构异常')
  await pick('demo.xlsx',make('xlsx'))
  await expect(text).toContainText('候选 1 行 · 跳过 4 行')
  await expect(text).toContainText('旧编号')
  await expect(text).toContainText('实际完成日期无效')
  await expect(text).toContainText('原验证人甲')
  const stamp=p.getByText(/预览摘要 /)
  await expect(stamp).toBeVisible()
  const before=await stamp.innerText()
  await p.getByText('请选择对应阶段',{exact:true}).click()
  await p.getByRole('option',{name:'TR',exact:true}).click()
  await expect(text).toContainText('候选 2 行 · 跳过 3 行')
  await expect(stamp).not.toHaveText(before)
  await expect(stamp).toBeVisible()
  await click('取消');await click('继续编辑')
  await expect(p.getByRole('button',{name:'继续编辑'})).toHaveCount(0)
  await expect(text).toContainText('前盖间隙')
  const transfer=await p.evaluateHandle(bytes=>{
    const t=new DataTransfer()
    t.items.add(new File([new Uint8Array(bytes)],'拖入.xls'));return t
  },[...make('xls')])
  await p.locator('.zone').dispatchEvent('drop',{dataTransfer:transfer})
  await click('继续编辑')
  await expect(p.getByRole('button',{name:'继续编辑'})).toHaveCount(0)
  await expect(text).toContainText('demo.xlsx')
  await expect(text).toContainText('候选 2 行')
  await p.locator('.zone').dispatchEvent('drop',{dataTransfer:transfer})
  await click('放弃修改')
  await transfer.dispose()
  await expect(text).toContainText('旧格式仅识别表格，图片')
  await expect(text).toContainText('候选 1 行 · 跳过 4 行')
  await click('取消')
  await expect(p.getByRole('button',{name:'重新预览'})).toBeVisible()
  await click('重新预览')
  await expect(text).not.toContainText('前盖间隙')
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('带图')
  ws.addRows([['问题描述','问题图'],['侧盖松动'],['异常图片']])
  for(const [i,base64] of ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','YmFk'].entries()){
    ws.addImage(wb.addImage({base64,extension:'png'}),'B'+(i+2)+':B'+(i+2))
  }
  await pick('图片.xlsx',Buffer.from(await wb.xlsx.writeBuffer()))
  await expect(text).toContainText('图片无法解码')
  await expect(p.locator('summary')).toContainText('待核对 1 张')
  await expect(p.locator('details img')).toHaveCount(1)
  await expect(p.locator('details')).toContainText('已关联')
  await click('取消')
  await expect(p.getByRole('button',{name:'重新预览'})).toBeVisible()
  assert.deepEqual(errors,[])
  assert.deepEqual(unexpected,[])
})
