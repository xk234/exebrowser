(() => {
"use strict";
const ROOT="/api/fs/fullWine1.7.55-v8.zip",BASE="/boxedwine/build/default/",ASSETS=[["jszip",BASE+"jszip.min.js"],["browserfs",BASE+"browserfs.boxedwine.js?v=8"],["shell",BASE+"boxedwine-shell.js?v=3"],["emulator",BASE+"boxedwine.js"],["wasm",BASE+"boxedwine.wasm"]];
const $=id=>document.getElementById(id);
function log(s,level){const e=$("logOutput");if(e){e.textContent+=(level==="error"?"[!] ":"[·] ")+String(s)+"\n";e.scrollTop=e.scrollHeight}}
function b64(a){let s="";for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)}
async function fetchBytes(url,label){log("Bundling "+label+"…");const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("Could not fetch "+url+" (HTTP "+r.status+")");return new Uint8Array(await r.arrayBuffer())}
async function compress(o){if(!("CompressionStream"in window))throw Error("Gzip compression is not supported.");const s=new Blob([new TextEncoder().encode(JSON.stringify(o))]).stream().pipeThrough(new CompressionStream("gzip"));return b64(new Uint8Array(await new Response(s).arrayBuffer()))}
function bootStandalone(){
"use strict";
const $=id=>document.getElementById(id),cfg=JSON.parse($("settings").textContent),log=(s,e)=>{const o=$("logOutput");o.textContent+=(e?"[!] ":"[·] ")+String(s)+"\n";o.scrollTop=o.scrollHeight},un64=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a};
async function script(bytes){const u=URL.createObjectURL(new Blob([bytes],{type:"text/javascript"}));await new Promise((ok,no)=>{const s=document.createElement("script");s.src=u;s.onload=ok;s.onerror=()=>no(Error("Embedded script failed"));document.head.appendChild(s)});URL.revokeObjectURL(u)}
function inline(src){const s=document.createElement("script");s.textContent=src;document.head.appendChild(s)}
function installPersistentDisk(d){
 const raw=window.localStorage;
 const seed=String(d.entry||"game")+"|"+(d.files||[]).map(f=>f.path).sort().join("|");
 let hash=2166136261;for(let i=0;i<seed.length;i++){hash^=seed.charCodeAt(i);hash=Math.imul(hash,16777619)}
 const prefix="exebrowser.disk.v1."+(hash>>>0).toString(36)+".";
 const proxy=new Proxy(raw,{get(target,key){
  if(key==="getItem")return k=>target.getItem(prefix+String(k));
  if(key==="setItem")return (k,v)=>target.setItem(prefix+String(k),String(v));
  if(key==="removeItem")return k=>target.removeItem(prefix+String(k));
  if(key==="clear")return ()=>{const keys=[];for(let i=0;i<target.length;i++){const k=target.key(i);if(k&&k.startsWith(prefix))keys.push(k)}keys.forEach(k=>target.removeItem(k))};
  if(key==="key")return i=>{const keys=[];for(let n=0;n<target.length;n++){const k=target.key(n);if(k&&k.startsWith(prefix))keys.push(k)}return keys[i]===undefined?null:keys[i].slice(prefix.length)};
  if(key==="length"){let n=0;for(let i=0;i<target.length;i++){const k=target.key(i);if(k&&k.startsWith(prefix))n++}return n}
  const v=Reflect.get(target,key,target);return typeof v==="function"?v.bind(target):v;
 }});
 try{Object.defineProperty(window,"localStorage",{configurable:true,get:()=>proxy});proxy.setItem("__probe","1");proxy.removeItem("__probe");}
 catch(e){log("Could not isolate the saved disk namespace; using browser localStorage directly: "+e.message,true)}
 window.__ExeBrowserDisk={prefix,clear:()=>proxy.clear(),get length(){return proxy.length},export:()=>{const out={version:1,files:{}};for(let i=0;i<proxy.length;i++){const k=proxy.key(i);out.files[k]=proxy.getItem(k)}return out}};
 const clear=document.getElementById("diskClear");if(clear)clear.onclick=()=>{if(confirm("Delete this game's saved Windows disk? This cannot be undone.")){proxy.clear();log("Saved disk cleared. Restart the app to rebuild it.");}};
 const exp=document.getElementById("diskExport");if(exp)exp.onclick=()=>{const blob=new Blob([JSON.stringify(window.__ExeBrowserDisk.export())],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="exebrowser-disk-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)};
 log("Persistent localStorage disk ready ("+proxy.length+" stored entries).");
}
function installInputHandlers(){
 const canvas=$("canvas");if(!canvas)return;
 canvas.style.touchAction="none";canvas.style.userSelect="none";canvas.style.webkitUserSelect="none";canvas.style.webkitTapHighlightColor="transparent";
 canvas.addEventListener("contextmenu",e=>e.preventDefault());
 canvas.addEventListener("dragstart",e=>e.preventDefault());
 let activeTouch=null;
 function mouse(type,e,buttons){const rect=canvas.getBoundingClientRect();const x=Math.max(0,Math.min(rect.width,e.clientX-rect.left)),y=Math.max(0,Math.min(rect.height,e.clientY-rect.top));canvas.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,view:window,clientX:rect.left+x,clientY:rect.top+y,screenX:e.screenX,screenY:e.screenY,button:e.button||0,buttons:buttons===undefined?(e.buttons||0):buttons,detail:type==="mousedown"?1:0}));}
 canvas.addEventListener("pointerdown",e=>{canvas.focus({preventScroll:true});try{canvas.setPointerCapture(e.pointerId)}catch(_){}if(e.pointerType==="touch"){activeTouch=e.pointerId;e.preventDefault();mouse("mousedown",e,1)}},{passive:false});
 canvas.addEventListener("pointermove",e=>{if(e.pointerType==="touch"&&activeTouch===e.pointerId){e.preventDefault();mouse("mousemove",e,1)}},{passive:false});
 const end=e=>{if(e.pointerType==="touch"&&activeTouch===e.pointerId){e.preventDefault();mouse("mouseup",e,0);activeTouch=null}};
 canvas.addEventListener("pointerup",end,{passive:false});canvas.addEventListener("pointercancel",end,{passive:false});
 canvas.addEventListener("lostpointercapture",e=>{if(activeTouch===e.pointerId)activeTouch=null});
 canvas.addEventListener("pointerdown",()=>{try{canvas.focus({preventScroll:true})}catch(_){}},{passive:true});
 document.addEventListener("pointerlockchange",()=>{if(document.pointerLockElement===canvas){canvas.focus({preventScroll:true});log("Mouse captured by game; press Escape to release.")}});
 document.addEventListener("pointerlockerror",()=>log("Pointer lock was denied; ordinary mouse input remains enabled.",true));
 canvas.addEventListener("wheel",e=>{canvas.focus({preventScroll:true})},{passive:true});
 window.addEventListener("blur",()=>{activeTouch=null});
 log("Mouse, touch, pointer-capture and keyboard input handlers installed.");
}
function stubs(){const a=[["status","div"],["progress","progress"],["spinner","div"],["output","pre"],["startbtn","button"],["uploadbtn","button"],["downloadbtn","button"],["inline-runbtn","button"],["inline","div"],["run-inline","button"],["loading","div"],["showConsole","input",{type:"checkbox"}],["sound-checkbox","input",{type:"checkbox"}],["soundToggle","input",{type:"checkbox"}],["message","div"],["dropzone","div"],["screen","div"],["modalLink","a"],["modalLinkExe","a"],["openModalExeClick","button"],["tree","div"],["items","div"],["selectedItem","div"],["loadStatus","div"]];for(const [id,tag,attrs]of a)if(!document.getElementById(id)){const e=document.createElement(tag);e.id=id;if(attrs)Object.assign(e,attrs);e.style.display="none";document.body.appendChild(e)}}
function xhr(root,app){
const X=XMLHttpRequest,op=X.prototype.open,se=X.prototype.send,sh=X.prototype.setRequestHeader;
X.prototype.open=function(m,u,a,user,pass){this.__ebURL=String(u);this.__ebH={};this.__ebAsync=a!==false;return op.call(this,m,u,a!==false,user,pass)};
X.prototype.setRequestHeader=function(k,v){if(/fullWine1\.7\.55-v8\.zip|userapp\.zip/i.test(this.__ebURL||"")){this.__ebH[(k||"").toLowerCase()]=v;return}return sh.call(this,k,v)};
X.prototype.send=function(body){
const u=this.__ebURL||"",all=/fullWine1\.7\.55-v8\.zip/i.test(u)?root:/userapp\.zip/i.test(u)?app:null;
if(!all)return se.call(this,body);
let a=all,st=200,start=0,end=all.length-1;
const m=/bytes=(\d+)-(\d*)/i.exec(this.__ebH.range||"");
if(m){start=Math.min(+m[1],all.length);end=m[2]?Math.min(+m[2],all.length-1):all.length-1;a=all.slice(start,end+1);st=206}
const x=this;
const complete=()=>{
try{
Object.defineProperty(x,"readyState",{configurable:true,value:4});
Object.defineProperty(x,"status",{configurable:true,value:st});
Object.defineProperty(x,"response",{configurable:true,value:a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength)});
let t="";for(let i=0;i<a.length;i+=32768)t+=String.fromCharCode(...a.subarray(i,i+32768));
Object.defineProperty(x,"responseText",{configurable:true,value:t});
x.getResponseHeader=n=>{n=String(n).toLowerCase();return n==="content-length"?String(a.length):n==="content-type"?"application/zip":n==="content-range"&&st===206?"bytes "+start+"-"+end+"/"+all.length:null};
x.getAllResponseHeaders=()=>"content-type: application/zip\r\ncontent-length: "+a.length+"\r\n";
x.dispatchEvent(new Event("readystatechange"));x.dispatchEvent(new Event("load"));x.dispatchEvent(new Event("loadend"));
}catch(e){log(e.message,true)}
};
if(this.__ebAsync)queueMicrotask(complete);else complete();
};
}
async function appZip(files){const z=new JSZip();for(const f of files)z.file("userapp/"+f.path,un64(f.bytes));return new Uint8Array(await Promise.resolve(z.generate({type:"uint8array",compression:"STORE"})))}
(async()=>{try{
$("toolbar").classList.toggle("hidden",cfg.toolbar===false);$("screenPanel").classList.toggle("hidden",cfg.screen===false);$("consolePanel").classList.toggle("hidden",cfg.console===false);if(cfg.screen===false||cfg.console===false)$("layout").style.gridTemplateColumns="1fr";
const p=JSON.parse($("package").textContent),raw=await new Response(new Blob([un64(p.compressed)]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),d=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)),asset=n=>un64(d.assets[n]),root=asset("rootZip"),wasm=asset("wasm"),wasmURL=URL.createObjectURL(new Blob([wasm],{type:"application/wasm"}));
await script(asset("jszip"));installPersistentDisk(d);await script(asset("browserfs"));const app=await appZip(d.files);xhr(root,app);stubs();installInputHandlers();window.__ebWasm=wasm;window.__exeBrowserLog=(s,l)=>log(s,l==="error"||l==="warn");window.__exeBrowserStatus=s=>{if(cfg.status!==false)$("status").textContent=String(s)};
const params=["root=fullWine1.7.55-v8","app=userapp.zip","p="+encodeURIComponent(d.entry.replace(/\//g,"\\")),"auto=true","sound=true","bpp=32"].join("&");
const setup="\nConfig.isRunningInline=true;Config.storageMode="LOCAL_STORAGE";Config.locateRootBaseUrl='/api/fs/';Config.locateAppBaseUrl='/boxedwine/apps/';Config.locateOverlayBaseUrl='/boxedwine/apps/';Config.urlParams="+JSON.stringify(params)+";Module.canvas=document.getElementById('canvas');Module.print=function(t){window.__exeBrowserLog(String(t))};Module.printErr=function(t){window.__exeBrowserLog(String(t),'warn')};Module.setStatus=function(t){if(t)window.__exeBrowserStatus(t)};Module.wasmBinary=window.__ebWasm.buffer.slice(window.__ebWasm.byteOffset,window.__ebWasm.byteOffset+window.__ebWasm.byteLength);Module.locateFile=function(p){return p.endsWith('.wasm')?"+JSON.stringify(wasmURL)+":p};window.__BoxedwineModule=Module;window.__BoxedwineConfig=Config;";
const shellSource=new TextDecoder("utf-8").decode(d.shell);const configDecl=/\b(?:let|const|var)\s+Config\s*=/;const exposedShell=configDecl.test(shellSource)?shellSource.replace(configDecl,"var Config = window.Config ="):("var Config = window.Config = {};\n"+shellSource);inline(exposedShell+";window.Config=Config;"+setup);if(!window.__BoxedwineConfig)throw Error("Boxedwine shell did not expose its configuration");
$("empty").classList.add("hidden");log("Starting embedded Boxedwine…");await script(asset("emulator"));
function repairEmulatorMouse(){
 const B=window.Browser,c=$("canvas");if(!B||typeof B.calculateMouseEvent!=="function"||!c)return false;
 const original=B.calculateMouseEvent.bind(B);let vx=Math.round(c.width/2),vy=Math.round(c.height/2),lastX=null,lastY=null;
 const clamp=(v,max)=>Math.max(0,Math.min(Math.max(0,max-1),v));
 function seed(e){const r=c.getBoundingClientRect();if(e&&Number.isFinite(e.clientX)&&r.width&&r.height){vx=clamp((e.clientX-r.left)*c.width/r.width,c.width);vy=clamp((e.clientY-r.top)*c.height/r.height,c.height)}else{vx=clamp(B.mouseX||c.width/2,c.width);vy=clamp(B.mouseY||c.height/2,c.height)}}
 c.addEventListener("pointermove",e=>{if(!B.pointerLock){const r=c.getBoundingClientRect();if(r.width&&r.height){lastX=clamp((e.clientX-r.left)*c.width/r.width,c.width);lastY=clamp((e.clientY-r.top)*c.height/r.height,c.height)}}},{passive:true});
 document.addEventListener("pointerlockchange",()=>{if(document.pointerLockElement===c){seed();B.mouseX=vx;B.mouseY=vy;if(window.SDL){SDL.mouseX=vx;SDL.mouseY=vy}}else{lastX=lastY=null}});
 B.calculateMouseEvent=function(e){
  if(!B.pointerLock){original(e);if(Number.isFinite(B.mouseX))vx=clamp(B.mouseX,c.width);if(Number.isFinite(B.mouseY))vy=clamp(B.mouseY,c.height);return}
  if(e.type!=="mousemove"){B.mouseMovementX=B.mouseMovementY=0;return}
  const dx=Number(e.movementX??e.mozMovementX??e.webkitMovementX)||0,dy=Number(e.movementY??e.mozMovementY??e.webkitMovementY)||0;
  vx=clamp(vx+dx,c.width);vy=clamp(vy+dy,c.height);B.mouseMovementX=dx;B.mouseMovementY=dy;B.mouseX=vx;B.mouseY=vy;
  if(window.SDL){SDL.mouseX=vx;SDL.mouseY=vy}
 };
 if(lastX!==null){B.mouseX=lastX;B.mouseY=lastY}
 log("Emulator cursor coordinate bridge installed.");
 return true;
}
if(!repairEmulatorMouse())setTimeout(()=>repairEmulatorMouse(),0);
$("run").disabled=false;$("status").textContent="Wine initialized";$("run").onclick=()=>location.reload();$("fullscreen").onclick=()=>document.fullscreenElement?document.exitFullscreen?.():$("screenPanel").requestFullscreen?.();$("clear").onclick=()=>$("logOutput").textContent="";if(cfg.status===false)$("status").classList.add("hidden");
}catch(e){$("status").textContent="Startup failed";$("empty").textContent="Could not start. See console.";log(e.stack||e,true)}})();
}
async function exportSingleHTML({files,entry,options={}}){
if(!Array.isArray(files)||!files.length)throw Error("Load an EXE or app folder first.");if(!entry)throw Error("Choose an entry EXE first.");if(options.variant&&options.variant!=="default")throw Error("Only Wine 1.7.55 (default) is supported.");if(!navigator.serviceWorker)throw Error("This browser does not support the service worker needed to assemble the Wine filesystem.");if(!navigator.serviceWorker.controller){await navigator.serviceWorker.register("/sw.js");await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{navigator.serviceWorker.removeEventListener("controllerchange",changed);reject(Error("The filesystem service worker did not take control. Reload and retry."))},12000);function changed(){clearTimeout(timer);navigator.serviceWorker.removeEventListener("controllerchange",changed);resolve()}navigator.serviceWorker.addEventListener("controllerchange",changed)})}
log("Preparing standalone export…");const root=await fetchBytes(ROOT,"complete Wine filesystem");if(root.length<1048576)throw Error("Wine filesystem response is unexpectedly small.");const assets={rootZip:b64(root)};for(const [n,u]of ASSETS)assets[n]=b64(await fetchBytes(u,n));const project=files.map(f=>({path:f.path,bytes:b64(f.bytes)}));log("Compressing Wine, runtime, and "+project.length+" app files…");const compressed=await compress({version:1,wine:"1.7.55",entry,files:project,assets});
const title=String(options.title||"ExeBrowser Standalone").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])),pack=JSON.stringify({compressed}).replace(/</g,"\\u003c"),settings=JSON.stringify({toolbar:options.toolbar!==false,screen:options.screen!==false,console:options.console!==false,status:options.status!==false}).replace(/</g,"\\u003c"),favicon=options.favicon&&options.favicon.startsWith("data:")?'<link rel="icon" href="'+options.favicon.replace(/"/g,"&quot;")+'">':"";
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>'+title+'</title>'+favicon+'<style>*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#0e0d0b;color:#f1ece4;font:14px system-ui}body{display:flex;flex-direction:column}.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px;background:#1a1816}.brand{font-weight:800;margin-right:auto}.toolbar button{background:#29231f;color:#fff;border:1px solid #4a4038;border-radius:7px;padding:8px 12px}.primary{background:#b1281f!important}.status{font:12px monospace;color:#c7b9aa}main{display:grid;grid-template-columns:minmax(0,1fr) minmax(230px,330px);gap:12px;padding:12px;flex:1}.panel{background:#171412;border:1px solid #38312b;border-radius:9px;overflow:hidden;display:flex;flex-direction:column;min-height:220px}.panel h2{font-size:12px;padding:9px;margin:0;border-bottom:1px solid #38312b}#screen-container{background:#000;min-height:300px;flex:1;display:flex;align-items:center;justify-content:center;position:relative}#canvas{display:block;max-width:100%;width:100%;height:auto;touch-action:none;user-select:none;-webkit-user-select:none;image-rendering:pixelated}#empty{position:absolute;color:#777}#logOutput{margin:0;padding:10px;white-space:pre-wrap;overflow:auto;flex:1;background:#080706;color:#d4ccbe;font:12px monospace}.hidden{display:none!important}.panel:fullscreen{width:100vw;height:100vh}@media(max-width:760px){main{grid-template-columns:1fr}}</style></head><body><header class="toolbar" id="toolbar"><b class="brand">ExeBrowser / standalone</b><span id="status" class="status">Preparing…</span><button id="run" class="primary" disabled>Restart app</button><button id="fullscreen">Fullscreen</button><button id="clear">Clear log</button><button id="diskExport">Export saved disk</button><button id="diskClear">Clear saved disk</button></header><main id="layout"><section class="panel" id="screenPanel"><h2>Windows app display</h2><div id="screen-container"><canvas id="canvas" tabindex="0" oncontextmenu="event.preventDefault()"></canvas><div id="empty">Starting…</div></div></section><section class="panel" id="consolePanel"><h2>Runtime console</h2><pre id="logOutput">Standalone package loaded. LocalStorage disk will persist between launches.</pre></section></main><script id="package" type="application/json">'+pack+'</script><script id="settings" type="application/json">'+settings+'</script><script>('+bootStandalone.toString()+')();</script></body></html>';
const blob=new Blob([html],{type:"text/html;charset=utf-8"}),name=(options.title||"exebrowser-standalone").replace(/[^a-z0-9._-]+/gi,"_").replace(/^_+|_+$/g,"").toLowerCase()+".html",url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);log("Created "+name+" ("+(blob.size/1048576).toFixed(1)+" MiB). The saved HTML contains the Wine filesystem and runtime and is designed for file:/// use.");
}
window.ExeBrowserSingleFile={export:exportSingleHTML};
document.addEventListener("DOMContentLoaded",()=>{const b=$("singlefileExportBtn"),d=$("singlefileDialog");if(!b||!d)return;b.addEventListener("click",()=>d.showModal?d.showModal():d.hidden=false);$("singlefilePreset")?.addEventListener("change",()=>{const v=$("singlefilePreset").value,sets=v==="screen"?{toolbar:false,screen:true,console:false,status:false}:v==="console"?{toolbar:true,screen:false,console:true,status:true}:v==="full"?{toolbar:true,screen:true,console:true,status:true}:{};for(const [k,val]of Object.entries(sets))$("singlefile"+k[0].toUpperCase()+k.slice(1)).checked=val});$("singlefileCancel")?.addEventListener("click",()=>d.close?d.close():d.hidden=true);$("singlefileForm")?.addEventListener("submit",async e=>{e.preventDefault();const s=$("singlefileSubmit");s.disabled=true;s.textContent="Bundling…";const o={title:$("singlefileTitle").value.trim()||"ExeBrowser Standalone",favicon:$("singlefileFavicon").value.trim(),toolbar:$("singlefileToolbar").checked,screen:$("singlefileScreen").checked,console:$("singlefileConsole").checked,status:$("singlefileStatus").checked};try{d.close?d.close():d.hidden=true;if(!window.ExeBrowser?.exportSingleHTML)throw Error("ExeBrowser is still initializing.");await window.ExeBrowser.exportSingleHTML(o)}catch(err){log("Single-file export failed: "+err.message,"error");alert("Single-file export failed: "+err.message)}finally{s.disabled=false;s.textContent="Export standalone HTML"}});
});
})();