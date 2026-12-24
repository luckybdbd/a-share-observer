import {beijing,compute} from '../site/market.mjs'

export function tradingMinutes(end){
 const times=[]
 for(const start of [570,780])for(let n=start;n<=start+120;n++){
  const t=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
  if(t<=end)times.push(t)
 }
 return times
}

export function rebuild(groups,state,archive,detail,tapes,amounts={}){
 const codes=Object.keys(state.bars)
 const times=tradingMinutes(state.time).filter(t=>!archive.frames[t]&&codes.every(c=>tapes[c]?.[t]>0))
 if(!times.length)return 0
 detail.names??=Object.fromEntries(codes.map(c=>[c,state.stocks[c][0]]))
 detail.prev??=Object.fromEntries(codes.map(c=>[c,state.bars[c].at(-1)]))
 detail.prices??={}
 archive.trends??={}
 for(const time of times){
  const prices=Object.fromEntries(codes.map(c=>[c,tapes[c][time]]))
  const stocks=Object.fromEntries(codes.map(c=>[c,[c,prices[c]]]))
  const r=compute(groups,{day:state.day,time,bars:state.bars,stocks})
  archive.frames[time]=r.frame
  archive.trends[time]=r.current
  detail.prices[time]=prices
  const verified=codes.filter(c=>Number.isFinite(amounts[c]?.[time]))
  if(verified.length){
   detail.amounts??={}
   detail.amounts[time]=Object.fromEntries(verified.map(c=>[c,amounts[c][time]]))
  }
 }
 archive.frames=Object.fromEntries(Object.entries(archive.frames).sort())
 archive.details=true
 return times.length
}

export async function fillHistory(groups,state,archive,detail){
 const missing=tradingMinutes(state.time).filter(t=>!archive.frames[t])
 if(!missing.length||(state.time!=='15:00'&&missing.length<12))return
 const queue=Object.keys(state.bars),tapes={},amounts={}
 const deadline=Date.now()+210000
 let failed=0
 async function worker(){
  while(queue.length&&Date.now()<deadline&&failed<8){
   const clock=beijing()
   if(clock.day!==state.day||(!clock.active&&!clock.closing&&!clock.lunch))return
   const c=queue.shift(),sym=(c.startsWith('92')?'bj':c.startsWith('6')?'sh':'sz')+c
   try{
    const r=await fetch('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+sym,{signal:AbortSignal.timeout(5500)})
    const d=(await r.json()).data[sym].data
    if(String(d.date)!==state.day.replaceAll('-',''))throw Error('date')
    const tape=Object.fromEntries(d.data.map(line=>{
     const [k,p]=line.split(/ +/)
     return [k.slice(0,2)+':'+k.slice(2),+p]
    }))
    if(state.time==='15:00'&&state.stocks[c][1]&&tape['15:00']!==state.stocks[c][1])throw Error('close')
    tapes[c]=tape
    amounts[c]=Object.fromEntries(d.data.map(line=>{
     const [k,,,amount]=line.split(/ +/)
     return [k.slice(0,2)+':'+k.slice(2),+amount]
    }))
    if(c.startsWith('92')&&!(Math.abs(amounts[c][state.time]/1e8-state.volumes?.[c])<0.01))delete amounts[c]
   }catch{failed++;queue.push(c)}
   await new Promise(resolve=>setTimeout(resolve,225))
  }
 }
 await Promise.all(Array.from({length:5},worker))
 console.log('Shared minute history',Object.keys(tapes).length,'stocks',rebuild(groups,state,archive,detail,tapes,amounts),'minutes')
}
