// 模板与草稿未存方式时沿用原判定。量具名仅用于给新导入行提供建议。
export const modes=['数值测量','通止组合','人工记录']
export const readingMode=p=>p.kind==='尺寸'?(p.readingMode??modes[0]):''
export function recommendMode(tool){
  return /通止规|通止量规|塞规|槽宽量规|环规/.test(tool||'')?'通止组合':'数值测量'
}
export const gaugeLegend='T 表示通，Z 表示止。通止组合读数按实际检验记录展示，检验结论由 IQC 人工判定。'

// 只规范识别副本，保留样板原文。通、止方向不由数值大小推断。
export function gaugeReading(raw){
  const text=String(raw??'').replace(/[０-９ＴＺｔｚ／．＋－]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).trim().toUpperCase()
  if(!text)return {error:'请填写通端和止端'}
  const parts=text.split('/').map(s=>s.trim())
  const tips='请按 8.03Z/8.02T 填写'
  if(parts.length>2)return {error:tips}
  const ends={}
  for(const part of parts){
    if(!part)continue
    const match=part.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([TZ通止])$/)
    if(!match||!Number.isFinite(Number(match[1])))return {error:tips}
    const side=/[T通]/.test(match[2])?'通':'止'
    if(ends[side]!=null)return {error:side+'端重复，需一通一止'}
    ends[side]=match[1]
  }
  if(!ends.通&&!ends.止)return {error:tips}
  if(!ends.通||!ends.止)return {error:ends.通?'缺少止端（Z）':'缺少通端（T）'}
  return {go:ends.通,stop:ends.止,text:ends.通+' 通 · '+ends.止+' 止'}
}
