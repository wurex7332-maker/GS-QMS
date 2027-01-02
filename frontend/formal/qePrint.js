export function groups(widths,fixed){
  const repeat=widths.slice(0,fixed).map((_,i)=>i)
  const columns=[[...repeat]]
  const head=repeat.reduce((sum,i)=>sum+widths[i],0)
  let used=head
  for(let i=fixed;i<widths.length;i++){
    if(used+widths[i]>165&&columns.at(-1).length>fixed){
      columns.push([...repeat]);used=head
    }
    columns.at(-1).push(i);used+=widths[i]
  }
  return columns
}

// Paginate in the print document using its actual column widths and font.
// Split an oversized record at character boundaries, repeating its identifiers.
export function printPages(doc,table,stamp){
  const make=(parent,tag,text='')=>{
    const node=doc.createElement(tag)
    node.textContent=text;parent.append(node)
    return node
  }
  const {widths,titles,values}=table
  const fixed=titles[2]==='措施序号'?3:2
  const sets=groups(widths,fixed),footers=[]
  doc.title=stamp.project+' · 问题点跟进台账'
  make(doc.head,'style',`
    @page{size:A4 landscape;margin:10mm}
    *{box-sizing:border-box}body{margin:0;color:#142e47;font:9pt/1.38 "Microsoft YaHei UI",sans-serif}
    section{width:275mm;height:187mm;position:relative;break-after:page}
    section:last-child{break-after:auto}
    table{width:100%;border-collapse:collapse;table-layout:fixed}
    th,td{border:.22mm solid #93a8bf;padding:1.4mm;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all}
    th{background:#e5eff8;print-color-adjust:exact}
    .title{background:white;text-align:left;font-size:11pt;border:0;padding:0 0 2mm}
    footer{position:absolute;bottom:0;right:0;font-size:8pt}
  `)
  for(const [n,indices] of sets.entries()){
    let body,limit
    function next(){
      const section=make(doc.body,'section'),t=make(section,'table')
      const total=indices.reduce((s,k)=>s+widths[k],0),cols=make(t,'colgroup')
      for(const k of indices)make(cols,'col').style.width=100*widths[k]/total+'%'
      const head=make(t,'thead')
      const title=make(make(head,'tr'),'th',doc.title+'　'+stamp.dataVersion.slice(0,8)+'　列组 '+(n+1)+' / '+sets.length)
      title.colSpan=indices.length;title.className='title'
      const labels=make(head,'tr')
      for(const k of indices)make(labels,'th',titles[k])
      body=make(t,'tbody')
      footers.push(make(section,'footer'))
      limit=section.getBoundingClientRect().bottom-30
    }
    next()
    for(const row of values){
      let rest=indices.map(i=>Array.from(row[i])),continuation=false
      for(;;){
        const line=make(body,'tr')
        const carry=Array.from(row[1]).slice(0,36).join('')+'（续）'
        const cells=indices.map((_,i)=>make(line,'td',i===0&&continuation?row[0]+'（续）':
          i===1&&continuation&&!rest[i].length?carry:rest[i].join('')))
        const fits=()=>line.getBoundingClientRect().bottom<=limit
        if(fits())break
        if(line.previousElementSibling){line.remove();next();continue}
        let low=0,high=Math.max(...rest.map(v=>v.length))
        const fit=count=>cells.forEach((cell,i)=>{
          if(!i||i===2&&fixed===3)return
          const text=rest[i].slice(0,count).join('')
          cell.textContent=i===1&&!text?carry:text
        })
        while(low<high){
          const mid=Math.ceil((low+high)/2)
          fit(mid)
          if(fits())low=mid
          else high=mid-1
        }
        if(!low)throw Error('列标题或内容过长，请调整列宽后重试。')
        fit(low)
        rest=rest.map((s,i)=>!i||i===2&&fixed===3?s:s.slice(low))
        continuation=true;next()
      }
    }
  }
  footers.forEach((f,i)=>{f.textContent='第 '+(i+1)+' 页 / 共 '+footers.length+' 页'})
}
export function preparePrint(table,stamp){
  const frame=document.createElement('iframe')
  frame.title='QE 台账 A4 打印'
  frame.style.cssText='position:fixed;left:-4000px;top:0;width:1100px;height:780px;border:0'
  document.body.append(frame)
  function close(){frame.remove()}
  try{printPages(frame.contentDocument,table,stamp)}
  catch(e){close();throw e}
  return {close,print(){
    frame.contentWindow.addEventListener('afterprint',close,{once:true})
    try{frame.contentWindow.print()}catch(e){close();throw e}
  }}
}
