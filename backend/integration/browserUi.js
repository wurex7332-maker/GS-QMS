// Serialized only by the local HTTPS harness. No phone, password or device
// secret in the script. The private key remains a non-extractable CryptoKey.
// Only the acceptance page installs this gate. Keep the real QMS request,
// cancellation signal, schema validation and response. Never read its credentials.
export function sessionGate(send,locks,report,freeze=work=>work()){
  const lockName='qms-accept-transition'
  let current
  function begin(check){
    report('')
    current?.cancel()
    const done=Promise.withResolvers()
    const intent={state:'guard',until:Date.now()+30000,check,done:done.promise,
      cancel(){
        if(current===intent)current=undefined
        clearTimeout(timer)
        done.resolve()
      },
      ready(){return current===intent&&intent.state==='confirmed'&&Date.now()<intent.until},
      submit(){
        if(!intent.ready())return false
        clearTimeout(timer)
        intent.state='submit'
        return true
      }}
    const timer=setTimeout(()=>{
      report('切换已过期，请重新选择账号')
      intent.cancel()
    },30000)
    current=intent
    return intent
  }
  function request(url,options){
    const logout=url==='/api/v1/auth/logout'
    if(options?.method!=='POST'||(!logout&&url!=='/api/v1/auth/login'))return send(url,options)
    const intent=current
    if(!logout&&intent?.state==='submit'){
      intent.state='sent'
      // The lock acquired for logout still protects this one sign-in.
      return send(url,options).finally(intent.cancel)
    }
    if(!locks)return send(url,options)
    if(!intent)report('')
    const result=Promise.withResolvers()
    locks.request(lockName,{ifAvailable:true},async lock=>{
      if(!lock){
        report('正在切换账号，请稍后再试')
        throw Error('login in progress')
      }
      if(!logout||!intent)return send(url,options)
      return freeze(async()=>{
        if(intent.state!=='guard'||!await intent.check()||current!==intent||Date.now()>=intent.until){
          report('未切换账号，请检查其他标签页或重新选择')
          throw Error('switch cancelled')
        }
        intent.state='exiting'
        const response=await send(url,options)
        if(current!==intent)return response
        const receipt=response.status===200&&!response.redirected&&await response.clone().json().catch(()=>null)
        if(receipt?.done===true&&Object.keys(receipt).length===1&&Date.now()<intent.until){
          intent.state='confirmed'
          result.resolve(response)
          await intent.done
          return
        }
        intent.cancel()
        report('退出未确认，未切换账号，请刷新核对')
        return response
      })
    }).then(result.resolve,error=>{
      if(logout&&intent&&current===intent){
        intent.cancel()
        report('退出未确认，未切换账号，请刷新核对')
      }
      result.reject(error)
    })
    return result.promise
  }
  return {begin,request}
}

