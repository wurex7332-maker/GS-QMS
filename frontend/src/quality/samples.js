// 看板专用的可复现模拟批次，不读写两个业务演示的存储。
export const vendors = [
  {name:'星海精工', type:'机加工', color:'#3874dc', light:'#6bb1ff'},
  {name:'远辰五金', type:'机加工', color:'#0d9488', light:'#49dcc7'},
  {name:'东林精密', type:'机加工', color:'#8658c7', light:'#c1a2ff'},
  {name:'华泽表面', type:'电镀', color:'#b26816', light:'#ffb464'},
  {name:'瑞金镀业', type:'电镀', color:'#b4497a', light:'#fd9cbe'},
  {name:'明远包装', type:'包材', color:'#437593', light:'#a3dffc'},
  {name:'青禾包装', type:'包材', color:'#798437', light:'#d9e594'},
]
// 模板点号在同一料号、同一图纸版本内唯一。演示图横轴每四格为一侧公差。
function point(number,position,name,target,step,tool,fit){
  const diameter=fit || ['外径','端径'].includes(name)
  const spec=(diameter?'Φ':'')+target+' ± '+step*4
  const digits=Number.isInteger(step*1000)?3:4
  return {number,position,name,target,step,tool,fit,spec,digits}
}
export const parts = [
  {code:'GS-1001', name:'主轴', version:'A', points:[
    point('01','左轴承位','外径',10,0.005,'千分尺','shaft'),
    point('02','两端面','总长',50,0.025,'游标卡尺'),
    point('03','左端','轴颈',8,0.005,'千分尺','shaft'),
    point('04','右轴承位','外径',10,0.0025,'千分尺'),
    point('05','定位轴肩','轴肩宽度',3,0.0075,'游标卡尺'),
    point('06','右侧卡簧槽','槽宽',1.5,0.0125,'槽宽量规'),
    point('07','右端轴颈','端径',8,0.0025,'千分尺'),
  ]},
  {code:'GS-1002', name:'定位套', version:'B', points:[
    point('01','套体','外径',12,0.005,'千分尺','shaft'),
    point('02','小孔段','内径',8,0.005,'内径量表','hole'),
    point('03','配合段','配合孔径',10.005,0.005,'内径量表','hole'),
  ]},
  {code:'GS-1013', name:'导向套', version:'A', points:[
    point('01','导向段','内孔',10.01,0.005,'内径量表','hole'),
    point('02','定位段','台阶孔',12.005,0.005,'内径量表','hole'),
  ]},
  {code:'GS-1024', name:'镀镍轴', type:'电镀', version:'A', points:[
    point('01','镀后轴身','外径',10,0.005,'千分尺','shaft'),
    point('02','轴身表面','镀层厚度',0.015,0.001,'测厚仪'),
  ]},
  {code:'GS-1035', name:'包装盒', type:'包材', version:'A', points:[
    point('01','长边','内长',120,0.25,'直尺'),
    point('02','短边','内宽',80,0.25,'直尺'),
  ]},
]
export const period = ['2026-10-05','2026-12-13']
export const categories = ['检验合格','特采','加工','挑选','退货']
export const colors = ['#107f74','#3977d4','#9770ce','#d6952d','#cf564c']
export const dateAt = day => new Date(Date.parse(period[0])+day*86400000).toISOString().slice(0,10)
export const percent = (n,total,digits=1) => total ? (100*n/total).toFixed(digits)+'%' : '—'
// 13 个离散测量位置，目标在索引 6，上下限分别为 10 和 2。
export const ticks = Array.from({length:13},(_,i)=>i)
export const mm = (point,i) => i==null?'—':(point.target+(i-6)*point.step).toFixed(point.digits)
export const outside = i => i<2 || i>10

