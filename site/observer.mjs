import {beijing,compute,live,moneyFrame} from './market.mjs'
const store={
 getItem(k){try{return localStorage.getItem('aso:'+k)}catch{return null}},
 setItem(k,v){try{localStorage.setItem('aso:'+k,v)}catch{}}
}
let groups,marketData,cloud,cache,days={},feedMessage='',lastPull=0,fetching=false,remoteAt=0
let remote={},memo={},auto=true,retryAt=0
const replayName=d=>'frames:'+d
function readMemo(d){
 if(!memo[d]){try{memo[d]=JSON.parse(store.getItem(replayName(d)))||{}}catch{memo[d]={}}}
 return memo[d]
}

const root=document.querySelector('#desk')
const $=s=>root.querySelector(s)
const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
const session=t=>t<='11:30'?1:t>='13:00'?2:0
const signed=n=>n==null?'—':(n>0?'+':'')+n.toFixed(2)
const color=n=>n>0?'#c53b35':n<0?'#07815b':'#687479'
const metric=n=>'<strong style="color:'+color(n)+'">'+signed(n)+'</strong>'
const read=async path=>{
 const res=await fetch('data/'+path+'.json',{cache:'no-store',signal:AbortSignal.timeout(12000)})
 if(!res.ok) throw Error(path)
 return res.json()
}
let tide=true, tideLimit=Number(store.getItem('desk-tide-limit'))||10
let frames={},flows={},times=[],day='',win=15,index=0,timer,request=0,selected='',sound=false,ctx
const stars=new Set(JSON.parse(store.getItem('desk-stars')||'[]'))
const alerted=new Map()
root.className='shell'
let quotes,stages
root.innerHTML=`
<div class="dhead"><div class="wordmark"><img src="mark.svg" width="34" height="34" alt=""><b>A-Share-Observer</b></div><span class="dmode" id="session"></span><span id="dstatus" role="status">正在读取快照…</span><button id="refresh">刷新</button><button id="dmonitor" aria-pressed="true">自动 · 60 秒</button><details><summary>设置与口径</summary><div><b>A 股盘中观察</b><p>北京时间周一至周五 09:30–11:30、13:00–15:00，前台每 60 秒尝试直取腾讯行情。休盘停止自动请求。休市日以行情日期为准。</p><p>资金及全市场广度使用独立快照，时间以资金栏为准。个股缺报价时沿用上个阶段，个股明细会注明。计算仅供观察。</p><button id="dsound">声音关</button><p>同组同向冷却 10 分钟，仅实时提醒。异动阈值在时间轴调整。</p><p>较昨收＝实时扩散率－上一交易日收盘扩散率，单位为百分点。板块扩散率＝（多＋空转多）÷ 板块总数量。分组变更后重新计算高点，旧快照按总数量判断是否可比。</p>
<label>短时退潮阈值 <select id="tideLimit">${[5,10,15,20].map(n=>'<option '+(n===tideLimit?'selected':'')+'>'+n+'</option>').join('')}</select> 个百分点</label>
<p>所选窗口下降达阈值，或日内扩散率曾达 60% 且回落至少 15 个百分点，标记退潮。午休前后不做短时比较。高点仅取已采集的可比快照。</p>市场温度为各组多头占比的等权均值。改善指净转多强度为正。市场广度按有效行情统计。自选和个人提醒仅存于浏览器。历史轨迹由本站快照和本机观测共同组成，关闭页面时没有逐分钟录制。</div></details></div>
<div class="dbar"><b>盘中回放</b><select aria-label="选择回放日"></select>
<button id="dplay">播放</button><input type="range" min="0" value="0" aria-label="回放进度"><b id="dtime"></b>
<label><input id="dfav" type="checkbox"> 只看自选</label><span id="dnote"></span></div>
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
 const archive=await read('archive/'+state.day)
 if(cloud&&cloud.day+' '+cloud.time>state.day+' '+state.time)return
 cloud=state
 days={...days,...index}
 remote[state.day]=archive
 remoteAt=Date.now()
 menu()
}
function present(state,refresh=false){
 const r=compute(groups,state)
 cache=state;marketData=r.market;marketData.isIntraday=beijing().active&&beijing().day===state.day
 quotes=r.quotes;stages=r.stages
 days[state.day]=[state.base,r.previous]
 const local=readMemo(state.day)
 local[state.time]=r.frame
 store.setItem(replayName(state.day),JSON.stringify(local))
 if(select.value)return
 const hist=remote[state.day]
 day=state.day
 frames={...hist?.frames,...local}
 flows={...hist?.flows,...moneyFrame(groups,state)}
 times=Object.keys(frames).filter(k=>k<=state.time).sort()
 slider.max=times.length-1;index=times.length-1
 draw(refresh);paintClock()
}
async function load(){
 const id=++request,date=select.value
 paintClock()
 if(!date){if(cache)present(cache);if(beijing().active&&auto)poll(true);return}
 try{
  if(!remote[date])remote[date]=await read('archive/'+date).catch(()=>null)
  if(id!==request||date!==select.value)return
  const hist=remote[date]
  const data={...hist?.frames,...readMemo(date)}
  const ts=Object.keys(data).sort()
  if(!ts.length)throw Error('暂无记录')
  day=date;frames=data;flows=hist?.flows||{};times=ts
  slider.max=ts.length-1;index=0;draw()
 }catch{if(id===request)$('#dstatus').textContent='该日期暂无记录，请切换日期。'}
}
async function poll(force=false){
 const cn=beijing()
 paintClock()
 const closing=force&&cn.closing
 if(fetching||select.value||(!cn.active&&!closing)||(!force&&(!auto||document.hidden||Date.now()-lastPull<59500||Date.now()<retryAt)))return
 fetching=true;lastPull=Date.now();paintClock()
 try{
  if(!cloud||Date.now()-remoteAt>900000)await download().catch(()=>{})
  if(!cloud)throw Error('未取得基准快照')
  const base=cache&&cache.day>cloud.day?cache:cloud
  const state=await live(base,cn,closing)
  if((!closing&&!beijing().active)||select.value||(!auto&&!force))return
  if(cache&&state.day+' '+state.time<cache.day+' '+cache.time)throw Error('行情时间回退')
  feedMessage='腾讯直连'
  retryAt=0
  present(state,true);menu()
  store.setItem('latest',JSON.stringify(state))
 }catch(err){
  feedMessage=err.message.includes('未开盘')?'未开盘 · 暂停 30 分钟':'直连未更新 · 使用快照'
  if(err.message.includes('未开盘'))retryAt=Date.now()+1800000
  if(!select.value&&cloud&&(!cache||cloud.day+' '+cloud.time>cache.day+' '+cache.time))present(cloud)
  else if(!select.value&&cache)draw()
  else if(!cache)$('#dstatus').textContent='数据源不可用，请刷新重试。'
 }finally{fetching=false;paintClock()}
}
function prior(keys,t,w,tolerance=2){
 const target=min(t)-w
 return keys.findLast(k=>session(k)===session(t)&&min(k)<=target&&target-min(k)<=tolerance)
}
function diffusionSeries(id,keys,windowMinutes,threshold){
 const result=[],peaks=new Map()
 let lastAlert=-Infinity,segment=0,previous=''
 for(const k of keys){
  const data=frames[k][id]
  if(!data)continue
  const [pct,candidates,total,,exactBull,signature]=data
  // Older snapshots stored bullPct rounded to two decimals.
  const bull=exactBull??Math.round(pct*total/100)
  const included=bull+candidates
  const reliable=total>0&&Number.isInteger(bull)&&Number.isInteger(candidates)&&bull>=0&&candidates>=0&&included<=total
  const value=reliable?100*included/total:null
  const pool=total+'|'+(signature||'legacy')
  if(previous!==pool){segment++;previous=pool;lastAlert=-Infinity}
  const identity=segment
  let peak=peaks.get(identity),delta=null,drop=null
  if(reliable){
   const old=result.findLast(p=>session(p.k)===session(k)&&min(p.k)<=min(k)-windowMinutes)
   if(old?.reliable&&old.identity===identity&&min(k)-min(old.k)<=windowMinutes+2)delta=value-old.value
   if(peak)drop=value-Math.max(peak.value,value)
   if(!peak||peak.value<value){peak={value,k};peaks.set(identity,peak)}
  }
  const fast=delta!=null&&delta<=-threshold+1e-8
  const deep=drop!=null&&peak.value>=60&&drop<=-15+1e-8
  const flag=fast||deep
  const alert=flag&&!result.at(-1)?.flag&&min(k)-lastAlert>=10
  if(alert)lastAlert=min(k)
  result.push({k,value,bull,candidates,included,total,identity,reliable,peak,delta,drop,flag,alert,
    label:!reliable?'数据缺失':fast&&deep?'加速退潮':fast?'短时退潮':deep?'高位退潮':delta==null?'待比较':delta<0?'收缩':delta>0?'扩散':'持平'})
 }
 return result
}
let tideSort='default',tideDirection=1
function sortHeader(key,label){
 const active=tideSort===key
 const arrow=active?(tideDirection===1?'↑':'↓'):'↕'
 const order=active?(tideDirection===1?'ascending':'descending'):'none'
 return `<th aria-sort="${order}"><button data-tide-sort="${key}" aria-pressed="${active}" title="点击切换升序和降序">${label} ${arrow}</button></th>`
}
function sortedTides(rows){
 if(tideSort==='default')return [...rows].sort((a,b)=>Number(!!b.tide?.flag)-Number(!!a.tide?.flag)||
 (a.tide?.delta??Infinity)-(b.tide?.delta??Infinity)||(a.tide?.drop??Infinity)-(b.tide?.drop??Infinity)||(a.tide?.value??101)-(b.tide?.value??101))
 const value=r=>tideSort==='yesterday'?r.changeYesterday:r.tide?.[tideSort]
 return [...rows].sort((a,b)=>{
  const x=value(a),y=value(b)
  if(!Number.isFinite(x)||!Number.isFinite(y))return Number.isFinite(y)-Number.isFinite(x)
  return tideDirection*(x-y||a.g.id.localeCompare(b.g.id))
 })
}
function previousBreadth(group,date){
 const prev=days[date],entry=prev?.[1]?.[group.id]
 return entry?.[1]?{date:prev[0],value:100*entry[0]/entry[1],n:entry[1]}:null
}
function tideTable(rows,stamp,focus){
 const ordered=sortedTides(rows)
 return `<div class="dlist"><table><thead><tr><th><button data-tide-sort="default" title="恢复退潮优先">分组 · ${ordered.filter(r=>r.tide?.flag).length} 退潮</button></th><th>多＋空转多 / 总数</th>${sortHeader('value','扩散率')}${sortHeader('yesterday','较昨收')}${sortHeader('delta',win+'分 Δ')}<th>距高点</th><th>状态</th></tr></thead><tbody>${ordered.map(r=>{
 const v=r.tide
 return `<tr data-id="${r.g.id}" class="${focus===r?'dactive':''}"><td><button data-star="${r.g.id}" aria-label="收藏 ${r.g.name}">${stars.has(r.g.id)?'★':'☆'}</button>${r.g.name}</td>
 <td title="成分总数 ${v?.total??'—'}">${v?.reliable?'('+v.bull+'+'+v.candidates+') / '+v.total:'—'}</td>
 <td style="background:linear-gradient(to right,#e3efed ${v?.value||0}%,transparent 0)">${v?.value==null?'—':v.value.toFixed(1)+'%'}</td><td title="${r.prev?r.prev.date+' 收盘扩散率 '+r.prev.value.toFixed(2)+'% · '+r.prev.n+' 只':'缺上一交易日收盘数据'}">${metric(r.changeYesterday)}</td><td>${metric(v?.delta)}</td>
 <td title="${v?.peak?v.peak.k+' 高点 '+v.peak.value.toFixed(1)+'%':'缺可比快照'}">${metric(v?.drop)}</td>
 <td class="${v?.flag?'tideWarn':''}">${v?.label||'待采集'}</td></tr>`
 }).join('')}</tbody></table>${rows.length?'':'取消「只看自选」后点 ☆ 收藏'}</div><small>${stamp?stamp+' · 较昨收基准 '+(rows.find(r=>r.prev)?.prev.date||'—')+' · 变化单位为百分点':'暂无同期扩散率 · 等待交易时段采样'}</small>`
}
function draw(refresh=false){
 const t=times[index];if(!t)return
 slider.value=index
 const live=!select.value
 const latest=live&&marketData.dataDate===day&&cache.time===t
 const keys=Object.keys(flows).sort(), ft=prior(keys,t,0,3), bt=prior(keys,t,win,3)
 const base=prior(times,t,win)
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
 const changeYesterday=prev&&tidePoint?.reliable?+(tidePoint.value-prev.value).toFixed(2):null
 return {g,series,prev,changeYesterday,tide:tidePoint,pct,n,candidates,score,diff,flow,state,amount:now?.[1]}
 }).sort((a,b)=>(Math.abs(b.diff||0)-Math.abs(a.diff||0))||b.pct-a.pct)
 const rows=all.filter(r=>!$('#dfav').checked||stars.has(r.g.id))
 $('#dtime').textContent=t
 const cn=beijing(),valid=latest
 const cash=valid&&cache.money?.day===day?cache.money:null
 const market=cash?.market,total=cash?.net
 const age=cn.day===day?min(cn.time)-min(t):Infinity
 const warning=live&&(day!==cn.day||cn.active&&age>3||cn.closing&&t<'15:00'||feedMessage.includes('未更新'))
 const coverage=valid?Object.values(cache.stocks).filter(q=>q[1]).length:0
 $('#dstatus').className=warning?'warn':''
 $('#dstatus').textContent=live?[day+' '+t,feedMessage||'站点快照',coverage+'/'+Object.keys(cache.bars).length+' 只',day!==cn.day?'非今日数据':cn.active&&age>3?'延迟 '+age+' 分钟':''].filter(Boolean).join(' · '):day+' '+t+' · 历史快照'
 $('#dnote').textContent=all.length+' 组 · 结构 '+(base||'—')+' → '+t+' · 资金 '+(cash?cash.source+' '+cash.time:ft||'未同步')
 const temp=all.reduce((s,r)=>s+r.pct,0)/all.length
 const overview=latest?marketData.overview:null
 const scored=all.filter(r=>r.score!=null)
 const max=k=>rows.filter(r=>r[k]!=null).sort((a,b)=>b[k]-a[k])[0]
 const leader=max('pct'),best=max('score')
 const card=(label,v,hint)=>'<div><small>'+label+'</small><b>'+v+'</b><small>'+hint+'</small></div>'
 const matrix=rows.some(r=>r.score!=null)
 const x=v=>32+v*4.5,y=v=>150-Math.max(-120,Math.min(120,v*(matrix?2:6)))
 const split=x(30)
 const focus=rows.find(r=>r.g.id===selected)||(tide&&rows.filter(r=>r.tide).sort((a,b)=>Number(b.tide.flag)-Number(a.tide.flag)||(a.tide.delta??Infinity)-(b.tide.delta??Infinity)||(a.tide.drop??Infinity)-(b.tide.drop??Infinity)||a.tide.value-b.tide.value)[0])||best||leader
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
 return `<g data-id="${r.g.id}"${r===focus?' class="rotation-focus"':''}><title>${r.g.name} · ${r.pct}% / ${v}</title><polyline fill="none" stroke="${c}" opacity=".35" stroke-width="2" points="${path}"/><circle cx="${a}" cy="${b}" r="${Math.min(14,5+Math.sqrt(r.amount||0)/5)}" fill="${c}" stroke="white" opacity=".8"/>${r===focus?'<text x="'+(a>340?a-95:a+9)+'" y="'+(b-8)+'">'+r.g.name+'</text>':''}</g>`
 }).join('')
 const events=[]
 const limit=Number(store.getItem('desk-limit')||2)
 const cooldown=new Map()
 for(const k of times.slice(0,index+1)){
 const back=prior(times,k,win);if(!back)continue
 for(const g of marketData.groups){
 if($('#dfav').checked&&!stars.has(g.id))continue
 const p=frames[k][g.id],q=frames[back][g.id]
 if(!p||!q||p[2]!==q[2])continue
 const delta=+(p[0]-q[0]).toFixed(2),key=g.id+':'+Math.sign(delta)
 if(Math.abs(delta)<limit||min(k)-cooldown.get(key)<10)continue
 cooldown.set(key,min(k))
 events.push('<div data-id="'+g.id+'">'+k+'　'+g.name+'　'+metric(delta)+' 个百分点</div>')
 if(refresh&&sound&&live&&marketData.isIntraday&&k===t&&Date.now()-Date.parse(day+'T'+t+':00+08:00')<180000&&!(Date.now()-alerted.get(key)<600000)){
 alerted.set(key,Date.now())
 if(Date.now()-(alerted.get('last')||0)>3000){
 alerted.set('last',Date.now());const osc=ctx.createOscillator(),gain=ctx.createGain()
 gain.gain.value=.04;osc.frequency.value=delta>0?720:390;osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.16)
 }
 }
 }
 }
 for(const r of rows)for(const v of r.series){
  if(!v.alert)continue
  events.push('<div class="tideWarn" data-id="'+r.g.id+'">'+v.k+'　'+r.g.name+' · '+v.label+'　扩散率 '+v.value.toFixed(1)+'%　'+(v.delta!=null&&v.delta<=-tideLimit?win+'分 '+signed(v.delta):'距高点 '+signed(v.drop))+' 个百分点</div>')
  const key='tide:'+r.g.id
  const age=Date.now()-Date.parse(day+'T'+v.k+':00+08:00')
  if(refresh&&sound&&live&&marketData.isIntraday&&stamp===v.k&&age>=0&&age<180000&&!(Date.now()-alerted.get(key)<600000)){
   alerted.set(key,Date.now())
   if(Date.now()-(alerted.get('last')||0)>3000){
    alerted.set('last',Date.now())
    const osc=ctx.createOscillator(),gain=ctx.createGain()
    gain.gain.value=.04;osc.frequency.value=530;osc.frequency.linearRampToValueAtTime(260,ctx.currentTime+.35)
    osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.36)
   }
  }
 }
 events.sort((a,b)=>a.split('>')[1].slice(0,5).localeCompare(b.split('>')[1].slice(0,5)))
 const panel=$('#dmain'),scroll=$('.dlist')?.scrollTop||0
 const kept=['.dres','.devents','.dstock'].map(k=>[k,$(k)?.scrollTop||0])
 const pathOpen=$('.pathbox')?.open
 const same=panel.dataset.group===focus?.g.id
 panel.dataset.group=focus?.g.id||''
 panel.innerHTML=`<div class="dcards">
 ${card('市场温度',all.length?temp.toFixed(1)+'%':'—','多头占比 · '+all.length+' 组等权')}
 ${card('转多 / 转空',overview?overview.positiveTransitions+' / '+overview.negativeTransitions:'—','较上一交易日 · 次')}
 ${card('改善板块',scored.length?scored.filter(r=>r.score>0).length+' / '+scored.length:'—','净转多强度为正')}
 ${card('资金净额',total!=null?metric(total)+' 亿':'—',cash?cash.source+' · '+cash.time+' 累计':'暂无同期数据')}
 ${card('市场广度',market?market[0]+' ↑ / '+market[1]+' ↓':'—',market?'平 '+(market[2]-market[0]-market[1])+' · 有效 '+market[2]+' 只':'无同期快照')}</div>
 <div class="dgrid"><div class="dbox quadrant"><b>板块轮动</b>　<small>纵轴 · ${matrix?'净转多强度':'多头占比变化（百分点）'}</small>
 <svg viewBox="0 0 510 300" aria-label="板块轮动四象限">
 <path d="M32 150H482 M${split} 15V280" stroke="#b7c3c6" stroke-dasharray="4 4"/>
 <g fill="#758386"><text x="35" y="20">低位改善</text><text x="410" y="20">强势扩散</text><text x="35" y="276">低位走弱</text><text x="410" y="276">高位回落</text><text x="8" y="154">0</text><text x="30" y="296">0%</text><text x="155" y="296">30%</text><text x="360" y="296">多头占比 → 100%</text></g>${points}</svg>
 <small>点选查看板块 · 尾迹近 30 分钟 · ${ft?'气泡按成交额缩放，有资金增量时按增量着色':'按纵轴正负着色'} · 超界贴边</small>
 <div class="dfocus">${focus?focus.g.name+'　多头 '+focus.pct+'%　候选 '+focus.candidates+'　强度 '+(focus.score??'—')+'　'+focus.state:''}</div>
 </div>
 <div class="dbox ranks"><button data-tab="tide" aria-pressed="${tide}">扩散率 · 退潮榜</button> <button data-tab="rank" aria-pressed="${!tide}">盘中异动榜</button>　${[5,15,30].map(w=>'<button data-win="'+w+'" aria-pressed="'+(win===w)+'">'+w+' 分</button>').join('')}
 ${tide?tideTable(rows,stamp,focus):` <div class="dlist"><table><thead><tr><th>自选 / 分组</th><th>多头 %</th><th>Δ 百分点</th><th>资金 Δ 亿</th><th>同步性</th></tr></thead><tbody>${rows.map(r=>`<tr data-id="${r.g.id}" class="${r===focus?'dactive':''}"><td><button data-star="${r.g.id}" aria-label="收藏 ${r.g.name}">${stars.has(r.g.id)?'★':'☆'}</button>${r.g.name}</td><td>${r.pct.toFixed(1)}</td><td>${metric(r.diff)}</td><td>${metric(r.flow)}</td><td>${r.state}</td></tr>`).join('')}</tbody></table>${rows.length?'':'取消「只看自选」后点 ☆ 收藏'}</div>
 <small>按变化绝对值排序 · 午休分段 · — 缺可比快照</small>` }</div>
 <div class="dbox resonance"><b>资金与结构共振</b>　<small>${ft&&bt?'同源全覆盖 · '+win+' 分钟':cash?'当日累计 '+cash.time+' · 净转多强度':'暂无同期资金'}</small>
 <div class="dres">${resonance(rows,valid,ft&&bt)}</div></div>
 <div class="dbox timeline"><b>实时事件时间轴</b>　<label>多头阈值 <select id="dlimit">${[1,2,3,5].map(v=>'<option '+(limit===v?'selected':'')+'>'+v+'</option>').join('')}</select> 个百分点</label>
 <div class="devents">${events.reverse().join('')||'暂无满足条件的变化'}</div></div>
