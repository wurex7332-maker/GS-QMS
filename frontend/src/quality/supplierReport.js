import {categories} from './samples.js'
import {points,score} from './performance.js'

// 打印与下载共用同一张高分辨率单家报表，不捕获包含其他供应商的看板。
function render({vendor:g,label,coverage,item,weights,compare,priorCoverage}){
  const page=document.createElement('canvas')
  page.width=2100
  page.height=2970
  const ctx=page.getContext('2d')
  ctx.scale(2,2)
  const ink='#143451',muted='#526b80',teal='#087d74'
  function block(x,y,w,h,color){
    ctx.fillStyle=color
    ctx.fillRect(x,y,w,h)
  }
  function text(s,x,y,size=21,color=ink,bold=false,right=false){
    ctx.font=(bold?'bold ':'')+size+'px "Microsoft YaHei",sans-serif'
    ctx.fillStyle=color
    ctx.textAlign=right?'right':'left'
    ctx.fillText(s,x,y)
  }
  block(0,0,1050,1485,'white')
  block(72,73,907,5,teal)
  text('GS QMS     /     IQC 来料品质',72,125,21,teal,true)
  text('模拟数据    ·    仅供评审',978,125,19,muted,false,true)
  text('供应商绩效报告',72,207,44,ink,true)
  text(label,978,205,24,ink,false,true)
  block(72,248,906,189,'#eef5fc')
  text(g.name,100,310,32,ink,true)
  text(g.type+'     /     '+item,100,357,21,muted)
  text('已定案 '+g.n+' 批      未定案 '+g.pending+' 批',100,403,22)
  text('综合得分  /  100',944,306,21,muted,false,true)
  text(points(g.total),944,397,70,teal,true,true)
  text('初检日期覆盖    '+coverage,72,490,21)
  if(compare)text('上月    '+priorCoverage+'      上月得分    '+points(score(g.before,weights))+'      分差    '+g.change,72,533,20,muted)
  text('五项指标',72,610,28,ink,true)
  const cols=[94,417,583,762,952]
  function row(values,y,color,bold){
    values.forEach((v,i)=>text(v,cols[i],y,21,color,bold,i!==0))
  }
  block(72,642,906,66,ink)
  row(['处置结果','批次数','占比','每批分值','得分贡献'],685,'white',true)
  categories.forEach((cat,i)=>{
    const y=708+i*73
    if(i%2===0)block(72,y,906,73,'#f3f7fa')
    row([cat,String(g.counts[i]),g.rates[i],String(weights[i]),points(g.n?g.counts[i]*weights[i]/g.n:null)],y+45,ink)
  })
  block(72,1073,906,2,'#cedde9')
  row(['已定案合计',String(g.n),g.n?'100%':'—','—',points(g.total)],1126,teal,true)
  text('计分说明',72,1212,24,ink,true)
  text('各类批数乘对应分值后相加，除以已定案批数。按原始批数计算后取两位小数。',72,1259,20,muted)
  text('同批只计最新有效结果，未定案单列。检验合格含正常合格与 IQC 接受入库。',72,1300,20,muted)
  text('正常合格 '+(g.counts[0]-g.iqc)+' 批，IQC 接受入库 '+g.iqc+' 批。特采单独统计。',72,1341,20,muted)
  block(72,1380,906,2,'#cedde9')
  text('GS QMS     /     '+g.name,72,1420,18,muted)
  text('1 / 1',978,1420,18,muted,false,true)
  return page
}

// 单页 A4 PDF，只嵌入一张 JPEG，以字节偏移构造交叉引用表。
function singlePagePDF(page){
  const data=atob(page.toDataURL('image/jpeg',0.96).split(',')[1])
  const jpg=Uint8Array.from(data,c=>c.charCodeAt(0))
  const chunks=[],offsets=[]
  let size=0
  function add(bytes){ chunks.push(bytes);size+=bytes.length }
  function object(content){
    offsets.push(size)
    add(offsets.length+' 0 obj\n')
    content.forEach(add)
    add('\nendobj\n')
  }
  add('%PDF-1.4\n')
  object(['<< /Type /Catalog /Pages 2 0 R >>'])
  object(['<< /Type /Pages /Count 1 /Kids [3 0 R] >>'])
  object(['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Sheet 4 0 R >> >> /Contents 5 0 R >>'])
  object(['<< /Type /XObject /Subtype /Image /Width '+page.width+' /Height '+page.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.length+' >>\nstream\n',jpg,'\nendstream'])
  const command='q 595.28 0 0 841.89 0 0 cm /Sheet Do Q'
  object(['<< /Length '+command.length+' >>\nstream\n'+command+'\nendstream'])
  const xref=size
  add('xref\n0 6\n0000000000 65535 f \n')
  offsets.forEach(n=>add(String(n).padStart(10,'0')+' 00000 n \n'))
  add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF')
  return new Blob(chunks,{type:'application/pdf'})
}
export async function exportReport(data,print){
  const page=render(data)
  const name=data.vendor.name+'-'+data.label+'-供应商绩效报告'
  if(print){
    const frame=document.createElement('iframe')
    frame.style='position:fixed;left:-220mm;width:210mm;height:297mm;border:0'
    document.body.append(frame)
    const doc=frame.contentDocument
    doc.title=name
    doc.body.innerHTML='<style>@page{size:A4;margin:0}body{margin:0}img{display:block;width:209.9mm}</style><img alt="供应商绩效报告">'
    const image=doc.querySelector('img')
    image.src=page.toDataURL()
    try{
      await image.decode()
      frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true})
      frame.contentWindow.print()
    }finally{setTimeout(()=>frame.remove(),120000)}
    return
  }
  const link=document.createElement('a')
  link.download=name+'.pdf'
  link.href=URL.createObjectURL(singlePagePDF(page))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
