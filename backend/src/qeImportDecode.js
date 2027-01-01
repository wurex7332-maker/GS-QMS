import jpeg from 'jpeg-js'
import {PNG} from 'pngjs'
import {hash} from 'node:crypto'
import {crc32} from 'node:zlib'
const fileLimit=8*1024*1024
const pixels=4096*4096
const check=value=>{if(!value)throw Error('图片不完整、尺寸超限或含多帧，请更换或明确跳过')}
function readPng(raw){
  check(raw.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
  const width=raw.readUInt32BE(16),height=raw.readUInt32BE(20)
  check(width&&height&&width<=8192&&height<=8192&&width*height<=pixels&&raw[28]===0)
  for(let p=8;p+12<=raw.length;){
    const tag=raw.toString('ascii',p+4,p+8),end=p+8+raw.readUInt32BE(p)
    check(end+4<=raw.length&&crc32(raw.subarray(p+4,end))===raw.readUInt32BE(end))
    check(!['acTL','fcTL','fdAT'].includes(tag))
    if(tag==='IEND'){
      check(end+4===raw.length)
      return PNG.sync.read(raw,{checkCRC:true})
    }
    p=end+4
  }
  throw Error('无效图片')
}
function readJpeg(raw){
  check(raw.readUInt16BE(0)===0xffd8&&raw.indexOf(Buffer.from([255,217]))===raw.length-2)
  check(raw.indexOf(Buffer.from('MPF\0'))<0)
  const result=jpeg.decode(raw,{tolerantDecoding:false,maxResolutionInMP:16,maxMemoryUsageInMB:128})
  check(result.width<=8192&&result.height<=8192)
  return result
}
function shrink({data,width,height}){
  const w=Math.max(1,Math.ceil(width/2)),h=Math.max(1,Math.ceil(height/2))
  const out=Buffer.alloc(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const start=(y*2*width+x*2)*4
    data.copy(out,(y*w+x)*4,start,start+4)
  }
  return {width:w,height:h,data:out}
}
export function normalize(raw,ext){
  check(raw.length>30&&raw.length<=fileLimit)
  if(!['png','jpeg','jpg'].includes(ext))throw Error('仅支持静态 PNG、JPEG，请转换格式或明确跳过')
  let bitmap=ext==='png'?readPng(raw):readJpeg(raw)
  const source=hash('sha256',raw)
  for(;;){
    const {width,height}=bitmap
    if(width<=4096&&height<=4096&&(width*4+1)*height<=16*1024*1024){
      const converted=PNG.sync.write({width,height,data:bitmap.data},{colorType:6})
      if(converted.length<=1048576)return {source,width,height,digest:hash('sha256',converted),png:converted.toString('base64')}
    }
    if(width===1&&height===1)throw Error('无法压缩')
    bitmap=shrink(bitmap)
  }
}
