// Only run the provider callback in a disposable, opaque-origin frame.
if(window.parent!==window && /^#[1-9]$/.test(location.hash)){
 const page=location.hash.slice(1)
 window.receive=rows=>parent.postMessage(rows,'*')
 const script=document.createElement('script')
 script.src='https://vip.stock.finance.sina.com.cn/quotes_service/api/jsonp.php/receive/MoneyFlow.ssl_bkzj_ssggzj?page='+page+'&num=1000&sort=r0_net&asc=0&rt='+Date.now()
 script.onerror=()=>parent.postMessage(null,'*')
 document.head.append(script)
}
