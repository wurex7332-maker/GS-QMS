import {ref} from 'vue'
export const pendingImages=ref(0)
export async function thumbnail(file){
  const bitmap=await createImageBitmap(file)
  try{
    const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(bitmap.width*scale))
    canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/jpeg',0.8)
  }finally{bitmap.close()}
}
