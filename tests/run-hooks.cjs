const assert=require('assert'),fs=require('fs'),vm=require('vm');
const source=fs.readFileSync('X-Media.user.js','utf8').replace('  function loadCodec() {','  globalThis.media=cache; function loadCodec() {');
const url='https://x.com/i/api/graphql/test';
const data=id=>({video_info:{variants:[{url:'https://video.twimg.com/ext_tw_video/'+id+'/vid/720x480/a.mp4'}]}});
for(const fail of [false,true]){
let started=false;
const ctx={EventTarget,window:{addEventListener(){started=true}},console:{info(){},warn(){}},exportFunction(fn){if(fail)throw Error();return fn},unsafeWindow:{XMLHttpRequest:class extends EventTarget{send(){this.responseURL=url;this.responseText=JSON.stringify(data('11'));this.dispatchEvent(new Event('load'))}},fetch:async()=>({url,headers:{get:()=>'application/json'},clone:()=>({json:()=>data('22')})})}};
vm.runInNewContext(source,ctx);assert(started);
new ctx.unsafeWindow.XMLHttpRequest().send();ctx.unsafeWindow.fetch();
setImmediate(()=>{assert.equal(ctx.media.size,fail?0:2);console.log('pass',fail?'fallback':'xhr + fetch')});
}
