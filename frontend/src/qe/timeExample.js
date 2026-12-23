// Demo 3 独立示例，模拟原始问题、措施与履历。与本机数据共用同一个统计函数。
const profiles=[
  ['P0001','R4R · 60','TR','韩冰',6,8,12,[1,3],{4:20},['1.1'],['4','1.1']],
  ['RX','RX · 水滴轮','TR2','陈凯',14,16,24,[1,2,5],{3:18,7:29},['1.1','2'],['1.1','2','3']],
  ['RS','RS · 纺车轮','SS','周宁',19,19,28,[1,2,6],{'6.1':23},['2'],['2','5']],
  ['LT','LT · 鼓轮','TR','何川',11,12,16,[1,3],{8:27},['1.1'],['1.1']]
]
const titles=['摇臂松动','线轮干涉','手把转动异响','线壳定位孔偏移','弹簧回位慢','轴承转动阻力偏大','侧板与线轮间隙不均','离合弹簧回位慢','传动轴受力后松脱','线杯偏移','主轴配合偏紧','手柄收线时有轻微阻力']
const dueDate=d=>'2026-12-'+String(d).padStart(2,'0')
export function exampleProjects(){
  return profiles.map(([code,name,phase,owner,first,size,measureCount,repeat,open,shift,slow],index)=>{
    const p={code,name,exampleDay:'2026-12-31',lead:'林悦',assist:[],models:[code+'-100'],group:'工程'+['一','二','三','一'][index]+'组',
      engineer:owner,phases:['FOT',phase],stage:1,issues:[]}
    let extra=measureCount-first-repeat.length
    for(let n=1;n<=size;n++){
      const title=code==='RX'&&n===3?'齿轮啮合异响':titles[(n-1)%titles.length]
      const i={id:code+'-'+String(n).padStart(3,'0'),title,grade:code==='RX'&&n===3||code==='P0001'&&n===4?'A':'B',
        owner,models:p.models,resp:'设计',type:'组装',events:[],actions:[]}
      p.issues.push(i)
      function addRound(reopened){
        const id=String(n)+(reopened?'.1':'')
        const special=code==='P0001'&&reopened&&n===1
        const missing=n>first&&index<2&&n===size
        const future=n>first&&!missing
        const late=n===2&&!reopened||reopened&&n===1&&code!=='RS'
        const day=open[id]|| (special?15:reopened&&n===3?28:reopened?22:n===2?13:9)
        const due=missing?'':future?'2027-01-0'+[2,1,1,3][index]:dueDate(day)
        const next=special?25:code==='P0001'&&n===4?26:shift.includes(id)?day+5:day
        const start=reopened?12:1
        const stage=reopened||!repeat.includes(n)?1:0
        const record={stage,date:dueDate(start),status:'改善中',kind:reopened?'复发':'登记',detail:title,author:p.lead}
        if(reopened)Object.assign(record,{recurrence:true,actionStart:i.actions.length})
        i.events.push(record)
        const closed=!!(n<=first&&!open[id])
        const end=special?22:late?day+3:day
        // RS-005 的延期发生在先到期的夹具措施，整项在 9 日结案前已完成。
        const lateFixture=code==='RS'&&id==='5'
        const finished=n>first||code==='RX'&&n===3?'':special?dueDate(20):code==='P0001'&&n===4?dueDate(24):
          !closed?dueDate(n===6?day:day-1):dueDate(slow.includes(id)&&!lateFixture?day+1:day-1)
        if(n<=first&&extra>0&&!reopened){
          const when=code==='P0001'&&n===4?16:day-2
          const secondary={plan:'校正定位夹具',owner,due:dueDate(when),finished:dueDate(lateFixture?when+1:when-1)}
          i.actions.push(secondary)
          i.events.push({...record,kind:'措施',detail:secondary.plan,action:secondary,actionIndex:i.actions.length-1})
          extra--
        }
        const plan=special?'修正摇臂配合间隙':code==='P0001'&&n===4?'修正定位孔模具':'调整配合尺寸并复测'
        const action={plan,owner,due:next===day?due:dueDate(next),finished}
        const actionIndex=i.actions.length
        i.actions.push(action)
        if(code==='P0001'&&n===4){
          const canceled={plan:'增加限位垫片',owner,due:dueDate(30),disposition:{date:dueDate(17),type:'已取消',reason:'改用修模方案'}}
          i.actions.push(canceled)
          i.events.push({kind:'取消措施',stage,date:dueDate(17),status:'改善中',detail:'取消限位垫片，改用修模方案',author:p.lead})
        }
        if(next!==day){
          const delayReason=special?'改模样件延迟到位，需补做负载试验。':n===4?'改模样件到货推迟，需重新安排装配试验。':'试验样件延期到货。'
          i.events.push({kind:'措施',date:dueDate(special?13:day-2),stage,actionIndex,action,priorAction:{...action,due,finished:''},
            delayReason,author:p.lead,detail:plan,status:'改善中'})
        }
        if(closed)i.events.push({stage,date:dueDate(end),kind:'结案',status:'已结案',control:'有效控制',confirmed:p.lead,verified:p.lead,detail:'复测 20 件，未复现问题。'})
        else if(finished)i.events.push({stage,date:finished,status:n===6?'暂时控制':n===7?'待结案':'待验证',detail:'样件已完成改善'})
      }
      addRound(false)
      if(repeat.includes(n))addRound(true)
    }
    return p
  })
}
