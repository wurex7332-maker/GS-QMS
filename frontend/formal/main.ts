import { createApp,h,ref,onMounted } from 'vue'
import { ElInput,ElButton } from 'element-plus'
import 'element-plus/theme-chalk/base.css'
import 'element-plus/theme-chalk/el-button.css'
import 'element-plus/theme-chalk/el-input.css'
import 'element-plus/dist/index.css'
import './style.css'
import { paths,statuses,failure } from '../../backend/src/contract.ts'

import Login from './Login.vue'
const auth=()=>location.hash==='#/auth'
const active=auth()
window.addEventListener('hashchange',()=>{if(active!==auth()) location.reload()})
if(active){
  document.title='内网登录 · GS 品质管理系统'
  createApp(Login).mount('#app')
}else createApp({
  setup(){
    const filter=ref('')
    const busy=ref(false)
    const result=ref('')
    const rows=ref<string[]>([])
    async function check(){
      busy.value=true
      result.value='正在检查服务'
      rows.value=[]
      try {
        for(const kind of ['live','ready'] as const){
          const res=await fetch(paths[kind],{cache:'no-store',signal:AbortSignal.timeout(8000)})
          const body:unknown=await res.json()
          if(!res.ok){
            const error=failure.parse(body)
            result.value=error.message+' · 请求编号 '+error.requestId
            return
          }
          statuses[kind].parse(body)
          rows.value.push(kind==='live'?'存活检查通过':'依赖检查通过')
        }
        result.value='服务已就绪'
      } catch {
        result.value='无法确认服务状态，请稍后重新检查'
      } finally { busy.value=false }
    }
    onMounted(check)
    return ()=>[
      h('header',['GS 品质管理系统',h('a',{href:'#/auth',class:'signin-link'},'账号登录')]),
      h('section',[
        h('h1','服务状态'),
        h('p',{role:'status'},result.value),
        h('div',{class:'toolbar'},[
          h(ElInput,{modelValue:filter.value,'onUpdate:modelValue':(v:string)=>filter.value=v,
            placeholder:'筛选检查项',clearable:true}),
          h(ElButton,{type:'primary',loading:busy.value,onClick:check},()=>'重新检查')
        ]),
        h('ul',rows.value.filter(s=>s.includes(filter.value.trim())).map(s=>h('li',s)))
      ])
    ]
  }
}).mount('#app')
