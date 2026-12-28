import fs from 'node:fs'
import path from 'node:path'

export function writeSplitDetail(dir,day,detail){
 const index={bars:detail.bars||{},names:detail.names||{},prev:detail.prev||{},boards:detail.boards||{},times:[]}
 const outDir=path.join(dir,'detail-'+day)
 fs.mkdirSync(outDir,{recursive:true})
 const times=new Set([
  ...Object.keys(detail.prices||{}),
  ...Object.keys(detail.amounts||{}),
  ...Object.keys(detail.snapshots||{})
 ])
 for(const time of [...times].sort()){
  const minute={}
  if(detail.prices?.[time])minute.prices=detail.prices[time]
  if(detail.amounts?.[time])minute.amounts=detail.amounts[time]
  if(detail.snapshots?.[time])minute.snapshot=detail.snapshots[time]
  if(!Object.keys(minute).length)continue
  fs.writeFileSync(path.join(outDir,time.replace(':','-')+'.json'),JSON.stringify(minute))
  index.times.push(time)
 }
 fs.writeFileSync(path.join(dir,'detail-index-'+day+'.json'),JSON.stringify(index))
 return index.times.length
}
