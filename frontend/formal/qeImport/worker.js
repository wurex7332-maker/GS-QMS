import {readWorkbook} from './read.js'

self.onmessage=async({data:{file,budget}})=>{
  try{self.postMessage({book:await readWorkbook(file,budget)})}
  catch(error){
    const message=String(error?.message||'')
    self.postMessage({error:/^(请选择|工作|合并|文件|缺少|图片|存在无法|旧工作)/.test(message)
      ?message:'无法解析工作簿，请检查文件内容或另存为普通 Excel 文件'})
  }
}
