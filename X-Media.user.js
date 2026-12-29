// ==UserScript==
// @name         X 右键保存高清媒体
// @namespace    local.x.gif
// @version      3.1.6
// @description  右键下载图片、视频和 GIF（最高 2K），Shift + 右键保留原菜单
// @match        https://x.com/*
// @match        https://www.x.com/*
// @sandbox      JavaScript
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @connect      video.twimg.com
// @connect      pbs.twimg.com
// @run-at       document-start
// @downloadURL  none
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const codec = loadCodec();
  // 2K QHD，横竖屏均按长边和短边限制
  const scaleFor = (w,h) => Math.min(1,2560/Math.max(w,h),1440/Math.min(w,h));
  const config=Object.freeze({perKind:5, cacheSize:2000, gifFrames:360, gifPixels:150000000, fps:25, foldDelay:6000});
  function sampleCount(seconds,w,h) {
    return Math.max(2,Math.min(Math.ceil(seconds*config.fps),config.gifFrames,Math.floor(config.gifPixels/(w*h))));
  }
  const cache = new Map();
  function lookup(id){
    const value=cache.get(id);
    if(value){cache.delete(id);cache.set(id,value);}
    return value;
  }
  const mp4 = /^https:\/\/video\.twimg\.com\/[^?#]+\.mp4(?:\?|$)/i;
  function key(url) {
    return String(url).match(/\/(?:ext_tw_video|amplify_video|tweet_video)(?:_thumb)?\/([\w-]+)/)?.[1];
  }
  // X may remove the <img> after a network failure. Use only exact tweet + photo
  // references from the current page, never a nearby image or another tweet.
  const photos=new Map();
  function photoKey(ref){
    const m=String(ref||'').match(/^\/(?:\w+|i\/web)\/status\/(\d+)\/photo\/(\d+)\/?$/);
    return m&&m[1]+'/'+m[2];
  }
  function rememberPhoto(data){
    if(data.type!=='photo'||!data.expanded_url)return;
    const src=data.media_url_https;
    const match=typeof src==='string'&&src.match(/^https:\/\/pbs\.twimg\.com\/media\/([\w-]+)(?:\.[a-z0-9]+)?(?:\?|$)/i);
    if(!match)return;
    try{
      const url=new URL(data.expanded_url);
      if(!/^(?:www\.)?(?:x|twitter)\.com$/.test(url.hostname))return;
      const k=photoKey(url.pathname);if(!k)return;
      photos.delete(k);photos.set(k,{kind:'photo',id:match[1],src});
      if(photos.size>config.cacheSize)photos.delete(photos.keys().next().value);
    }catch{}
  }
  function missingPhoto(e){
    const a=e.target?.closest?.('a[href*="/photo/"]');
    if(!a||!a.closest('article,[role="dialog"]')||a.closest('[data-testid="tweetText"]'))return;
    if(a.origin!==location.origin)return;
    return photos.get(photoKey(a.pathname));
  }
  // Index media provenance in memory. Never cache tweet bodies or credentials.
  const owners=new Map();
  function registerOwner(media,path) {
    if(!media||!/^\/\w{1,15}\/status\/\d+$/.test(path||''))return;
    const ids=[media.id_str,key(media.media_url_https),
      media.media_url_https?.match?.(/\/media\/([\w-]+)/)?.[1]];
    if(Array.isArray(media.video_info?.variants))
      for(const v of media.video_info.variants)ids.push(key(v?.url));
    for(const id of new Set(ids)){
      if(!id)continue;
      const options=owners.get(id)||new Set();
      options.add(path);
      if(options.size>12)options.delete(options.values().next().value);
      owners.delete(id);owners.set(id,options);
      if(owners.size>config.cacheSize)owners.delete(owners.keys().next().value);
    }
  }
  function indexOwner(data) {
    const legacy=data.legacy;
    const list=legacy?.extended_entities?.media;
    if(Array.isArray(list)){
      const u=data.core?.user_results?.result;
      const handle=u?.core?.screen_name||u?.legacy?.screen_name;
      const id=data.rest_id||legacy.id_str;
      if(handle&&id)for(const media of list)registerOwner(media,'/'+handle+'/status/'+id);
    }
    if(typeof data.expanded_url==='string'&&data.media_url_https){
      const m=data.expanded_url.match(/^https:\/\/(?:www\.)?(?:twitter|x)\.com(\/\w+\/status\/\d+)\/(?:photo|video)\/\d+/);
      if(m)registerOwner(data,m[1]);
    }
  }
  function indexMedia(data) {
    if (!data || typeof data !== 'object') return;
    indexOwner(data);
    rememberPhoto(data);
    const list = data.video_info?.variants || data.variants;
    if (Array.isArray(list)) {
      const urls = list.filter(x => mp4.test(x?.url)).map(x => ({
        url:x.url, rate:Number(x.bitrate || x.bit_rate || 0)
      }));
      if (urls.length) {
        const item = {urls, gif:data.type === 'animated_gif'};
        for (const id of [data.id_str,key(data.media_url_https),...urls.map(x=>key(x.url))]) {
          if (!id || cache.get(id)?.urls.length > urls.length) continue;
          cache.delete(id);cache.set(id,item);
          if (cache.size > config.cacheSize) cache.delete(cache.keys().next().value);
        }
      }
    }
    for (const child of Object.values(data)) if (child && typeof child === 'object') indexMedia(child);
  }
  // 只在当前页面内存中保留媒体地址和码率
  const api = /^https:\/\/(?:api\.|www\.)?x\.com\/(?:i\/api\/|graphql\/|2\/)/;
  // Firefox 用户脚本沙箱中，跨上下文的函数需要显式导出。
  const label = '[X-Media 3.1.6]';
  function installHook(name, setup) {
    try {
      const page = unsafeWindow;
      const expose = fn => typeof exportFunction === 'function'
        ? exportFunction(fn,page) : fn;
      setup(page,expose);
      return true;
    } catch (error) {
      console.warn(label, name + ' 监听不可用',error);
      return false;
    }
  }
  const xhrOK = installHook('XHR',(page,expose)=>{
    const proto = page.XMLHttpRequest.prototype;
    const send = proto.send;
    proto.send = expose(function(...args) {
      try {
        const xhr = this;
        const read = () => {
          try {
            if (!api.test(xhr.responseURL)) return;
            if (xhr.responseType === 'json') indexMedia(xhr.response);
            else if (!xhr.responseType || xhr.responseType === 'text')
              indexMedia(JSON.parse(xhr.responseText));
          } catch {}
        };
        EventTarget.prototype.addEventListener.call(xhr,'load',read,{once:true});
      } catch {}
      return Reflect.apply(send,this,args);
    });
  });
  const fetchOK = installHook('fetch',(page,expose)=>{
    const original = page.fetch;
    if (typeof original !== 'function') throw Error('fetch unavailable');
    async function inspect(promise) {
      try {
        const r = await promise;
        if (api.test(r.url) && r.headers.get('content-type')?.includes('json'))
          indexMedia(await r.clone().json());
      } catch {}
    }
    page.fetch = expose(function(...args) {
      const promise = Reflect.apply(original,this,args);
      inspect(promise);
      return promise;
    });
  });

  function mediaAt(e) {
    const inside = el => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
    };
    const selector = '[data-testid="tweetPhoto"],[data-testid="videoPlayer"],[data-testid="videoComponent"],article,[role="dialog"],[data-testid="cellInnerDiv"]';
    for (const layer of document.elementsFromPoint(e.clientX,e.clientY)) {
      const scope = layer.closest(selector);
      if (!scope && !layer.matches('img,video')) continue;
      const nodes = layer.matches('img,video') ? [layer] : [...scope.querySelectorAll('video,img')].filter(inside);
      for (const el of nodes) {
        const video = el.tagName === 'VIDEO';
        let src = el.currentSrc || el.src || '';
        if(video && !mp4.test(src)) src=el.querySelector('source[src*=".mp4"]')?.src || src;
        if(!video && !src.includes('twimg.com/')) src=el.dataset?.src || el.src || src;
        if(video && !key(src) && !key(el.poster) && !mp4.test(src)) {
          const thumb=el.closest?.('[data-testid="videoPlayer"],[data-testid="videoComponent"]')?.querySelector('img[src*="_video_thumb/"]');
          if(thumb) src=thumb.src;
        }
        const photo = src.match(/^https:\/\/pbs\.twimg\.com\/media\/([\w-]+)/);
        if (photo) return {kind:'photo',id:photo[1],src};
        const poster = video ? (el.poster || el.getAttribute?.('data-poster') || '') : src;
        const id = key(poster) || key(src);
        const item = lookup(id);
        const gif = item?.gif || /\/tweet_video(?:_thumb)?\//.test(poster+' '+src);
        if (gif && id) return {kind:'gif',id,src:item?.urls[0]?.url || (mp4.test(src) ? src : 'https://video.twimg.com/tweet_video/'+id+'.mp4')};
        if (id || (video && mp4.test(src))) return {kind:'video',id:id || Date.now(),urls:item?.urls || (mp4.test(src)?[{url:src,rate:0}]:[])};
      }
      if (scope?.matches('article,[role="dialog"]')) break;
    }
  }

  // 原档优先，再检查未知尺寸，超限档最后转码。
  function rank(urls) {
    return urls.map(x=>{
      const m=x.url.match(/\/(\d+)x(\d+)\//);
      return {...x,group:!m?1:scaleFor(+m[1],+m[2])===1?0:2,area:m?m[1]*m[2]:0};
    }).sort((a,b)=>a.group-b.group || b.area-a.area || b.rate-a.rate);
  }

  const jobs = [];
  let host, list, title, fold, clear, stopAll, collapsed=false;
  function el(tag,parent,text) {
    const node=document.createElement(tag);
    if(text) node.textContent=text;
    parent.append(node);
    return node;
  }
  function button(parent,text,fn) {
    const b=el('button',parent,text);
    b.type='button';
    b.onclick=fn;
    return b;
  }
  function mount() {
    if(host) return;
    host=el('div',document.body);
    host.style.cssText='position:fixed;right:14px;bottom:18px;z-index:2147483646;max-width:calc(100vw - 28px)';
    const root=host.attachShadow({mode:'closed'});
    el('style',root,`
      section{background:#101b29;color:#f1f6fa;border:1px solid #38475a;border-radius:16px;box-shadow:0 8px 36px #0004;font:13px/1.5 system-ui;width:min(356px,calc(100vw - 32px));overflow:hidden}
      header,footer,nav{display:flex;align-items:center;gap:8px}
      header,footer{padding:10px 14px}
      header{background:#17273b}
      b,strong{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      button{font:inherit;color:#9cdaff;border:none;background:transparent;padding:3px 5px;cursor:pointer;border-radius:6px}
      button:hover{background:#34455c}
      button:disabled{opacity:.4;cursor:default}
      main{max-height:45vh;overflow:auto;overscroll-behavior:contain}
      article{padding:10px 14px;border-bottom:1px solid #334152}
      small{display:block;font-size:12px;color:#bdccdf;overflow-wrap:anywhere}
      progress{display:block;width:100%;height:7px;accent-color:#38bdf8;margin:6px 0;border:0;border-radius:8px;overflow:hidden;background:#354457}
      progress::-moz-progress-bar{background:#38bdf8}
      progress:indeterminate{background:linear-gradient(90deg,#354457,#47b5ee,#354457);background-size:200%;animation:slide 1.3s linear infinite}
      @keyframes slide{to{background-position:-200% 0}}
      footer{justify-content:space-between}
      footer button:last-child{color:#ffaba8}
      section.mini{width:auto} .mini main,.mini footer,[hidden]{display:none}
    `);
    const panel=el('section',root);
    const head=el('header',panel);
    title=el('strong',head);
    fold=button(head,'收起',()=>{
      collapsed=!collapsed;
      panel.className=collapsed?'mini':'';
      fold.textContent=collapsed?'展开':'收起';
    });
    list=el('main',panel);
    const foot=el('footer',panel);
    clear=button(foot,'清除已结束',()=>{
      for(let i=jobs.length-1;i>=0;i--) if(jobs[i].done) jobs.splice(i,1)[0].row.remove();
      refresh();
    });
    stopAll=button(foot,'全部取消',()=>{
      for(const j of jobs) if(!j.done) cancel(j);
    });
  }
  let autoFold;
  function refresh() {
    clearTimeout(autoFold);
    const running=jobs.filter(j=>j.running).length;
    const waiting=jobs.filter(j=>!j.done&&!j.running).length;
    title.textContent='下载任务 · '+running+' 进行中 · '+waiting+' 等待';
    host.hidden=!jobs.length;
    if(jobs.length&&!running&&!waiting&&!collapsed&&config.foldDelay&&!jobs.some(j=>j.failed))
      autoFold=setTimeout(()=>{if(!collapsed&&!host.matches(':hover'))fold.click();},config.foldDelay);
    clear.disabled=!jobs.some(j=>j.done);
    stopAll.disabled=!(running+waiting);
  }
  function show(j,text,ratio) {
    if(j.done) return;
    j.info.textContent=text;
    if(ratio==null) j.bar.removeAttribute('value');
    else j.bar.value=ratio;
  }
  function finish(j,text,color) {
    j.done=true;
    j.info.textContent=text;
    j.info.style.color=color;
    j.bar.hidden=j.btn.hidden=true;
    refresh();
  }
  function cancel(j) {
    if(j.done) return;
    j.controller.abort();
    finish(j,'已取消','#aab9cc');
  }
  function enqueue(item) {
    mount();
    if(collapsed&&!jobs.some(j=>!j.done))fold.click();
    const same=jobs.find(j=>!j.done&&j.item.kind===item.kind&&j.item.id===item.id);
    if(same) {
      if(collapsed) fold.click();
      same.row.scrollIntoView({block:'nearest'});
      return;
    }
    const j={item,controller:new AbortController()};
    jobs.push(j);
    j.row=el('article',list);
    const line=el('nav',j.row);
    const name=({video:'视频',photo:'图片',gif:'GIF'})[item.kind]+' · '+item.id;
    el('b',line,name).title=name;
    j.btn=button(line,'取消',()=>cancel(j));
    j.bar=el('progress',j.row);
    j.bar.max=1;
    j.info=el('small',j.row);
    show(j,'等待中',0);
    list.scrollTop=list.scrollHeight;
    pump();
  }
  function pump() {
    const active = new Map();
    for(const j of jobs) {
      if(j.running) active.set(j.item.kind,(active.get(j.item.kind)||0)+1);
    }
    for(const j of jobs) {
      if(j.done||j.running) continue;
      const kind=j.item.kind;
      const count=active.get(kind)||0;
      if(count>=config.perKind) continue;
      active.set(kind,count+1);
      j.running=true;
      run(j).catch(err=>{
        j.failed=!j.done;
        if(!j.done) {
          finish(j,'失败 · '+err.message,'#ffaaa5');
          if(j.item.kind==='photo')button(j.row,'重试图片',()=>{
            j.row.remove();
            const i=jobs.indexOf(j);if(i>=0)jobs.splice(i,1);
            enqueue(j.item);
          });
        }
      }).finally(()=>{j.running=false;pump();});
    }
    refresh();
  }
  function size(n) {
    return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
  }
  // Freeze the clicked post identity before X recycles its timeline nodes.
  function postName(target,item) {
    const post=target.closest('article');
    const card=target.closest('[role="link"]:not(a)');
    const quote=card&&card!==post&&post?.contains(card)&&card.querySelector('time[datetime]')?card:null;
    const time=(quote||post)?.querySelector('time[datetime]');
    const direct=target.closest('a[href*="/status/"]');
    const stamp=time?.closest('a[href*="/status/"]');
    const modal=target.closest('[role="dialog"]')&&!post;
    const parse=path=>path?.match(/^\/([a-zA-Z0-9_]{1,15})\/status\/(\d{1,20})(?:\/|$)/);
    const t=parse(stamp?.pathname);
    let m=parse(direct?.pathname)||(modal&&parse(location.pathname))||t;
    if(item){
      const candidates=Array.from(owners.get(item.id)||[],parse).filter(Boolean);
      const root=parse(post?.querySelector('time[datetime]')?.closest('a[href*="/status/"]')?.pathname);
      const handle=quote?.textContent.match(/@([a-zA-Z0-9_]{1,15})\b/)?.[1]?.toLowerCase();
      const own=candidates.find(x=>x[2]===root?.[2]);
      const nested=candidates.filter(x=>x[2]!==root?.[2]&&(!handle||x[1].toLowerCase()===handle));
      if(!m||m[1]==='i'||(quote&&m[2]===root?.[2])){
        const specific=candidates.find(x=>x[2]===m?.[2]&&!quote);
        m=specific||(quote&&nested.length===1?nested[0]:null)
          ||(candidates.length===1&&!quote?candidates[0]:null);
      }else if(!own&&m[2]===root?.[2]&&candidates.length===1&&post?.querySelector('[role="link"]:not(a) time')){
        // The outer timestamp is not proof that an embedded quote belongs to it.
        const other=candidates[0];
        const cardTimes=post.querySelectorAll('[role="link"]:not(a) time');
        if([...cardTimes].some(x=>x.closest('[role="link"]')?.textContent.toLowerCase().includes('@'+other[1].toLowerCase())))m=other;
      }
    }
    if(!m||m[1]==='i')return;
    const id=m[2];
    let d=new Date(t?.[2]===id?time?.dateTime:'');
    if(!Number.isFinite(d.getTime())&&id.length>=15)
      d=new Date(Number(BigInt(id)>>22n)+1288834974657);
    if(!Number.isFinite(d.getTime())||d.getFullYear()<2006||d.getTime()>Date.now()+86400000)return;
    const two=n=>String(n).padStart(2,'0');
    return d.getFullYear()+two(d.getMonth()+1)+two(d.getDate())+'_@'+m[1];
  }
  window.addEventListener('contextmenu',e=>{
    if(e.shiftKey||e.button!==2||!e.isTrusted||e.target===host) return;
    const item=mediaAt(e)||missingPhoto(e);
    if(!item) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    let name;
    try { name=postName(e.target,item); } catch {}
    enqueue({...item,postName:name});
  },true);

  async function run(job) {
    const {item,controller:{signal}}=job;
    const check=()=>{if(signal.aborted) throw Error('已取消');};
    const status=(text,ratio)=>show(job,text,ratio);
    const ctx={item,signal,check,status};
      const [result,ext] = item.kind==='photo' ? await photoFile(ctx) :
        item.kind==='video' ? await videoFile(ctx) : [await convert(ctx,await fetchBlob(ctx,item.src)),'gif'];
      check();
      const a = document.createElement('a');
      const url = a.href = URL.createObjectURL(result);
      a.download = (item.postName || 'X-Media') + '.' + ext;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url),60000);
      finish(job,'已交给浏览器 · '+size(result.size)+' · '+a.download,'#76dfbc');
  }

  async function videoFile(ctx) {
    const {item,check}=ctx;
    const choices=rank(item.urls);
    if(!choices.length) throw Error('没有可用的 MP4。请打开原帖并播放后重试，暂不支持纯 HLS。');
    let error;
    for(const choice of choices) {
      check();
      try { return await readVideo(ctx,choice.url); }
      catch(err){check();error=err;}
    }
    throw error;
  }
  async function readVideo(ctx,src) {
    const blob=await fetchBlob(ctx,src);
    const v=document.createElement('video');
    const url=URL.createObjectURL(blob);
    try {
      v.preload='auto';
      const ready=waitFor(ctx,v,'loadedmetadata');
      v.src=url;
      await ready;
      ctx.check();
      if(!v.videoWidth||!v.videoHeight) throw Error('无法读取视频尺寸');
      const scale=scaleFor(v.videoWidth,v.videoHeight);
      if(scale===1) return [blob,'mp4'];
      if(v.readyState<2) await waitFor(ctx,v,'loadeddata');
      return await resizeVideo(ctx,v,scale);
    } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  }
  async function resizeVideo(ctx,v,scale) {
    const canvas=document.createElement('canvas');
    const mime=['video/mp4;codecs=avc1.640033,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm']
      .find(type=>globalThis.MediaRecorder?.isTypeSupported(type));
    if(!mime||!canvas.captureStream||!globalThis.AudioContext)
      throw Error('仅有超限视频，浏览器缺少本地转码能力。请换用新版 Firefox 或 Chrome。');
    canvas.width=Math.max(2,2*Math.round(v.videoWidth*scale/2));
    canvas.height=Math.max(2,2*Math.round(v.videoHeight*scale/2));
    const g=canvas.getContext('2d',{alpha:false});
    const stream=canvas.captureStream(30);
    const audio=new AudioContext();
    try {
      const dest=audio.createMediaStreamDestination();
      audio.createMediaElementSource(v).connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      if(audio.state!=='running'){
        ctx.status('请在页面空白处点击一次以允许声音处理');
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>finish(Error('音频未解锁，请点击页面后重新下载')),30000);
          const stop=()=>finish(Error('已取消'));
          function finish(err){
            clearTimeout(timer);
            ctx.signal.removeEventListener('abort',stop);
            window.removeEventListener('click',resume,true);
            err?reject(err):resolve();
          }
          function resume(){audio.resume().then(()=>finish(),finish);}
          ctx.signal.addEventListener('abort',stop,{once:true});
          window.addEventListener('click',resume,true);
          resume();
        });
      }
      ctx.check();
      const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:14000000,audioBitsPerSecond:192000});
      const output=await record(ctx,v,g,recorder);
      return [output,mime.startsWith('video/mp4')?'mp4':'webm'];
    } finally {
      v.pause();
      stream.getTracks().forEach(t=>t.stop());
      audio.close().catch(()=>{});
    }
  }
  function record({signal,status},v,g,recorder) {
    return new Promise((resolve,reject)=>{
      const chunks=[];
      let frame,watch,done=false;
      function finish(err){
        if(done)return;
        done=true;
        clearTimeout(watch);
        cancelAnimationFrame(frame);
        signal.removeEventListener('abort',stop);
        document.removeEventListener('visibilitychange',visible);
        v.onended=v.onerror=v.ontimeupdate=null;
        if(recorder.state!=='inactive') recorder.stop();
        if(err) reject(err);
      }
      function visible(){if(document.hidden) finish(Error('超限视频需要前台转码，请保持标签页可见后重试'));}
      function stop(){finish(Error('已取消'));}
      function draw(){
        g.drawImage(v,0,0,g.canvas.width,g.canvas.height);
        frame=requestAnimationFrame(draw);
      }
      function update(){
        clearTimeout(watch);
        watch=setTimeout(()=>finish(Error('转码超时，请检查浏览器播放权限')),30000);
        const ratio=v.currentTime/v.duration;
        status('缩至 '+g.canvas.width+' × '+g.canvas.height+' · 请保持前台 · '+Math.floor(ratio*100)+'%',ratio);
      }
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=v.onerror=()=>finish(Error('视频转码失败，请尝试其他浏览器'));
      recorder.onstop=()=>{
        if(!done) return finish(Error('编码器提前停止'));
        if(!chunks.length) return reject(Error('转码未生成数据'));
        resolve(new Blob(chunks,{type:recorder.mimeType}));
      };
      v.onended=()=>finish();
      v.ontimeupdate=update;
      signal.addEventListener('abort',stop,{once:true});
      document.addEventListener('visibilitychange',visible);
      visible();
      if(done)return;
      try { draw(); recorder.start(1000); update(); v.play().catch(finish); }
      catch(err){finish(err);}
    });
  }

  async function photoFile(ctxJob) {
    const {item,status,check}=ctxJob;
    status('正在读取高清图片…');
    const url=new URL(item.src);
    const format=url.searchParams.get('format') || url.pathname.split('.')[1]?.split(':')[0] || 'jpg';
    url.pathname='/media/'+item.id;
    url.search=new URLSearchParams({format,name:'orig'});
    let blob;
    const original=url.href;
    const fallback=new URL(item.src);
    fallback.hash='';
    const attempts=[...new Set([original,fallback.href])];
    for(const target of attempts){
      check();
      try{
        const data=await fetchBlob(ctxJob,target);
        if(data.type.startsWith('text/'))continue;
        blob=data;break;
      }catch{check();}
    }
    if(!blob)throw Error('无法从 pbs.twimg.com 读取图片，请检查图片链接或网络后重试');
    check();
    // 油猴或源站可能未提供正确的媒体类型，先读取文件头以保护动画帧。
    if (/^GIF8[79]a$/.test(await blob.slice(0,6).text())) {
      check();
      return [await nativeGif(ctxJob,blob.slice(0,blob.size,'image/gif')),'gif'];
    }
    const bitmap=await createImageBitmap(blob);
    try {
      check();
      const s=scaleFor(bitmap.width,bitmap.height);
      const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'})[blob.type.split(';')[0]];
      if (s===1 && ext) return [blob,ext];
      if (ext==='gif') return [await nativeGif(ctxJob,blob),'gif'];
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(bitmap.width*s));
      c.height=Math.max(1,Math.round(bitmap.height*s));
      const ctx=c.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(bitmap,0,0,c.width,c.height);
      const jpg=ext==='jpg';
      const out=await new Promise(resolve=>c.toBlob(resolve,jpg?'image/jpeg':'image/png',0.97));
      if (!out) throw Error('图片缩放失败');
      return [out,jpg?'jpg':'png'];
    } finally { bitmap.close(); }
  }

  function fetchBlob({check,status,signal},url) {
    check();
    status('连接中…');
    return new Promise((resolve,reject)=>{
      let req,ended=false;
      function close(err,blob) {
        if(ended) return;
        ended=true;
        signal.removeEventListener('abort',stop);
        if(err) reject(err);
        else { status('处理中 · '+size(blob.size)); resolve(blob); }
      }
      function stop() {
        close(Error('已取消'));
        try { req?.abort(); } catch {}
      }
      signal.addEventListener('abort',stop,{once:true});
      const fail=()=>close(Error('读取媒体失败，请重试'));
      try {
        req=GM_xmlhttpRequest({method:'GET',url,responseType:'blob',timeout:url.startsWith('https://pbs.twimg.com/')?15000:300000,anonymous:true,
          onprogress:r=>{
            if(ended) return;
            const n=r.loaded||0, total=r.total>0?r.total:0;
            const ratio=total?Math.min(1,n/total):undefined;
            status('下载 · '+size(n)+(total?' / '+size(total)+' · '+Math.floor(ratio*100)+'%':''),ratio);
          },
          onload:r=>r.status===200&&r.response?.size?close(null,r.response):fail(),
          onerror:fail,ontimeout:()=>close(Error('下载超过 5 分钟，请检查网络')),onabort:fail});
      } catch(err) { close(err); }
    });
  }

  function waitFor({check,signal},v, event) {
    return new Promise((resolve,reject) => {
      check();
      signal.addEventListener("abort",fail,{once:true});
      const timeout = setTimeout(fail,15000);
      function clean() {
        clearTimeout(timeout);
        signal.removeEventListener("abort",fail);
        v.removeEventListener(event,ok);
        v.removeEventListener('error',fail);
      }
      function ok() { clean(); resolve(); }
      function fail() { clean(); reject(Error('浏览器无法解码这段视频')); }
      v.addEventListener(event,ok);
      v.addEventListener('error',fail);
    });
  }

  async function nativeGif(job,blob) {
    const header=new DataView(await blob.slice(0,10).arrayBuffer());
    const width=header.getUint16(6,true),height=header.getUint16(8,true);
    const s=scaleFor(width,height);
    if(s===1) return blob;
    if(!globalThis.ImageDecoder) throw Error('此浏览器无法缩小原生大尺寸 GIF，请使用支持 ImageDecoder 的浏览器');
    const decoder=new ImageDecoder({data:await blob.arrayBuffer(),type:'image/gif'});
    try {
      await decoder.tracks.ready;
      const count=decoder.tracks.selectedTrack.frameCount;
      const c=document.createElement('canvas');
      const w=c.width=Math.max(1,Math.round(width*s)),h=c.height=Math.max(1,Math.round(height*s));
      const g=c.getContext('2d'),gif=codec.GIFEncoder();
      const step=Math.max(1,Math.ceil(count/sampleCount(count,w,h)));
      let frame,delay=0;
      for(let i=0;i<count;i++){
        job.check();
        const {image}=await decoder.decode({frameIndex:i});
        try {
          if(i%step===0){
            g.clearRect(0,0,w,h);
            g.drawImage(image,0,0,w,h);
            const data=g.getImageData(0,0,w,h).data;
            const palette=codec.quantize(data,256);
            if(palette.length===1) palette.push([...palette[0]]);
            frame={palette,idx:codec.applyPalette(data,palette)};
          }
          delay+=(image.duration||100000)/1000;
          if((i+1)%step===0||i===count-1){
            gif.writeFrame(frame.idx,w,h,{palette:frame.palette,delay,repeat:0});
            delay=0;
          }
          job.status('缩放 GIF · '+(i+1)+'/'+count,(i+1)/count);
        } finally { image.close(); }
      }
      gif.finish();
      return new Blob([gif.bytesView()],{type:'image/gif'});
    } finally { decoder.close(); }
  }
  async function convert(task,blob) {
    const {check,status}=task;
    if ((await blob.slice(0,6).text()).startsWith('GIF8')) return nativeGif(task,blob);
    const v = document.createElement('video');
    v.muted = v.playsInline = true;
    v.preload = 'auto';
    const url = URL.createObjectURL(blob.slice(0,blob.size,'video/mp4'));
    try {
      const ready = waitFor(task,v,'loadeddata');
      v.src = url;
      await ready; check();
      if (!(v.duration > 0 && Number.isFinite(v.duration) && v.videoWidth)) throw Error('动图时长或尺寸无效');
      const canvas = document.createElement('canvas');
      const scale = scaleFor(v.videoWidth,v.videoHeight);
      const w = canvas.width = Math.max(1,Math.round(v.videoWidth*scale));
      const h = canvas.height = Math.max(1,Math.round(v.videoHeight*scale));
      const ctx = canvas.getContext('2d',{willReadFrequently:true});
      const gif = codec.GIFEncoder();
      const n = sampleCount(v.duration,w,h);
      const tick = i => Math.round(i*v.duration*100/n);
      for (let i=0;i<n;i++) {
        if (i) {
          const seek = waitFor(task,v,'seeked');
          v.currentTime = i*v.duration/n;
          await seek;
        }
        check();
        ctx.drawImage(v,0,0,w,h);
        const rgba = ctx.getImageData(0,0,w,h).data;
        const palette = codec.quantize(rgba,256);
        if (palette.length === 1) palette.push([...palette[0]]);
        gif.writeFrame(codec.applyPalette(rgba,palette),w,h,{
          palette, repeat:0, delay:10*Math.max(2,tick(i+1)-tick(i))
        });
        status('GIF '+(i+1)+'/'+n+' 帧 · ' + Math.round((i+1)*100/n) + '%', (i+1)/n);
      }
      gif.finish();
      return new Blob([gif.bytesView()],{type:'image/gif'});
    } finally {
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
    }
  }

  console.info(label, '右键监听已启动', 'XHR:', xhrOK, 'fetch:', fetchOK);
  function loadCodec() {
    const exports = {};
    /* gifenc 1.0.3  https://github.com/mattdesl/gifenc
The MIT License (MIT)
Copyright (c) 2017 Matt DesLauriers

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE
OR OTHER DEALINGS IN THE SOFTWARE.

*/
var __defProp = Object.defineProperty;
var __markAsModule = (target) => __defProp(target, "__esModule", {value: true});
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {get: all[name], enumerable: true});
};

