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
const {rank,scaleFor,sampleCount,convert}=api3;
const order=(...sizes)=>rank(sizes.map(x=>({url:'/'+x+'/',rate:0}))).map(x=>x.url);
assert.deepEqual(order('3840x2160','1920x1080','2560x1440'),['/2560x1440/','/1920x1080/','/3840x2160/']);
assert.equal(order('1920x1080','3840x2160')[0],'/1920x1080/');
assert.equal(order('3840x2160')[0],'/3840x2160/');
assert.equal(scaleFor(1920,1080),1);assert.equal(scaleFor(2160,3840),2/3);
assert.equal(sampleCount(2,300,400),50);assert.equal(sampleCount(120,2560,1440),40);
let v=new EventTarget();
Object.assign(v,{videoWidth:12,videoHeight:12,duration:1,removeAttribute(){},load(){}});
let t=0;
Object.defineProperty(v,'src',{set(){v.dispatchEvent(new Event('loadeddata'))}});
Object.defineProperty(v,'currentTime',{set(x){t=x;v.dispatchEvent(new Event('seeked'))}});
document.createElement=k=>k==='video'?v:{getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(576).fill(255*t)})})};
convert({signal:new AbortController().signal,check(){},status(){}},new Blob(['sample'])).then(async b=>{
 const bytes=Buffer.from(await b.arrayBuffer());
 assert.equal(bytes.subarray(0,6).toString(),'GIF89a');
 assert.equal(bytes.at(-1),59);
 assert.equal(bytes.toString('hex').split('21f904').length-1,25);
 fs.writeFileSync('build/test.gif',bytes);
 console.log('quality + 25 GIF frames OK');
});
