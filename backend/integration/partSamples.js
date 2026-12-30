// Only imported by isolated test fixtures and a new IQC preview. The application
// has no write grant on these tables and never supplies fallback reference data.
import {randomUUID,hash} from 'node:crypto'
import {crc32,deflateSync} from 'node:zlib'
import {join} from 'node:path'
import {mkdir,writeFile,unlink} from 'node:fs/promises'

function chunk(tag,data){
  const bytes=Buffer.concat([Buffer.from(tag),data])
  const n=Buffer.alloc(4),check=Buffer.alloc(4)
  n.writeUInt32BE(data.length)
  check.writeUInt32BE(crc32(bytes))
  return Buffer.concat([n,bytes,check])
}

// Two illustrative PNGs of the same shaft, with the suspect area marked.
function sketch(side){
  const w=480,h=260,span=w*3+1,pixels=Buffer.alloc(span*h)
  const header=Buffer.alloc(13)
  header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2
  const cx=side?314:173,cy=side?101:74
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const r=x<84||x>400?19:x<174?34:x<270?55:x<314?42:29
    const v=(y-130)/r
    const tint=172+Math.round(62*Math.cos(3*v+0.85))
    let color=[236,243,249]
    if(x>=38&&x<442&&Math.abs(v)<=1){
      color=Math.abs(v)>.94||[38,84,174,270,314,400,441].includes(x)?[55,81,102]:[tint-15,tint,tint+12]
    }
    const dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy)
    if(d>32&&d<36||dx>0&&dx<55&&Math.abs(dy+dx*.8)<2||dx>=55&&dx<100&&Math.abs(dy+44)<2)color=[214,69,32]
    if(side?Math.abs(dx+dy*.35)<2&&Math.abs(dy)<17:Math.abs(dx)<11&&dy<4&&dy>-16+Math.abs(dx))color=[137,41,19]
    pixels.set(color,y*span+1+3*x)
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}

export async function installReadings(owner,root,post,key,code){
  const {today,sites}=await post('paperHome',{})
  const site=sites[0].code
  const {record}=await post('templateReadV2',{code})
  const supplier='虚构精工甲'
  // Stable only inside this isolated fixture. Names are not identities.
  const vendor='00aac759-269e-4f69-9fc3-634fa78fbb1d'
  await owner(db=>db.query('insert into iqc_vendor(id,name) values($1,$2) on conflict(id) do nothing',[vendor,supplier]))
  const {id,feature,...point}=record.points[0]
  const body={template:record.id,basis:record.basis,drawing:record.drawing,revision:record.revision,
    points:[{...point,previous:id,match:'keep',row:id,retained:false,values:['0.0100','0.020','0','0.01','0.012'],remark:'虚构历史样件'}],
    decision:'合格',note:'',visual:{special:false,amount:'',actual:'50',defects:'0',decision:'合格',note:'',photos:[]}}
  async function submit(n){
    const number='REF-0'+n
    const found=await post('paperFind',{site,number})
    if(found.batch){
      const prior=(await post('initialList',{})).items.find(r=>r.batch===found.batch.id&&r.paper.code===code)
      if(!prior)throw Error('请核对试用资料来源')
      return prior.id
    }
    const paper={site,code,number,lot:'REF-LOT-0'+n,template:record.id,quantity:500,received:today,
      supplier:n===1?supplier:'虚构制造乙',supplierId:n===1?vendor:null}
    const start=await post('paperStart',{key:key(),paper})
    const data=n===1?body:{...body,decision:'不合格',visual:{...body.visual,decision:'不合格',defects:'2',note:'端部毛刺'}}
    return (await post('initialSubmit',{key:key(),startId:start.id,expected:0,body:data})).id
  }
  const first=await submit(1),second=await submit(2)
  await owner(async db=>{
    const sql=(s,args)=>db.query(s,args)
    const {rows:[{namespace}]}=await sql('select namespace from file_space')
    const directory=join(root,'qms-files-'+namespace)
    await mkdir(directory,{recursive:true,mode:0o700})
    const written=[]
    const updated=new Date().toISOString()
    await sql('begin')
    try{
      for(const kind of ['complaint','part','process','advice','concession'])
        await sql("insert into iqc_reading_feed values ($1,'虚构资料',true,true)",[kind])
      const codeKey=code.trim().toLowerCase()
      for(const [kind,text,scope] of [['complaint','检查轴肩毛刺，确认试装顺畅。',null],
        ['process','重点检查右端轴颈及配合部位。',null],['advice','复核跳动，记录实际读数。',vendor]])
        await sql('insert into iqc_reading_alert values ($1,$2,$3,$4,$5,true,now())',[randomUUID(),kind,codeKey,scope,text])
      async function note(report,kind,ref,subject,attrs={}){
        const details={subject,position:'轴肩',customer:'',status:'已记录',reason:'',measure:'',hint:'',by:'试用组长',updated,...attrs}
        const noteId=randomUUID()
        await sql('insert into iqc_reading_note values ($1,$2,$3,$4,$5,true,$6)',[noteId,kind,report,ref,today,details])
        return noteId
      }
      await note(first,'part','PART-01','首批试装通过，后续跟踪装配尺寸')
      await note(first,'advice','TIP-01','核查基准面，记录实际跳动值',{position:'基准面'})
      await note(second,'process','PROC-02','装配阻力偏大',{position:'右端轴颈',measure:'复核配合部位，记录试装情况'})
      await note(second,'concession','WAIVER-02','既往试装件特采记录，仅限原批次',{by:'虚构工程甲、虚构 QE 乙',status:'历史特采'})
      const noteId=await note(first,'complaint','CC-01','试装时轴肩卡滞',{customer:'SP组装',status:'跟进中',reason:'轴肩局部毛刺',
        measure:'加工后增加去毛刺检查',hint:'核对轴肩与端面，必要时试装'})
      await note(second,'complaint','CC-02','轴端有划痕',{customer:'LP组装',status:'已关闭',position:'右端',measure:'增加包装隔离',hint:'核查包装与表面'})
      for(const n of [1,2]){
        const bytes=sketch(n===2),file=randomUUID()
        await writeFile(join(directory,file),bytes,{flag:'wx',mode:0o600})
        written.push(join(directory,file))
        await sql('insert into iqc_reading_photo values($1,$2,$3,$4,$5)',[file,noteId,n,hash('sha256',bytes),bytes.length])
      }
      await sql('commit')
    }catch(e){
      await sql('rollback')
      for(const path of written)await unlink(path)
      throw e
    }
  })
  return {body,vendor,supplier,first,second}
}
