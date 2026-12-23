import {futureActual} from './trial.js'
// 以下检查仅提供输入定位，业务层仍在写入前独立校验。
export function projectProblem(r,needsSpec){
  if(!r.name)return ['name','请填写项目名称']
  if(needsSpec&&!r.spec)return ['spec','请选择或填写规格']
  if(!r.group)return ['group','请选择或填写项目组']
  if(!r.lead)return ['lead','请选择主负责 QE']
  if(r.assist.includes(r.lead))return ['assist','主负责和协助 QE 请分别选择']
  if(!r.models.length)return ['modelText','请填写适用型号']
  const seen=new Set()
  for(const [n,step] of r.schedule.entries()){
    const name=step.name.trim().toLowerCase()
    if(!name)return ['phase-'+n,'请填写第 '+(n+1)+' 个阶段的名称']
    if(seen.has(name))return ['phase-'+n,'第 '+(n+1)+' 个阶段名称重复，请更换名称']
    seen.add(name)
  }
  if(!r.categories.length)return ['catText','请填写问题类别']
}

export function measureGap(a){
  if(!a.plan?.trim())return '缺改善措施'
  if(!a.owner?.trim())return '缺负责人'
  if(futureActual(a))return '实际完成日期晚于今天，请核对'
  if(a.reviewMissing)return '旧验证待核对，请重新验证'
  if(!a.actual)return '缺实际完成日期'
  if(a.result==='暂时控制')return '暂时控制，仍需验证'
  if(a.result==='无效')return '改善无效，需重新改善'
  if(a.result==='有效控制')return '需补全验证记录'
  return '待验证'
}
