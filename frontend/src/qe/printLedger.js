import {projectLabel,today} from './model.js'

// 横向栏位过多时分组，每组都保留问题编号和描述。
export function columnGroups(widths){
  const groups=[[0,1]]
  let used=widths[0]+widths[1]
  widths.slice(2).forEach((w,n)=>{
    if(used+w>190){
      groups.push([0,1])
      used=widths[0]+widths[1]
    }
    groups.at(-1).push(n+2)
    used+=w
  })
  return groups
}
export function printLedger(p,table){
  const frame=document.createElement('iframe')
  frame.title='QE 台账 A4 打印'
  frame.style.cssText='position:fixed;left:-4000px;top:0;width:1100px;height:780px;border:0'
  document.body.append(frame)
  const doc=frame.contentDocument
  doc.title=projectLabel(p)+'-问题点跟进台账'
  const css=doc.createElement('style')
  css.textContent=`
    @page{size:A4 landscape;margin:11mm 9mm}
    *{box-sizing:border-box}
    body{margin:0;color:#142e47;font:9pt/1.45 "Microsoft YaHei UI",sans-serif}
    table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0}
    table+table{break-before:page}
    thead{display:table-header-group}
    th,td{border:0.25mm solid #7e94a6;padding:2mm 1.4mm;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all}
    th{background:#e5eff8;print-color-adjust:exact}
    .title{font-size:13pt;text-align:left;background:white;border:0;padding:1mm 0 3mm}
    tbody tr{break-inside:avoid}
    td:first-child{text-align:center}
  `
  doc.head.append(css)
  const groups=columnGroups(table.widths)
  for(const [index,cols] of groups.entries()){
    const grid=doc.createElement('table')
    const widths=doc.createElement('colgroup')
    const total=cols.reduce((a,k)=>a+table.widths[k],0)
    for(const k of cols){
      const col=doc.createElement('col')
      col.style.width=table.widths[k]*100/total+'%'
      widths.append(col)
    }
    grid.append(widths)
    const head=grid.createTHead()
    const title=doc.createElement('th')
    title.className='title'
    title.colSpan=cols.length
    title.textContent='问题点跟进台账　'+projectLabel(p)+'　'+today()+'　共 '+table.values.length+' 条'+(groups.length>1?'　栏位组 '+(index+1)+' / '+groups.length:'')
    head.insertRow().append(title)
    const header=head.insertRow()
    for(const k of cols){
      const cell=doc.createElement('th')
      cell.textContent=table.titles[k]
      header.append(cell)
    }
    const body=grid.createTBody()
    for(const row of table.values){
      // 将超长文字拆为续行，避免单个表格行高于整张纸。
      const parts=cols.map(k=>String(row[k]??'').match(/[\s\S]{1,120}/gu)||[''])
      const count=Math.max(...parts.map(a=>a.length))
      for(let n=0;n<count;n++){
        const line=body.insertRow()
        parts.forEach((v,j)=>{line.insertCell().textContent=j===0?v[0]+(n?' 续':''):v[n]||''})
      }
    }
    doc.body.append(grid)
  }
  frame.contentWindow.addEventListener('afterprint',()=>setTimeout(()=>frame.remove(),0),{once:true})
  frame.contentWindow.print()
}
