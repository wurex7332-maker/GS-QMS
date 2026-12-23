// 仅取 A4 预览的静态表格和本轮本机图片。把排版固化后逐页生成 PDF，避免依赖打印驱动。
const layout=['display','position','top','left','z-index','transform','box-sizing','width','height','grid-template-columns','align-items','justify-content','gap','flex-wrap','font','line-height','text-align','vertical-align','white-space','overflow-wrap','word-break','color','background-color','padding','margin','border','border-top','border-bottom','table-layout','border-collapse','object-fit']
async function render(sheet){
 const copy=sheet.cloneNode(true)
 const nodes=[sheet,...sheet.querySelectorAll('*')]
 const outputs=[copy,...copy.querySelectorAll('*')]
 for(let i=0;i<nodes.length;i++){
   const css=getComputedStyle(nodes[i])
   for(const key of layout)outputs[i].style.setProperty(key,css.getPropertyValue(key))
 }
 copy.style.margin='0'
 const w=sheet.getBoundingClientRect().width
 const h=Math.ceil(sheet.getBoundingClientRect().height)+2
 const xml=new XMLSerializer().serializeToString(copy)
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w*2+'" height="'+h*2+'" viewBox="0 0 '+w+' '+h+'"><foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>'
 const image=new Image()
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
 await image.decode()
 const canvas=document.createElement('canvas')
 canvas.width=1680;canvas.height=2376
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='white'
 ctx.fillRect(0,0,canvas.width,canvas.height)
 const scale=Math.min(186*8/w,269*8/h)
 ctx.drawImage(image,96,96,w*scale,h*scale)
 return new Uint8Array(await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob.arrayBuffer()):reject(Error('PDF 图片生成失败')),'image/jpeg',.94)))
}

// 复用供应商报告的 A4 JPEG 输出方式，按页记录对象与字节偏移。
export async function savePaperPDF(root,title){
 const pages=Array.from(root.children)
 if(!pages.length)throw Error('没有可输出的页面')
 const chunks=[],offsets=[]
 let length=0
 function add(value){chunks.push(value);length+=value.length}
 function object(...items){
  offsets.push(length)
  add(offsets.length+' 0 obj\n')
  items.forEach(add)
  add('\nendobj\n')
 }
 add('%PDF-1.4\n')
 object('<< /Type /Catalog /Pages 2 0 R >>')
 object('<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>')
 for(const [i,page] of pages.entries()){
  const jpg=await render(page)
  const id=4+3*i
  object('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Sheet '+id+' 0 R >> >> /Contents '+(id+1)+' 0 R >>')
  object('<< /Type /XObject /Subtype /Image /Width 1680 /Height 2376 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.length+' >>\nstream\n',jpg,'\nendstream')
  const command='q 595.28 0 0 841.89 0 0 cm /Sheet Do Q'
  object('<< /Length '+command.length+' >>\nstream\n'+command+'\nendstream')
 }
 const xref=length,size=offsets.length+1
 add('xref\n0 '+size+'\n0000000000 65535 f \n')
 offsets.forEach(n=>add(String(n).padStart(10,'0')+' 00000 n \n'))
 add('trailer\n<< /Size '+size+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF')
 const link=document.createElement('a')
 link.download=title+'.pdf'
 link.href=URL.createObjectURL(new Blob(chunks,{type:'application/pdf'}))
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
