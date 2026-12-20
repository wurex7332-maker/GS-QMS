import {lots,parts,mm} from './samples.js'

export const fitParts=kind=>parts.flatMap((p,index)=>p.points.some(pt=>pt.fit===kind)?[index]:[])
export const fitPoints=(part,kind)=>parts[part].points.flatMap((p,index)=>p.fit===kind?[index]:[])

export function sourceLots(side){
  return lots.filter(r=>r.part===side.item && r.category!==null &&
    (side.vendor===-1||side.vendor===r.vendor))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.report.localeCompare(a.report))
}

export function samplesOf(side){
  let rows=sourceLots(side)
  if (side.mode==='range') rows=rows.filter(r=>r.date>=side.dates[0]&&r.date<=side.dates[1])
  if (side.mode==='recent') rows=rows.slice(0,side.count||1)
  if (side.mode==='batch') rows=rows.filter(r=>r.lot===side.lot)
  const point=parts[side.item].points[side.dim]
  const entries=rows.flatMap(lot=>lot.points[side.dim].map((bin,j)=>({
    lot,bin,j,value:Math.round(Number(mm(point,bin))*1000)
  })))
  return {rows,entries,point}
}

export const inMM=v=>(v/1000).toFixed(3)
export const kindOf=v=>v<0?'过盈':v>0?'间隙':'零差值'
const byValue=entries=>{
  const map=new Map()
  for (const e of entries){
    if (!map.has(e.value)) map.set(e.value,[])
    map.get(e.value).push(e)
  }
  return map
}

// 用整数微米按读数频数相乘，保留重复读数的权重，避免展开数百万个对象。
export function match(hole,shaft){
  const left=byValue(hole),right=byValue(shaft)
  const buckets=new Map()
  let gap=0,interference=0,zero=0,sum=0
  for (const [h,hs] of left) for (const [s,ss] of right) {
    const delta=h-s, n=hs.length*ss.length
    if(!buckets.has(delta)) buckets.set(delta,{delta,n:0,blocks:[]})
    const row=buckets.get(delta)
    row.blocks.push({hs,ss,n})
    row.n+=n
    sum+=delta*n
    if (delta>0) gap+=n
    else if (delta<0) interference+=n
    else zero+=n
  }
  const total=hole.length*shaft.length
  const bins=[...buckets.values()].sort((a,b)=>a.delta-b.delta)
  return {bins,total,gap,interference,zero,average:total?sum/total:null}
}

export function pairsAt(bin,start,size){
  const result=[]
  for(const block of bin.blocks){
    if(start>=block.n){start-=block.n;continue}
    const {hs,ss}=block
    for(let i=start;i<block.n&&result.length<size;i++){
      const hole=hs[Math.floor(i/ss.length)],shaft=ss[i%ss.length]
      result.push({hole,shaft,id:[hole.lot.report,hole.j,shaft.lot.report,shaft.j].join(':')})
    }
    start=0
    if(result.length===size)break
  }
  return result
}
