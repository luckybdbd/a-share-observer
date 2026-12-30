import {tradingMinutes,rebuild,buildIndexBoards} from './history.mjs'
import {writeSplitDetail} from './detail.mjs'
import {summarizeTHS,beijing,stage,compute,live,strength,trailing,maGap} from '../site/market.mjs'
import {pairPlot} from '../site/plots.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const groups=json('site/groups.json'),seed=json('feed/state.json')
assert.equal(tradingMinutes('11:30').length,121)
assert.equal(tradingMinutes('13:00')[121],'13:00')
const tapes=Object.fromEntries(Object.keys(seed.bars).map(c=>[c,{'09:30':seed.bars[c].at(-1)}]))
const shared={frames:{}}
assert.equal(rebuild(groups,{...seed,time:'09:30'},shared,{},tapes),1)
assert.equal(rebuild(groups,{...seed,time:'09:30'},shared,{},tapes),0)
const idxSeries=[
 {prec:100,now:new Map([['09:30',{price:100,amount:1e8}],['09:31',{price:101,amount:2e8}]]),prev:new Map([['09:30',{amount:.4e8}],['09:31',{amount:.5e8}]])},
 {prec:200,now:new Map([['09:30',{price:200,amount:2e8}],['09:31',{price:198,amount:4e8}]]),prev:new Map([['09:30',{amount:1e8}],['09:31',{amount:3e8}]])},
 {prec:300,now:new Map([['09:30',{price:300,amount:9e8}],['09:31',{price:303,amount:9e8}]])},
 {prec:400,now:new Map([['09:30',{price:400,amount:9e8}],['09:31',{price:396,amount:9e8}]])}
]
const idxBoards=buildIndexBoards(idxSeries,['09:30','09:31','09:32'])
assert.deepEqual(idxBoards['09:31'].indices,[[101,1,1],[198,-2,-1],[303,3,1],[396,-4,-1]])
assert.equal(idxBoards['09:31'].amount,6)
assert.equal(idxBoards['09:31'].yesterday,3.5)
assert.equal(idxBoards['09:30'].yesterday,1.4)
assert.equal(idxBoards['09:32'],undefined)
const splitRoot=fs.mkdtempSync('tmp-detail-')
const splitCount=writeSplitDetail(splitRoot+'/archive','2026-12-30',{
 bars:{'000001':[1,2]},names:{'000001':'测试'},prev:{'000001':1},boards:{'09:30':{indices:[],amount:1}},
 prices:{'09:30':{'000001':10}},amounts:{'09:30':{'000001':100}},snapshots:{}
})
assert.equal(splitCount,1)
assert.equal(json(splitRoot+'/archive/detail-index-2026-12-30.json').boards['09:30'].amount,1)
assert.deepEqual(json(splitRoot+'/archive/detail-2026-12-30/09-30.json'),{prices:{'000001':10},amounts:{'000001':100}})
fs.rmSync(splitRoot,{recursive:true,force:true})
for(const t of ['09:29','11:30','11:59','12:59','15:00','20:00']){
 const clock=beijing(Date.parse('2026-12-21T'+t+':00+08:00'))
 assert.equal(clock.active,false)
 await assert.rejects(live(seed,clock),/休盘/)
}
for(const t of ['09:30','11:29','13:00','14:59'])assert(beijing(Date.parse('2026-12-21T'+t+':00+08:00')).active)
assert(!beijing(Date.parse('2026-12-20T10:10:00+08:00')).active)
assert.equal(stage([1,2,3,4,5,6,7,8,9,10,11]),'多')
assert.equal(stage([11,10,9,8,7,6,5,4,3,2,1]),'空')
assert.equal(stage([11,10,9,8,7,6,5,4,3,2,7]),'空转多')
assert.equal(stage([1,2,3,4,5,6,7,8,9,10,5]),'多转空')
assert.equal(strength(1,0,0,0,1),300)
assert.equal(strength(0,0,0,1,1),-100)
assert.equal(trailing(120,Array(30).fill(100),30),20)
assert.equal(trailing(120,[100],30),null)
assert(!groups.some(g=>g.id==='defense'||g.name==='军工'))
assert.deepEqual(groups.find(g=>g.name==='网络安全').codes.filter(c=>['300229','300674'].includes(c)),['300229','300674'])
assert(groups.find(g=>g.name==='网络安全').codes.length===41)
assert(groups.find(g=>g.name==='金属矿业').codes.includes('600366'))
assert(groups.find(g=>g.name==='金属矿业').codes.length===40)
assert.deepEqual(new Set(groups.flatMap(g=>g.codes)),new Set(Object.keys(seed.bars)))
const pairSamples=[
 {k:'11:29',identity:0,value:60,bull:30,total:50,reliable:true},
 {k:'11:30',identity:0,value:60,bull:30,total:50,reliable:true},
 {k:'13:00',identity:0,value:72,bull:34,total:50,reliable:true},
 {k:'13:01',identity:0,value:72,bull:34,total:50,reliable:true},
]
const pairSegments=(samples,t='13:01')=>[...pairPlot({name:'午休连线测试'},samples,t).matchAll(/<path fill="none"[^>]* d="([^"]+)"/g)].map(m=>m[1])
const noonPaths=pairSegments(pairSamples)
assert.equal(noonPaths.length,2)
for(const d of noonPaths)assert.equal((d.match(/M/g)||[]).length,1,'午休压缩到同一刻度后应连续连接')
for(const d of pairSegments(pairSamples.map((s,i)=>i>=2?{...s,identity:1}:s)))assert.equal((d.match(/M/g)||[]).length,2,'样本口径变化仍应断开')
for(const d of pairSegments(pairSamples.map((s,i)=>i===2?{...s,k:'13:20'}:i===3?{...s,k:'13:21'}:s),'13:21'))assert.equal((d.match(/M/g)||[]).length,2,'实际采样缺口仍应断开')
const snap=compute(groups,seed)
assert.equal(Object.keys(snap.frame).length,groups.length)
for(const g of groups){
 const [,candidate,n,score,bull]=snap.frame[g.id]
 assert.equal(n,g.codes.length);assert(bull+candidate<=n)
 assert(score>=-100&&score<=300)
}
const elMap=new Map()
function el(k){
 if(!elMap.has(k))elMap.set(k,{value:'',dataset:{},querySelector:el,setAttribute(){},replaceChildren(){},classList:{toggle(){}}})
 return elMap.get(k)
}
let resume
globalThis.document={querySelector:el,addEventListener(name,fn){if(name==='visibilitychange')resume=fn},hidden:true}
globalThis.Option=class{}
let tick
globalThis.setInterval=fn=>{tick=fn}
globalThis.fetch=async path=>({ok:true,json:()=>json('site/'+path.split('?')[0])})
const observerModule=await import('../site/observer.mjs')
assert.equal(observerModule.stampedPoolDownloadName('多空趋势.xlsx',new Date(2026,11,23,18,10,20)),'多空趋势_20261223_1810.xlsx')
assert.equal(observerModule.stampedPoolDownloadName('多空趋势.xlsx',new Date(2026,0,2,3,4,5)),'多空趋势_20260102_0304.xlsx')
const hhmm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
const ledgerSamples=[...Array.from({length:121},(_,i)=>({k:hhmm(570+i),identity:1,reliable:true,value:i})),...Array.from({length:11},(_,i)=>({k:hhmm(780+i),identity:1,reliable:true,value:1000+i}))]
const ledger=observerModule.windowDeltas(ledgerSamples)
assert.equal(ledger.get('09:34')[5],null,'五分钟记录从09:35开始')
assert.equal(ledger.get('09:35')[5],5)
assert.equal(ledger.get('09:44')[15],null,'开盘前15分钟尚无完整15分钟变化')
assert.equal(ledger.get('09:45')[15],15,'15分钟由3个5分钟变化相加')
assert.equal(ledger.get('09:59')[30],null,'开盘前30分钟尚无完整30分钟变化')
assert.equal(ledger.get('10:00')[30],30,'30分钟由6个5分钟变化相加')
assert.equal(ledger.get('10:01')[15],15,'非5分钟时点沿用最近已完成的5分钟记录')
assert.equal(ledger.get('13:00')[30],30,'午休不产生新记录，最近完成的窗口值继续显示')
assert.equal(ledger.get('13:05')[5],5,'午后第一个5分钟变化只比较13:00到13:05，不含休盘跳空')
assert.equal(ledger.get('13:05')[15],15,'午后窗口按最近的5分钟记录相加')
const changedIdentity=Array.from({length:56},(_,i)=>({k:hhmm(570+i),identity:570+i<605?1:2,reliable:true,value:i}))
const changedLedger=observerModule.windowDeltas(changedIdentity)
assert.equal(changedLedger.get('10:05')[5],null,'口径变化后的第一个检查点不继承旧口径5分钟变化')
assert.equal(changedLedger.get('10:15')[15],null,'口径变化后未凑齐同口径的3条5分钟记录')
assert.equal(changedLedger.get('10:20')[15],15,'同口径3条5分钟记录齐全后恢复15分钟变化')
await new Promise(r=>setTimeout(r,40))
assert(el('#desk').innerHTML.includes('跳级 × 3'))
assert(el('#desk').innerHTML.includes('多 ＋ 空转多'))
const ticks=['1A0001','399001'].map(code=>({5:code,updateTime:'2026-12-21 15:00',19:3e8,37:2000,38:1100,39:800,223:2e8,224:1e8,225:0,226:0,237:7e8,238:1e8,259:5e8,260:2e8}))
assert.deepEqual(summarizeTHS(ticks,'2026-12-21','15:00'),{time:'15:00',amount:6,market:[2200,1600,4000],mainNet:2})
assert.equal(summarizeTHS(ticks,'2026-12-21','14:59'),null)
assert.equal(summarizeTHS(ticks,'2026-12-22','15:00'),null)
assert(!el('#desk').innerHTML.includes('只看自选'))
assert.equal(el('#dmain').innerHTML.split('value="20" selected').length,3)
assert.equal(el('#dmain').innerHTML.split('点击分组名称隐藏 / 显示').length,3)
const options=el('#dmain').innerHTML.match(/扩散率 <select id="dlimit">(.*?)<\/select>/)[1]
assert.deepEqual([...options.matchAll(/>(\d+)</g)].map(m=>+m[1]),[5,10,15,20,30])
assert(options.includes('selected>5<'))
assert(el('#desk').innerHTML.includes('<b>侦察</b><span>A股爆破实验室</span>'))
assert(el('#dmain').innerHTML.includes('https://luckybdbd.github.io/ma-cycle3-backtest/'))
const rankHtml=el('#dmain').innerHTML
assert(!rankHtml.includes('展开个股阶段迁移统计'))
assert(!/data-star=|☆|★|自选/.test(el('#desk').innerHTML+rankHtml))
assert(rankHtml.includes('download="多空趋势.xlsx"')&&rankHtml.includes('data-download-base="多空趋势.xlsx"')&&rankHtml.includes('https://luckybdbd.github.io/tide-ashare/'))
assert(rankHtml.includes('>买卖决策</a>')&&!rankHtml.includes('>持仓决策</a>'))
assert(rankHtml.indexOf('30 分</button>')<rankHtml.indexOf('下载股池')&&rankHtml.indexOf('下载股池')<rankHtml.indexOf('买卖决策'))
assert(rankHtml.includes('主力净流入'))
const currentStages=compute(groups,seed).stages.groups
const expectedTemp=groups.reduce((sum,g)=>sum+100*Object.values(currentStages[g.id]).filter(v=>v==='多'||v==='空转多').length/g.codes.length,0)/groups.length
assert(rankHtml.includes('市场温度</span><b style="color:#'))
assert(rankHtml.includes('>'+expectedTemp.toFixed(1)+'%</b><small>扩散率 · '+groups.length+' 组等权'))
console.log('Temperature',expectedTemp.toFixed(1),groups.length)
if(seed.board?.ths?.mainNet!=null)assert(!rankHtml.includes('同花顺')&&rankHtml.includes('较昨同期'))
const thsSample={indices:[],ths:{time:'11:30',market:[2200,1600,4000],mainNet:12.34,amount:1234.5,yesterday:1200}}
const amountUp=observerModule.boardCards(thsSample,{source:'新浪',time:'11:30',net:9})
assert(!amountUp.includes('同花顺')&&amountUp.includes('主力净流入</span><b')&&amountUp.includes('全市场成交额</span><b'))
assert(amountUp.includes('class="amount-diff up" style="color:#c53b35"')&&amountUp.includes('+34.5 亿'))
assert(!amountUp.includes('新浪主力')&&!amountUp.includes('腾讯'))
const liveAmount=observerModule.boardCards({...thsSample,amount:1170,yesterday:1100},null)
assert(liveAmount.includes('1170.0 亿')&&liveAmount.includes('+70.0 亿')&&liveAmount.includes('amount-diff up'),'实时成交额优先于同花顺旧快照')
const amountDown=observerModule.boardCards({...thsSample,ths:{...thsSample.ths,amount:1100}},null)
assert(amountDown.includes('class="amount-diff down" style="color:#07815b"')&&amountDown.includes('-100.0 亿'))
const amountFlat=observerModule.boardCards({...thsSample,ths:{...thsSample.ths,amount:1200}},null)
assert(amountFlat.includes('class="amount-diff flat" style="color:#687479"')&&amountFlat.includes('0.0 亿'))
const noThs=observerModule.boardCards({indices:[]},{source:'新浪',time:'11:30',net:9,market:[1,2,3]})
assert(!noThs.includes('同花顺')&&!noThs.includes('新浪')&&!noThs.includes('腾讯'))
assert(el('#dnote').textContent.includes('主力同花顺')&&el('#dnote').textContent.includes('成交额实时')&&!el('#dnote').textContent.includes('新浪'))
for(const event of rankHtml.split('<div class="devents">')[1].split('</div>').filter(s=>s.includes('data-id='))){
 assert.match(event.replace(/<[^>]+>/g,''),/15分钟[+-]\d+\.\d{2}%$/)
}
function rendered(){
 const s=el('#dmain').innerHTML
 for(const label of ['分组排行榜','重点分组多占比','AI硬件分组多占比','科创综指','全市场成交额','量比','换手','30日涨幅','资金与结构共振','扩散率和多占比分时走势'])assert(s?.includes(label),label)
 assert(!s.includes('NaN')&&!s.includes('undefined'))
 assert.equal((s.match(/<tr data-id=/g)||[]).length,groups.length)
}
rendered()
assert(el('#dmain').innerHTML.includes('多占比↓'))
for(const item of ['#009789','#b68200','较昨日','较盘中高点','资金净流入·亿','趋势','data-stage='])assert(el('#dmain').innerHTML.includes(item),item)
assert(el('#dmain').innerHTML.indexOf('全市场成交额')<el('#dmain').innerHTML.indexOf('市场温度'))
assert(el('#dmain').innerHTML.includes('5-10间距 ↓'))
assert.equal(maGap(Array(9).fill(10),10),0)
assert.equal(maGap([8,8,8,8,8,12,12,12,12],12),20)
assert.equal(maGap([1,2],3),null)
assert.equal(maGap(Array(9).fill(10),null),null)
const rankHead=rankHtml.split('<thead>')[1].split('</thead>')[0]
assert.match(rankHead,/资金净流入·亿.*data-tide-sort="score".*强度.*资金与结构共振/)
assert.equal((rankHtml.split('<tbody>')[1].split('</tr>')[0].match(/<td[ >]/g)||[]).length,9)
const stockHeaders=['代码','名称','现价','涨幅','趋势','5-10间距','量比','换手','总市值·亿','流通市值·亿','成交额·亿','主力净额·亿','10日涨幅']
const stockPanel=rankHtml.split('class="dstock"')[1]
for(const [i,h] of stockHeaders.entries())assert(stockPanel.includes(h)&&(!i||stockPanel.indexOf(h)>stockPanel.indexOf(stockHeaders[i-1])))
for(const [up,long,above,label] of [
 [1,0,0,'空转多1'],[1,0,1,'空转多2'],[1,1,0,'空转多3'],
 [0,1,1,'多转空1'],[0,1,0,'多转空2'],[0,0,1,'多转空3']
]){
 const a=above?8:12,b=above?12:8
 const series=[long?9:11,a,a,a,a,up?9:11,b,b,b,b,10]
 assert.equal(stage(series,true),label)
 assert.equal(stage(series),label.slice(0,-1))
}
assert(!stockPanel.includes('</strong>%'))
assert(!rankHtml.includes('</strong> 亿'))
const sample=Object.keys(seed.stocks)[0]
const testQuote=compute(groups,seed).quotes.stocks[sample]
assert.deepEqual(testQuote.slice(9),[seed.stocks[sample][5]??null,seed.stocks[sample][6]??null,seed.volumes[sample]??null])
for(const stock of [2,3,4,5,6,7,8,9,10,11,12,13]){
 for(let i=0;i<2;i++){
  el('#desk').onclick({target:{closest:()=>({dataset:{stock:String(stock)}})}})
  rendered()
 }
}
for(const g of groups.slice(0,2)){
 el('#desk').onclick({target:{closest:s=>s==='[data-id]'?{dataset:{id:g.id}}:null}})
 const html=el('#dmain').innerHTML
 const markers=[...html.matchAll(/<g data-id="([^"]+)"([^>]*)>/g)]
 assert.deepEqual(markers.filter(m=>m[2].includes('rotation-focus')).map(m=>m[1]),[g.id])
 assert.equal(markers.at(-1)[1],g.id)
 assert(html.includes('<b>板块轮动轨迹</b>')&&!html.includes('纵轴 ·'))
 const [,turn,total,,bull]=compute(groups,seed).frame[g.id]
 assert(html.includes('<div class="dfocus">'+g.name+'　分组多占比'+snap.frame[g.id][0].toFixed(1)+'%'))
 assert(html.includes('　扩散率 '+(100*(bull+turn)/total).toFixed(1)+'%　强度 '))
}
for(const key of ['yesterday','bullChange','pct','score','fund','drop','delta','value','label','sync']){
 for(const dir of [1,-1]){
  el('#desk').onclick({target:{closest:()=>({dataset:{tideSort:key}})}})
  rendered()
 }
}
el('.dbar select').value=Object.keys(json('feed/days.json')).sort().at(-2)
await el('.dbar select').onchange()
assert(el('#dstatus').textContent.includes('历史快照'))
assert(!el('#dmain').innerHTML.includes('NaN'))
if(json('feed/days.json')['2026-12-21']&&json('feed/archive/2026-12-21.json').details){
 el('.dbar select').value='2026-12-21'
 await el('.dbar select').onchange()
 el('[type=range]').value=Object.keys(json('feed/archive/2026-12-21.json').frames).sort().indexOf('14:45')
 el('[type=range]').oninput()
 await new Promise(r=>setTimeout(r,120))
 rendered()
 assert(el('#dmain').innerHTML.includes('腾讯分时价'))
 assert(el('#dmain').innerHTML.includes('data-stage='))
}
console.log('Trading hours, MA phases, data, ranking and replay passed.')

