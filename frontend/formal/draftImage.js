// Decode once in VisualPhotos. Re-encode to the AUTH-05 PNG subset; the service
// independently checks the dimensions, length, chunks, checksum and pixels.
export function evidencePng(canvas){
  for(;;){
    const raw=atob(canvas.toDataURL('image/png').split(',')[1])
    let data=raw.slice(0,8)
    for(let offset=8;offset<raw.length;){
      const size=raw.charCodeAt(offset)*16777216+raw.charCodeAt(offset+1)*65536+
        raw.charCodeAt(offset+2)*256+raw.charCodeAt(offset+3)
      const type=raw.slice(offset+4,offset+8)
      if(['IHDR','IDAT','IEND'].includes(type))data+=raw.slice(offset,offset+12+size)
      offset+=size+12
    }
    if(data.length<=1048576)return 'data:image/png;base64,'+btoa(data)
    const smaller=document.createElement('canvas')
    smaller.width=Math.max(1,Math.floor(canvas.width*.8))
    smaller.height=Math.max(1,Math.floor(canvas.height*.8))
    smaller.getContext('2d').drawImage(canvas,0,0,smaller.width,smaller.height)
    canvas=smaller
  }
}
