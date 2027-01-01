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
      f={value,mask:'0'.repeat(value.length),history:new Map()}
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
    // A native undo can restore original characters. Only restore known
    // provenance, never treat an unknown undo snapshot as newly typed text.
    let mask=f.history.get(value)??'0'.repeat(value.length)
    if(inputType!=='historyUndo'&&inputType!=='historyRedo'){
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
    }
    if(f.history.size>=100)f.history.delete(f.history.keys().next().value)
    f.history.set(f.value,f.mask)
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