// Drive the real page timer across a new trading day with local provider fixtures.
const realNow=Date.now
let time='09:29',calls=0,failMoney=false,hangPoll=false
Date.now=()=>Date.parse('2030-01-07T'+time+':00+08:00')
const symbols=Object.keys(seed.bars).map(c=>(c.startsWith('92')?'bj':c.startsWith('6')?'sh':'sz')+c)
const sampleSymbols=[...new Set([...symbols,...Array.from({length:5300},(_,i)=>'sh60'+String(i).padStart(4,'0'))])].slice(0,5100)
// Fill out the market beyond the tracked stocks with valid exchange codes.
for(let i=0;i<4000;i++)sampleSymbols.push('sz00'+String(i).padStart(4,'0'))
const moneySymbols=[...new Set(sampleSymbols)].filter(k=>/^(sh(60[0153]|68[89])|sz(00[0-3]|30[012])|bj92\d)\d{3}$/.test(k)).slice(0,5100)
globalThis.fetch=async url=>{
 calls++
 if(hangPoll){hangPoll=false;return new Promise(()=>{})}
 if(!url.startsWith('https:'))return {ok:true,json:()=>json('site/'+url.split('?')[0])}
 if(url.includes('fqkline'))return {ok:true,json:()=>({data:{sh000001:{day:[[seed.base],[seed.day],['2030-01-07']]}}})}
 if(url.includes('MoneyFlow')){
  if(failMoney)throw Error('offline')
  const i=(Number(new URL(url).searchParams.get('page'))-1)*1000
  return {ok:true,json:()=>moneySymbols.slice(i,i+1000).map(symbol=>({symbol,changeratio:0.01,amount:1e8,r0_net:time==='09:30'?1e8:2e8}))}
 }
 if(!url.startsWith('https://qt.gtimg.cn'))throw Error('optional feed offline')
 const quotes=url.split('q=')[1].split('&')[0].split(',').map(sym=>{
  const a=Array(51).fill('1')
  a[30]='20300107'+time.replace(':','')+'00'
  a[37]='10000';a[3]=time==='09:30'?'17.31':'19.82'
  return 'v_'+sym+'="'+a.join('~')+'";'
 }).join('')
 return {ok:true,arrayBuffer:()=>Buffer.from(quotes)}
}
document.hidden=false
el('.dbar select').value=''
await tick()
assert.equal(calls,0)
time='09:30';await tick()
assert(el('#dstatus').textContent.includes('2030-01-07 09:30'),el('#dstatus').textContent)
assert(el('#dnote').textContent.includes('分组资金 09:30'))
assert(el('#dmain').innerHTML.includes('17.31'))
const first=calls
time='09:30';await tick();assert.equal(calls,first)
time='09:31';await tick()
assert(el('#dmain').innerHTML.includes('19.82'))
assert(el('#dnote').textContent.includes('分组资金 09:31'))
failMoney=true;time='09:32';await tick()
assert(el('#dstatus').textContent.includes('资金直连未更新'))
assert(el('#dnote').textContent.includes('分组资金 09:31'))
failMoney=false
const beforePause=calls
time='09:40';document.hidden=true;await tick();assert.equal(calls,beforePause)
document.hidden=false;el('.dbar select').value=seed.day;await tick();assert.equal(calls,beforePause)
el('.dbar select').value='';time='09:45';await tick()
assert(el('#dmain').innerHTML.includes('共振按同窗变化'))
assert(el('#dnote').textContent.includes('分组资金 09:45'))
const beforeLunch=calls
time='11:30';await tick();time='12:59';await tick();assert.equal(calls,beforeLunch)
time='11:41'
await resume()
for(let i=0;i<100&&!el('#dstatus').textContent.includes('2030-01-07 11:30');i++)await new Promise(r=>setTimeout(r,10))
assert(el('#dstatus').textContent.includes('2030-01-07 11:30'),el('#dstatus').textContent)
const settled=calls
time='12:30';await tick();assert.equal(calls,settled);await resume();assert.equal(calls,settled+3)
time='13:00';await tick()
assert(el('#dnote').textContent.includes('分组资金 13:00'))
assert(el('#dstatus').textContent.includes('2030-01-07 13:00'))
// Phone locked during trading, then foregrounded. Keep morning history.
document.hidden=true
const locked=calls
time='13:06';await tick();assert.equal(calls,locked)
document.hidden=false;await resume()
assert(el('#dstatus').textContent.includes('2030-01-07 13:06'))
assert(el('#dnote').textContent.includes('分组资金 13:06'))
assert(el('#dnote').textContent.includes('7 个时点'),el('#dnote').textContent)
time='13:07';await tick()
assert(el('#dstatus').textContent.includes('2030-01-07 13:07'))
time='13:08';hangPoll=true
const stuck=tick()
await new Promise(r=>setTimeout(r,20))
assert.equal(el('#refresh').disabled,true,'挂起的刷新应锁住刷新按钮')
time='13:54';await tick()
assert(el('#dstatus').textContent.includes('2030-01-07 13:54'),'超过45秒的挂起刷新应自动解除并完成重试')
assert.equal(el('#refresh').disabled,false)
const afterLunch=calls
time='15:00';await tick();assert.equal(calls,afterLunch)
Date.now=realNow
console.log('Opening, minute updates, funding failure, lunch break, resumption and close passed.')
