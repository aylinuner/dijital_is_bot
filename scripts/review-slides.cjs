// Read visible training slides, wait >=2.5s, stop at a practice question or locked Next.
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const [wid,tid,frame='4']=process.argv.slice(2);
if(![wid,tid,frame].every(x=>/^\d+$/.test(x)))throw Error('windowId tabId frameIndex required');
function run(js){return execFileSync('osascript',['-e',`on run argv\n tell application "Google Chrome"\n return execute tab id ${tid} of window id ${wid} javascript (item 1 of argv)\n end tell\nend run`,js],{encoding:'utf8'}).trim();}
(async()=>{for(let i=0;i<8;i++){
const r=JSON.parse(run(`(()=>{const d=window.frames[${frame}].document;const t=d.body.innerText.split('En yukarıya dön')[0];const n=d.getElementById('next');return JSON.stringify({text:t,next:!!n&&!!n.getClientRects().length&&!n.classList.contains('cs-disabled')&&n.getAttribute('aria-disabled')!=='true',title:t.split('\\n')[0]})})()`));
fs.appendFileSync(path.join(__dirname,'fire-training-notes.jsonl'),JSON.stringify(r)+'\n');console.log(r.text);
if(/Değerlendirme|Teşekkürler/i.test(r.title)){console.log('STOP: question or final slide');break;}
if(!r.next){let ready=false;for(let n=0;n<20;n++){await new Promise(r=>setTimeout(r,2000));ready=run(`(()=>{const n=window.frames[${frame}].document.getElementById('next');return !!n&&!!n.getClientRects().length&&!n.classList.contains('cs-disabled')&&n.getAttribute('aria-disabled')!=='true'})()`)==='true';if(ready)break;}if(!ready){console.log('STOP: Next still locked');break;}}
await new Promise(r=>setTimeout(r,2600));const mature=run(`window.frames[${frame}].document.body.innerText.split('En yukarıya dön')[0]`);fs.appendFileSync(path.join(__dirname,'fire-training-notes.jsonl'),JSON.stringify({text:mature})+'\n');console.log('Final content:',mature);run(`window.frames[${frame}].document.getElementById('next').click();'next'`);await new Promise(r=>setTimeout(r,700));
}})();
