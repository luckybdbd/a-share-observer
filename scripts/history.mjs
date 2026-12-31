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

const indexCodes=['sh000001','sz399001','sz399006','sh000680']
export function buildIndexBoards(series,times){
 const boards={}
 for(const time of times){
  if(!series.every(s=>s.now.has(time)))continue
  const indices=series.map(s=>{
   const price=s.now.get(time).price,delta=price-s.prec
   return [+price.toFixed(2),+delta.toFixed(2),+(delta/s.prec*100).toFixed(2)]
  })
  const amount=series.slice(0,2).reduce((sum,s)=>sum+s.now.get(time).amount,0)/1e8
  let yesterday=null
  if(series[0].prev?.has(time)&&series[1].prev?.has(time)){
   const total=series[0].prev.get(time).amount+series[1].prev.get(time).amount
   if(Number.isFinite(total)&&total>0)yesterday=total/1e8
  }
  boards[time]={indices,amount,yesterday}
 }
 return boards
}

export async function fillBoards(state,detail){
 const day=state.day.replaceAll('-','')
 const parse=rows=>new Map(rows.map(line=>{
  const [k,p,,amount]=line.trim().split(/\s+/)
  return [k.slice(0,2)+':'+k.slice(2),{price:+p,amount:+amount}]
 }))
 const series=await Promise.all(indexCodes.map(async code=>{
  const r=await fetch('https://web.ifzq.gtimg.cn/appstock/app/day/query?code='+code,{signal:AbortSignal.timeout(8000)})
  if(!r.ok)throw Error('指数分时不可用')
  const days=(await r.json()).data?.[code]?.data
  const at=Array.isArray(days)?days.findIndex(x=>x.date===day):-1
  if(at<0)return null
  return {prec:+days[at].prec,now:parse(days[at].data),prev:days[at+1]?parse(days[at+1].data):null}
 }))
 if(series.some(x=>!x))return 0
 const fresh=buildIndexBoards(series,tradingMinutes(state.time))
 detail.boards??={}
 for(const [time,board] of Object.entries(fresh)){
  board.ths=detail.snapshots?.[time]?.board?.ths??detail.boards[time]?.ths
  if(!board.ths)delete board.ths
  detail.boards[time]=board
 }
 detail.boards=Object.fromEntries(Object.entries(detail.boards).sort())
 return Object.keys(fresh).length
}

export async function fillHistory(groups,state,archive,detail){
 const missing=tradingMinutes(state.time).filter(t=>!archive.frames[t])
 if(!missing.length)return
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