// src/index.js
__markAsModule(exports);
__export(exports, {
  GIFEncoder: () => GIFEncoder,
  applyPalette: () => applyPalette,
  default: () => src_default,
  nearestColor: () => nearestColor,
  nearestColorIndex: () => nearestColorIndex,
  nearestColorIndexWithDistance: () => nearestColorIndexWithDistance,
  prequantize: () => prequantize,
  quantize: () => quantize,
  snapColorsToPalette: () => snapColorsToPalette
});

// src/constants.js
var constants_default = {
  signature: "GIF",
  version: "89a",
  trailer: 59,
  extensionIntroducer: 33,
  applicationExtensionLabel: 255,
  graphicControlExtensionLabel: 249,
  imageSeparator: 44,
  signatureSize: 3,
  versionSize: 3,
  globalColorTableFlagMask: 128,
  colorResolutionMask: 112,
  sortFlagMask: 8,
  globalColorTableSizeMask: 7,
  applicationIdentifierSize: 8,
  applicationAuthCodeSize: 3,
  disposalMethodMask: 28,
  userInputFlagMask: 2,
  transparentColorFlagMask: 1,
  localColorTableFlagMask: 128,
  interlaceFlagMask: 64,
  idSortFlagMask: 32,
  localColorTableSizeMask: 7
};

