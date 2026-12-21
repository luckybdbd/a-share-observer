import {beijing} from './market.mjs'

function browserPage(page){
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe')
  frame.hidden=true
  frame.setAttribute('sandbox','allow-scripts')
  const finish=rows=>{
   clearTimeout(timeout)
   window.removeEventListener('message',receive)
   frame.remove()
   if(Array.isArray(rows)&&rows.length<=1000)resolve(rows)
   else reject(Error('资金请求失败'))
  }
  const receive=e=>{if(e.source===frame.contentWindow&&e.origin==='null')finish(e.data)}
  const timeout=setTimeout(()=>finish(null),8000)
  window.addEventListener('message',receive)
  frame.src='money.html#'+page
  document.body.append(frame)
 })
}
async function serverPage(page){
 const url='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_bkzj_ssggzj?page='+page+'&num=1000&sort=r0_net&asc=0'
 const res=await fetch(url,{headers:{Referer:'https://vip.stock.finance.sina.com.cn/moneyflow/','User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(8000)})
 if(!res.ok)throw Error('资金请求失败')
 return res.json()
}
export async function fetchMoney(state,closing=false,readPage=typeof window==='undefined'?serverPage:browserPage){
 const seen=new Map()
 for(let page=1;page<=9;page++){
  if(!closing&&!beijing().active)throw Error('休盘')
  const rows=await readPage(page)
  if(!Array.isArray(rows))throw Error('资金数据异常')
  for(const row of rows){
   if(!/^(sh(60[0153]|68[89])|sz(00[0-3]|30[012])|bj92\d)\d{3}$/.test(row.symbol)||row.r0_net==null||row.changeratio==null)continue
   const value=+row.r0_net/1e8,change=+row.changeratio
   if(Number.isFinite(value)&&Number.isFinite(change))seen.set(row.symbol.slice(2),[value,change,+row.amount/1e8])
  }
  if(rows.length<1000)break
 }
 if(seen.size<4800)throw Error('资金覆盖不足')
 const market=[0,0,seen.size,seen.size],funds={}
 let net=0,matched=0,checked=0
 for(const [c,[v,p,amount]] of seen){
  if(p>0)market[0]++
  if(p<0)market[1]++
  net+=v
  if(!Object.hasOwn(state.bars,c))continue
  funds[c]=+v.toFixed(4)
  const expected=state.volumes?.[c]
  if(expected>0){
   checked++
   if(amount>0&&Math.abs(amount/expected-1)<0.25)matched++
  }
 }
 // Sina has no trade timestamp. Reject a different session using turnover.
 if(checked<100||matched<checked*.6)throw Error('资金与行情不匹配')
 return {day:state.day,time:state.time,net:+net.toFixed(2),source:'新浪',market,funds}
}
