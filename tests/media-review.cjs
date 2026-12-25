const assert=require('assert');
global.window={addEventListener(){}};
global.unsafeWindow={XMLHttpRequest:class{send(){}},fetch(){}};
global.document={};
eval(require('fs').readFileSync('X-Media.user.js','utf8').replace('  console.info(label','  Object.assign(global,{mediaAt,rank,scaleFor,indexMedia,photoFile});console.info(label'));
let nodes=[];
document.elementsFromPoint=()=>[{matches:()=>false,closest:()=>({querySelectorAll:()=>nodes,matches:()=>true})}];
const node=(src,left=0)=>({src,tagName:'IMG',getBoundingClientRect:()=>({left,right:left+10,top:0,bottom:10})});
const hit=()=>mediaAt({clientX:6,clientY:5});
nodes=[node('https://pbs.twimg.com/media/first?format=jpg',12),node('https://pbs.twimg.com/media/second?format=png&name=small')];
assert.equal(hit().id,'second');
global.GM_xmlhttpRequest=r=>{assert(r.url.endsWith('second?format=png&name=orig'));r.onload({status:200,response:new Blob(['test'],{type:'image/png'})})};
global.createImageBitmap=async()=>({width:2880,height:5120,close(){}});
document.createElement=()=>({getContext:()=>({drawImage(){}}),toBlob(cb){assert.equal(this.width,1440);assert.equal(this.height,2560);cb(true)}});
const job={check(){},status(){},signal:new AbortController().signal};(async()=>{
await photoFile({...job,item:hit()});
nodes=[node('https://pbs.twimg.com/tweet_video_thumb/abc.jpg')];assert.equal(hit().kind,'gif');
nodes=[node('https://pbs.twimg.com/ext_tw_video_thumb/123/pu/img/test.jpg')];
indexMedia({extended_entities:{media:[{type:'video',video_info:{variants:['3840x2160','1440x2560','720x1280','1440x2560'].map((s,i)=>({url:'https://video.twimg.com/ext_tw_video/123/pu/vid/avc1/'+s+'/a.mp4',bitrate:i}))}}]}});
assert.deepEqual(rank(hit().urls).map(x=>x.rate),[3,1,2,0]);
const blob=new Blob([require('fs').readFileSync('build/test.gif')],{type:'application/octet-stream'});
global.GM_xmlhttpRequest=r=>r.onload({status:200,response:blob});
global.createImageBitmap=async()=>({width:12,height:12,close(){}});
document.createElement=()=>({getContext:()=>({drawImage(){}}),toBlob(cb){cb(new Blob(['png']))}});
const result=await photoFile({...job,item:{src:'https://pbs.twimg.com/media/abc?format=gif',id:'abc'}});
assert.equal(result[1],'gif');console.log('media pass')
})()