</div>
 ${focus?detail(focus,valid,latest,t):'请先选择分组'}
 ${overview&&focus?'<details class="pathbox"><summary>展开个股阶段迁移统计</summary>'+migration(focus.g)+'</details>':''}`
 $('.dlist').scrollTop=scroll
 for(const [k,v] of kept)if($(k)&&(same||k!=='.dstock'))$(k).scrollTop=v
 if(pathOpen&&$('.pathbox'))$('.pathbox').open=true
}
function members(g){
 return stages?.stamp?.slice(0,16)===day+' '+times[index]?Object.entries(stages.groups[g.id]||{}):[]
}
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function resonance(rows,valid,minute){
 return rows.map(r=>{
 let f=r.flow, label=r.state, v=r.diff
 if(!minute&&valid){
 const group=members(r.g), values=group.map(([c])=>quotes.stocks[c]?.[2])
 v=r.score
 if(group.length&&values.every(Number.isFinite)){
 f=values.reduce((x,y)=>x+y,0)
 label=v==null?'—':v===0||!f?'中性':v>0?(f>0?'同步增强':'背离'):(f<0?'同步减弱':'资金回流')
 }
 }
 return {r,f,label,v}
 }).sort((a,b)=>Math.abs(b.f||0)-Math.abs(a.f||0)).map(({r,f,label,v})=>
 `<div data-id="${r.g.id}"><span>${r.g.name}</span><span>${metric(v)} ${minute?'百分点':'分'}</span><span>${metric(f)} 亿</span><span>${label}</span></div>`).join('')||'暂无自选'
}
function detail(row,valid,latest,t){
 const g=row.g
 const samples=row.series.filter(p=>p.reliable&&p.identity===row.tide?.identity)
 const useTide=tide&&samples.length>0
 const list=useTide?samples.map(p=>p.k):times.slice(0,index+1).filter(k=>frames[k][g.id])
 const vals=useTide?samples.map(p=>+p.value.toFixed(2)):list.map(k=>frames[k][g.id][0])
 const low=Math.max(0,Math.floor(Math.min(...vals)-1)),high=Math.min(100,Math.ceil(Math.max(...vals)+1))
 const x=k=>42+500*(min(k)-555-(session(k)===2?90:0))/255
 const y=v=>10+89*(high-v)/(high-low)
 const line=list.map((k,i)=>(i&&session(k)===session(list[i-1])&&min(k)-min(list[i-1])<=4?'L':'M')+x(k)+' '+y(vals[i])).join(' ')
 const items=latest?members(g).map(([code,stage])=>[code,stage,...(valid?quotes.stocks[code]||[]:[])]).sort((a,b)=>(b[3]??-999)-(a[3]??-999)):[]
 return `<div class="detailrow"><div class="dbox"><b>${g.name} · ${useTide?'扩散率分时':'多头占比分时'}</b>　${useTide?row.tide.k:t}　${vals.at(-1)}%　<small>${tide&&row.tide?.value!=null?'（'+row.tide.bull+'＋'+row.tide.candidates+'）/'+row.tide.total+' · '+(samples.length>1?'峰值 '+row.tide.peak.value.toFixed(1)+'% '+row.tide.peak.k:'扩散率 '+row.tide.value.toFixed(1)+'% · 待积累'):'候选 '+row.candidates+' 只'}</small>
 <svg viewBox="0 0 555 124" aria-label="选中分组分时">
 <path d="M42 10H542 M42 99H542 M307 10V99" stroke="#dce4e3" fill="none" stroke-dasharray="4 4"/>
 <g fill="#607271"><text y="15">${high}%</text><text y="100">${low}%</text><text x="40" y="120">09:15</text><text x="260" y="120">11:30 / 13:00</text><text x="508" y="120">15:00</text></g>
 <path d="${line}" stroke="#01776d" stroke-width="2" fill="none"/>${list.map((k,i)=>`<circle cx="${x(k)}" cy="${y(vals[i])}" fill="#00776d" r="${k===t?4:1.6}"><title>${k} · ${vals[i]}%</title></circle>`).join('')}</svg></div>
 <div class="dbox"><b>${g.name} · 成分股</b>　<small>${latest?'共 '+items.length+' 只 · 按涨幅排序 · 资金单位亿':'历史未存个股明细'}</small><div class="dstock">
 ${items.map(([code,stage,name,pct,flow])=>`<div><span>${code}</span><b>${esc(name||'缺行情')}</b><span>${stage}${pct==null?' · 缺价':''}</span><span>${metric(pct)}${pct==null?'':'%'}</span><span>${metric(flow)}</span></div>`).join('')||'该时间点暂无成分明细'}</div></div></div>`
}
function migration(g){
 if(!g.paths)return ''
 const p=g.paths,n=Object.keys(p).filter(k=>k.startsWith('空转多→')).reduce((a,k)=>a+p[k],0)
 const rate=k=>n?(100*(p['空转多→'+k]||0)/n).toFixed(1)+'%':'—'
 return `<div class="dbox"><b>${g.name} · 昨日候选 ${g.previousCandidates} 只　可追踪 ${n} 只　兑现 ${rate('多')}　退回空头 ${rate('空')}</b><p>${Object.entries(p).filter(([k])=>new Set(k.split('→')).size>1).map(([k,v])=>k+' '+v).join('　 ')} </p><small>同股比较 · 昨日候选仍在候选池 ${p['空转多→空转多']||0} 只 · 负向迁移 ${g.negative} 次 · 新增蓄势 ${g.newBull} 只</small></div>`
}
root.onclick=e=>{
 const b=e.target.closest('button')
 if(b?.dataset.tideSort){
  const key=b.dataset.tideSort
  tideDirection=key===tideSort?-tideDirection:1
  tideSort=key
  draw();$('.dlist').scrollTop=0;return
 }
 if(b?.dataset.tab){tide=b.dataset.tab==='tide';draw();$('.dlist').scrollTop=0;return}
 if(b?.dataset.star){const k=b.dataset.star;stars.has(k)?stars.delete(k):stars.add(k);store.setItem('desk-stars',JSON.stringify([...stars]));draw();return}
 if(b?.dataset.win){win=+b.dataset.win;draw();$('.dlist').scrollTop=0;return}
 if(b?.id==='dmonitor'){auto=!auto;paintClock();if(auto)poll(true);return}
 if(b?.id==='refresh'){
  pause();request++;select.value=''
  if(!cache){boot();return}
  present(cache);paintClock()
  if(beijing().active||beijing().closing)poll(true)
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
$('#dfav').onchange=()=>draw()
root.onchange=e=>{if(e.target.id==='tideLimit'){tideLimit=+e.target.value;store.setItem('desk-tide-limit',tideLimit);draw()}if(e.target.id==='dlimit'){store.setItem('desk-limit',e.target.value);draw()}}
async function boot(){
 try{
  paintClock()
  groups=await fetch('groups.json').then(r=>r.json())
  await download()
  let saved
  try{
   const last=JSON.parse(store.getItem('latest'))
   if(last && last.day+' '+last.time>cloud.day+' '+cloud.time && last.day<=beijing().day
      && Object.keys(cloud.bars).every(c=>last.bars[c]?.length>=11)){
    saved=last
    if(last.day===cloud.day && cloud.money && (!last.money||last.money.time<cloud.money.time))saved.money=cloud.money
   }
  }catch{}
  if(saved)feedMessage='本机快照'
  present(saved||cloud);menu()
  if(beijing().active)poll()
 }catch(err){
  console.error(err)
  $('#dstatus').className='warn'
  $('#dstatus').textContent='快照加载失败，请点击刷新。'
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&groups)poll()})
setInterval(()=>{if(groups)poll()},5000)
boot()
