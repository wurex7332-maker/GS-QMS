import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
export default defineConfig({
  publicDir:false,
  envDir:false,
  plugins:[{
    // Vue derives scoped CSS IDs from source bytes. Match the LF acceptance
    // inputs even when an earlier PR has already checked out CRLF on Windows.
    name:'formal-sfc-lines',
    enforce:'pre',
    transform(code,id){
      if(id.replaceAll('\\','/').includes('/frontend/formal/')&&id.endsWith('.vue')&&code.includes('\r')){
        return {code:code.replaceAll('\r\n','\n'),map:null}
      }
    }
  },vue(),{
    name:'formal-imports',
    generateBundle(_,bundle){
      for(const chunk of Object.values(bundle)){
        if(chunk.type!=='chunk') continue
        for(const id of Object.keys(chunk.modules)){
          const path=id.replaceAll('\\','/')
          if(path.includes('/node_modules/') || path.includes('/frontend/formal/') ||
             path.endsWith('/backend/src/contract.ts') || path.endsWith('/backend/src/authContract.ts') || path.endsWith('/backend/src/permission.ts') || path.endsWith('/backend/src/fileContract.ts') || path.endsWith('/backend/src/snapshotContract.ts') || path.startsWith('\0')) continue
          const component=path.split('?')[0]
          // IN-01 shares the validated contract, pure parsers and presentation only.
          if(component.endsWith('/backend/src/flow04Contract.ts')||component.endsWith('/backend/src/flow03Contract.ts')||component.endsWith('/backend/src/flow02Contract.ts')||component.endsWith('/backend/src/flow01Contract.ts')||component.endsWith('/backend/src/initialContract.ts')||component.endsWith('/backend/src/initialReview.ts')||
             component.endsWith('/backend/src/draftContract.ts')||component.endsWith('/backend/src/qeContract.ts')||component.endsWith('/backend/src/qeOutputContract.ts')||component.endsWith('/backend/src/qeImportContract.ts')||component.endsWith('/backend/src/qeVoidContract.ts')||component.endsWith('/backend/src/qeIssueContract.ts')||component.endsWith('/backend/src/inspectionContract.ts')||component.endsWith('/backend/src/paperContract.ts')||
            ['ToolPicker.vue','UnitPicker.vue','TemplateChanges.vue','iqcDialog.js','iqcDialog.css',
             'iqcReading.js','matchPoints.mjs','VisualCheck.vue','VisualPhotos.vue','ComplaintGallery.vue','iqcSampling.js'].some(file=>component.endsWith('/frontend/src/'+file)))continue
          // UI-T06 pure navigation definitions and the original workspace styles only.
          if(['/frontend/src/quality/iqcMenus.js','/frontend/src/quality/quality.css','/frontend/src/qe/desk.css']
            .some(file=>component.endsWith(file))) continue
          if(component.endsWith('/frontend/src/auth/auth.css')||component.endsWith('/frontend/src/auth/roles.css')||component.endsWith('/frontend/src/auth/directoryFile.ts')||
             path.endsWith('/frontend/public/gs.svg?inline')||component.endsWith('/frontend/src/AppFrameLayout.vue')||
             component.endsWith('/frontend/src/quality/IqcNavigation.vue')) continue
          this.error('正式入口不允许引入 '+path)
        }
        if(/QA-IQC-01|GS-1001|模拟身份|\/demos\/|localStorage|sessionStorage/.test(chunk.code))
          this.error('正式构建混入样例或本地存储')
      }
    }
  }]
})