// 将设计稿中的频数还原成批次，每批每项五件，可分别追溯。
const plans = [
  {weekly:[23,24,22,23,24,23,24,21,23,23],pending:4,accept:5,
    exceptions:[1,1,2,3,1,1,2,1,4,1,1,3,1,1,2,4,1,2,4,3],
    freq:[0,2,8,33,90,192,342,296,173,75,25,10,4]},
  {weekly:[19,19,18,20,19,20,18,19,20,19],pending:2,accept:3,
    exceptions:[1,1,3,4,1,2,4,1,3],freq:[0,2,6,20,82,210,360,210,80,20,6,4,0]},
  {weekly:[9,8,9,9,8,8,9,9,9,8],pending:3,accept:3,
    exceptions:[1,2,1,3,1,1,4,2,1,1,2,3,4,1],freq:[0,0,1,5,11,26,64,111,141,78,43,15,5]},
]
function shuffled(values,seed){
  for(let i=values.length-1;i>0;i--){
    seed=(seed*16807)%2147483647
    const j=seed%(i+1)
    ;[values[i],values[j]]=[values[j],values[i]]
  }
  return values
}

// 追加模拟供应商，各自关联独立料号组，原五种零件和配合样本不变。
const baseCount=vendors.length
const prefixes=['云帆','新海','汇源','宏泰','永新','铭诚','瑞达','嘉禾','海恒','晨光','旭升','锦程','长源','志远','天泽','景新','恒川','清源']
for(const [category,source,count,suffix] of [['机加工',0,17,'精工'],['电镀',3,18,'表面'],['包材',4,18,'包装']]){
  for(let start=0;start<count;start+=3){
    const ids=[]
    for(let k=start;k<Math.min(start+3,count);k++){
      const i=vendors.length
      ids.push(i)
      vendors.push({name:prefixes[k]+suffix,type:category,color:['#3874dc','#0d9488','#8658c7'][k%3],light:['#6bb1ff','#49dcc7','#c1a2ff'][k%3]})
    }
    const template=parts[source]
    parts.push({code:'GS-'+(2000+parts.length),name:template.name+' '+(start/3+1),version:'A',type:category,ids,
      points:template.points.map(({fit,...p})=>p)})
  }
}
export const vendorsFor=part=>parts[part].ids??vendors.slice(0,baseCount).flatMap((v,i)=>v.type===(parts[part].type||'机加工')?[i]:[])

function buildLots(vendor,part){
  const plan=plans[vendor%plans.length]
  const perWeek=vendor>=baseCount?5+vendor%8:part?5:[25,20,10][vendor]
  let cursor=0
  const lots=[]
  for(let week=0;week<10;week++){
    const fails=part?(week+vendor)%(vendor>2?2+vendor%3:3):perWeek-plan.weekly[week]
    const group=shuffled(Array.from({length:perWeek},(_,i)=>{
      if (i>=fails) return 0
      return part?(cursor++%4)+1:plan.exceptions[cursor++]
    }),93+week*17+vendor)
    group.forEach((category,j)=>{
      const number=lots.length+1
      const suffix=parts[part].code.slice(-1)+(vendor+1)+String(number).padStart(3,'0')
      lots.push({date:dateAt(week*7+Math.floor(j*7/perWeek)),part,vendor,category,
        lot:'L-'+suffix,report:'IQC-'+suffix,points:parts[part].points.map(()=>[]),qty:200+number%8*50})
    })
  }
  const failed=lots.filter(l=>l.category>0)
  const accepted=lots.filter(l=>!l.category).filter((_,i)=>i%7===2).slice(0,part?2:plan.accept)
  accepted.forEach(l=>l.iqc=true)
  const abnormal=failed.concat(accepted)
  const revision=failed.find(l=>l.category===1)
  revision.previous='退货'
  if(!part && vendor===2){
    // 固定样品与界面评审使用的追溯示例一致。
    const sample=failed.filter(l=>l.category===3).at(-1)
    Object.assign(sample,{report:'IQC-1209-016',lot:'L-1209-016',date:'2026-12-09'})
    sample.points[0]=[8,9,11,8,7]
  }
  if(!part){
    const pool=plan.freq.flatMap((count,i)=>Array(count).fill(i))
    for(const value of lots.flatMap(l=>l.points[0])) pool.splice(pool.indexOf(value),1)
    const normal=shuffled(pool.filter(i=>!outside(i)),83+vendor)
    const targets=abnormal.filter(l=>!l.points[0].length)
    shuffled(pool.filter(outside),11+vendor).forEach((value,i)=>targets[i%targets.length].points[0].push(value))
    lots.forEach((l,i)=>{
      if (l.points[0].length===5) return
      while(l.points[0].length<5) l.points[0].push(normal.pop())
      shuffled(l.points[0],123+i)
    })
  }
  for(let i=0;i<plan.pending;i++){
    const suffix=parts[part].code.slice(-1)+(vendor+1)+'P'+(i+1)
    lots.push({date:dateAt(69-i),part,vendor,category:null,lot:'L-'+suffix,
      report:'IQC-'+suffix,qty:350,points:parts[part].points.map(()=>[])})
  }
  lots.forEach((l,j)=>{
    l.initial=l.category===0 && !l.iqc?'合格':'不合格'
    l.result=l.category===null?'未定案':l.iqc?'IQC 接受入库':l.category===0?'正常合格':categories[l.category]
    for (const [p,values] of l.points.entries()){
      if(values.length) continue
      // 东林精密的主轴样例没有采集槽宽，空数组代表缺测。
      if(part===0 && vendor===2 && parts[part].points[p].number==='06') continue
      for(let i=0;i<5;i++){
        if(part===0 && p>=3){
          // 新增点使用可复现的集中分布，三家供应商的中心略有不同。
          const center=[6,5,7][vendor]
          const offsets=[-3,-2,-2,-1,-1,-1,0,0,0,0,1,1,1,2,2,3]
          values.push(center+offsets[(j*11+i*5+vendor*7+p*3)%offsets.length])
        }else values.push(3+((j*11+i*5+vendor*7+p*3)%6)+vendor%2)
      }
    }
    if(part===0 && l.initial==='不合格' && j%3===0) l.points[3][j%5]=11
    if(l.initial==='不合格'&&!l.points[0].some(outside)) l.points[1][j%5]=vendor===0?1:11
  })
  return lots
}
export const lots=parts.flatMap((_,pi)=>vendorsFor(pi).flatMap(vi=>buildLots(vi,pi)))

