import {beijing,stage,compute,live,strength,trailing} from '../site/market.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const groups=json('site/groups.json'),seed=json('feed/state.json')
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
globalThis.document={querySelector:el,addEventListener(){},hidden:true}
globalThis.Option=class{}
globalThis.setInterval=()=>{}
globalThis.fetch=async path=>({ok:true,json:()=>json('site/'+path)})
await import('../site/observer.mjs')
await new Promise(r=>setTimeout(r,40))
assert(el('#desk').innerHTML.includes('跳级 × 3'))
assert(el('#desk').innerHTML.includes('多 ＋ 空转多'))
function rendered(){
 const s=el('#dmain').innerHTML
 for(const label of ['分组排行榜','重点分组多占比','AI硬件分组多占比','科创综指','沪深成交额','量比','换手','30日涨幅','结构共振','扩散率和多占比分时走势'])assert(s?.includes(label),label)
 assert(!s.includes('NaN')&&!s.includes('undefined'))
 assert.equal((s.match(/<tr data-id=/g)||[]).length,groups.length)
}
rendered()
assert(el('#dmain').innerHTML.includes('多占比 ↓'))
for(const stock of [3,4,5,6,7,8]){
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
 assert(html.includes('<div class="dfocus">'+g.name+'　'))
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
console.log('Trading hours, MA phases, data, ranking and replay passed.')
