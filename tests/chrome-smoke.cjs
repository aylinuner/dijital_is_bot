const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {spawn}=require('node:child_process');
const dir=fs.realpathSync(process.argv[2] || path.join(__dirname,'../extension'));
const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
const files=[m.background.service_worker,m.action.default_popup,...m.content_scripts.flatMap(x=>x.js)];
const html=fs.readFileSync(path.join(dir,m.action.default_popup),'utf8');
for(const match of html.matchAll(/(?:src|href)="([^"]+)"/g))files.push(match[1]);
for(const file of files)if(!fs.existsSync(path.join(dir,file)))throw Error('Missing: '+file);
console.log('Manifest V'+m.manifest_version+'; referenced files present. Folder: '+dir);
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'extension-check-'));
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--enable-unsafe-extension-debugging','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const fixture=fs.readFileSync(path.join(__dirname,'fixtures/catalog.html'),'utf8');
let onEvent=()=>{};
let ws,id=0;const pending=new Map(),errors=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{pending.delete(n);reject(Error('Timeout: '+method));},10000);pending.set(n,{resolve:x=>{clearTimeout(timer);resolve(x);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id:n,method,params,...(sessionId?{sessionId}:{})}));});}
(async()=>{try{
let port;for(let n=0;n<100;n++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await sleep(100);}}
if(!port)throw Error('Chrome debugging endpoint unavailable');
const version=await(await fetch('http://127.0.0.1:'+port+'/json/version')).json();
ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
ws.onmessage=event=>{const msg=JSON.parse(event.data);if(!msg.id)onEvent(msg);if(msg.id){const p=pending.get(msg.id);pending.delete(msg.id);if(p)msg.error?p.reject(Error(JSON.stringify(msg.error))):p.resolve(msg.result);}else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails);else if(msg.method==='Log.entryAdded' && msg.params.entry.level==='error')errors.push(msg.params.entry);};
const loaded=await send('Extensions.loadUnpacked',{path:dir});console.log('Chrome loaded extension:',loaded.id);
const {targetId}=await send('Target.createTarget',{url:'chrome-extension://'+loaded.id+'/popup.html'});
const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
await send('Runtime.enable',{},sessionId);await send('Log.enable',{},sessionId);await sleep(1800);
const result=await send('Runtime.evaluate',{expression:'(async()=>({title:document.title,status:document.getElementById("status")?.textContent,reply:await chrome.runtime.sendMessage({type:"get"})}))()',awaitPromise:true,returnByValue:true},sessionId);
if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
if(!result.result.value?.reply?.config)throw Error('Popup/background message failed');
console.log('Popup and service worker:',JSON.stringify(result.result.value));
const {targetInfos}=await send('Target.getTargets');console.log('Service worker registered:',targetInfos.some(x=>x.type==='service_worker'&&x.url.includes(loaded.id)));
if(errors.length)throw Error('Runtime errors: '+JSON.stringify(errors));
console.log('PASS: extension loaded; popup and service worker respond; no observed runtime errors.');

const worker=targetInfos.find(x=>x.type==='service_worker'&&x.url.includes(loaded.id));
const workerSession=(await send('Target.attachToTarget',{targetId:worker.targetId,flatten:true})).sessionId;
await send('Runtime.enable',{},workerSession);
const page=(await send('Target.createTarget',{url:'about:blank'})).targetId;
const pageSession=(await send('Target.attachToTarget',{targetId:page,flatten:true})).sessionId;
await send('Runtime.enable',{},pageSession);
await send('Fetch.enable',{patterns:[{urlPattern:'*'}]},pageSession);
onEvent=msg=>{if(msg.method==='Fetch.requestPaused')send('Fetch.fulfillRequest',{requestId:msg.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html; charset=utf-8'}],body:Buffer.from(fixture).toString('base64')},msg.sessionId).catch(e=>errors.push(e.message));};
await send('Target.activateTarget',{targetId:page});
await send('Page.navigate',{url:'https://akademi.mlpcare.com/mlpcareakademi/eep/main/courses?activeTab=notStarted'},pageSession);
await sleep(1000);
// Seed the run directly: CDP does not grant the action-click activeTab permission.
const {startAuto}=await import(require('node:url').pathToFileURL(path.join(dir,'auto-engine.js')).href);
const setup=await send('Runtime.evaluate',{expression:'(async()=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true}); const ping=await chrome.tabs.sendMessage(tab.id,{type:"ping"},{frameId:0}); if(!ping.ready)throw Error("Content script missing"); await chrome.storage.session.set({state:startAuto(tab.id,"https://akademi.mlpcare.com/mlpcareakademi/eep/main/courses?activeTab=notStarted",Date.now())}); return ping;})()'.replace('startAuto(', '('+startAuto.toString()+')('),awaitPromise:true,returnByValue:true},workerSession);
if(setup.exceptionDetails)throw Error(JSON.stringify(setup.exceptionDetails));
console.log('Content script handshake:',setup.result.value.version,setup.result.value.ready);
let observed;
for(let attempt=0;attempt<50;attempt++){
 await sleep(400);
 const r=await send('Runtime.evaluate',{expression:'({...document.body.dataset})',returnByValue:true},pageSession);
 observed=r.result.value;
 if(observed.launched==='yes')break;
}
const stateResult=await send('Runtime.evaluate',{expression:'chrome.storage.session.get("state")',awaitPromise:true,returnByValue:true},workerSession);
console.log('Catalog fixture:',JSON.stringify(observed),'phase:',stateResult.result.value.state.phase);
if(observed.module!=='24'||observed.lesson!=='Uzun içerik'||observed.launched!=='yes')throw Error('Catalog workflow failed: '+JSON.stringify(stateResult.result.value));
if(errors.length)throw Error('Runtime errors: '+JSON.stringify(errors));
console.log('PASS: inner scroller, linkless/background-image cards, shortest module, first lesson in page order and launch.');
for(let attempt=0;attempt<45 && observed.resumed!=='yes';attempt++){await sleep(400);observed=(await send('Runtime.evaluate',{expression:'({...document.body.dataset})',returnByValue:true},pageSession)).result.value;}
if(observed.resumed!=='yes')throw Error('Resume control (div + icon text) was not clicked: '+JSON.stringify(observed));
console.log('PASS: "Kaldığın Yerden Devam Et" div with icon text is clicked.');
await send('Runtime.evaluate',{expression:'document.body.dataset.lesson="";document.body.dataset.launched="";',returnByValue:true},pageSession);
const directURL='https://akademi.mlpcare.com/mlpcareakademi/eep/main/activity/24';
const directState=startAuto(stateResult.result.value.state.root,directURL,Date.now());
await send('Runtime.evaluate',{expression:'chrome.storage.session.set({state:'+JSON.stringify(directState)+'})',awaitPromise:true},workerSession);
for(let attempt=0;attempt<30;attempt++){
 await sleep(400);
 observed=(await send('Runtime.evaluate',{expression:'({...document.body.dataset})',returnByValue:true},pageSession)).result.value;
 if(observed.launched==='yes')break;
}
if(observed.lesson!=='Uzun içerik'||observed.launched!=='yes')throw Error('Direct module workflow failed: '+JSON.stringify(observed));
if(errors.length)throw Error('Runtime errors: '+JSON.stringify(errors));
console.log('PASS: start inside module and process remaining contents in page order.');
await send('Runtime.evaluate',{expression:'document.body.insertAdjacentHTML("beforeend","<p>Bu eğitim sonunda sınav bulunmaktadır.</p>")'},pageSession);
await send('Runtime.evaluate',{expression:'chrome.storage.session.set({state:'+JSON.stringify(startAuto(directState.root,directURL,Date.now()))+'})',awaitPromise:true},workerSession);
await send('Runtime.evaluate',{expression:'document.body.dataset.lesson="";document.body.dataset.launched="";',returnByValue:true},pageSession);
let exclusionState;
for(let attempt=0;attempt<25;attempt++){
 await sleep(400);
 exclusionState=(await send('Runtime.evaluate',{expression:'(async()=>({...(await chrome.storage.local.get("excludedModules")),...(await chrome.storage.session.get("state"))}))()',awaitPromise:true,returnByValue:true},workerSession)).result.value;
 observed=(await send('Runtime.evaluate',{expression:'({...document.body.dataset})',returnByValue:true},pageSession)).result.value;
 if(observed.launched==='yes')break;
}
if(exclusionState.excludedModules?.length||!exclusionState.state.running||observed.launched!=='yes')throw Error('Exam text should not exclude: '+JSON.stringify({exclusionState,observed}));
console.log('PASS: exam text no longer excludes the module; content still launches.');


// Verify actual Storyline selectors with browser layout and native range controls.
await send('Runtime.evaluate',{expression:'chrome.storage.session.set({state:{running:false}})',awaitPromise:true},workerSession);
const storyFixture='<main class="slide-container"><div class="slide" data-id="slide-7"><p>Açıklamaları görmek için butonlara tıklayınız.</p><div class="slide-object-stategroup cursor-hover" data-model-id="detail-1">Aydınlatma</div></div></main><div class="cs-listitem cs-selected" data-slide-title="2. Düzen"></div><button id="play-pause" aria-label="Oynat">Play</button><button id="next" aria-disabled="true">&gt;</button><div id="seek"><input type="range" aria-valuetext="100%"></div>';
await send('Runtime.evaluate',{expression:'document.body.innerHTML='+JSON.stringify(storyFixture)},pageSession);
await send('Runtime.evaluate',{expression:fs.readFileSync(path.join(dir,'storyline.js'),'utf8')},pageSession);
const storyCheck=await send('Runtime.evaluate',{expression:`(()=>{
 const visible=e=>!!e&&!!e.getClientRects().length;
 const enabled=e=>visible(e)&&e.getAttribute('aria-disabled')!=='true';
 const read=()=>educationStoryline.inspect(document,visible,enabled);
 let o=read();if(o.key!=='slide-7'||o.details.length!==1||o.complete||o.progress!==100)throw Error('Storyline slide detection');
 const slide=document.querySelector('.slide');
 slide.insertAdjacentHTML('beforeend','<div class="slide-object-stategroup cursor-hover" data-model-id="third" style="position:absolute;top:160px;left:100px">Üçüncü</div><div class="slide-object-stategroup cursor-hover" data-model-id="second" style="position:absolute;top:100px;left:200px">İkinci</div>');
 const first=slide.querySelector('[data-model-id="detail-1"]');first.style.cssText='position:absolute;top:100px;left:100px';
 if(read().details.map(e=>e.getAttribute('data-model-id')).join(',')!=='detail-1,second,third')throw Error('Explanation cards must follow visual row order');
 document.querySelector('[data-slide-title]').setAttribute('data-slide-title','Tebrikler!');
 if(!read().complete)throw Error('Final slide completion');
 document.querySelector('#seek input').setAttribute('aria-valuetext','50%');
 if(read().complete)throw Error('Premature completion');
 document.querySelector('[data-slide-title]').setAttribute('data-slide-title','Soru 1');
 if(!read().question||read().details.length)throw Error('Question must not be treated as detail buttons');
 return 'PASS: Storyline timeline, detail controls, final slide and question detection';
})()`,returnByValue:true},pageSession);
if(storyCheck.exceptionDetails)throw Error(JSON.stringify(storyCheck.exceptionDetails));
console.log(storyCheck.result.value);
await send('Browser.close');
}catch(e){console.error(e.message);process.exitCode=1;}finally{if(ws)ws.close();chrome.kill();setTimeout(()=>{fs.rmSync(profile,{recursive:true,force:true});},500);}})();
