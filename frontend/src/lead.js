import {accounts,isIqc,progress,currentReport} from './disposition.js'
import {auditTrail,ownerOf,statusOf,workMatches,summary} from './iqc.js'
export const leadKey=Symbol('iqc-lead')
export const operators=Object.keys(accounts).filter(isIqc)
export const buckets=['已完成','检验中','处置中','待复检','待贴标']
export const shortName=id=>accounts[id]?.split(' · ')[1]||'共同待检'
export function bucket(batch){
 const status=statusOf(batch)
 if(status==='已贴标')return '已完成'
 // 旧检验记录可能既无待办，也无最终贴标事实，保留原状态。
 if(status==='已检')return status
 if(['待复检','待贴标'].includes(status))return status
 return ['草稿','未检'].includes(status)?'检验中':'处置中'
}
export function withinPeriod(date,range,day){
 if(range==='全部')return true
 const start=new Date(day+'T00:00:00Z')
 if(range==='本月')start.setUTCDate(1)
 if(range==='本周')start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7))
 return date>=start.toISOString().slice(0,10)&&date<=day
}
export function taskMatches(batch,state){
 const stage=bucket(batch)
 if(state==='来料')return true
 if(!state)return workMatches(batch,'全部')
 return stage===state||statusOf(batch)===state
}
export function statusText(b){
 if(b.reviewUnclear)return '待人工核对'
 if(bucket(b)==='已完成')return '已完成 · '+(progress(currentReport(b)).label||currentReport(b)?.decision||'已检')
 if(b.draft){
   const s=summary(b.draft.record.points)
   return b.draft.record.type+'草稿 · '+(s.count-s.missing)+' / '+s.count
 }
 const s=progress(currentReport(b))
 const status=statusOf(b)
 if(status==='待复检')return s.result+'后复检'
 if(status==='待贴标')return s.label
 if(s.application)return '待经理复核'
 if(s.waiting.length)return '待'+s.waiting.map(a=>a==='qe'?'QE':'工程').join('、')+'签署'
 return status==='待处置'?'待 IQC 处置':status
}
export function assign(batch,to,reason,actor,time){
 const from=ownerOf(batch)
 if(actor!=='leader'||!isIqc(to)||to===from||!workMatches(batch,'全部'))throw Error('请核对组长、经办人和当前批次')
 if(!reason.trim())throw Error('请填写转交原因')
 return {...batch,owner:to,activity:[...(batch.activity||[]),{
   actor,from,to,time,type:'组长转交',reason:reason.trim(),
   detail:shortName(from)+' → '+shortName(to)+' · '+reason.trim()
 }]}
}
export function lastTime(batch){
 return auditTrail(batch).filter(e=>e.time).at(-1)?.time||batch.draft?.savedAt||''
}
export function waitText(b,now){
 const value=lastTime(b)
 if(!value)return '未开始'
 const minutes=Math.floor((now-Date.parse(value.replace(' ','T')))/60000)
 if(!Number.isFinite(minutes)||minutes< -1)return '—'
 if(minutes<=0)return '刚刚'
 if(minutes>=1440)return Math.floor(minutes/1440)+' 天 '+Math.floor(minutes%1440/60)+' 小时'
 return (minutes>=60?Math.floor(minutes/60)+' 小时 ':'')+(minutes%60)+' 分钟'
}
