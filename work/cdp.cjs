// Minimal headless-Chrome driver over the DevTools protocol (no Playwright needed).
// Uses Node 24's built-in WebSocket. Supports: goto, evaluate, viewport, element screenshot, PDF.
'use strict';
const {spawn}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const CANDIDATES=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
async function launch(){
  const exe=CANDIDATES.find(p=>fs.existsSync(p));if(!exe)throw new Error('Chrome or Edge not found. Set CHROME_PATH.');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-cdp-'));
  const proc=spawn(exe,['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--hide-scrollbars','about:blank'],{stdio:['ignore','ignore','pipe']});
  const wsUrl=await new Promise((resolve,reject)=>{let buf='';const t=setTimeout(()=>reject(new Error('Chrome did not start')),20000);
    proc.stderr.on('data',d=>{buf+=d;const m=buf.match(/DevTools listening on (ws:\/\/\S+)/);if(m){clearTimeout(t);resolve(m[1]);}});proc.on('exit',c=>reject(new Error('Chrome exited '+c)));});
  const ws=new WebSocket(wsUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  let next=1;const pending=new Map(),listeners=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const {resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(new Error(m.error.message)):resolve(m.result);}else for(const l of listeners)l(m);};
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=next++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  async function newPage({width=1250,height=1200,scale=1}={}){
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const s=(m,p)=>send(m,p,sessionId);
    await s('Page.enable');await s('Runtime.enable');
    const page={
      async viewport(w,h,dpr=scale,mobile=false){await s('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:dpr,mobile});},
      async goto(url,{settle=300}={}){const loaded=new Promise(r=>{const l=m=>{if(m.sessionId===sessionId&&m.method==='Page.loadEventFired'){listeners.splice(listeners.indexOf(l),1);r();}};listeners.push(l);});
        await s('Page.navigate',{url});await loaded;await new Promise(r=>setTimeout(r,settle));},
      async evaluate(expression){const r=await s('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error('Page error: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text));return r.result.value;},
      async waitFor(expression,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await page.evaluate(`!!(${expression})`))return;await new Promise(r=>setTimeout(r,100));}throw new Error('Timed out waiting for '+expression);},
      async screenshot(file,selector){let clip;
        if(selector){const r=await page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const b=e.getBoundingClientRect();return {x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height};})()`);if(!r)throw new Error('No element '+selector);clip={...r,scale:1};}
        const {data}=await s('Page.captureScreenshot',{format:'png',captureBeyondViewport:!!selector,...(clip?{clip}:{})});fs.writeFileSync(file,Buffer.from(data,'base64'));},
      async pdf(file){const {data}=await s('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0});fs.writeFileSync(file,Buffer.from(data,'base64'));},
      async close(){await send('Target.closeTarget',{targetId});}
    };
    await page.viewport(width,height,scale);return page;
  }
  async function close(){try{await send('Browser.close');}catch{}ws.close();await new Promise(r=>{if(proc.exitCode!==null)return r();proc.once('exit',r);setTimeout(r,3000);});try{fs.rmSync(profile,{recursive:true,force:true});}catch{}}
  return {newPage,close};
}
module.exports={launch};
