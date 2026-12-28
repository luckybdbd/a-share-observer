import fs from 'node:fs'
import {fillHistory,fillBoards} from './history.mjs'
import {writeSplitDetail} from './detail.mjs'
import {beijing,compute,live,moneyFrame} from '../site/market.mjs'
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const save=(f,d)=>fs.writeFileSync(f,JSON.stringify(d))
const groups=read('site/groups.json'),seed=read('feed/state.json'),days=read('feed/days.json')
const clock=beijing()
import {fetchMoney} from '../site/money.mjs'
async function update(){
 const settle=clock.closing||(clock.lunch&&process.argv.includes('--lunch'))
 if(!clock.active&&!settle)return
 if(clock.closing&&seed.day===clock.day&&seed.time==='15:00')return
 const state=await live(seed,clock,settle)
 const stamp=state.day+' '+state.time,previous=seed.day+' '+seed.time
 if(stamp===previous){
  const file='feed/archive/'+state.day+'.json',detailFile='feed/archive/detail-'+state.day+'.json'
  if(!fs.existsSync(file))return
  const archive=read(file),detail=fs.existsSync(detailFile)?read(detailFile):{bars:state.bars}
  archive.details=true
  try{await fillHistory(groups,state,archive,detail)}catch(err){console.warn('分钟补录失败',err.message)}
  try{await fillBoards(state,detail)}catch(err){console.warn('指数回放补录失败',err.message)}
  archive.boards=detail.boards
  save(detailFile,detail);save(file,archive)
  writeSplitDetail('feed/archive',state.day,detail)
  return
 }
 if(stamp<previous)return
 try{state.money=await fetchMoney(state,settle)}catch(err){console.warn('资金快照未更新',err.message)}
 if(!settle&&!beijing().active)return
 const result=compute(groups,state)
 const file='feed/archive/'+state.day+'.json'
 const archive=fs.existsSync(file)?read(file):{frames:{},flows:{}}
 const detailFile='feed/archive/detail-'+state.day+'.json'
 const detail=fs.existsSync(detailFile)?read(detailFile):{bars:state.bars}
 ;(detail.snapshots??={})[state.time]={stocks:state.stocks,volumes:state.volumes,board:state.board,money:state.money}

 archive.details=true
 archive.frames[state.time]=result.frame
 ;(archive.trends??={})[state.time]=result.current
 Object.assign(archive.flows,moneyFrame(groups,state))
 days[state.day]=result.dayEntry
 try{await fillHistory(groups,state,archive,detail)}catch(err){console.warn('分钟补录失败',err.message)}
 try{await fillBoards(state,detail)}catch(err){console.warn('指数回放补录失败',err.message)}
 archive.boards=detail.boards
 save(detailFile,detail)
 save(file,archive);save('feed/days.json',days);save('feed/state.json',state)
 writeSplitDetail('feed/archive',state.day,detail)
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
