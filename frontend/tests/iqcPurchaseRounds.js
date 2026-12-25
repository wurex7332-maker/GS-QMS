import {demoBatches,createReport,stageInspection,prepareSubmission,stageLabels,pendingLabel} from '../src/iqc.js'
import {applyAction} from '../src/disposition.js'
import {addRetest} from '../src/iqcRounds.js'

// 按旧版逐份报告追加事件，不写入新版的当前报告标识。
export function purchaseRounds(second='later',finalTime){
  let b=demoBatches()[5],minute=0
  const time=()=>'2026-12-22 10:'+String(++minute).padStart(2,'0')+':00'
  function act(index,actor,type,result,at=time()){
    b.records[index]=applyAction(b.records[index],actor,{type,result,note:'采购样例'+(index?'B':'A')},at)
  }
  function label(){
    ;[b]=stageLabels([b],[pendingLabel(b)],'iqc',time())
  }
  function submit(pass){
    const r=createReport(b)
    addRetest(r,b.records[0].points[0])
    r.points[0].values=Array(5).fill(pass?'20.00':'20.04')
    r.decision=pass?'合格':'不合格'
    if(r.sorting)r.sorting.bad='0'
    ;[b]=stageInspection([b],b,prepareSubmission(b,r,time(),'iqc'),false)
  }
  act(0,'iqc','self','加工')
  act(0,'buyer','apply')
  label()
  submit(false)
  if(second==='request')act(1,'iqc','request')
  if(['ready','approved'].includes(second))act(1,'iqc','self','加工')
  act(1,'buyer','apply')
  if(second==='approved'){
    act(1,'manager','approve','挑选','2026-12-22 10:07:00')
    label()
    submit(true)
    label()
  }
  if(finalTime!==undefined)act(0,'manager','approve','退货',finalTime)
  return b
}
