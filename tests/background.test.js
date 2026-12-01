import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {startAuto,autoStep} from '../extension/auto-engine.js';

const url='https://akademi.mlpcare.com/mlpcareakademi/eep/main/activity/1';
function background(state) {
  const removed=[];
  const chrome={
    runtime:{onMessage:{addListener(){}}},
    storage:{local:{remove:async()=>{},get:async()=>({config:{items:[]}})},
      session:{get:async()=>({state}),set:async value=>{state=value.state;}}},
    tabs:{onCreated:{addListener(){}},remove:async id=>{removed.push(id);}}
  };
  const context=vm.createContext({chrome,startAuto,autoStep,Date,URL});
  const source=fs.readFileSync(new URL('../extension/background.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
  vm.runInContext(source,context);
  return {handle:context.handle,removed,state:()=>state};
}
test('tamamlanan oynatıcı ana liste yenilenmeden önce kapanır; diğer sekmelere dokunmaz',async()=>{
  const now=Date.now(),s={...startAuto(1,url,now),tabs:[1,2],phase:'return',gate:0,
    lessons:[{key:'a',label:'A'}],lessonIndex:0,returnNavigated:false};
  const b=background(s);
  const result=await b.handle({type:'autoTick',observation:{url,lessons:[{key:'a',completed:true}]}},{tab:{id:1},frameId:0});
  assert.equal(result.action.type,'navigate');
  assert.deepEqual(b.removed,[2]);
  assert.deepEqual(Array.from(b.state().tabs),[1]);
  assert.equal(b.state().phase,'return');
});
test('devam eden video yüzünden oynatıcı veya ana sekme kapatılmaz',async()=>{
  const now=Date.now(),s={...startAuto(1,url,now),tabs:[1,2],phase:'playing',gate:0,
    owner:'2:4',lessons:[{key:'a',label:'A'}],lessonIndex:0};
  const b=background(s);
  const result=await b.handle({type:'autoTick',observation:{url,video:true,videoSource:'a.mp4',time:10,ended:false}},{tab:{id:2},frameId:4});
  assert.equal(result.action,null);
  assert.deepEqual(b.removed,[]);
  assert.equal(b.state().phase,'playing');
});
