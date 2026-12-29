// 只列 AQL 1.0 栏明确的样本量。空白 / 箭头位置、特殊原料不外推。
const sampleBands=[
  [8,'A'],[15,'B'],[25,'C'],[50,'D'],[90,'E'],[150,'F'],[280,'G'],
  [500,'H'],[1200,'J'],[3200,'K'],[10000,'L'],[35000,'M'],[150000,'N'],
  [500000,'P'],[Infinity,'Q']
]
const sampleSizes={E:13,H:50,J:80,K:125,L:200,M:315,N:500,P:800,Q:1250}
export function newVisual(qty,special=false){
  const code=!special&&Number.isSafeInteger(+qty)&&+qty>=2?sampleBands.find(([max])=>+qty<=max)[1]:''
  return {code,recommended:sampleSizes[code]??null,special,actual:'',defects:'',note:'',decision:''}
}
