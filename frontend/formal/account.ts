import { computed,ref,shallowRef,onMounted,onUnmounted } from 'vue'
import { authApi,authError,type Command,type Session,type Roster,type Result,type Kind } from '../../backend/src/authContract.ts'
import { pendingAction } from './pending'

type Row=Roster['rows'][number]
const labels={create:'建立账号',enable:'启用',disable:'停用',reset:'重置密码',changePhone:'换号'}
export function useAccount(){
  const mode=ref('accounts')
  const actor=shallowRef<Session>(),directory=shallowRef<Roster>(),selected=shallowRef<Row>()
  const phone=ref(''),password=ref(''),repeat=ref(''),filter=ref(''),error=ref(''),notice=ref('')
  const busy=ref(false),pending=ref(false),ready=ref(false),issued=shallowRef<Result>()
  const action=ref<Command['action']>('create'),basis=ref<Command['basis']>()
  const confirmedBy=ref(''),effective=ref(''),cover=ref<Command['cover']>()
  const channel=new BroadcastChannel('qms.session')
  let generation=0
  const rows=computed(()=>directory.value?.rows.filter(r=>
    [r.name,r.masked,r.external,r.org].some(s=>s?.includes(filter.value.trim())))??[])
  const officers=computed(()=>directory.value?.officers.filter(o=>o.kind===basis.value)??[])
  const verifying=computed(()=>['reset','changePhone'].includes(action.value))
  const needsPhone=computed(()=>['changePhone','create'].includes(action.value))
  const approval=computed(()=>['quality','departure'].includes(basis.value??''))
  function clear(){
    generation++
    mode.value='accounts'
    actor.value=directory.value=selected.value=issued.value=undefined
    pending.value=false
    phone.value=password.value=repeat.value=filter.value=error.value=notice.value=confirmedBy.value=effective.value=''
    cover.value=undefined
  }
  // Only the opaque request key survives reload, scoped to this tab and account.
  function tracker(){
    const user=actor.value!
    return pendingAction({
      getItem:k=>history.state?.[k]??null,
      setItem:(k,v)=>history.replaceState({...history.state,[k]:v},''),
      removeItem:k=>{const next={...history.state};delete next[k];history.replaceState(next,'')}
    },user.person+'.'+user.account)
  }
  async function call<K extends Kind>(kind:K,input:unknown={}){
    const route=authApi[kind]
    const parsed=route.input.safeParse(input)
    if(!parsed.success) throw Error('请核对手机号、办理依据和必填项')
    const gen=generation
    const r=await fetch('/api/v1/auth/'+kind,{method:route.method,cache:'no-store',
      signal:AbortSignal.timeout(15000),...(route.method==='POST'?{
        headers:{'Content-Type':'application/json','X-QMS-Client':'web','X-QMS-CSRF':actor.value?.csrf??''},
        body:JSON.stringify(parsed.data)}:{})})
    const data=await r.json()
    if(gen!==generation) throw Error('账号已切换，请重新登录')
    if(!r.ok){
      const e=authError.parse(data)
      if(r.status===401) clear()
      throw Object.assign(Error(e.message+' · '+e.requestId),{status:r.status})
    }
    return route.output.parse(data) as ReturnType<typeof authApi[K]['output']['parse']>
  }
  async function run(work:()=>Promise<void>){
    if(busy.value) return
    busy.value=true
    error.value=notice.value=''
    try{await work()}catch(e){
      error.value=e instanceof Error && 'status' in e ? e.message :
        e instanceof Error && /^请|^两次|^账号/.test(e.message)?e.message:'服务异常，请核对处理结果'
    }finally{busy.value=false;ready.value=true}
  }
  async function refresh(){
    directory.value=undefined
    if(actor.value?.duty){
      pending.value=!!tracker().read()
      directory.value=await call('accounts')
    }
  }
  async function enter(session:Session){
    clear()
    actor.value=session
    await refresh()
  }
  function login(){return run(async()=>{
    const session=await call('login',{phone:phone.value,password:password.value})
    channel.postMessage('changed')
    await enter(session)
  })}
  function change(){return run(async()=>{
    if(password.value!==repeat.value) throw Error('两次密码输入不一致')
    if(password.value.trim().length<15) throw Error('请设置至少 15 位的新密码')
    await call('password',{password:password.value})
    clear()
    channel.postMessage('changed')
    notice.value='密码已更新，请重新登录'
  })}
  function logout(){return run(async()=>{
    await call('logout')
    clear()
    channel.postMessage('changed')
  })}
  function select(row:Row,op:Command['action']){
    action.value=op
    selected.value=row
    issued.value=undefined
    basis.value=verifying.value?undefined:'quality'
    phone.value=confirmedBy.value=effective.value=error.value=notice.value=''
    cover.value=undefined
  }
  function save(){return run(async()=>{
    const row=selected.value!,user=actor.value!
    if(!basis.value) throw Error('请先核实本人并选择办理依据')
    if(approval.value && (!confirmedBy.value||!effective.value)) throw Error('请选择确认人和生效时间')
    if(user.duty==='backup' && !cover.value) throw Error('请选择代办原因')
    const payload={action:action.value,basis:basis.value,person:row.person,account:row.account,version:row.version,
      ...(needsPhone.value?{phone:phone.value}:{}),...(cover.value?{cover:cover.value}:{}),
      ...(approval.value?{confirmedBy:confirmedBy.value,effectiveAt:new Date(effective.value).toISOString()}:{})}
    if(!authApi.manage.input.safeParse({...payload,key:user.epoch+'.'+crypto.randomUUID()}).success)
      throw Error('请核对手机号及办理依据')
    const t=tracker()
    try{
      const r=await t.send('account',user.epoch,payload,async ({operation:_,...body})=>{
        try{return {state:'done' as const,result:await call('manage',body)}}
        catch(e){
          if([400,401,403,409].includes((e as {status:number}).status)) t.rejected({key:body.key,operation:'account'})
          throw e
        }
      })
      issued.value=r.result
      notice.value=labels[r.result.action]+'成功'
      selected.value=undefined
      phone.value=''
      await refresh()
    }finally{pending.value=!!t.read()}
  })}
  function lookup(cancel=false){return run(async()=>{
    const r=await tracker().lookup(async ({key})=>{
      const data=await call(cancel?'cancel':'receipt',{key})
      if('void' in data) return {state:'void' as const}
      return 'unknown' in data?{state:'unknown' as const}:{state:'done' as const,data}
    })
    if(r.state==='unknown') throw Error('请稍后再查，尚未确认提交结果')
    selected.value=undefined
    notice.value=r.state==='void'?'未提交的请求已作废':labels[r.data.action]+'已完成 · '+r.data.requestId+'。未收到临时密码时请核实后重置。'
    await refresh()
  })}
  channel.onmessage=()=>{clear();notice.value='其他页面已切换登录状态，请刷新核对'}
  function restored(e:PageTransitionEvent){if(e.persisted){clear();location.reload()}}
  onMounted(()=>{
    window.addEventListener('pageshow',restored)
    void run(async()=>{
      try{await enter(await call('session'))}
      catch(e){if((e as {status:number}).status!==401) throw e}
    })
  })
  onUnmounted(()=>{channel.close();window.removeEventListener('pageshow',restored)})
  return {call,mode,actor,selected,directory,clear,phone,password,repeat,filter,error,notice,busy,pending,ready,issued,labels,
    action,basis,confirmedBy,effective,cover,rows,officers,verifying,needsPhone,approval,login,
    change,logout,select,save,lookup,reload:()=>run(refresh)}
}