// src/stream.js
function createStream(initialCapacity = 256) {
  let cursor = 0;
  let contents = new Uint8Array(initialCapacity);
  return {
    get buffer() {
      return contents.buffer;
    },
    reset() {
      cursor = 0;
    },
    bytesView() {
      return contents.subarray(0, cursor);
    },
    bytes() {
      return contents.slice(0, cursor);
    },
    writeByte(byte) {
      expand(cursor + 1);
      contents[cursor] = byte;
      cursor++;
    },
    writeBytes(data, offset = 0, byteLength = data.length) {
      expand(cursor + byteLength);
      for (let i = 0; i < byteLength; i++) {
        contents[cursor++] = data[i + offset];
      }
    },
    writeBytesView(data, offset = 0, byteLength = data.byteLength) {
      expand(cursor + byteLength);
      contents.set(data.subarray(offset, offset + byteLength), cursor);
      cursor += byteLength;
    }
  };
  function expand(newCapacity) {
    var prevCapacity = contents.length;
    if (prevCapacity >= newCapacity)
      return;
    var CAPACITY_DOUBLING_MAX = 1024 * 1024;
    newCapacity = Math.max(newCapacity, prevCapacity * (prevCapacity < CAPACITY_DOUBLING_MAX ? 2 : 1.125) >>> 0);
    if (prevCapacity != 0)
      newCapacity = Math.max(newCapacity, 256);
    const oldContents = contents;
    contents = new Uint8Array(newCapacity);
    if (cursor > 0)
      contents.set(oldContents.subarray(0, cursor), 0);
  }
}

