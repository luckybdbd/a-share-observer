import {fetchMoney} from './money.mjs?v=21'
import {beijing,stage as trendStage,compute,live,moneyFrame} from './market.mjs?v=27'
import {mainChart,aiChart,pairPlot} from './plots.mjs?v=22'
const store={
 getItem(k){try{return localStorage.getItem('aso:'+k)}catch{return null}},
 setItem(k,v){try{localStorage.setItem('aso:'+k,v)}catch{}}
}
let groups,marketData,cloud,cache,days={},feedMessage='',lastPull=0,fetching=false,remoteAt=0,pollRun=0,pollStartedAt=0
const POLL_TIMEOUT=45000
let remote={},memo={},auto=true
const replayName=d=>'frames:'+d
function readMemo(d){
 if(!memo[d]){try{memo[d]=JSON.parse(store.getItem(replayName(d)))||{}}catch{memo[d]={}}}
 return memo[d]
}

const root=document.querySelector('#desk')
const $=s=>root.querySelector(s)
export function stampedPoolDownloadName(name, now = new Date()) {
 const pad = value => String(value).padStart(2, '0')
 const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`
 const dot = String(name).lastIndexOf('.')
 return dot > 0 ? `${name.slice(0, dot)}_${stamp}${name.slice(dot)}` : `${name}_${stamp}`
}
document.addEventListener('click', event => {
 const link = event.target?.closest?.('a[data-download-base]')
 if (!link) return
 link.download = stampedPoolDownloadName(link.dataset.downloadBase || link.download || 'download')
}, true)
const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
const session=t=>t<='11:30'?1:t>='13:00'?2:0
const signed=n=>n==null?'—':(n>0?'+':'')+n.toFixed(2)
const color=n=>n>0?'#c53b35':n<0?'#07815b':'#687479'
function temperatureColor(n){
 if(!Number.isFinite(n)||Math.abs(n-50)<=5)return '#596971'
 const level=Math.abs(n-50)
 const scale=n<50?['#288267','#087754','#00563a']:['#c15348','#c3312f','#981b25']
 return scale[level>=25?2:level>=15?1:0]
}
const metric=(n,unit='')=>'<strong style="color:'+color(n)+'">'+signed(n)+(n==null?'':unit)+'</strong>'
const read=async path=>{
 const res=await fetch('data/'+path+'.json'+(path==='state'||path==='days'||path.startsWith('archive/')?'?t='+Math.floor(Date.now()/60000):''),{cache:'no-store',signal:AbortSignal.timeout(12000)})
 if(!res.ok) throw Error(path)
 return res.json()
}
const liveTrend={},liveFlows={}
const limits=[5,10,15,20,30]
let tideLimit=Number(store.getItem('desk-tide-limit'))||10
let frames={},flows={},times=[],day='',win=15,index=0,timer,request=0,selected='',sound=false,ctx
const alerted=new Map()
root.className='shell'
const recorded=new Map(),details=new Map(),minutes=new Map(),minuteLoading=new Set(),minuteErrors=new Set()
function forgetDetails(date){
 details.delete(date)
 for(const k of [...minutes.keys()])if(k.startsWith(date+' '))minutes.delete(k)
 for(const k of [...minuteErrors])if(k.startsWith(date+' '))minuteErrors.delete(k)
}
root.innerHTML=`
<div class="dhead"><div class="wordmark" title="A-Share-Observer"><img src="mark.svg?v=23" width="30" height="30" alt=""><b>侦察</b><span>A股爆破实验室</span></div><span class="dmode" id="session"></span><span id="dstatus" role="status">正在读取快照…</span><button id="refresh">刷新</button><button id="dmonitor" aria-pressed="true">自动 · 60 秒</button><details><summary>设置与口径</summary><div><b>A 股盘中观察</b><p>北京时间周一至周五 09:30–11:30、13:00–15:00，页面在前台每 60 秒尝试直取腾讯、同花顺及新浪数据；一次刷新超过 45 秒未返回会自动解除卡住并在下一轮重试；检测到网页脚本有更新时自动刷新页面。新浪资金时间为采集对应的行情分钟，非交易所时间戳。午休和收盘停止轮询，打开或恢复页面时，缺少当次休盘快照会补取一次。休市日以行情日期为准。</p><p>指数、量比、换手、总市值、流通市值和个股成交额取自腾讯。市值与成交额单位为亿元。涨跌平和主力净流入使用同花顺上证指数、深证成指的当前分钟快照，同花顺快照缺失时显示“—”，不再回退新浪或腾讯。全市场成交额实时取腾讯上证指数与深证成指成交额合计（沪深两市），较昨同期对照上一交易日同一分钟，收盘后比较全天；增加为红色、减少为绿色、相同为灰色。主力净流入按同花顺沪深两市大单和超大单买入额减卖出额合计，剔除中单和小单，统计范围可能和 App 首页不同。个股、分组资金仍取新浪。趋势按 MA5 方向、MA10 方向及 MA5 与 MA10 的相对位置判断。过渡阶段的数字表示均线组合，1 为仅 MA5 转向，2 为 MA5 已越过 MA10，3 为两线同向但尚未交叉。5-10间距＝（MA5 ÷ MA10 − 1）× 100%，盘中按现价计算。10 日和 30 日涨幅按现价与对应交易日前收盘价比较，未做额外复权。个股缺报价时沿用上个阶段，个股明细会注明。计算仅供观察。</p><button id="dsound">声音关</button><p>同组同向冷却 10 分钟，仅实时提醒。时间轴按所选窗口的扩散率变化绝对值筛选，阈值默认 5 个百分点。榜单退潮状态另按下方口径判断。</p><p><b>强度</b><br>（跳级 × 3 ＋ 转多确认 × 2 ＋ 新增蓄势 × 1 − 负向迁移）÷ 分组样本 × 100</p>
<p>跳级指空 → 多，转多确认指空转多 → 多，新增蓄势指空 → 空转多。负向迁移包括多 → 多转空、多 → 空、多转空 → 空、空转多 → 空。新计算不设上下限，历史快照保留当时记录。</p>
<p><b>扩散率</b><br>（多 ＋ 空转多）÷ 分组样本 × 100%<br>多占比 ＝ 多 ÷ 分组样本 × 100%</p>
<p>两列括号为较昨收变化，单位为百分点。点括号可按变化排序。共振优先比较同窗资金增量与多占比变化，缺少同期快照时使用累计净额与强度。</p><p>分组变更后重新计算高点，旧快照按总数量判断是否可比。</p>
<label>短时退潮阈值 <select id="tideLimit">${limits.map(n=>'<option '+(n===tideLimit?'selected':'')+'>'+n+'</option>').join('')}</select> 个百分点</label>
<p>5/15/30 分钟变化以 5 分钟为最小记录单位：09:35 起、下午 13:05 起每 5 分钟记录一条同口径扩散率变化，下午首条只比较 13:00→13:05，午休不产生记录；5 分钟取最近 1 条，15 分钟取最近 3 条相加，30 分钟取最近 6 条相加。非 5 分钟时点沿用最近完成的记录；开盘未凑齐对应条数前显示待比较，凑齐后全天切换不再各自寻找不同基线。状态优先级：数据缺失 → 加速退潮（所选窗口下降达阈值且较盘中高点回落至少 15 个百分点）→ 短时退潮（所选窗口下降达阈值）→ 高位退潮（日内扩散率曾达 60% 且回落至少 15 个百分点）→ 待比较（没有同口径窗口基线）→ 收缩（窗口变化小于 0）→ 扩散（大于 0）→ 持平（等于 0）。高点仅取已采集的同口径快照。</p>市场温度为各组扩散率的等权均值，仅计入当前时点数据有效的分组。45% 至 55% 显示灰色，低于 45% 显示绿色，高于 55% 显示红色，离中间区间越远颜色越深。改善指净转多强度为正。市场广度按有效行情统计。个人提醒仅存于浏览器。轨迹与事件优先使用共享分钟记录，本机实时观测补充尚未发布的时点。腾讯分钟价重建的历史中，未采集的资金显示为缺失。回放的大盘指数和成交额按存档分钟重现；未采集同花顺快照的分钟，主力净流入和涨跌平显示—。</div></details></div>
<div class="dbar"><b>盘中回放</b><select aria-label="选择回放日"></select>
<button id="dplay">播放</button><input type="range" min="0" value="0" aria-label="回放进度"><b id="dtime"></b>
<span id="dnote"></span></div>
<div id="dmain"></div>`
const select=$('.dbar select'),slider=$('[type=range]')
function pause(){clearInterval(timer);timer=null;$('#dplay').textContent='播放'}
function menu(){
 const current=select.value
 const list=Object.keys(days).filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)).sort().reverse()
 select.replaceChildren(new Option('最新快照',''),...list.map(d=>new Option(d,d)))
 select.value=current
}
function paintClock(){
 const cn=beijing()
 const text=select.value?'历史回放':cn.label
 $('#session').textContent=text
 $('#session').classList.toggle('open',cn.active&&!select.value)
 $('#dmonitor').textContent=!auto?'已暂停':select.value||!cn.active?'自动 · 休眠':'自动 · 60 秒'
 $('#dmonitor').setAttribute('aria-pressed',String(auto))
 $('#refresh').disabled=fetching
 $('#refresh').textContent=fetching?'读取中…':select.value?'回到最新':'刷新'
}
async function download(){
 const [state,index]=await Promise.all([read('state'),read('days')])
 if(!index[state.day])throw Error('数据版本不一致')
 const archive=await read('archive/'+state.day).catch(()=>remote[state.day]||{})
 if(cloud&&cloud.day+' '+cloud.time>state.day+' '+state.time)return
 cloud=state
 days={...days,...index}
  if(Object.keys(archive.frames||{}).length!==Object.keys(remote[state.day]?.frames||{}).length)forgetDetails(state.day)
 remote[state.day]=archive
 remoteAt=Date.now()
 menu()
}
function present(state,refresh=false){
 const r=compute(groups,state)
 cache=state;marketData=r.market;marketData.isIntraday=beijing().active&&beijing().day===state.day
 recorded.set(state.day+' '+state.time,state)
 if(recorded.size>245)recorded.delete(recorded.keys().next().value)
 days[state.day]=r.dayEntry
 ;(liveTrend[state.day]??={})[state.time]=r.current
 const local=readMemo(state.day)
 local[state.time]=r.frame
 store.setItem(replayName(state.day),JSON.stringify(local))
 if(select.value)return
 const hist=remote[state.day]
 day=state.day
 frames={...local,...hist?.frames,[state.time]:r.frame}
 Object.assign(liveFlows[day]??={},moneyFrame(groups,state))
 flows={...hist?.flows,...liveFlows[day]}
 times=Object.keys(frames).filter(k=>k<=state.time).sort()
 slider.max=times.length-1;index=times.length-1
 draw(refresh);paintClock()
}
async function load(){
 const id=++request,date=select.value
 paintClock()
 if(!date){if(cache)present(cache);if(auto)resumeLive();return}
 try{
  if(!remote[date])remote[date]=await read('archive/'+date).catch(()=>null)
  if(id!==request||date!==select.value)return
  const hist=remote[date]
  const data={...readMemo(date),...hist?.frames}
  const ts=Object.keys(data).sort()
  if(!ts.length)throw Error('暂无记录')
  day=date;frames=data;flows={...hist?.flows,...liveFlows[date]};times=ts
  slider.max=ts.length-1;index=0;draw()
 }catch{if(id===request)$('#dstatus').textContent='该日期暂无记录，请切换日期。'}
}
// One catch-up per session when opening or restoring a stale tab. No break-time polling.
let caughtUp='',resuming=false
async function resumeLive(){
 const cn=beijing()
 if(document.hidden||select.value||!auto||fetching||resuming)return
 if(cn.active){
  // A hidden tab may have missed a deployment or aborted the last quote.
  if(Date.now()-remoteAt>=60000)remoteAt=0
  if(!cache||cache.day!==cn.day||cache.time<cn.time)lastPull=0
  return poll()
 }
 const target=cn.lunch?'11:30':cn.closing?'15:00':null
 if(!target||!cache)return
 const stamp=cn.day+' '+target
 if(cache.day+' '+cache.time>=stamp){
  if(Date.now()-remoteAt>60000){
   resuming=true
   try{
    await download()
    if(!select.value&&!document.hidden&&auto)present(cache)
   }catch{}finally{resuming=false}
  }
  return
 }
 if(caughtUp===stamp)return
 caughtUp=stamp
 resuming=true
 try{
  if(Date.now()-remoteAt>30000)await download().catch(()=>{})
  if(document.hidden||select.value||!auto)return
  if(cloud&&cloud.day+' '+cloud.time>=stamp){
   feedMessage='站点快照'
   present(cloud)
  }else await poll(true)
 }finally{resuming=false}
}
function recoverStuckPoll(){
 if(!fetching||!pollStartedAt||Date.now()-pollStartedAt<=POLL_TIMEOUT)return
 pollRun++;fetching=false;pollStartedAt=0;lastPull=0
 feedMessage='响应超时 · 自动重试'
 paintClock()
}
async function poll(force=false){
  const cn=beijing()
  paintClock()
  const closing=force&&(cn.closing||cn.lunch)
  if(fetching||select.value||(!cn.active&&!closing)||(!force&&(!auto||document.hidden||Date.now()-lastPull<59500)))return
  const run=++pollRun
  fetching=true;pollStartedAt=lastPull=Date.now();paintClock()
  const alive=()=>run===pollRun
  try{
   if(!groups)groups=await fetch('groups.json',{cache:'no-store'}).then(r=>r.json())
   if(!alive())return
   if(force||!cloud||Date.now()-remoteAt>300000)await download().catch(()=>{})
   if(!alive())return
   if(!cloud)throw Error('未取得基准快照')
   const base=cache&&cache.day+' '+cache.time>cloud.day+' '+cloud.time?cache:cloud
   const state=await live(base,cn,closing)
   if(!alive())return
   if(select.value||(!force&&(!auto||document.hidden)))return
  if(!state.board?.ths){
   // THS is not CORS-readable in the browser. Keep its latest same-day
   // server snapshot instead of switching the summary to Sina/Tencent.
   const known=[cache,cloud].find(x=>x?.day===state.day&&x.board?.ths)
   if(known)state.board.ths=known.board.ths
  }
  const fallback=[cache,cloud].filter(x=>x?.money?.day===state.day&&x.money.time<=state.time).map(x=>x.money).sort((a,b)=>b.time.localeCompare(a.time))[0]
  state.money=fallback??null
  if((closing||beijing().active)&&(!cache||cache.day<state.day)){
   feedMessage='腾讯直连 · 资金读取中'
   present(state);menu()
  }
   let fundsFailed=false
   try{state.money=await fetchMoney(state,closing)}catch{fundsFailed=true}
   if(!alive())return
   if(fundsFailed&&Date.now()-remoteAt>60000&&beijing().active){
    await download().catch(()=>{})
    if(!alive())return
    if(cloud.money?.day===state.day&&cloud.money.time<=state.time&&(!state.money||state.money.time<cloud.money.time))state.money=cloud.money
  }
  if((!closing&&!beijing().active)||select.value||(!auto&&!force))return
  if(cache&&state.day+' '+state.time<cache.day+' '+cache.time)throw Error('行情时间回退')
  feedMessage=(closing?'休盘快照':'腾讯直连')+(fundsFailed?' · 资金直连未更新':'')
  present(state,true);menu()
  store.setItem('latest',JSON.stringify(state))
  }catch(err){
   if(!alive())return
   feedMessage=err.message.includes('未开盘')?'等待开盘 · 60 秒后重试':'直连未更新 · 使用快照'
   if(beijing().active&&Date.now()-remoteAt>60000)await download().catch(()=>{})
   if(!alive())return
   if(!select.value&&cloud&&(!cache||cloud.day+' '+cloud.time>cache.day+' '+cache.time))present(cloud)
  else if(!select.value&&cache&&cloud?.money?.day===cache.day&&cloud.money.time<=cache.time&&(!cache.money||cloud.money.time>cache.money.time))present({...cache,money:cloud.money})
  else if(!select.value&&cache)present(cache)
  else if(!cache)$('#dstatus').textContent='数据源不可用，请刷新重试。'
  }finally{if(alive()){fetching=false;pollStartedAt=0;paintClock()}}
}
function prior(keys,t,w,tolerance=2){
 const target=min(t)-w
 let best=null,bestGap=Infinity
 for(const k of keys){
  if(k>t)break
  if(session(k)!==session(t))continue
  const gap=Math.abs(min(k)-target)
  if(gap<=tolerance&&(gap<bestGap||(gap===bestGap&&k>best))){best=k;bestGap=gap}
 }
 return best
}
export function windowDeltas(samples){
 const steps=[],out=new Map(),none={5:null,15:null,30:null}
 let seen=null,prev=null
 for(const p of samples){
  const m=min(p.k),side=m>=570&&m<=690?1:m>=780&&m<=900?2:0
  if(!side){seen=0;prev=null;out.set(p.k,{...none});continue}
  if(side!==seen){seen=side;prev=null}
  const checkpoint=m%5===0
  if(checkpoint){
   if(!p.reliable)prev=null
   else{
    if(prev&&prev.identity===p.identity&&m-min(prev.k)===5)steps.push({identity:p.identity,delta:p.value-prev.value})
    prev=p
   }
  }
  const sums={}
  for(const w of [5,15,30]){
   const n=w/5,arr=steps.slice(-n)
   sums[w]=p.reliable&&arr.length===n&&arr.every(x=>x.identity===p.identity)?arr.reduce((a,x)=>a+x.delta,0):null
  }
  out.set(p.k,sums)
 }
 return out
}
function diffusionSeries(id,keys,windowMinutes,threshold){
 const result=[],peaks=new Map()
 let segment=0,previous=0,signatureSeen=''
 for(const k of keys){
  const data=frames[k][id]
  if(!data)continue
  const [pct,candidates,total,,exactBull,signature]=data
  // Older snapshots stored bullPct rounded to two decimals.
  const bull=exactBull??Math.round(pct*total/100)
  const included=bull+candidates
  const reliable=total>0&&Number.isInteger(bull)&&Number.isInteger(candidates)&&bull>=0&&candidates>=0&&included<=total
  const value=reliable?100*included/total:null
  if(previous!==total||(signature&&signatureSeen&&signature!==signatureSeen)){
   segment++;signatureSeen=''
  }
  previous=total
  if(signature)signatureSeen=signature
  const identity=segment
  let peak=peaks.get(identity),drop=null
  if(reliable){
   if(peak)drop=value-Math.max(peak.value,value)
   if(!peak||peak.value<value){peak={value,k};peaks.set(identity,peak)}
  }
  result.push({k,value,bull,candidates,included,total,identity,reliable,peak,drop})
 }
 const deltas=windowDeltas(result)
 let lastAlert=-Infinity
 for(let i=0;i<result.length;i++){
  const p=result[i],delta=deltas.get(p.k)?.[windowMinutes]??null
  const fast=delta!=null&&delta<=-threshold+1e-8
  const deep=p.drop!=null&&p.peak.value>=60&&p.drop<=-15+1e-8
  const flag=fast||deep
  const alert=flag&&!result[i-1]?.flag&&min(p.k)-lastAlert>=10
  if(alert)lastAlert=min(p.k)
  p.delta=delta;p.flag=flag;p.alert=alert
  p.label=!p.reliable?'数据缺失':fast&&deep?'加速退潮':fast?'短时退潮':deep?'高位退潮':delta==null?'待比较':delta<0?'收缩':delta>0?'扩散':'持平'
 }
 return result
}
let tideSort='pct',tideDirection=-1
function sortHeader(key,label){
 const active=tideSort===key
 const arrow=active?(tideDirection===1?'↑':'↓'):'↕'
 const order=active?(tideDirection===1?'ascending':'descending'):'none'
 return `<th aria-sort="${order}"><button data-tide-sort="${key}" aria-pressed="${active}" title="点击切换升序和降序">${label} ${arrow}</button></th>`
}
function sortedTides(rows){
 if(tideSort==='default')return [...rows].sort((a,b)=>Number(!!b.tide?.flag)-Number(!!a.tide?.flag)||
 (a.tide?.delta??Infinity)-(b.tide?.delta??Infinity)||(a.tide?.drop??Infinity)-(b.tide?.drop??Infinity)||(a.tide?.value??101)-(b.tide?.value??101))
 const value=r=>tideSort==='yesterday'?r.changeYesterday:r[tideSort]??r.tide?.[tideSort]
 return [...rows].sort((a,b)=>{
  const x=value(a),y=value(b)
  if(typeof x==='string'&&typeof y==='string')return tideDirection*x.localeCompare(y,'zh-CN')
  if(!Number.isFinite(x)||!Number.isFinite(y))return Number.isFinite(y)-Number.isFinite(x)
  return tideDirection*(x-y||a.g.id.localeCompare(b.g.id))
 })
}
function previousBreadth(group,date){
 const prev=days[date],entry=prev?.[1]?.[group.id]
 return entry?.[1]?{date:prev[0],value:100*entry[0]/entry[1],bull:entry[2]==null?null:100*entry[2]/entry[1],n:entry[1]}:null
}
function ratio(value,change,key){
 const d=Number.isFinite(change)?+change.toFixed(1):null
 return '<td><b>'+ (value==null?'—':value.toFixed(1)+'%')+'</b> <button class="vs" data-tide-sort="'+key+'" title="按较昨收变化排序" style="color:'+color(d)+'">('+(d==null?'—':(d>0?'+':'')+d.toFixed(1)+'%')+')'+(key===tideSort?(tideDirection===1?'↑':'↓'):'')+'</button></td>'
}
function tideTable(rows,focus,minute){
 const ordered=sortedTides(rows)
 const head=[['delta',win+'分Δ'],['drop','较盘中高点'],['label','状态'],['fund','资金净流入·亿'],['score','强度'],['sync','资金与结构共振']]
 const pair=(k,name,y)=>'<th class="ratio-head">'+[[k,name],[y,'较昨日']].map(([key,label])=>'<button data-tide-sort="'+key+'" aria-pressed="'+(tideSort===key)+'">'+label+(tideSort===key?(tideDirection===1?'↑':'↓'):'')+'</button>').join('/')+'</th>'
 return '<div class="dlist"><table><thead><tr><th><button data-tide-sort="default" title="恢复退潮优先">分组</button></th>'+pair('pct','多占比','bullChange')+pair('value','扩散率','yesterday')+head.map(([k,n])=>sortHeader(k,n)).join('')+'</tr></thead><tbody>'+ordered.map(r=>{
 const v=r.tide
 return `<tr data-id="${r.g.id}" class="${focus===r?'dactive':''}"><td>${r.g.name}</td>
 ${ratio(r.pct,r.bullChange,'bullChange')}${ratio(v?.value,r.changeYesterday,'yesterday')}
 <td>${metric(v?.delta)}</td>
 <td title="${v?.peak?v.peak.k+' 高点 '+v.peak.value.toFixed(1)+'%':'无可比高点'}">${metric(v?.drop)}</td>
 <td class="${v?.flag?'tideWarn':''}">${r.label}</td><td>${metric(r.fund)}</td><td>${metric(r.score)}</td><td>${r.sync}</td></tr>`
 }).join('')+'</tbody></table>'+'</div><small>括号较昨收 · '+win+'分及较高点均指扩散率变化（百分点） · '+(minute?'共振按同窗变化':'共振按累计资金与强度')+'</small>'
}
// Undo the non-uniform viewBox stretch for tick labels only.
const axisObserver=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
 for(const {target:svg,contentRect:{width,height}} of entries){
  if(!width||!height)continue
  const sx=svg.viewBox.baseVal.width/width,sy=svg.viewBox.baseVal.height/height
  for(const label of svg.querySelectorAll('text')){
   const x=+label.getAttribute('x'),y=+label.getAttribute('y')
   label.setAttribute('transform','translate('+x+' '+y+') scale('+sx+' '+sy+') translate('+(-x)+' '+(-y)+')')
  }
 }
})
function draw(refresh=false){
 const t=times[index];if(!t)return
 slider.value=index
 const live=!select.value
 const latest=live&&marketData.dataDate===day&&cache.time===t
 const snap=latest?cache:snapshot(day,t)
 const keys=Object.keys(flows).sort(), ft=prior(keys,t,0,3), bt=prior(keys,t,win,3)
 const base=prior(times,t,win)
 const minute=!!(base&&ft&&bt&&flows[ft][0]===flows[bt][0])
 const cumulative=snap?.money?.day===day?moneyFrame(groups,snap)[snap.money.time]?.[1]:flows[ft]?.[1]
 const dk=times.slice(0,index+1)
 const stamp=t
 const all=marketData.groups.filter(g=>frames[t][g.id]).map(g=>{
 const [pct,candidates,n,score]=frames[t][g.id],old=frames[base]?.[g.id]
 const diff=old?.[2]===n?+(pct-old[0]).toFixed(2):null
 const now=flows[ft]?.[1][g.id],before=flows[bt]?.[1][g.id]
 const flow=now&&before&&now[2]===before[2]&&flows[ft][0]===flows[bt][0]?+(now[0]-before[0]).toFixed(3):null
 const state=flow==null||diff==null?'—':flow>0?(diff>0?'同步增强':diff<0?'资金回流':'资金先行'):flow<0?(diff<0?'同步减弱':diff>0?'背离':'资金流出'):'资金持平'
 const series=diffusionSeries(g.id,dk,win,tideLimit)
 const tidePoint=stamp&&series.at(-1)?.k===stamp?series.at(-1):null
 const prev=previousBreadth(g,day)
 const changeYesterday=prev?.n===n&&tidePoint?.reliable?tidePoint.value-prev.value:null
 const bullChange=prev?.n===n&&prev.bull!=null&&tidePoint?.reliable?100*tidePoint.bull/n-prev.bull:null
 const fund=cumulative?.[g.id]?.[0]??null
 const sync=minute&&flow!=null&&diff!=null?state:fund==null||score==null?'—':!score||!fund?'中性':score>0?(fund>0?'同步增强':'背离'):(fund<0?'同步减弱':'资金回流')
 return {g,series,prev,bullChange,fund,sync,label:tidePoint?.label||'待采集',changeYesterday,tide:tidePoint,pct,n,candidates,score,diff,flow,state,amount:now?.[1]}
 }).sort((a,b)=>(Math.abs(b.diff||0)-Math.abs(a.diff||0))||b.pct-a.pct)
 const rows=all
 $('#dtime').textContent=t
 const cn=beijing(),valid=latest
 const cash=snap?.money?.day===day?snap.money:null
  const board=snap?.board??remote[day]?.boards?.[t]??details.get(day)?.boards?.[t]??null
 const age=cn.day===day?min(cn.time)-min(t):Infinity
 const staleFunds=live&&cn.active&&(!cash||min(t)-min(cash.time)>3)
 const warning=live&&(staleFunds||day!==cn.day||cn.active&&age>3||cn.closing&&t<'15:00'||feedMessage.includes('未更新'))
 const coverage=valid?Object.values(cache.stocks).filter(q=>q[1]).length:0
 $('#dstatus').className=warning?'warn':''
 $('#dstatus').textContent=live?[day+' '+t,feedMessage||'站点快照',coverage+'/'+Object.keys(cache.bars).length+' 只',day!==cn.day?'非今日数据':cn.active&&age>3?'延迟 '+age+' 分钟':''].filter(Boolean).join(' · '):day+' '+t+' · 历史快照'
  $('#dnote').textContent=all.length+' 组 · '+(index+1)+' 个时点 · 结构 '+(base||'—')+' → '+t+' · 主力同花顺 '+(board?.ths?.time||'暂无')+' · '+(live?'成交额实时 ':'成交额 ')+t+' · 分组资金 '+(cash?.time||ft||'未同步')+(staleFunds?' · 分组资金延迟':'')
 const validGroups=all.filter(r=>r.tide?.reliable)
 const temp=validGroups.length?validGroups.reduce((s,r)=>s+r.tide.value,0)/validGroups.length:null
 const scored=all.filter(r=>r.score!=null)
 const max=k=>rows.filter(r=>r[k]!=null).sort((a,b)=>b[k]-a[k])[0]
 const leader=max('pct'),best=max('score')
 const card=(label,v,hint,ink='inherit')=>'<div class="stat"><span>'+label+'</span><b style="color:'+ink+'">'+v+'</b><small>'+hint+'</small></div>'
 const matrix=rows.some(r=>r.score!=null)
 const x=v=>32+v*4.5,y=v=>150-Math.max(-120,Math.min(120,v*(matrix?2:6)))
 const split=x(30)
 const focus=rows.find(r=>r.g.id===selected)||sortedTides(rows)[0]
 // Paint the selection last so nearby sectors cannot cover it.
 const points=rows.filter(r=>(matrix?r.score:r.diff)!=null)
 .sort((a,b)=>Number(a===focus)-Number(b===focus)).map(r=>{
 const v=matrix?r.score:r.diff
 const a=x(r.pct),b=y(v),c=color(r.flow??v)
 const path=times.slice(0,index+1).filter(k=>session(k)===session(t)&&min(t)-min(k)<=30).map(k=>{
 const p=frames[k][r.g.id],q=frames[prior(times,k,win)]?.[r.g.id]
 const z=matrix?p?.[3]:p&&q&&p[2]===q[2]?p[0]-q[0]:null
 return z==null?'':x(p[0])+','+y(z)
 }).join(' ')
 return `<g data-id="${r.g.id}"${r===focus?' class="rotation-focus"':''}><title>${r.g.name} · 分组多占比${r.pct.toFixed(1)}% / ${v}</title><polyline fill="none" stroke="${c}" opacity=".35" stroke-width="2" points="${path}"/><circle cx="${a}" cy="${b}" r="${Math.min(14,5+Math.sqrt(r.amount||0)/5)}" fill="${c}" stroke="white" opacity=".8"/>${r===focus?'<text x="'+(a>340?a-95:a+9)+'" y="'+(b-8)+'">'+r.g.name+'</text>':''}</g>`
 }).join('')
 const events=[]
 const savedLimit=Number(store.getItem('diffusion-limit'))
 const limit=limits.includes(savedLimit)?savedLimit:5
 const cooldown=new Map()
 for(const {g,series} of rows){
 for(const {k,delta,flag,label} of series){
 if(delta==null||Math.abs(delta)+1e-8<limit)continue
 const key=g.id+':'+Math.sign(delta)
 if(min(k)-cooldown.get(key)<10)continue
 cooldown.set(key,min(k))
 const warning=flag&&delta<0
 events.push('<div class="'+(warning?'tideWarn':'')+'" data-id="'+g.id+'">'+k+'　'+g.name+(warning?' · '+label:'')+'　'+win+'分钟<strong style="color:'+color(delta)+'">'+signed(delta)+'%</strong></div>')
 if(refresh&&sound&&live&&marketData.isIntraday&&k===t&&Date.now()-Date.parse(day+'T'+t+':00+08:00')<180000&&!(Date.now()-alerted.get(key)<600000)){
 alerted.set(key,Date.now())
 if(Date.now()-(alerted.get('last')||0)>3000){
 alerted.set('last',Date.now());const osc=ctx.createOscillator(),gain=ctx.createGain()
 gain.gain.value=.04;osc.frequency.value=delta>0?720:390;osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.16)
 }
 }
 }
 }
 events.sort((a,b)=>a.split('>')[1].slice(0,5).localeCompare(b.split('>')[1].slice(0,5)))
 const stockX=$('.dstock')?.scrollLeft||0
 const panel=$('#dmain'),scroll=$('.dlist')?.scrollTop||0
 const kept=['.devents','.dstock'].map(k=>[k,$(k)?.scrollTop||0])
 const same=panel.dataset.group===focus?.g.id
 panel.dataset.group=focus?.g.id||''
 panel.innerHTML=`<div class="dcards">
 ${boardCards(board,cash)}
 ${card('市场温度',temp==null?'—':temp.toFixed(1)+'%','扩散率 · '+validGroups.length+' 组等权',temperatureColor(temp==null?null:+temp.toFixed(1)))}
 ${card('改善板块',scored.length?scored.filter(r=>r.score>0).length+' / '+scored.length:'—','净转多强度为正')}
 </div>
 <div class="dgrid"><div class="dbox quadrant"><b>板块轮动轨迹</b>
 <svg viewBox="0 0 510 300" aria-label="板块轮动四象限">
 <path d="M32 150H482 M${split} 15V280" stroke="#b7c3c6" stroke-dasharray="4 4"/>
 <g fill="#758386"><text x="35" y="20">低位改善</text><text x="410" y="20">强势扩散</text><text x="35" y="276">低位走弱</text><text x="410" y="276">高位回落</text><text x="8" y="154">0</text><text x="30" y="296">0%</text><text x="155" y="296">30%</text><text x="360" y="296">多头占比 → 100%</text></g>${points}</svg>
 <small>点选查看板块 · 尾迹近 30 分钟 · ${ft?'气泡按成交额缩放，有资金增量时按增量着色':'按纵轴正负着色'} · 超界贴边</small>
 <div class="dfocus">${focus?focus.g.name+'　分组多占比'+focus.pct.toFixed(1)+'%　扩散率 '+(focus.tide?.reliable?focus.tide.value.toFixed(1)+'%':'—')+'　强度 '+(focus.score??'—')+'　'+focus.sync:''}</div>
 </div>
 <div class="dbox ranks"><div class="rank-tools"><b>分组排行榜</b>${[5,15,30].map(w=>'<button data-win="'+w+'" aria-pressed="'+(win===w)+'">'+w+' 分</button>').join('')}
 <a href="https://luckybdbd.github.io/ma-cycle3-backtest/downloads/多空趋势.xlsx" download="多空趋势.xlsx" data-download-base="多空趋势.xlsx" title="下载多空趋势 Excel">下载股池</a>
 <a href="https://luckybdbd.github.io/tide-ashare/" target="_blank" rel="noopener noreferrer" title="打开潮汐 · A股决策台">买卖决策</a><a href="https://luckybdbd.github.io/ma-cycle3-backtest/" target="_blank" rel="noopener noreferrer" title="打开5破10推演量化策略">5破10量化</a></div>
 ${tideTable(rows,focus,minute)}</div>
 </div>
 <div class="triptych">
 <div class="dbox pair">${focus?pairPlot(focus.g,focus.series.filter(p=>p.reliable),t):'请选择分组'}</div>
 ${[mainChart,aiChart].map((chart,i)=>'<div class="dbox key-trend" data-panel="'+(i?'ai':'key')+'">'+chart.keyPlot(days,day,t,(latest?liveTrend[day]?.[t]:remote[day]?.trends?.[t])||liveTrend[day]?.[t]||remote[day]?.trends?.[t])+'</div>').join('')}
 </div>
 <div class="lower">
 <div class="dbox stock-panel">${focus?stocksTable(focus.g,snap):'请选择分组'}</div>
 <div class="dbox timeline"><b>实时事件时间轴</b>　<label>扩散率 <select id="dlimit">${limits.map(v=>'<option '+(limit===v?'selected':'')+'>'+v+'</option>').join('')}</select> 个百分点</label>
 <div class="devents">${events.reverse().join('')||(index===0?'等待更多分时记录':'暂无满足条件的变化')}</div></div>
</div>`
 axisObserver?.disconnect()
 if(axisObserver)for(const svg of panel.querySelectorAll('.triptych svg'))axisObserver.observe(svg)
 for(const chart of [mainChart,aiChart])chart.trendControls(root,()=>draw())
 if(same&&$('.dstock'))$('.dstock').scrollLeft=stockX
 $('.dlist').scrollTop=scroll
 for(const [k,v] of kept)if($(k)&&(same||k!=='.dstock'))$(k).scrollTop=v
}
function snapshot(date,time){
  const local=recorded.get(date+' '+time)
  if(local)return local
  if(!remote[date]?.details)return null
  if(!details.has(date)){
   details.set(date,null)
   read('archive/detail-index-'+date).then(data=>{
    details.set(date,data)
    if(day===date)draw(true)
   }).catch(()=>details.delete(date))
   return null
  }
  const data=details.get(date)
  if(!data)return null
  const key=date+' '+time
  const minute=minutes.get(key)
  if(!minute){
   if(!minuteErrors.has(key)&&!minuteLoading.has(key)){
    minuteLoading.add(key)
    read('archive/detail-'+date+'/'+time.replace(':','-')).then(data=>{
     minutes.set(key,data);minuteLoading.delete(key)
     if(day===date&&times[index]===time)draw(true)
    }).catch(()=>{minuteLoading.delete(key);minuteErrors.add(key)})
   }
   return null
  }
  if(minute.snapshot)return {...minute.snapshot,bars:data.bars,day:date,time}
  const prices=minute.prices
  if(!prices)return null
  const stocks=Object.fromEntries(Object.entries(prices).map(([c,p])=>[c,[data.names[c],p,data.prev?.[c]>0?+((p/data.prev[c]-1)*100).toFixed(2):null]]))
  const amounts=minute.amounts
  const volumes=amounts?Object.fromEntries(Object.entries(amounts).map(([c,v])=>[c,v/1e8])):undefined
  return {day:date,time,stocks,volumes,board:data.boards?.[time],bars:data.bars,partial:true}
}
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function boardCards(board,cash){
 const indices=['上证指数','深证成指','创业板指','科创综指'].map((name,i)=>{
  const [price,delta,pct]=board?.indices?.[i]||[]
  return '<div class="idx"><span>'+name+'</span><b style="color:'+color(pct)+'">'+(price?.toFixed(2)??'—')+'</b><small style="color:'+color(pct)+'"><span>'+signed(delta)+'</span><span>'+signed(pct)+(pct==null?'':'%')+'</span></small></div>'
 }).join('')
  const ths=board?.ths
  const [up,down,n]=ths?.market||[],flat=n-up-down
  const flow=ths?.mainNet!=null?{time:ths.time,net:ths.mainNet}:null
  const breadth=n?'<div class="breadth"><span>涨跌平</span><div><span>跌 '+down+'</span><span>平 '+flat+'</span><span>涨 '+up+'</span></div><div class="rail"><i style="flex:'+down+'"></i><i style="flex:'+flat+'"></i><i style="flex:'+up+'"></i></div></div>':'<div class="breadth">涨跌平　—</div>'
  const amt=board?.amount??ths?.amount??null,yday=board?.yesterday??ths?.yesterday
  const diff=amt!=null&&yday!=null?amt-yday:null
  const tone=diff>0?'up':diff<0?'down':diff===0?'flat':'none'
  return indices+'<div class="fund-card"><span>主力净流入</span><b>'+metric(flow?.net,' 亿')+'</b></div><div class="amount"><span>全市场成交额</span><b>'+(amt==null?'—':amt.toFixed(1))+' 亿</b><small>较昨同期 <em class="amount-diff '+tone+'" style="color:'+color(diff)+'">'+(diff==null?'—':(diff>0?'+':'')+diff.toFixed(1)+' 亿')+'</em></small></div>'+breadth
}
let stockKey=5,stockDir=-1
function stocksTable(group,snap){
 const g=groups.find(item=>item.id===group.id)
 const compatible=snap&&g.codes.every(c=>snap.bars[c])&&frames[times[index]][g.id]?.[5]===g.sig
 const report=compatible?compute([g],snap):null
 const headers=['代码','名称','现价','涨幅','趋势','5-10间距','量比','换手','总市值·亿','流通市值·亿','成交额·亿','主力净额·亿','10日涨幅','30日涨幅']
 const items=report?g.codes.map(code=>{
  const [name,price,pct,ratio,turn,net,r10,r30,gap,totalCap,floatCap,amount]=report.quotes.stocks[code]
  const stage=price==null?'—':trendStage(snap.bars[code].concat(price),true)
  return [code,name,price,pct,stage,gap,ratio,turn,totalCap,floatCap,amount,net,r10,r30]
 }):[]
 items.sort((a,b)=>{
  const order=['空','多转空3','多转空2','多转空1','空转多1','空转多2','空转多3','多']
  const val=r=>stockKey===4?(r[4]==='—'?null:order.indexOf(r[4])):r[stockKey]
  const x=val(a),y=val(b)
  if(!Number.isFinite(x)||!Number.isFinite(y))return Number.isFinite(y)-Number.isFinite(x)
  return stockDir*(x-y)||a[0].localeCompare(b[0])
 })
 const head=headers.map((s,i)=>{
  if(i<2)return '<th>'+s+'</th>'
  const active=i===stockKey
  return '<th aria-sort="'+(active?(stockDir===1?'ascending':'descending'):'none')+'"><button data-stock="'+i+'">'+s+(active?(stockDir===1?' ↑':' ↓'):' ↕')+'</button></th>'
 }).join('')
 const rate=v=>v==null?'—':metric(v,'%')
 const yi=v=>Number.isFinite(v)?v.toFixed(2):'—'
 const rows=items.map(([code,name,price,pct,stage,gap,ratio,turn,totalCap,floatCap,amount,net,r10,r30])=>
  `<tr><td>${code}</td><td title="${stage}">${esc(name)}</td><td style="color:${color(pct)}">${price?.toFixed(2)??'—'}</td><td>${rate(pct)}</td><td class="phase" data-stage="${stage}">${stage}</td><td>${rate(gap)}</td><td>${ratio?.toFixed(2)??'—'}</td><td>${turn==null?'—':turn.toFixed(2)+'%'}</td><td>${yi(totalCap)}</td><td>${yi(floatCap)}</td><td>${yi(amount)}</td><td>${metric(net)}</td><td>${rate(r10)}</td><td>${rate(r30)}</td></tr>`).join('')
 const key=day+' '+times[index],detailState=details.get(day)
 const waiting=detailState===null||(detailState&&!minutes.has(key)&&!minuteErrors.has(key))
 return '<b>'+g.name+' · 成分股</b>　<small>'+(report?'共 '+items.length+' 只'+(snap.partial?' · 腾讯分时价，未存字段显示 —':''):waiting?'正在加载明细…':'历史未存可比个股明细')+'</small><div class="dstock"><table><thead><tr>'+head+'</tr></thead><tbody>'+rows+'</tbody></table></div>'
}
root.onclick=e=>{
 const b=e.target.closest('button')
 if(b?.dataset.tideSort){
  const key=b.dataset.tideSort
  if(b.closest?.('tr[data-id]'))selected=b.closest('tr[data-id]').dataset.id
  tideDirection=key===tideSort?-tideDirection:1
  tideSort=key
  draw();$('.dlist').scrollTop=0;return
 }
 if(b?.dataset.stock){
  const k=+b.dataset.stock
  stockDir=k===stockKey?-stockDir:-1
  stockKey=k
  draw();$('.dstock').scrollTop=0;return
 }
 if(mainChart.trendClick(b)||aiChart.trendClick(b)){draw();return}
 if(b?.dataset.win){win=+b.dataset.win;draw();$('.dlist').scrollTop=0;return}
 if(b?.id==='dmonitor'){auto=!auto;paintClock();if(auto)poll(true);return}
 if(b?.id==='refresh'){
  pause();request++;select.value=''
  if(!cache){boot();return}
  present(cache);paintClock()
  if(beijing().active||beijing().closing||beijing().lunch)poll(true)
  else $('#dstatus').textContent=day+' '+times[index]+' · 休盘保留最近快照'
  return
 }
 if(b?.id==='dsound'){ctx??=new AudioContext();ctx.resume();sound=!sound;b.textContent=sound?'声音开':'声音关';return}
 if(b?.id==='dplay'){
 if(timer)return pause()
 if(!times.length)return;request++
 select.value=day;paintClock();if(index===times.length-1)index=0
 draw();b.textContent='暂停';timer=setInterval(()=>{if(index>=times.length-1)return pause();index++;draw()},900);return
 }
 const row=e.target.closest('[data-id]');if(row){selected=row.dataset.id;draw()}
}
select.onchange=()=>{pause();return load()}
slider.oninput=()=>{pause();request++;select.value=day;paintClock();index=+slider.value;draw()}
root.onchange=e=>{if(e.target.id==='tideLimit'){tideLimit=+e.target.value;store.setItem('desk-tide-limit',tideLimit);draw()}if(e.target.id==='dlimit'){store.setItem('diffusion-limit',e.target.value);draw()}}
async function boot(){
 try{
  paintClock()
  groups=await fetch('groups.json',{cache:'no-store'}).then(r=>r.json())
  await download()
  let saved
  try{
   const last=JSON.parse(store.getItem('latest'))
   if(last && last.day+' '+last.time>cloud.day+' '+cloud.time && last.day<=beijing().day
      && Object.keys(last.bars).length===Object.keys(cloud.bars).length && Object.keys(cloud.bars).every(c=>last.bars[c]?.length>=11)){
    saved=last
    if(last.day===cloud.day && cloud.money && (!last.money||last.money.time<cloud.money.time))saved.money=cloud.money
   }
  }catch{}
  if(saved)feedMessage='本机快照'
  present(saved||cloud);menu()
  resumeLive()
 }catch(err){
  console.error(err)
  $('#dstatus').className='warn'
  $('#dstatus').textContent='快照加载失败，请点击刷新。'
 }
}
// A restored mobile tab can keep an old JS bundle even after the data refreshes.
let lastVersionCheck=0,reloading=false
async function checkVersion(){
 if(document.hidden||reloading||Date.now()-lastVersionCheck<60000)return
 lastVersionCheck=Date.now()
 try{
  const url=new URL('index.html',location.href)
  url.searchParams.set('check',lastVersionCheck)
  const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(6000)})
  if(!res.ok)return
  const next=Number((await res.text()).match(/observer[.]mjs[?]v=(\d+)/)?.[1])
  const current=Number(new URL(import.meta.url).searchParams.get('v'))
  if(!(next>current))return
  // A long-running trading tab must pick up refresh/watchdog fixes by itself.
  reloading=true
  const target=new URL(location.href)
  target.searchParams.set('v',next)
  location.replace(target.href)
 }catch{}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkVersion();return resumeLive()}})
if(typeof window!=='undefined'){
 window.addEventListener('pageshow',()=>{checkVersion();if(cache)resumeLive()})
 window.addEventListener('online',()=>{if(beijing().active)return resumeLive()})
}
setInterval(()=>{
 recoverStuckPoll()
 if(Date.now()-lastVersionCheck>=60000)checkVersion()
 return poll()
},5000)
boot();checkVersion()