// 保留十周对照样本，按供应商和料号补齐年度演示。每批独立编号，不进入检验台账。
export const annualPeriod=['2026-01-01','2026-12-31']
function completeYear(rows){
  const groups=new Map()
  for(const row of rows){
    if(row.category==null)continue
    const key=row.vendor+'-'+row.part
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(row)
  }
  const result=[...rows]
  for(const [key,pool] of groups){
    for(const month of [1,2,3,4,5,6,7,8,9,10,12]){
      const days=month===10?[2]:month===12?[16,20,24,28,31]:[1,4,7,10,13,16,19,22,25,28]
      days.forEach((day,j)=>{
        const seed=pool[(month*13+j*7+pool[0].vendor)%pool.length]
        const date='2026-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')
        const id=date.replaceAll('-','')+'-'+key
        result.push({...seed,date,lot:'L-'+id,report:'IQC-'+id,points:seed.points.map(values=>[...values])})
      })
    }
  }
  return result
}
export const annualLots=completeYear(lots)

// 合并时直接按所选批次重算，供应商样本量不同，不能平均各家的比率。
export function batchSummary(rows){
    const done=rows.filter(r=>r.category!==null)
    const counts=categories.map((_,j)=>done.filter(r=>r.category===j).length)
    const weeks=[...new Set(done.map(l=>Math.floor((Date.parse(l.date)-Date.parse(period[0]))/604800000)))]
      .sort((a,b)=>a-b).map(week=>{
        const group=done.filter(l=>l.date>=dateAt(week*7)&&l.date<=dateAt(week*7+6))
        const counts=categories.map((_,j)=>group.filter(l=>l.category===j).length)
        return {date:dateAt(week*7),n:group.length,counts,rates:counts.map(n=>100*n/group.length)}
      })
    return {rows,done,counts,weeks,
      n:done.length,pending:rows.length-done.length,iqc:done.filter(r=>r.iqc).length,
      rates:counts.map(x=>percent(x,done.length))}
}

export function summarize(source,ids,point){
  return ids.map(i=>{
    const stats={...vendors[i],i,...batchSummary(source.filter(r=>r.vendor===i))}
    if(point==null) return stats
    const samples=stats.done.flatMap(lot=>lot.points[point].map((bin,j)=>({lot,bin,j})))
    const bins=ticks.map(k=>samples.filter(x=>x.bin===k).length)
    const m=samples.length
    const high=bins[11]+bins[12],low=bins[0]+bins[1]
    return {...stats,bins,high,low,bad:low+high,m,samples,
      mean:m?samples.reduce((sum,x)=>sum+x.bin,0)/m:null}
  })
}
