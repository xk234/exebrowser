/* 32-bit ExeBrowser single-file exporter */
(() => {
"use strict";
const ROOT="/api/fs/fullWine1.7.55-v8.zip",R="/boxedwine/build/default/",OVER="/boxedwine/apps/wine1.7.55-v8-min-online.zip";
const b64=a=>{let s="";for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)};
async function get(url,label,log){log("Downloading "+label+"…");const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error(label+" HTTP "+r.status);return new Uint8Array(await r.arrayBuffer())}
async function pack(o){const s=new Blob([new TextEncoder().encode(JSON.stringify(o))]).stream().pipeThrough(new CompressionStream("gzip"));return new Uint8Array(await new Response(s).arrayBuffer())}
function page(zip,title,entry,auto,consoleOn){
const boot = `(async()=>{
const $=id=>document.getElementById(id),log=(s,k)=>{let d=document.createElement("div");d.textContent=String(s);d.className=k||"";$("log").append(d)},status=s=>$("status").textContent=s;
try{
let q=atob($("payload").textContent.trim()),z=new Uint8Array(q.length);for(let i=0;i<q.length;i++)z[i]=q.charCodeAt(i);
let raw=await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),data=JSON.parse(new TextDecoder().decode(raw)),A={};
for(let [k,v] of Object.entries(data.assets)){let b=atob(v),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);A[k]=a}
let Z={"fullWine1.7.55-v8.zip":A.root,"wine1.7.55-v8-min-online.zip":A.overlay,"userapp.zip":A.app};
let X=XMLHttpRequest,op=X.prototype.open,se=X.prototype.send,sh=X.prototype.setRequestHeader;
X.prototype.open=function(m,u,a){this.__u=String(u);return op.call(this,m,u,a!==false)};
X.prototype.setRequestHeader=function(k,v){this.__h=this.__h||{};this.__h[k.toLowerCase()]=v;return sh.call(this,k,v)};
X.prototype.send=function(body){let p=(this.__u||"").split(/[?#]/)[0],n=p.slice(p.lastIndexOf("/")+1),bytes=Z[decodeURIComponent(n)];if(!bytes)return se.call(this,body);let x=this,start=0,end=bytes.length-1,code=200,m=/bytes=(\\d+)-(\\d*)/i.exec((this.__h||{}).range||"");if(m){start=+m[1];end=m[2]?Math.min(+m[2],bytes.length-1):bytes.length-1;code=206}let part=bytes.subarray(start,end+1),buf=part.buffer.slice(part.byteOffset,part.byteOffset+part.byteLength);queueMicrotask(()=>{Object.defineProperty(x,"readyState",{configurable:true,value:4});Object.defineProperty(x,"status",{configurable:true,value:code});if(x.responseType==="arraybuffer"||x.responseType==="")Object.defineProperty(x,"response",{configurable:true,value:buf});if(x.responseType===""||x.responseType==="text"){let t="";for(let i=0;i<part.length;i+=32768)t+=String.fromCharCode(...part.subarray(i,i+32768));Object.defineProperty(x,"responseText",{configurable:true,value:t})}x.getResponseHeader=n=>n.toLowerCase()==="content-length"?String(part.length):n.toLowerCase()==="accept-ranges"?"bytes":n.toLowerCase()==="content-range"&&code===206?"bytes "+start+"-"+end+"/"+bytes.length:null;x.getAllResponseHeaders=()=>"content-length: "+part.length+"\\r\\naccept-ranges: bytes\\r\\ncontent-type: application/zip\\r\\n";x.onreadystatechange&&x.onreadystatechange();x.dispatchEvent(new Event("readystatechange"));x.onload&&x.onload();x.dispatchEvent(new Event("load"));x.onloadend&&x.onloadend();x.dispatchEvent(new Event("loadend"))})};
const script=c=>new Promise((ok,no)=>{let u=URL.createObjectURL(new Blob([c],{type:"text/javascript"})),s=document.createElement("script");s.src=u;s.onload=()=>{URL.revokeObjectURL(u);ok()};s.onerror=()=>no(Error("Embedded script failed"));document.head.append(s)});
await script(A.jszip);await script(A.browserfs);
for(let [id,tag] of [["status","div"],["progress","progress"],["spinner","div"],["output","pre"],["startbtn","button"],["uploadbtn","button"],["downloadbtn","button"],["inline-runbtn","button"],["inline","div"],["run-inline","button"],["loading","div"],["showConsole","input"],["sound-checkbox","input"],["soundToggle","input"],["message","div"],["modalLink","a"],["modalLinkExe","a"],["openModalExeClick","button"],["tree","div"],["items","div"],["selectedItem","div"],["loadStatus","div"]])if(!$ (id)){let e=document.createElement(tag);e.id=id;e.style.display="none";if(tag==="input")e.type="checkbox";document.body.append(e)}
let params="root=fullWine1.7.55-v8&app=userapp.zip&p="+encodeURIComponent(data.entry.replace(/\\//g,"\\\\"))+"&auto="+(data.auto?"true":"false")+"&sound=true&bpp=32";
let cfg='Config.isRunningInline=true;Config.locateRootBaseUrl="";Config.locateAppBaseUrl="";Config.locateOverlayBaseUrl="";Config.urlParams='+JSON.stringify(params)+';Module.canvas=document.getElementById("canvas");Module.wasmBinary=new Uint8Array(['+Array.from(A.wasm).join(",")+']);Module.print=t=>window.__ebLog(String(t));Module.printErr=t=>window.__ebLog(String(t),"warn");Module.setStatus=t=>{if(t)window.__ebStatus(t)};Module.locateFile=p=>p;window.__BoxedwineConfig=Config;';
window.__ebLog=log;window.__ebStatus=status;
await script(A.shell+";"+cfg);if(!window.__BoxedwineConfig)throw Error("Wine shell config failed");
status("Starting Wine…");log("Launching "+data.entry,"ok");await script(A.wine);status(data.auto?"Wine is starting…":"Ready");
if(!data.consoleOn)$("console").hidden=true;
}catch(e){status("Startup failed");log(e.stack||e,"error")}
})();`;
return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>'+String(title).replace(/[&<>"]/g,"")+'</title><style>*{box-sizing:border-box}body{margin:0;background:#080d17;color:#e6edf7;font:14px system-ui}header{display:flex;gap:12px;padding:10px;background:#111b2b;align-items:center}.brand{font-weight:800;margin-right:auto}#status{color:#a9bdd4;font-size:12px}main{padding:12px;max-width:1200px;margin:auto}#screen{background:#000;border:1px solid #293a51}#canvas{display:block;width:100%;height:auto;min-height:320px;background:#000}#console{margin-top:12px;padding:10px;background:#0c1422;border:1px solid #293a51;max-height:220px;overflow:auto}#log{white-space:pre-wrap;font:12px/1.5 monospace}.error{color:#fda4af}.warn{color:#fcd34d}.ok{color:#86efac}</style></head><body><header><div class="brand">ExeBrowser · Standalone</div><span id="status">Preparing…</span></header><main><div id="screen"><canvas id="canvas" width="640" height="480" tabindex="0"></canvas></div><section id="console"><b>Runtime console</b><div id="log">Loading embedded project…</div></section></main><script id="payload" type="application/octet-stream">'+b64(zip)+'</script><script>'+boot.replace(/<\\/script/gi,"<\\\\/script")+'</script></body></html>'
}
async function exportSingleHTML({stagedFiles,pickedExe,variant,log=()=>{}}={}){
if(!pickedExe||!stagedFiles?.length)throw Error("Load an EXE or app folder first.");
if(variant&&variant!=="default")throw Error("Only the default 32-bit Wine runtime is supported in this first exporter.");
if(!window.JSZip)throw Error("JSZip is not ready yet.");
let title=prompt("Standalone app title:","ExeBrowser — "+(pickedExe.originalName||pickedExe.name||"Windows app"));if(title===null)return;
let auto=confirm("Automatically launch the app when the HTML opens?"),consoleOn=confirm("Show the runtime diagnostic console?");
let assets={};
for(let [name,url] of [["jszip",R+"jszip.min.js"],["browserfs",R+"browserfs.boxedwine.js?v=8"],["shell",R+"boxedwine-shell.js?v=2"],["wine",R+"boxedwine.js"],["wasm",R+"boxedwine.wasm"]])assets[name]=b64(await get(url,name,log));
assets.root=b64(await get(ROOT,"Wine filesystem ZIP (assembled from cached chunks)",log));
assets.overlay=b64(await get(OVER,"Wine compatibility overlay",log));
let app=new JSZip();for(let f of stagedFiles)app.file("userapp/"+f.path,f.bytes);assets.app=b64(app.generate({type:"uint8array",compression:"STORE"}));
log("Compressing runtime and app into one HTML…");
let packed=await pack({assets,entry:pickedExe.path,auto,consoleOn}),html=page(packed,title,pickedExe.path,auto,consoleOn),blob=new Blob([html],{type:"text/html;charset=utf-8"});
if(blob.size>268435456&&!confirm("This HTML is "+(blob.size/1048576).toFixed(1)+" MiB. Continue?"))throw Error("Export cancelled.");
let a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download=(title.replace(/[^a-z0-9_-]+/gi,"-").replace(/^-+|-+$/g,"").slice(0,60)||"exebrowser-standalone")+".html";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
log("Standalone HTML created: "+(blob.size/1048576).toFixed(1)+" MiB.");return blob.size;
}
window.ExeBrowserSingleFile={exportSingleHTML};
})();