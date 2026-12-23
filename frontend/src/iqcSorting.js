export const newSorting=qty=>({sorted:String(qty),bad:'',lines:[]})
export const categories=['尺寸不良','外观不良','功能不良','硬度不良','螺纹不良','试装不良','其他']
const integer=v=>/^\d+$/.test(v)&&Number.isSafeInteger(+v)
export function sortingSummary(data,qty,history){
  const {lines,sorted,bad}=data
  const points=history&&new Set(['visual',...history.flatMap(r=>r.points.map(p=>p.id))])
  let error='',control=''
  function problem(message,field){
    if(!error){error=message;control=field}
  }
  const valid=integer(sorted)&&+sorted>0&&+sorted<=qty
  if(!valid)problem('实际挑选数应为 1 至 '+qty+' 的整数','实际挑选数')
  let sum=0,max=0
  for(const [i,row] of lines.entries()){
    const at='第 '+(i+1)+' 行'
    if(!row.category?.trim())problem(at+'请选择不良类别','不良类别 '+(i+1))
    if(row.pointId==null||row.pointId===''||points&&!points.has(row.pointId))
      problem(at+'请选择本批关联检验点或外观','关联检验点 '+(i+1))
    if(!row.description?.trim())problem(at+'请填写不良描述','不良描述 '+(i+1))
    if(!integer(row.count)||+row.count<1||+row.count>+sorted)problem(at+'数量应为 1 至实际挑选数的整数','不良数量（件） '+(i+1))
    sum+=integer(row.count)?+row.count:0
    max=Math.max(max,+row.count)
  }
  if(!integer(bad)||+bad<max||+bad>sum||+bad>+sorted)
    problem(lines.length?'实际不良件数请按实物去重，填 '+max+' 至 '+Math.min(sum,+sorted)+' 的整数':'无不良请填 0，有不良请先新增不良项目','实际不良件数')
  return {error,...(control?{control}:{}),sum,good:error?'—':sorted-bad,remaining:valid?qty-sorted:'—',rate:error?'—':(bad/sorted*100).toFixed(2)+'%'}
}
