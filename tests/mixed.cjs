const assert=require('assert'),fs=require('fs');
let downloads=0,aborts=0;
class E extends EventTarget{
 append(){} remove(){} removeAttribute(){} scrollIntoView(){} attachShadow(){return new E()}
 style={};click(){if(this.onclick)this.onclick();else downloads++}
 matches(){return false} load(){}
}
global.window=new E();
global.document={body:new E(),createElement:()=>new E()};
global.unsafeWindow={XMLHttpRequest:class{send(){}},fetch(){}};
const requests=[];
global.GM_xmlhttpRequest=r=>{requests.push(r);return {abort(){aborts++;r.onabort()}}};
global.createImageBitmap=async()=>({width:100,height:100,close(){}});
eval(fs.readFileSync('X-Media.user.js','utf8').replace('foldDelay:6000','foldDelay:30').replace('  console.info(label','  global.api3={convert,rank,scaleFor,sampleCount,enqueue,jobs,cancel,get:()=>({stopAll,clear,title})};console.info(label').replace('60000);','1);'));
const {enqueue,jobs,cancel,get}=api3;
const add=(id,kind='photo')=>enqueue({kind,id,src:'https://pbs.twimg.com/media/'+id+'?format=jpg'});
const tick=()=>new Promise(r=>setImmediate(r));
const done=r=>r.onload({status:200,response:new Blob(['test'],{type:'image/jpeg'})});
(async()=>{
const kinds=['photo','video','gif'];
for(const kind of kinds)for(let id=0;id<7;id++)enqueue({kind,id,src:'https://pbs.twimg.com/media/'+id,urls:[{url:'https://video.twimg.com/ext_tw_video/'+id+'/vid/720x480/a.mp4',rate:1}]});
const count=()=>kinds.map(k=>jobs.filter(j=>j.running&&j.item.kind===k).length);
assert.deepEqual(count(),[5,5,5]); assert.equal(requests.length,15);add(1);assert.equal(jobs.length,21);
cancel(jobs[6]);cancel(jobs[7]);cancel(jobs[14]);done(requests[0]);await tick();
assert.deepEqual(count(),[5,5,5]);assert.equal(requests.length,18);assert.equal(downloads,1);
assert(jobs[5].running&&jobs[12].running&&jobs[19].running);assert(!jobs[13].running);
get().stopAll.click();await tick();assert.deepEqual(count(),[0,0,0]);assert.equal(aborts,17);assert(jobs.every(j=>j.done));get().clear.click();assert.equal(jobs.length,0);console.log('21 jobs, 5+5+5, refill, cancel, dedup all OK')
})()
