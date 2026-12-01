const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path');
const [wid,tid,frame,...names]=process.argv.slice(2);
if(![wid,tid,frame].every(x=>/^\d+$/.test(x)))throw Error('windowId tabId frameIndex label...');
function run(js){return execFileSync('osascript',['-e',`on run argv\n tell application "Google Chrome"\n return execute tab id ${tid} of window id ${wid} javascript (item 1 of argv)\n end tell\nend run`,js],{encoding:'utf8'}).trim();}
(async()=>{for(const name of names){
console.log(run(`(()=>{const w=window.frames[${frame}],d=w.document,e=Array.from(d.querySelectorAll('[data-acc-text]')).find(e=>(e.getAttribute('data-acc-text')||'').trim()===${JSON.stringify(name)}&&e.getClientRects().length);if(!e)return 'NOT FOUND';const t=e.querySelector('svg .eventable')||e;for(const type of ['mousedown','mouseup','click'])t.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true,view:w}));return 'clicked: '+${JSON.stringify(name)}})()`));
await new Promise(r=>setTimeout(r,1100));
const text=run(`window.frames[${frame}].document.body.innerText.split('En yukarıya dön')[0]`);fs.appendFileSync(path.join(__dirname,'fire-training-notes.jsonl'),JSON.stringify({text})+'\n');console.log(text);
}})();
