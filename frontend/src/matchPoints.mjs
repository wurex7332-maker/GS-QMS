const str=v=>String(v??'').trim()
const norm=v=>str(v).normalize('NFKC').replace(/\s/g,'')
const number='[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)'
const offset=new RegExp('^('+number+')\\(('+number+')/('+number+')\\)$')
const tolerance=new RegExp('^('+number+')±(\\d+(?:\\.\\d+)?)$')
const range=new RegExp('^('+number+')[~至\\-]('+number+')$')
const decimal=n=>String(Number(n.toFixed(9)))
const runout=/^(?:↗|(?:径向|端面|轴向)?(?:圆|全)?跳动):?/
const bareNumber=new RegExp('^'+number+'$')
const lowerOnly=new RegExp('^(?:(?:≥|>=|不小于|不低于|不少于|大于等于|至少|下限:?)('+number+')|('+number+')以上)$')
const upperOnly=new RegExp('^(?:(?:≤|<=|不大于|不高于|不超过|小于等于|至多|上限:?)('+number+')|('+number+')以下)$')
export function limits(value,item=''){
  const spec=norm(value).replace(/[Φφ¢⌀\uFE0F]/g,'').replace(/−/g,'-').replace(/^(底径|外径|内径|直径|总长|长度|宽度|厚度|硬度):?/,'').replace(/mm(?=以上$|以下$|$)/i,'')
  const oneSide=spec.replace(/HRB/ig,'').replace(runout,'').replace(/^应/,'')
  const lower=oneSide.match(lowerOnly)
  if(lower)return [lower[1]??lower[2],'']
  const upper=oneSide.match(upperOnly)
  if(upper)return ['',upper[1]??upper[2]]
  // 只给明确的跳动标记赋予上限含义，普通裸数仍须人工指定方向。
  if((runout.test(spec)||runout.test(norm(item))) && bareNumber.test(oneSide))return ['',oneSide]
  let m=spec.match(offset)
  if(m)return [decimal(+m[1]+Math.min(+m[2],+m[3])),decimal(+m[1]+Math.max(+m[2],+m[3]))]
  m=spec.match(tolerance)
  if(m)return [decimal(+m[1]- +m[2]),decimal(+m[1]+ +m[2])]
  m=spec.replace(/HRB/ig,'').match(range)
  return m&&+m[1]<=+m[2]?[m[1],m[2]]:['','']
}
export function classifyPoint(source){
  const {raw,tool,original,low,high}=source
  const name=raw||source.name
  const thread=!low&&!high && (/^M\d+(?:\.\d+)?[x×*]\d/i.test(norm(original||name))||/通止规|螺纹规/.test(tool)||/螺纹/.test(name))
  return {...source,name,kind:thread&&source.kind!=='外观'?'螺纹':source.kind}
}
export function extract(rows){
  let code='',header=null,serial=''
  const points=[]
  for(const [index,cells] of rows.entries()){
    const row=cells.map(norm)
    if(!header){
      const k=row.findIndex(v=>/^(料号|物料编码|零件编号):?$/.test(v))
      if(k>=0)code=cells.slice(k+1).map(str).find(Boolean)||''
      const find=re=>row.findIndex(v=>re.test(v))
      const item=find(/^(检测项目|检验项目|检查项目|检验内容|项目名称|检验项目\/要求)$/)
      if(item<0)continue
      header={item,no:find(/^(序号|编号|项次|点号)$/),tool:find(/^(检测仪器|检验仪器|量具|测量工具|检验工具)$/),unit:find(/^(单位|计量单位)$/),
        spec:find(/^(规格|检验标准|检验要求|规格要求|尺寸要求)(\(mm\))?$/),low:find(/^(下限|LSL)(\(mm\))?$/i),high:find(/^(上限|USL)(\(mm\))?$/i)}
      continue
    }
    if(row.slice(0,header.item+1).some(v=>/^(备注|核准|检验员|检验结论|特采|审批|判定结果|签核)/.test(v)))break
    const raw=str(cells[header.item])
    if(!raw||/^(检验项目|检测项目|检查项目)$/.test(norm(raw)))continue
    serial=str(cells[header.no])||serial
    const spec=str(cells[header.spec])
    const appearance=/外观/.test(raw)
    const explicit=[str(cells[header.low]),str(cells[header.high])]
    const [low,high]=explicit.some(Boolean)?explicit:limits(spec||raw,raw)
    const unit=str(cells[header.unit])
    points.push(classifyPoint({line:index+1,no:serial,raw,name:raw,tool:str(cells[header.tool]),kind:appearance?'外观':'尺寸',spec:appearance?spec:'',low,high,original:spec||raw,...(unit?{unit}:{})}))
  }
  return {code,points}
}
export async function readReport(data){
  const {read,utils}=await import('@e965/xlsx')
  const book=read(data,{type:'array',cellFormula:false,cellHTML:false,cellStyles:false,sheetRows:2001})
  const results=[]
  for(const name of book.SheetNames){
    const sheet=book.Sheets[name]
    if(!sheet?.['!ref'])continue
    const bounds=utils.decode_range(sheet['!ref'])
    bounds.s={r:0,c:0}
    bounds.e.c=Math.min(bounds.e.c,99)
    const rows=utils.sheet_to_json(sheet,{header:1,raw:false,range:bounds,defval:'',blankrows:true})
    const result=extract(rows)
    if(result.points.length){
      if(sheet['!fullref']&&utils.decode_range(sheet['!fullref']).e.r>=2001)throw Error('工作表超过演示读取范围，请拆分后再核对')
      results.push({name,...result})
    }
  }
  if(!results.length)throw Error('未找到“检测项目”或“检验项目”表头，请检查报告。')
  return results
}