// src/lzwEncode.js
var BITS = 12;
var DEFAULT_HSIZE = 5003;
var MASKS = [
  0,
  1,
  3,
  7,
  15,
  31,
  63,
  127,
  255,
  511,
  1023,
  2047,
  4095,
  8191,
  16383,
  32767,
  65535
];
function lzwEncode(width, height, pixels, colorDepth, outStream = createStream(512), accum = new Uint8Array(256), htab = new Int32Array(DEFAULT_HSIZE), codetab = new Int32Array(DEFAULT_HSIZE)) {
  const hsize = htab.length;
  const initCodeSize = Math.max(2, colorDepth);
  accum.fill(0);
  codetab.fill(0);
  htab.fill(-1);
  let cur_accum = 0;
  let cur_bits = 0;
  const init_bits = initCodeSize + 1;
  const g_init_bits = init_bits;
  let clear_flg = false;
  let n_bits = g_init_bits;
  let maxcode = (1 << n_bits) - 1;
  const ClearCode = 1 << init_bits - 1;
  const EOFCode = ClearCode + 1;
  let free_ent = ClearCode + 2;
  let a_count = 0;
  let ent = pixels[0];
  let hshift = 0;
  for (let fcode = hsize; fcode < 65536; fcode *= 2) {
    ++hshift;
  }
  hshift = 8 - hshift;
  outStream.writeByte(initCodeSize);
  output(ClearCode);
  const length = pixels.length;
  for (let idx = 1; idx < length; idx++) {
    next_block: {
      const c = pixels[idx];
      const fcode = (c << BITS) + ent;
      let i = c << hshift ^ ent;
      if (htab[i] === fcode) {
        ent = codetab[i];
        break next_block;
      }
      const disp = i === 0 ? 1 : hsize - i;
      while (htab[i] >= 0) {
        i -= disp;
        if (i < 0)
          i += hsize;
        if (htab[i] === fcode) {
          ent = codetab[i];
          break next_block;
        }
      }
      output(ent);
      ent = c;
      if (free_ent < 1 << BITS) {
        codetab[i] = free_ent++;
        htab[i] = fcode;
      } else {
        htab.fill(-1);
        free_ent = ClearCode + 2;
        clear_flg = true;
        output(ClearCode);
      }
    }
  }
  output(ent);
  output(EOFCode);
  outStream.writeByte(0);
  return outStream.bytesView();
  function output(code) {
    cur_accum &= MASKS[cur_bits];
    if (cur_bits > 0)
      cur_accum |= code << cur_bits;
    else
      cur_accum = code;
    cur_bits += n_bits;
    while (cur_bits >= 8) {
      accum[a_count++] = cur_accum & 255;
      if (a_count >= 254) {
        outStream.writeByte(a_count);
        outStream.writeBytesView(accum, 0, a_count);
        a_count = 0;
      }
      cur_accum >>= 8;
      cur_bits -= 8;
    }
    if (free_ent > maxcode || clear_flg) {
      if (clear_flg) {
        n_bits = g_init_bits;
        maxcode = (1 << n_bits) - 1;
        clear_flg = false;
      } else {
        ++n_bits;
        maxcode = n_bits === BITS ? 1 << n_bits : (1 << n_bits) - 1;
      }
    }
    if (code == EOFCode) {
      while (cur_bits > 0) {
        accum[a_count++] = cur_accum & 255;
        if (a_count >= 254) {
          outStream.writeByte(a_count);
          outStream.writeBytesView(accum, 0, a_count);
          a_count = 0;
        }
        cur_accum >>= 8;
        cur_bits -= 8;
      }
      if (a_count > 0) {
        outStream.writeByte(a_count);
        outStream.writeBytesView(accum, 0, a_count);
        a_count = 0;
      }
    }
  }
}
var lzwEncode_default = lzwEncode;

