import {historyRows} from './history.mjs'
import {keyNames as keys,aiNames} from './market.mjs?v=9'
const colors=['#d94352','#2477d1','#913dd0','#e58b00','#00a2b4','#685ac8','#32944b','#e45ca3','#404ea4','#8a9718']
const fmt=n=>Number.isFinite(n)?n.toFixed(1)+'%':'—'
function trendPanel(id,title,keyNames,start){
const dim=new Set()
let plotData,span=20, offset=0
function keyPlot(days,day,t,point){
 const rows={...historyRows}
 for(const [d,[prev,,prior,close]] of Object.entries(days)){
  if(close)rows[d]??=close
  if(prior&&prev)rows[prev]??=prior
 }
 if(point && (t!=='15:00'||!rows[day]))rows[day]=point
 else if(!point&&t!=='15:00')delete rows[day]
 for(const k of Object.keys(rows))rows[k]=rows[k].slice(start,start+keyNames.length)
 const dates=Object.keys(rows).filter(k=>k<=day).sort().slice(-252)
 offset=Math.max(0,Math.min(offset,dates.length-span))
 const end=dates.length-offset
 const list=dates.slice(Math.max(0,end-span),end)
 if(!list.length)return '<b>'+title+'</b>　暂无历史'
 const x=i=>39+i*552/Math.max(1,list.length-1),y=n=>115-n*1.04
 plotData={list,rows,x}
 const legend=keyNames.map((k,i)=>'<button data-key="'+i+'" aria-pressed="'+!dim.has(i)+'" style="--c:'+colors[i]+'">'+k+'</button>').join('')
 const lines=keyNames.map((k,i)=>{
  if(dim.has(i))return ''
  let path='',pen=false
  list.forEach((d,j)=>{
   const n=rows[d][i]
   if(Number.isFinite(n))path+=(pen?'L':'M')+x(j).toFixed(1)+' '+y(n).toFixed(1)
   pen=Number.isFinite(n)
  })
  const last=rows[list.at(-1)][i]
  return '<path fill="none" stroke="'+colors[i]+'" stroke-width="1.65" vector-effect="non-scaling-stroke" d="'+path+'"/>'+(Number.isFinite(last)?'<circle fill="'+colors[i]+'" cx="'+x(list.length-1)+'" cy="'+y(last)+'" r="3"/>':'')
 }).join('')
 const guides=[0,50,100].map(v=>'<path stroke="#dbe5e6" stroke-dasharray="4 4" d="M39 '+y(v)+'H594"/><text x="1" y="'+(y(v)+4)+'">'+v+'%</text>').join('')
 const ticks=[...new Set([0,Math.floor((list.length-1)/2),list.length-1])].map(i=>'<text x="'+(x(i))+'" text-anchor="middle" y="136">'+list[i].slice(5)+'</text>').join('')
 return '<div class="trend-head"><b>'+title+'</b><select aria-label="'+title+'交易日" class="spanDays">'+[5,10,20,60,120,252].map(v=>'<option value="'+v+'" '+(v===span?'selected':'')+'>'+v+' 日</option>').join('')+'</select><button data-pan="1" aria-label="前一段">‹</button><button data-pan="-1" aria-label="后一段">›</button><button data-pan="0">最新</button></div><div class="key-body"><svg class="key-plot" viewBox="0 0 618 140" preserveAspectRatio="none" aria-label="'+title+'历史折线图" fill="#66797b">'+guides+ticks+lines+'<line class="cursor" y1="5" y2="115" stroke="#61888b" visibility="hidden"/></svg><div class="legend">'+legend+'</div><small>点击分组名称隐藏 / 显示</small></div><div class="key-tip" hidden></div>'
}
function trendControls(host,redraw){
 const root=host.querySelector('[data-panel="'+id+'"]')
 if(!root)return
 const sel=root.querySelector('.spanDays'),svg=root.querySelector('.key-plot')
 if(!svg?.getBoundingClientRect)return
 sel.onchange=()=>{span=+sel.value;offset=0;redraw()}
 const tip=root.querySelector('.key-tip'),line=svg.querySelector('.cursor')
 let drag=null
 svg.onpointerdown=e=>{drag=[e.clientX,offset];svg.setPointerCapture(e.pointerId)}
 svg.onpointerup=e=>{
  if(!drag)return
  const shift=Math.round((e.clientX-drag[0])*span/svg.getBoundingClientRect().width)
  if(shift){offset=drag[1]+shift;redraw()}
  drag=null
 }
 svg.onpointercancel=()=>{drag=null}
 svg.onwheel=e=>{
  e.preventDefault()
  const steps=[5,10,20,60,120,252]
  span=steps[Math.min(5,Math.max(0,steps.indexOf(span)+Math.sign(e.deltaY)))];redraw()
 }
 svg.onpointermove=e=>{
  const rect=svg.getBoundingClientRect()
  const {list,rows,x}=plotData
  const j=Math.max(0,Math.min(list.length-1,Math.round(((e.clientX-rect.left)/rect.width*618-39)/552*(list.length-1))))
  line.setAttribute('visibility','visible')
  for(const k of ['x1','x2'])line.setAttribute(k,x(j))
  tip.innerHTML='<b>'+list[j]+'</b>'+keyNames.map((k,i)=>dim.has(i)?'':'<span style="color:'+colors[i]+'">'+k+' '+fmt(rows[list[j]][i])+'</span>').join('')
  tip.hidden=false
 }
 svg.onpointerleave=()=>{tip.hidden=true;line.setAttribute('visibility','hidden')}
}
function trendClick(b){
 if(b?.closest?.('[data-panel]')?.dataset.panel!==id)return false
 if(b?.dataset.key!=null){
  const i=+b.dataset.key
  if(dim.has(i))dim.delete(i)
  else if(dim.size<keyNames.length-1)dim.add(i)
  else dim.clear()
  return true
 }
 if(b?.dataset.pan!=null){
  offset=+b.dataset.pan?offset+(+b.dataset.pan)*Math.max(1,span-1):0
  return true
 }
 return false
}
return {keyPlot,trendClick,trendControls}
}
export const mainChart=trendPanel('key','重点分组多占比',keys,0)
export const aiChart=trendPanel('ai','AI硬件分组多占比',aiNames,keys.length)
export function pairPlot(g,samples,t){
 const x=k=>{const m=+k.slice(0,2)*60 + +k.slice(3);return 40+490*(m-555-(m>=780?90:0))/255}
 const pct=p=>100*p.bull/p.total
 const a=samples.map(p=>p.value),b=samples.map(pct)
 const lo=Math.max(0,Math.floor(Math.min(...b,100)-2)),hi=Math.min(100,Math.ceil(Math.max(...a,0)+2))
 if(!a.length)return '<b>'+g.name+' · 分时</b>　暂无可比快照'
 const y=v=>9+85*(hi-v)/(hi-lo)
 const line=(values,c)=>{
  let path='',dots=''
  samples.forEach(({k},i)=>{
   const prev=samples[i-1]?.k
   const join=i&&samples[i-1].identity===samples[i].identity&&(k<='11:30')===(prev<='11:30')&&x(k)-x(prev)<=32
   path+=(join?'L':'M')+x(k).toFixed(1)+' '+y(values[i]).toFixed(1)
   dots+='<circle cx="'+x(k)+'" cy="'+y(values[i])+'" fill="'+c+'" r="'+(k===t?2:0.45)+'"><title>'+k+' · 扩散率 '+fmt(a[i])+' · 多占比 '+fmt(b[i])+'</title></circle>'
  })
  return '<path fill="none" stroke="'+c+'" stroke-width="1.2" vector-effect="non-scaling-stroke" d="'+path+'"/>'+dots
 }
 return '<b>'+g.name+' · 分时</b>　<span class="pair-a">扩散率 '+fmt(a.at(-1))+'</span>　<span class="pair-b">多占比 '+fmt(b.at(-1))+'</span>　<small>'+t+'</small><svg viewBox="0 0 555 119" preserveAspectRatio="none" aria-label="扩散率和多占比分时走势"><g fill="#607271"><text y="14">'+hi+'%</text><text y="98">'+lo+'%</text><text x="39" y="116">09:15</text><text x="299" text-anchor="middle" y="116">11:30 / 13:00</text><text x="530" text-anchor="end" y="116">15:00</text></g><path stroke="#dae6e4" stroke-dasharray="4 4" d="M40 9H530M40 94H530M299 9V94"/>'+line(a,'#009789')+line(b,'#b68200')+'</svg>'
}