export function browserUi(mount,sessionGate){
  const target=location.origin+'/#/auth'
  const banner=document.getElementById('qms-helper-status')
  if(window!==top)return
  // Each open page holds a shared lease while interactive. A switch queues
  // exclusive access before asking every page to pause and rejoin the queue.
  // A suspended/unresponsive page keeps its lease: fail closed on timeout.
  const lease='qms-accept-interactive'
  const peers=navigator.locks&&new BroadcastChannel(lease)
  let yieldLease
  const switching='正在核对并切换账号，请稍候…'
  function joinQueue(){
    // An existing signed-out form cannot edit business records. Its submit
    // remains guarded by the separate transition lock.
    if(!document.querySelector('.auth-login'))document.body.inert=true
    navigator.locks.request(lease,{mode:'shared'},()=>{
      document.body.inert=false
      if(banner?.textContent===switching)banner.textContent=''
      return new Promise(resolve=>{yieldLease=resolve})
    }).catch(()=>{
      document.body.inert=false
      if(banner)banner.textContent='无法核对窗口状态，请刷新页面'
    })
  }
  function pause(){
    if(!yieldLease)return
    const release=yieldLease
    yieldLease=undefined
    if(banner&&!banner.textContent)banner.textContent=switching
    release()
    joinQueue()
  }
  if(peers){
    peers.onmessage=pause
    joinQueue()
  }
  async function freeze(work){
    const task=navigator.locks.request(lease,{signal:AbortSignal.timeout(5000)},work)
    peers.postMessage('pause')
    pause()
    return task
  }
  const gate=sessionGate(window.fetch.bind(window),navigator.locks,message=>{
    if(banner)banner.textContent=message
  },freeze)
  window.fetch=gate.request
  // Existing receipts belong to an account and can outlive their editor.
  // Read only the keys; never pass pending data to another user.
  const receipts=()=>Object.keys(history.state??{}).filter(k=>
    /^(role\.|qms\.(assign|pending)\.)/.test(k)&&history.state[k])
  gate.pending=async()=>{
    if(!receipts().length)return false
    const response=await fetch('/api/v1/auth/session',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)})
    if(!response.ok)throw Error('session unavailable')
    const {account}=await response.json()
    if(!account)throw Error('session unavailable')
    return receipts().some(k=>k.split('.').includes(account))
  }
  const page=crypto.randomUUID()
  // Track editors for the lifetime of the document, including outages,
  // pairing retries and revocation. A sign-in replaces the shared cookie.
  const editorLock='qms-accept-admin-'+page
  let release
  function protectEditors(){
    if(!navigator.locks)return
    const editing=document.querySelector('.auth-head,.inspection,[data-qe-editing],.el-overlay:not([style*="display: none"]) [role="dialog"]')
    const waiting=receipts().length&&document.querySelector('.desk-bar,[data-qms-exit]')
    if(!editing&&!waiting){release?.();release=undefined;return}
    if(!release){
      const held=new Promise(done=>{release=done})
      navigator.locks.request(editorLock,()=>held).catch(()=>{release=undefined})
    }
  }
  // A manual login can also replace the shared QMS session while an
  // authorization check is offline. Do not allow it to discard another tab.
  let resubmitting=false,verifying=false
  document.addEventListener('submit',async e=>{
    const form=e.target
    if(dispose||resubmitting||!navigator.locks||!form.matches('.auth-login .login-form form')||
       !form.querySelector('input[autocomplete="current-password"]'))return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(verifying)return
    verifying=true
    try{
      const {held,pending}=await navigator.locks.query()
      if([...held,...pending].some(l=>l.name.startsWith('qms-accept-admin-')&&l.name!==editorLock)){
        if(banner)banner.textContent='其他标签页正在管理账号或办理业务，请先保存并返回工作台。'
        return
      }
      if(!form.isConnected||!locationOK())return
      if(banner)banner.textContent=''
      resubmitting=true
      form.requestSubmit()
    }catch{if(banner)banner.textContent='无法核对其他标签页，请重试'}
    finally{verifying=resubmitting=false}
  },true)
  const signal='qms.acceptance.changed'
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(signal):null
  const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
  async function database(mode,value){
    const wait=req=>new Promise((ok,no)=>{
      req.onsuccess=()=>ok(req.result)
      req.onerror=()=>no(req.error)
      req.onblocked=()=>no(Error('blocked'))
    })
    const open=indexedDB.open('gs-qms-acceptance',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('devices')
    const db=await wait(open)
    try{
      return await new Promise((ok,no)=>{
        const tx=db.transaction('devices',mode==='get'?'readonly':'readwrite')
        const store=tx.objectStore('devices')
        const req=mode==='get'?store.get('current'):mode==='save'?store.put(value,'current'):store.delete('current')
        tx.oncomplete=()=>ok(req.result)
        tx.onabort=()=>no(tx.error)
      })
    }finally{db.close()}
  }
  async function request(action,data){
    const response=await fetch('/_accept/'+action,{method:'POST',cache:'no-store',redirect:'error',
      headers:{'content-type':'application/json','x-qms-client':'web'},body:JSON.stringify({...data,page}),
      signal:AbortSignal.timeout(12000)})
    const result=await response.json()
    if(!response.ok||result.error)throw Error(result.error||'本机确认失败')
    return result
  }
  async function signed(device,action,params={}){
    const {id,privateKey}=device
    const {nonce}=await request('challenge',{id})
    const message=JSON.stringify([location.origin,id,page,nonce,action,params.key??null,params.sequence??null])
    const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,new TextEncoder().encode(message))
    return request(action,{...params,id,nonce,signature:encode(sig)})
  }
  let box,dispose,working=false,revision=0,message=''
  const locationOK=()=>location.href===target
  function detach(){
    revision++
    paired=undefined
    dispose?.()
    dispose=undefined
    box?.remove()
    box=undefined
  }
  function reset(reason=''){
    detach()
    message=reason
    void sync()
  }
  function describe(e){
    if(e?.message?.includes('撤销')||e?.message?.includes('过期')||e?.message?.includes('授权记录'))return e.message
    if(e?.name==='TypeError'||e?.name==='TimeoutError')return '验收服务暂不可用，请重试或手动登录'
    return '无法恢复设备授权，请检查浏览器存储并重新启用，或手动登录'
  }
  let paired
  async function refreshStatus(){
    const d=paired
    if(!d||!dispose||!locationOK())return
    try{await signed(d,'resume')}
    catch(e){if(d===paired)reset(describe(e))}
  }
  function start(device,reply){
    paired=device
    let sequence=reply.sequence
    box?.remove()
    box=undefined
    message=''
    async function forget(){
      try{
        await signed(device,'forget')
        await database('delete')
        channel?.postMessage('revoked')
        reset('已撤销本机验收授权，可手动登录或重新启用')
      }catch(e){
        if(banner)banner.textContent='撤销未确认，请重试或用本机撤销工具核对'
      }
    }
    async function pick(_,key,requestId){
      if(!locationOK())return false
      let result
      try{result=await signed(device,'issue',{key,sequence:++sequence})}
      catch(e){
        const current=document.querySelector('#qms-local-account')
        if(current?.dataset.pending===requestId)reset(describe(e))
        return false
      }
      const picker=document.querySelector('#qms-local-account')
      if(!locationOK()||picker?.value!==key||picker.dataset.pending!==requestId)return false
      const form=picker.closest('form')
      const user=form?.querySelector('input[autocomplete="username"]')
      const field=form?.querySelector('input[autocomplete="current-password"]')
      if(!user||user.value||field?.type!=='password'||field.value)return false
      for(const [input,value] of [[user,result.phone],[field,result.password]]){
        input.value=value
        input.dispatchEvent(new Event('input',{bubbles:true}))
      }
      return true
    }
    dispose=mount({target,choices:reply.choices,editorLock,gate},pick,forget)
  }
  const host=()=>document.querySelector('[data-qms-entry],.auth-login .login-form form:has(input[autocomplete="current-password"]),.desk-bar,.auth-head,.join-top,.inspection .back-row')
  async function sync(){
    if(!locationOK()){
      const text=location.hash==='#/auth'?'请使用固定的本机验收地址，去掉额外参数':''
      if(banner&&banner.textContent!==text)banner.textContent=text
      return
    }
    if(dispose||working||box?.isConnected)return
    const area=host()
    if(!area){
      if(banner&&!banner.textContent)banner.textContent='等待登录页或工作台，若未恢复请刷新'
      return
    }
    if(banner)banner.textContent=''
    const rev=revision
    working=true
    try{
      const device=await database('get')
      if(device&&!message){
        const reply=await signed(device,'resume')
        if(rev===revision&&locationOK())start(device,reply)
      }
    }catch(e){message=describe(e)}
    finally{working=false}
    if(rev!==revision||!area.isConnected){void sync();return}
    if(dispose||!locationOK())return
    const panel=box=document.createElement('div')
    panel.style.cssText='margin:4px 0 10px;font-size:13px;color:#506780;line-height:1.7'
    const button=document.createElement('button')
    button.type='button'
    button.textContent='启用本机测试账号'
    button.style.cssText='color:#087868;font-size:14px;background:#e3f5f1;border:none;border-radius:5px;padding:6px 10px;cursor:pointer'
    const status=document.createElement('div')
    status.setAttribute('role','status')
    status.textContent=message||'首次使用请在本机确认，可直接手动登录'
    panel.append(button,status)
    if(message){
      const retry=document.createElement('button')
      retry.type='button'
      retry.textContent='重试恢复'
      retry.onclick=()=>reset()
      panel.append(retry)
    }
    if(area.tagName==='FORM')area.prepend(panel)
    else area.append(panel)
    button.onclick=async event=>{
      if(!event.isTrusted||button.disabled)return
      button.disabled=true
      try{
        const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
        const publicKey=encode(await crypto.subtle.exportKey('spki',pair.publicKey))
        const {id,code}=await request('begin',{publicKey})
        status.textContent='本机确认码 '+code+' · 请在「确认内置浏览器」中输入，2 分钟内有效。'
        const end=Date.now()+120000
        while(Date.now()<end&&panel.isConnected&&locationOK()){
          const result=await request('check',{id})
          if(!panel.isConnected||!locationOK())return
          if(result.approved){
            const device={id,privateKey:pair.privateKey}
            await database('save',device)
            channel?.postMessage('paired')
            reset()
            return
          }
          await new Promise(done=>setTimeout(done,1200))
        }
        status.textContent='确认已超时，请重新启用。'
      }catch(e){status.textContent=describe(e)}
      finally{button.disabled=false}
    }
  }
  if(channel)channel.onmessage=()=>reset()
  new MutationObserver(protectEditors).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['style','data-qe-editing']})
  protectEditors()
  new MutationObserver(sync).observe(document,{childList:true,subtree:true})
  window.addEventListener('hashchange',()=>reset())
  window.addEventListener('focus',refreshStatus)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshStatus()})
  window.addEventListener('online',()=>{if(!dispose)reset();else void refreshStatus()})
  window.addEventListener('pageshow',e=>{if(e.persisted)reset()})
  void sync()
}