// src/rgb-packing.js
function rgb888_to_rgb565(r, g, b) {
  return r << 8 & 63488 | g << 2 & 992 | b >> 3;
}
function rgba8888_to_rgba4444(r, g, b, a) {
  return r >> 4 | g & 240 | (b & 240) << 4 | (a & 240) << 8;
}
function rgb888_to_rgb444(r, g, b) {
  return r >> 4 << 8 | g & 240 | b >> 4;
}

// src/pnnquant2.js
function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}
function sqr(value) {
  return value * value;
}
function find_nn(bins, idx, hasAlpha) {
  var nn = 0;
  var err = 1e100;
  const bin1 = bins[idx];
  const n1 = bin1.cnt;
  const wa = bin1.ac;
  const wr = bin1.rc;
  const wg = bin1.gc;
  const wb = bin1.bc;
  for (var i = bin1.fw; i != 0; i = bins[i].fw) {
    const bin = bins[i];
    const n2 = bin.cnt;
    const nerr2 = n1 * n2 / (n1 + n2);
    if (nerr2 >= err)
      continue;
    var nerr = 0;
    if (hasAlpha) {
      nerr += nerr2 * sqr(bin.ac - wa);
      if (nerr >= err)
        continue;
    }
    nerr += nerr2 * sqr(bin.rc - wr);
    if (nerr >= err)
      continue;
    nerr += nerr2 * sqr(bin.gc - wg);
    if (nerr >= err)
      continue;
    nerr += nerr2 * sqr(bin.bc - wb);
    if (nerr >= err)
      continue;
    err = nerr;
    nn = i;
  }
  bin1.err = err;
  bin1.nn = nn;
}
function create_bin() {
  return {
    ac: 0,
    rc: 0,
    gc: 0,
    bc: 0,
    cnt: 0,
    nn: 0,
    fw: 0,
    bk: 0,
    tm: 0,
    mtm: 0,
    err: 0
  };
}
function create_bin_list(data, format) {
  const bincount = format === "rgb444" ? 4096 : 65536;
  const bins = new Array(bincount);
  const size = data.length;
  if (format === "rgba4444") {
    for (let i = 0; i < size; ++i) {
      const color = data[i];
      const a = color >> 24 & 255;
      const b = color >> 16 & 255;
      const g = color >> 8 & 255;
      const r = color & 255;
      const index = rgba8888_to_rgba4444(r, g, b, a);
      let bin = index in bins ? bins[index] : bins[index] = create_bin();
      bin.rc += r;
      bin.gc += g;
      bin.bc += b;
      bin.ac += a;
      bin.cnt++;
    }
  } else if (format === "rgb444") {
    for (let i = 0; i < size; ++i) {
      const color = data[i];
      const b = color >> 16 & 255;
      const g = color >> 8 & 255;
      const r = color & 255;
      const index = rgb888_to_rgb444(r, g, b);
      let bin = index in bins ? bins[index] : bins[index] = create_bin();
      bin.rc += r;
      bin.gc += g;
      bin.bc += b;
      bin.cnt++;
    }
  } else {
    for (let i = 0; i < size; ++i) {
      const color = data[i];
      const b = color >> 16 & 255;
      const g = color >> 8 & 255;
      const r = color & 255;
      const index = rgb888_to_rgb565(r, g, b);
      let bin = index in bins ? bins[index] : bins[index] = create_bin();
      bin.rc += r;
      bin.gc += g;
      bin.bc += b;
      bin.cnt++;
    }
  }
  return bins;
}
function quantize(rgba, maxColors, opts = {}) {
  const {
    format = "rgb565",
    clearAlpha = true,
    clearAlphaColor = 0,
    clearAlphaThreshold = 0,
    oneBitAlpha = false
  } = opts;
  if (!rgba || !rgba.buffer) {
    throw new Error("quantize() expected RGBA Uint8Array data");
  }
  if (!(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) {
    throw new Error("quantize() expected RGBA Uint8Array data");
  }
  const data = new Uint32Array(rgba.buffer);
  let useSqrt = opts.useSqrt !== false;
  const hasAlpha = format === "rgba4444";
  const bins = create_bin_list(data, format);
  const bincount = bins.length;
  const bincountMinusOne = bincount - 1;
  const heap = new Uint32Array(bincount + 1);
  var maxbins = 0;
  for (var i = 0; i < bincount; ++i) {
    const bin = bins[i];
    if (bin != null) {
      var d = 1 / bin.cnt;
      if (hasAlpha)
        bin.ac *= d;
      bin.rc *= d;
      bin.gc *= d;
      bin.bc *= d;
      bins[maxbins++] = bin;
    }
  }
  if (sqr(maxColors) / maxbins < 0.022) {
    useSqrt = false;
  }
  var i = 0;
  for (; i < maxbins - 1; ++i) {
    bins[i].fw = i + 1;
    bins[i + 1].bk = i;
    if (useSqrt)
      bins[i].cnt = Math.sqrt(bins[i].cnt);
  }
  if (useSqrt)
    bins[i].cnt = Math.sqrt(bins[i].cnt);
  var h, l, l2;
  for (i = 0; i < maxbins; ++i) {
    find_nn(bins, i, false);
    var err = bins[i].err;
    for (l = ++heap[0]; l > 1; l = l2) {
      l2 = l >> 1;
      if (bins[h = heap[l2]].err <= err)
        break;
      heap[l] = h;
    }
    heap[l] = i;
  }
  var extbins = maxbins - maxColors;
  for (i = 0; i < extbins; ) {
    var tb;
    for (; ; ) {
      var b1 = heap[1];
      tb = bins[b1];
      if (tb.tm >= tb.mtm && bins[tb.nn].mtm <= tb.tm)
        break;
      if (tb.mtm == bincountMinusOne)
        b1 = heap[1] = heap[heap[0]--];
      else {
        find_nn(bins, b1, false);
        tb.tm = i;
      }
      var err = bins[b1].err;
      for (l = 1; (l2 = l + l) <= heap[0]; l = l2) {
        if (l2 < heap[0] && bins[heap[l2]].err > bins[heap[l2 + 1]].err)
          l2++;
        if (err <= bins[h = heap[l2]].err)
          break;
        heap[l] = h;
      }
      heap[l] = b1;
    }
    var nb = bins[tb.nn];
    var n1 = tb.cnt;
    var n2 = nb.cnt;
    var d = 1 / (n1 + n2);
    if (hasAlpha)
      tb.ac = d * (n1 * tb.ac + n2 * nb.ac);
    tb.rc = d * (n1 * tb.rc + n2 * nb.rc);
    tb.gc = d * (n1 * tb.gc + n2 * nb.gc);
    tb.bc = d * (n1 * tb.bc + n2 * nb.bc);
    tb.cnt += nb.cnt;
    tb.mtm = ++i;
    bins[nb.bk].fw = nb.fw;
    bins[nb.fw].bk = nb.bk;
    nb.mtm = bincountMinusOne;
  }
  let palette = [];
  var k = 0;
  for (i = 0; ; ++k) {
    let r = clamp(Math.round(bins[i].rc), 0, 255);
    let g = clamp(Math.round(bins[i].gc), 0, 255);
    let b = clamp(Math.round(bins[i].bc), 0, 255);
    let a = 255;
    if (hasAlpha) {
      a = clamp(Math.round(bins[i].ac), 0, 255);
      if (oneBitAlpha) {
        const threshold = typeof oneBitAlpha === "number" ? oneBitAlpha : 127;
        a = a <= threshold ? 0 : 255;
      }
      if (clearAlpha && a <= clearAlphaThreshold) {
        r = g = b = clearAlphaColor;
        a = 0;
      }
    }
    const color = hasAlpha ? [r, g, b, a] : [r, g, b];
    const exists = existsInPalette(palette, color);
    if (!exists)
      palette.push(color);
    if ((i = bins[i].fw) == 0)
      break;
  }
  return palette;
}
function existsInPalette(palette, color) {
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i];
    let matchesRGB = p[0] === color[0] && p[1] === color[1] && p[2] === color[2];
    let matchesAlpha = p.length >= 4 && color.length >= 4 ? p[3] === color[3] : true;
    if (matchesRGB && matchesAlpha)
      return true;
  }
  return false;
}

