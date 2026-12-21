import fs from 'node:fs'
import {beijing,compute,live,moneyFrame} from '../site/market.mjs'
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const save=(f,d)=>fs.writeFileSync(f,JSON.stringify(d))
const groups=read('site/groups.json'),seed=read('feed/state.json'),days=read('feed/days.json')
const clock=beijing()
async function funds(){
 const seen=new Map()
 for(let page=1;page<=9;page++){
  if(!clock.closing&&!beijing().active)throw Error('休盘')
  const res=await fetch('https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_bkzj_ssggzj?page='+page+'&num=1000&sort=r0_net&asc=0',{
   headers:{Referer:'https://vip.stock.finance.sina.com.cn/moneyflow/','User-Agent':'Mozilla/5.0'},
   signal:AbortSignal.timeout(8000)})
  const rows=await res.json()
  if(!Array.isArray(rows))throw Error('Invalid money feed')
  for(const row of rows){
   if(!/^(sh(60[0153]|68[89])|sz(00[0-3]|30[012])|bj92\d)\d{3}$/.test(row.symbol)||row.r0_net==null||row.changeratio==null)continue
   const value=+row.r0_net/1e8,change=+row.changeratio
   if(Number.isFinite(value)&&Number.isFinite(change))seen.set(row.symbol.slice(2),[value,change])
  }
  if(rows.length<1000)break
 }
 if(seen.size<4800)throw Error('Insufficient market coverage')
 const market=[0,0,seen.size,seen.size],funds={}
 let net=0
 for(const [c,[v,p]] of seen){
  if(p>0)market[0]++
  if(p<0)market[1]++
  net+=v
  if(Object.hasOwn(seed.bars,c))funds[c]=+v.toFixed(4)
 }
 return {day:clock.day,time:clock.time,net:+net.toFixed(2),source:'新浪',market,funds}
}
async function update(){
 if(!clock.active&&!clock.closing)return
 if(clock.closing&&seed.day===clock.day&&seed.time==='15:00')return
 const state=await live(seed,clock,clock.closing)
 if(state.day+' '+state.time<=seed.day+' '+seed.time)return
 try{state.money=await funds()}catch(err){console.warn('资金快照未更新',err.message)}
 if(!clock.closing&&!beijing().active)return
 const result=compute(groups,state)
 const file='feed/archive/'+state.day+'.json'
 const archive=fs.existsSync(file)?read(file):{frames:{},flows:{}}
 const detailFile='feed/archive/detail-'+state.day+'.json'
 const detail=fs.existsSync(detailFile)?read(detailFile):{bars:state.bars}
 ;(detail.snapshots??={})[state.time]={stocks:state.stocks,volumes:state.volumes,board:state.board,money:state.money}
 save(detailFile,detail)
 archive.details=true
 archive.frames[state.time]=result.frame
 ;(archive.trends??={})[state.time]=result.current
 Object.assign(archive.flows,moneyFrame(groups,state))
 days[state.day]=result.dayEntry
 save(file,archive);save('feed/days.json',days);save('feed/state.json',state)
 console.log('Snapshot',state.day,state.time,result.covered)
}
if(process.argv.includes('--update')){
 try{await update()}catch(e){
   if(!e.message.includes('指数未开盘'))throw e
   console.log(e.message)
 }
}
const state=read('feed/state.json')
const report=compute(groups,state)
if(report.covered<0.95*Object.keys(state.bars).length)throw Error('Invalid quote bundle')
if(!days[state.day])throw Error('Missing archive')
fs.mkdirSync('site/data',{recursive:true})
for(const file of ['state.json','days.json','archive'])fs.cpSync('feed/'+file,'site/data/'+file,{recursive:true})
console.log('Build',state.day,state.time,report.covered,report.market.overview)
