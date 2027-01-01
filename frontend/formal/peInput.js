const textFields={cause:'原因分析',plan:'改善措施',note:'完成备注'}
const choices={kind:'对策类型',due:'预计完成日期',actual:'实际完成日期'}
const photos={causeImages:'原因图片',images:'对策图片',noteImages:'完成图片'}

// Only track the three editable textareas, for the lifetime of the current
// draft. The browser supplies UTF-16 selection offsets (including for IME).
export function trackInput(){
  const fields=new Map()
  function before({target}){
    const label=target.getAttribute('aria-label')
    if(!Object.values(textFields).includes(label))return
    const {value,selectionStart:start,selectionEnd:end}=target
    let f=fields.get(label)
    if(!f||f.value!==value){
      f={value,mask:'0'.repeat(value.length),undo:[],redo:[]}
      fields.set(label,f)
    }
    f.selection={start,end}
  }
  function input({target,inputType,data}){
    const f=fields.get(target.getAttribute('aria-label'))
    if(!f||!f.selection)return
    const {value,selectionStart:cursor}=target
    const {start,end}=f.selection
    f.selection=null
    // Identical values can have different origins. Walk the undo/redo
    // stacks in order, including edits the browser coalesced into one undo.
    const back=inputType==='historyUndo'
    if(back||inputType==='historyRedo'){
      const from=back?f.undo:f.redo,to=back?f.redo:f.undo
      while(from.length){
        to.push({value:f.value,mask:f.mask})
        Object.assign(f,from.pop())
        if(f.value===value)return
      }
      // Out of retained history: do not redisplay unverified text.
      to.length=0
      f.value=value
      f.mask='0'.repeat(value.length)
      return
    }
    if(value===f.value)return
    if(f.undo.length>=100)f.undo.shift()
    f.undo.push({value:f.value,mask:f.mask})
    f.redo.length=0
    let mask='0'.repeat(value.length)
    const removed=f.value.length-value.length
    let at=start,until=end
    if(inputType?.startsWith('delete')){
      at=cursor;until=cursor+removed
    }else if(data!=null&&value.slice(cursor-data.length,cursor)===data){
      at=cursor-data.length;until=cursor+removed
    }
    const size=until-at-removed
    if(at>=0&&until>=at&&until<=f.value.length&&size>=0&&
      value.slice(0,at)===f.value.slice(0,at)&&value.slice(at+size)===f.value.slice(until)){
      mask=f.mask.slice(0,at)+'1'.repeat(size)+f.mask.slice(until)
    }
    f.value=value
    f.mask=mask
  }
  function review(baseline,{form,delay}){
    const input=[]
    for(const [k,label] of Object.entries(textFields)){
      if(form[k]===baseline[k])continue
      const f=fields.get(label)
      const text=!baseline[k]?form[k]:f?.value===form[k]
        ?form[k].split('').filter((_,i)=>f.mask[i]==='1').join(''):''
      if(text)input.push({label,text})
    }
    for(const [k,label] of Object.entries(choices)){
      if(form[k]&&form[k]!==baseline[k])input.push({label,text:form[k]})
    }
    if(delay)input.push({label:'延期原因',text:delay})
    for(const [k,label] of Object.entries(photos)){
      const images=form[k].filter(v=>v.startsWith('data:image/png;base64,')&&!baseline[k].includes(v))
      if(images.length)input.push({label,images})
    }
    return input
  }
  return {before,input,review,clear:()=>fields.clear()}
}