// src/color.js
function euclideanDistanceSquared(a, b) {
  var sum = 0;
  var n;
  for (n = 0; n < a.length; n++) {
    const dx = a[n] - b[n];
    sum += dx * dx;
  }
  return sum;
}

// src/palettize.js
function roundStep(byte, step) {
  return step > 1 ? Math.round(byte / step) * step : byte;
}
function prequantize(rgba, {roundRGB = 5, roundAlpha = 10, oneBitAlpha = null} = {}) {
  const data = new Uint32Array(rgba.buffer);
  for (let i = 0; i < data.length; i++) {
    const color = data[i];
    let a = color >> 24 & 255;
    let b = color >> 16 & 255;
    let g = color >> 8 & 255;
    let r = color & 255;
    a = roundStep(a, roundAlpha);
    if (oneBitAlpha) {
      const threshold = typeof oneBitAlpha === "number" ? oneBitAlpha : 127;
      a = a <= threshold ? 0 : 255;
    }
    r = roundStep(r, roundRGB);
    g = roundStep(g, roundRGB);
    b = roundStep(b, roundRGB);
    data[i] = a << 24 | b << 16 | g << 8 | r << 0;
  }
}
function applyPalette(rgba, palette, format = "rgb565") {
  if (!rgba || !rgba.buffer) {
    throw new Error("quantize() expected RGBA Uint8Array data");
  }
  if (!(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) {
    throw new Error("quantize() expected RGBA Uint8Array data");
  }
  if (palette.length > 256) {
    throw new Error("applyPalette() only works with 256 colors or less");
  }
  const data = new Uint32Array(rgba.buffer);
  const length = data.length;
  const bincount = format === "rgb444" ? 4096 : 65536;
  const index = new Uint8Array(length);
  const cache = new Array(bincount);
  const hasAlpha = format === "rgba4444";
  if (format === "rgba4444") {
    for (let i = 0; i < length; i++) {
      const color = data[i];
      const a = color >> 24 & 255;
      const b = color >> 16 & 255;
      const g = color >> 8 & 255;
      const r = color & 255;
      const key = rgba8888_to_rgba4444(r, g, b, a);
      const idx = key in cache ? cache[key] : cache[key] = nearestColorIndexRGBA(r, g, b, a, palette);
      index[i] = idx;
    }
  } else {
    const rgb888_to_key = format === "rgb444" ? rgb888_to_rgb444 : rgb888_to_rgb565;
    for (let i = 0; i < length; i++) {
      const color = data[i];
      const b = color >> 16 & 255;
      const g = color >> 8 & 255;
      const r = color & 255;
      const key = rgb888_to_key(r, g, b);
      const idx = key in cache ? cache[key] : cache[key] = nearestColorIndexRGB(r, g, b, palette);
      index[i] = idx;
    }
  }
  return index;
}
function nearestColorIndexRGBA(r, g, b, a, palette) {
  let k = 0;
  let mindist = 1e100;
  for (let i = 0; i < palette.length; i++) {
    const px2 = palette[i];
    const a2 = px2[3];
    let curdist = sqr2(a2 - a);
    if (curdist > mindist)
      continue;
    const r2 = px2[0];
    curdist += sqr2(r2 - r);
    if (curdist > mindist)
      continue;
    const g2 = px2[1];
    curdist += sqr2(g2 - g);
    if (curdist > mindist)
      continue;
    const b2 = px2[2];
    curdist += sqr2(b2 - b);
    if (curdist > mindist)
      continue;
    mindist = curdist;
    k = i;
  }
  return k;
}
function nearestColorIndexRGB(r, g, b, palette) {
  let k = 0;
  let mindist = 1e100;
  for (let i = 0; i < palette.length; i++) {
    const px2 = palette[i];
    const r2 = px2[0];
    let curdist = sqr2(r2 - r);
    if (curdist > mindist)
      continue;
    const g2 = px2[1];
    curdist += sqr2(g2 - g);
    if (curdist > mindist)
      continue;
    const b2 = px2[2];
    curdist += sqr2(b2 - b);
    if (curdist > mindist)
      continue;
    mindist = curdist;
    k = i;
  }
  return k;
}
function snapColorsToPalette(palette, knownColors, threshold = 5) {
  if (!palette.length || !knownColors.length)
    return;
  const paletteRGB = palette.map((p) => p.slice(0, 3));
  const thresholdSq = threshold * threshold;
  const dim = palette[0].length;
  for (let i = 0; i < knownColors.length; i++) {
    let color = knownColors[i];
    if (color.length < dim) {
      color = [color[0], color[1], color[2], 255];
    } else if (color.length > dim) {
      color = color.slice(0, 3);
    } else {
      color = color.slice();
    }
    const r = nearestColorIndexWithDistance(paletteRGB, color.slice(0, 3), euclideanDistanceSquared);
    const idx = r[0];
    const distanceSq = r[1];
    if (distanceSq > 0 && distanceSq <= thresholdSq) {
      palette[idx] = color;
    }
  }
}
function sqr2(a) {
  return a * a;
}
function nearestColorIndex(colors, pixel, distanceFn = euclideanDistanceSquared) {
  let minDist = Infinity;
  let minDistIndex = -1;
  for (let j = 0; j < colors.length; j++) {
    const paletteColor = colors[j];
    const dist = distanceFn(pixel, paletteColor);
    if (dist < minDist) {
      minDist = dist;
      minDistIndex = j;
    }
  }
  return minDistIndex;
}
function nearestColorIndexWithDistance(colors, pixel, distanceFn = euclideanDistanceSquared) {
  let minDist = Infinity;
  let minDistIndex = -1;
  for (let j = 0; j < colors.length; j++) {
    const paletteColor = colors[j];
    const dist = distanceFn(pixel, paletteColor);
    if (dist < minDist) {
      minDist = dist;
      minDistIndex = j;
    }
  }
  return [minDistIndex, minDist];
}
function nearestColor(colors, pixel, distanceFn = euclideanDistanceSquared) {
  return colors[nearestColorIndex(colors, pixel, distanceFn)];
}

// src/index.js
function GIFEncoder(opt = {}) {
  const {initialCapacity = 4096, auto = true} = opt;
  const stream = createStream(initialCapacity);
  const HSIZE = 5003;
  const accum = new Uint8Array(256);
  const htab = new Int32Array(HSIZE);
  const codetab = new Int32Array(HSIZE);
  let hasInit = false;
  return {
    reset() {
      stream.reset();
      hasInit = false;
    },
    finish() {
      stream.writeByte(constants_default.trailer);
    },
    bytes() {
      return stream.bytes();
    },
    bytesView() {
      return stream.bytesView();
    },
    get buffer() {
      return stream.buffer;
    },
    get stream() {
      return stream;
    },
    writeHeader,
    writeFrame(index, width, height, opts = {}) {
      const {
        transparent = false,
        transparentIndex = 0,
        delay = 0,
        palette = null,
        repeat = 0,
        colorDepth = 8,
        dispose = -1
      } = opts;
      let first = false;
      if (auto) {
        if (!hasInit) {
          first = true;
          writeHeader();
          hasInit = true;
        }
      } else {
        first = Boolean(opts.first);
      }
      width = Math.max(0, Math.floor(width));
      height = Math.max(0, Math.floor(height));
      if (first) {
        if (!palette) {
          throw new Error("First frame must include a { palette } option");
        }
        encodeLogicalScreenDescriptor(stream, width, height, palette, colorDepth);
        encodeColorTable(stream, palette);
        if (repeat >= 0) {
          encodeNetscapeExt(stream, repeat);
        }
      }
      const delayTime = Math.round(delay / 10);
      encodeGraphicControlExt(stream, dispose, delayTime, transparent, transparentIndex);
      const useLocalColorTable = Boolean(palette) && !first;
      encodeImageDescriptor(stream, width, height, useLocalColorTable ? palette : null);
      if (useLocalColorTable)
        encodeColorTable(stream, palette);
      encodePixels(stream, index, width, height, colorDepth, accum, htab, codetab);
    }
  };
  function writeHeader() {
    writeUTFBytes(stream, "GIF89a");
  }
}
function encodeGraphicControlExt(stream, dispose, delay, transparent, transparentIndex) {
  stream.writeByte(33);
  stream.writeByte(249);
  stream.writeByte(4);
  if (transparentIndex < 0) {
    transparentIndex = 0;
    transparent = false;
  }
  var transp, disp;
  if (!transparent) {
    transp = 0;
    disp = 0;
  } else {
    transp = 1;
    disp = 2;
  }
  if (dispose >= 0) {
    disp = dispose & 7;
  }
  disp <<= 2;
  const userInput = 0;
  stream.writeByte(0 | disp | userInput | transp);
  writeUInt16(stream, delay);
  stream.writeByte(transparentIndex || 0);
  stream.writeByte(0);
}
function encodeLogicalScreenDescriptor(stream, width, height, palette, colorDepth = 8) {
  const globalColorTableFlag = 1;
  const sortFlag = 0;
  const globalColorTableSize = colorTableSize(palette.length) - 1;
  const fields = globalColorTableFlag << 7 | colorDepth - 1 << 4 | sortFlag << 3 | globalColorTableSize;
  const backgroundColorIndex = 0;
  const pixelAspectRatio = 0;
  writeUInt16(stream, width);
  writeUInt16(stream, height);
  stream.writeBytes([fields, backgroundColorIndex, pixelAspectRatio]);
}
function encodeNetscapeExt(stream, repeat) {
  stream.writeByte(33);
  stream.writeByte(255);
  stream.writeByte(11);
  writeUTFBytes(stream, "NETSCAPE2.0");
  stream.writeByte(3);
  stream.writeByte(1);
  writeUInt16(stream, repeat);
  stream.writeByte(0);
}
function encodeColorTable(stream, palette) {
  const colorTableLength = 1 << colorTableSize(palette.length);
  for (let i = 0; i < colorTableLength; i++) {
    let color = [0, 0, 0];
    if (i < palette.length) {
      color = palette[i];
    }
    stream.writeByte(color[0]);
    stream.writeByte(color[1]);
    stream.writeByte(color[2]);
  }
}
function encodeImageDescriptor(stream, width, height, localPalette) {
  stream.writeByte(44);
  writeUInt16(stream, 0);
  writeUInt16(stream, 0);
  writeUInt16(stream, width);
  writeUInt16(stream, height);
  if (localPalette) {
    const interlace = 0;
    const sorted = 0;
    const palSize = colorTableSize(localPalette.length) - 1;
    stream.writeByte(128 | interlace | sorted | 0 | palSize);
  } else {
    stream.writeByte(0);
  }
}
function encodePixels(stream, index, width, height, colorDepth = 8, accum, htab, codetab) {
  lzwEncode_default(width, height, index, colorDepth, stream, accum, htab, codetab);
}
function writeUInt16(stream, short) {
  stream.writeByte(short & 255);
  stream.writeByte(short >> 8 & 255);
}
function writeUTFBytes(stream, text) {
  for (var i = 0; i < text.length; i++) {
    stream.writeByte(text.charCodeAt(i));
  }
}
function colorTableSize(length) {
  return Math.max(Math.ceil(Math.log2(length)), 1);
}
var src_default = GIFEncoder;
return exports; } })();
