// Pure computation shared between the browser and the static snapshot publisher.
export function beijing(now=Date.now()){
 const cn=new Date(now+28800000),stamp=cn.toISOString(),day=stamp.slice(0,10),time=stamp.slice(11,16)
 const weekday=cn.getUTCDay()%6!==0
 const active=weekday&&((time>='09:30'&&time<'11:30')||(time>='13:00'&&time<'15:00'))
 return {day,time,active,lunch:weekday&&time>='11:30'&&time<'13:00',closing:weekday&&time>='15:03',label:active?'交易时段':weekday&&time>='11:30'&&time<'13:00'?'午间休盘':weekday&&time<'09:30'?'盘前':'休市'}
}
const sym=c=>(c.startsWith('92')?'bj':c.startsWith('6')?'sh':'sz')+c
const mean=(arr,n)=>arr.slice(-n).reduce((a,b)=>a+b,0)/n
export function stage(history,detailed=false){
 if(history.length<11||!history.slice(-11).every(v=>Number.isFinite(v)&&v>0))throw Error('日线不足')
 const p=history.at(-1),up=p>history.at(-6),long=p>history.at(-11)
 const above=mean(history,5)-mean(history,10)>1e-8
 if(up&&long&&above)return '多'
 if(!up&&!long&&!above)return '空'
 const base=up?'空转多':'多转空'
 if(!detailed)return base
 // Same transition numbering as the MA5/MA10 workbook.
 return base+(above===up?2:long===up?3:1)
}
export const keyNames=["AI硬件", "AI应用", "网络安全", "机器人", "商业航天", "互金证券", "药", "固态储能", "电", "算力"]
export const aiNames=["PCB", "CPO", "光上游", "半导体芯片", "半导体设备", "半导体上游", "MLCC", "存储"]
const pools={
 'AI硬件':['PCB','CPO','光上游','半导体芯片','半导体设备','半导体上游','MLCC','存储','AIDC'],
 '固态储能':['固态锂电','储能'],'电':['电力','电网设备']
}
export function strength(direct,confirm,newBull,negative,n){
 return +(100*(direct*3+confirm*2+newBull-negative)/n).toFixed(1)
}
export function trailing(price,bars,n){
 const prior=bars?.at(-n)
 return price>0&&prior>0?+((price/prior-1)*100).toFixed(2):null
}
export function maGap(bars,price){
 if(!(price>0)||bars?.length<9||!bars?.slice(-9).every(x=>Number.isFinite(x)&&x>0))return null
 const series=bars.concat(price)
 return +((mean(series,5)/mean(series,10)-1)*100).toFixed(6)
}
export function compute(groups,state){
 const {bars,stocks,day,time}=state
 const paths={},frame={},list=[],quotes={},stages={},previous={}
 let plus=0,minus=0,covered=0
 for(const [c,h] of Object.entries(bars)){
  const q=stocks[c]
  const price=q?.[1]||h.at(-1)
  const rate=q?.[2]??null
  if(q?.[1])covered++
  paths[c]=[stage(h),q?.[1]?stage(h.concat(price)):stage(h)]
  quotes[c]=[q?.[0]||c,q?.[1]??null,rate,q?.[3]??null,q?.[4]??null,state.money?.funds[c]??null,trailing(q?.[1],h,10),trailing(q?.[1],h,30),maGap(h,q?.[1]),q?.[5]??null,q?.[6]??null,state.volumes?.[c]??null]
 }
 for(const g of groups){
  const m={},counts={'多':0,'空转多':0,'多转空':0,'空':0},p={}
  let prior=0,candidates=0
  for(const c of g.codes){
   const [a,b]=paths[c]
   if(a==='多'||a==='空转多')prior++
   if(a==='空转多')candidates++
   m[c]=b;counts[b]++
   const key=a+'→'+b;p[key]=(p[key]||0)+1
  }
  const n=g.codes.length,bull=counts['多'],turnBull=counts['空转多']
  const pct=+(100*bull/n).toFixed(2)
  const direct=p['空→多']||0,confirm=p['空转多→多']||0,newBull=p['空→空转多']||0
  const negative=['多→多转空','多→空','多转空→空','空转多→空'].reduce((a,b)=>a+(p[b]||0),0)
  plus+=direct+confirm+newBull;minus+=negative
  const score=strength(direct,confirm,newBull,negative,n)
  frame[g.id]=[pct,turnBull,n,score,bull,g.sig]
  previous[g.id]=[prior,n,prior-candidates]
  list.push({id:g.id,name:g.name,paths:p,previousCandidates:candidates,negative,newBull})
  stages[g.id]=m
 }
 const byName=new Map(groups.map(g=>[g.name,g.codes]))
 const poolsByKey=[...keyNames,...aiNames].map(k=>[...new Set((pools[k]||[k]).flatMap(name=>byName.get(name)||[]))])
 const trend=i=>poolsByKey.map(codes=>codes.length?+(100*codes.filter(c=>paths[c][i]==='多').length/codes.length).toFixed(2):null)
 const current=trend(1)
 const dayEntry=[state.base,previous,trend(0),time==='15:00'?current:null]
 return {frame,dayEntry,current,previous,covered,quotes:{stocks:quotes},stages:{stamp:day+' '+time,groups:stages},market:{groups:list,generatedAt:day+' '+time,dataDate:day,overview:{positiveTransitions:plus,negativeTransitions:minus}}}
}
async function fetchData(url,asText=false){
 const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7500)})
 if(!r.ok)throw Error('行情源 HTTP '+r.status)
 return asText?new TextDecoder('gb18030').decode(await r.arrayBuffer()):r.json()
}
async function sessions(){
 const data=await fetchData('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000001,day,,,20,qfq&_='+Date.now())
 const item=data.data.sh000001
 return (item.day||item.qfqday).map(x=>x[0])
}
export async function batch(symbols){
 const str=await fetchData('https://qt.gtimg.cn/q='+symbols.join(',')+'&rt='+Date.now(),true)
 const rows={}
 for(const m of str.matchAll(/v_((?:sz|sh|bj)\d{6})="([^"]+)"/g)){
  const a=m[2].split('~'),date=a[30]||''
  if(!/^\d{14}$/.test(date)||!(+a[3]>0&&+a[4]>0))continue
  rows[m[1]]=[a[1],+a[3],a[32]?+a[32]:null,+a[4],date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6,8),date.slice(8,10)+':'+date.slice(10,12),a[37]?+a[37]/10000:null,a[49]?+a[49]:null,a[38]?+a[38]:null,a[31]?+a[31]:null,+a[45]>0?+a[45]:null,+a[44]>0?+a[44]:null]
 }
 return rows
}
const benchmarks=['sh000001','sz399001','sz399006','sh000680']
const tapes=new Map()
async function priorTape(symbol,base){
 const key=symbol+base
 if(!tapes.has(key)){
  const data=await fetchData('https://web.ifzq.gtimg.cn/appstock/app/day/query?code='+symbol)
  const tape=data.data[symbol].data.find(d=>d.date===base.replaceAll('-',''))
  if(!tape)throw Error('缺少上个交易日分时')
  tapes.set(key,new Map(tape.data.map(line=>{
   const [time,,,amount]=line.split(/\s+/)
   return [time,+amount/1e8]
  })))
 }
 return tapes.get(key)
}
// Parse quote wrappers as data. Never execute provider JavaScript.
const thsCodes=['1A0001','399001']
const thsHeaders={
 'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
 Referer:'https://stockpage.10jqka.com.cn/',
 Accept:'*/*'
}
async function thsQuote(path){
  const res=await fetch('https://d.10jqka.com.cn/v6/'+path+'.js',{cache:'no-store',headers:thsHeaders,signal:AbortSignal.timeout(4500)})
  if(!res.ok)throw Error('同花顺不可用')
 const raw=await res.text()
 return JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1))
}
export function summarizeTHS(rows,day,time){
 const stamp=rows[0]?.updateTime
 if(rows.length!==2||!stamp||!stamp.startsWith(day+' ')||stamp.slice(11,16)!==time)return null
 let up=0,down=0,total=0,amount=0,net=0
 const valid=v=>v!==''&&v!=null&&Number.isFinite(+v)&&+v>=0
 for(const [i,r] of rows.entries()){
  if(r?.[5]!==thsCodes[i]||r.updateTime!==stamp||![37,38,39,19].every(k=>valid(r[k]))||+r[37]<1000||+r[38]+ +r[39]>+r[37]||!(+r[19]>0))return null
  total+=+r[37];up+=+r[38];down+=+r[39];amount+=+r[19]
  // THS 大单(主力): exclude medium and small trades (259/260, 237/238).
  const pairs=[223,225]
  if(!pairs.every(k=>valid(r[k])&&valid(r[k+1]))||!pairs.some(k=>+r[k]||+r[k+1]))net=NaN
  for(const k of pairs)net+=r[k]-r[k+1]
 }
 return {time,market:[up,down,total],mainNet:Number.isFinite(net)?+(net/1e8).toFixed(2):null,amount:amount/1e8}
}
export async function thsBoard(day,time,base){
 const rows=await Promise.all(thsCodes.map(async c=>{
  const query=()=>thsQuote('realhead/hs_'+c+'/last')
  return (await query().catch(query)).items
 }))
 const result=summarizeTHS(rows,day,time)
 if(result&&time==='15:00'){
  try{
   const amounts=await Promise.all(thsCodes.map(async c=>{
    const d=await thsQuote('line/hs_'+c+'/00/last')
    return +d.data.split(';').find(row=>row.startsWith(base.replaceAll('-','')+','))?.split(',')[6]
   }))
   if(amounts.every(v=>v>0))result.yesterday=(amounts[0]+amounts[1])/1e8
  }catch{}
 }
 return result
}
export async function marketBoard(rows,day,base,time){
 const indices=benchmarks.map(code=>{
  const q=rows[code]
  return q?.[4]===day&&(time!=='15:00'||q[5]>='15:00')?[q[1],q[9],q[2]]:null
 })
 const amounts=benchmarks.slice(0,2).map((code,i)=>indices[i]&&rows[code][6])
 const amount=amounts.every(Number.isFinite)?amounts[0]+amounts[1]:null
 let yesterday=null
 try{
  const [sh,sz]=await Promise.all(benchmarks.slice(0,2).map(code=>priorTape(code,base)))
  const stamp=time.replace(':','')
  const total=sh.get(stamp)+sz.get(stamp)
  if(Number.isFinite(total)&&total>0)yesterday=total
 }catch{}
 return {indices,amount,yesterday}
}
export async function live(seed,clock=beijing(),settle=false){
 const closing=settle&&clock.closing,lunch=settle&&clock.lunch
 if(!clock.active&&!closing&&!lunch)throw Error('休盘暂停')
 const day=clock.day,codes=Object.keys(seed.bars),rows={}
 const indexRows=await batch(benchmarks).catch(()=>({}))
 const missing=benchmarks.filter(k=>indexRows[k]?.[4]!==day)
 if(missing.length)Object.assign(indexRows,await batch(missing).catch(()=>({})))
 const index=indexRows.sh000001
 if(!index)throw Error('指数无报价')
 if(index[4]!==day)throw Error('指数未开盘，保留最近快照')
 const time=closing?'15:00':lunch?'11:30':index[5]
 if(lunch&&(index[5]<'11:30'||index[5]>='13:00'))throw Error('午间行情时间异常')
 if(closing&&index[5]<'15:00')throw Error('指数尚未收盘')
 if(!closing&&!lunch&&(time<'09:30'||time>='15:00'||(time>='11:30'&&time<'13:00')||Math.abs(Date.parse(day+'T'+clock.time+'Z')-Date.parse(day+'T'+time+'Z'))>180000))throw Error('指数时间异常')
 const batches=[]
 for(let i=0;i<codes.length;i+=65)batches.push(codes.slice(i,i+65).map(sym))
 await Promise.all(Array.from({length:4},async()=>{
  while(batches.length){
   const symbols=batches.shift()
   for(let i=0;i<2;i++){
    if(!closing&&!beijing().active&&!(lunch&&beijing().lunch))throw Error('休盘暂停')
    try{
     const valid=q=>q?.[4]===day&&q[5]>=(closing?'15:00':'09:25')
     const pending=symbols.filter(k=>!valid(rows[k])||[2,6,7,8,10,11].some(j=>!Number.isFinite(rows[k][j])))
     if(!pending.length)break
     const result=await batch(pending)
     for(const k of pending){
      const q=result[k]
      if(!valid(q))continue
      if(rows[k]?.[5]===q[5])for(const j of [2,6,7,8,10,11])q[j]??=rows[k][j]
      q[2]??=+((q[1]/q[3]-1)*100).toFixed(2)
      rows[k]=q
     }
    }catch{}
   }
  }
 }))
 let base=seed.base
 if(seed.day!==day){
  if(!closing&&!beijing().active&&!(lunch&&beijing().lunch))throw Error('休盘暂停')
  const dates=await sessions()
  base=dates.filter(d=>d<day).at(-1)
  if(!base||dates.filter(d=>d>seed.base&&d<=base).length!==1||base!==seed.day)throw Error('缺少连续交易日，等待补线')
 }
 const stocks={},bars={},volumes={}
 let fresh=0
 for(const code of codes){
  const q=rows[sym(code)]
  const ok=q&&q[4]===day&&q[5]>=(closing?'15:00':'09:25')
  let h=seed.bars[code]
  if(base!==seed.base){
   const close=ok?q[3]:seed.stocks[code]?.[1]
   if(close)h=h.slice(-29).concat(close)
  }
  if(ok){
   fresh++
   stocks[code]=[q[0],q[1],q[2],q[7],q[8],q[10],q[11]]
   volumes[code]=q[6]??null
  }else stocks[code]=[q?.[0]||seed.stocks[code]?.[0]||code,null,null]
  bars[code]=h
 }
 if(closing&&Object.values(rows).some(q=>q[4]===day&&q[5]>='09:30'&&q[5]<'15:00'))throw Error('部分个股尚未收盘')
 if(fresh<codes.length*.95)throw Error('行情覆盖不足，保留上次快照')
 if(lunch&&!beijing().lunch)throw Error("午休已结束")
 const [board,ths]=await Promise.all([marketBoard(indexRows,day,base,time),thsBoard(day,time,base).catch(()=>null)])
 if(ths)board.ths=ths
 return {day,time,base,bars,stocks,volumes,board,money:seed.day===day?seed.money:null}
}
export function moneyFrame(groups,state){
 const m=state.money
 if(!m||m.day!==state.day)return {}
 const values={}
 for(const g of groups){
  if(g.codes.every(c=>Number.isFinite(m.funds[c]))){
   const sum=g.codes.reduce((a,c)=>a+m.funds[c],0)
   values[g.id]=[+sum.toFixed(4),+g.codes.reduce((a,c)=>a+(state.volumes?.[c]||0),0).toFixed(2),g.sig]
  }
 }
 return {[m.time]:[m.source,values]}
}
