// 只为纸面提供自然换行位置。保留所有字符，不解析或推断检验结果。
export function threadPrintParts(text){
  return text.split(/(?<=[/／、,，])/)
}
