import {batchSummary, annualPeriod as period} from './samples.js'

export const defaults=[100,80,30,50,0]
export function score(stats,weights){
  if (!stats?.n) return null
  return stats.counts.reduce((sum,n,i)=>sum+n*weights[i],0)/stats.n
}
export const points=value=>value==null?'—':value.toFixed(2)
export function delta(current,previous){
  if(current==null || previous==null)return '—'
  const value=+(current-previous).toFixed(2)
  return (value>0?'+':'')+value.toFixed(2)
}
export function monthRange(first,last=first){
  const [year,month]=last.split('-').map(Number)
  return [first+'-01',new Date(Date.UTC(year,month,0)).toISOString().slice(0,10)]
}
export function priorMonth(date){
  const [year,month]=date.split('-').map(Number)
  return monthRange(new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7))
}
export function coverageText(dates){
  const start=dates[0]<period[0]?period[0]:dates[0]
  const end=dates[1]>period[1]?period[1]:dates[1]
  return start>end?'无模拟数据':start+' 至 '+end
}
export function monthlyStats(rows){
  const byMonth=new Map()
  for (const row of rows) {
    const key=row.date.slice(0,7)
    if(!byMonth.has(key))byMonth.set(key,[])
    byMonth.get(key).push(row)
  }
  return [...byMonth.keys()].sort().map(date=>({date,...batchSummary(byMonth.get(date))}))
}
