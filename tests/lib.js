const w=ms=>new Promise(r=>setTimeout(r,ms)),R=[],errs=[];const ok=(n,v,x='')=>R.push((v?'PASS ':'FAIL ')+n+' '+x);
const until=async(fn,ms)=>{for(let i=0;i<ms/100;i++){if(fn())return true;await w(100)}return false};
const go=(name,fn)=>onload=async()=>{const W=f.contentWindow,D=W.document,$=i=>D.getElementById(i);W.onerror=m=>errs.push(m);try{await fn(W,D,$)}catch(e){ok('exception',false,e.stack)}document.querySelectorAll('iframe').forEach(i=>errs.push(...i.contentWindow.early||[]));ok('no script errors',!errs.length,errs.join());fetch('/'+name,{method:'POST',body:R.join('\n')+'\n'})};
