export function download(data,stamp){
  const link=document.createElement('a')
  const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
  link.href=URL.createObjectURL(blob)
  const day=new Date(stamp.cutoff).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'})
  link.download=stamp.project.replace(/[\\/:*?"<>|]/g,'_').slice(0,60)+'-'+(stamp.template?'问题导入模板':'问题点跟进台账')+'-'+day+'.xlsx'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
