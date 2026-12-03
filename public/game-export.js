(() => {
"use strict";
const host=document.querySelector("#dos-embed, #exe-embed, .iframe-embed-wrap");
if(!host||document.querySelector(".game-export-tools"))return;
const dos=host.id==="dos-embed",wine=host.id==="exe-embed",frame=host.classList.contains("iframe-embed-wrap");
const appUrl=host.dataset.appUrl||"",entry=host.dataset.entry||"",appName=host.dataset.appName||document.title.replace(/\s*[—|].*$/,"")||"game";
const iframe=frame?host.querySelector("iframe"):null,iframeUrl=iframe?iframe.getAttribute("src"):"";
const tools=document.createElement("section");tools.className="game-export-tools card";tools.style.cssText="margin:1rem 0;padding:1rem;display:flex;gap:.55rem;flex-wrap:wrap;align-items:center";
const heading=document.createElement("strong");heading.textContent="Export this game";heading.style.marginRight=".35rem";tools.appendChild(heading);
function button(label,title,fn){const b=document.createElement("button");b.type="button";b.className="button";b.textContent=label;b.title=title;b.addEventListener("click",async()=>{b.disabled=true;const old=b.textContent;b.textContent="Preparing…";try{await fn()}catch(e){alert("Export failed: "+(e&&e.message||e))}finally{b.disabled=false;b.textContent=old}});tools.appendChild(b);return b}
function note(s){let n=tools.querySelector(".game-export-note");if(!n){n=document.createElement("span");n.className="game-export-note muted small";tools.appendChild(n)}n.textContent=s}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
function safeName(s){return String(s||"game").toLowerCase().replace(/[^a-z0-9._-]+/g,"-").replace(/^-+|-+$/g,"")||"game"}
async function bytes(url){const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("Could not fetch "+url+" (HTTP "+r.status+")");return new Uint8Array(await r.arrayBuffer())}
async function loadJSZip(){if(window.JSZip)return window.JSZip;await new Promise((ok,no)=>{const s=document.createElement("script");s.src="/boxedwine/build/default/jszip.min.js";s.onload=ok;s.onerror=()=>no(Error("Could not load ZIP support"));document.head.appendChild(s)});if(!window.JSZip)throw Error("ZIP support did not initialize");return window.JSZip}
async function exportZip(){
 if(frame){const html=await buildIframeHTML(),Z=await loadJSZip(),z=new Z();z.file("index.html",html);download(await z.generateAsync({type:"blob",compression:"DEFLATE"}),safeName(appName)+"-offline.zip");return}
 if(wine&&!appUrl&&window.ExeBrowser&&window.ExeBrowser.isReady()){await window.ExeBrowser.exportStagedZip();return}
 const stagedDos=dos&&window.DosEmbed&&window.DosEmbed.getBundle&&window.DosEmbed.getBundle();
 if(!appUrl&&!stagedDos)throw Error("Load or start the game first; this page has no hosted game package.");
 download(new Blob([appUrl?await bytes(appUrl):stagedDos],{type:"application/zip"}),safeName(appName)+".zip")
}
async function exportExe(){
 if(wine&&!appUrl&&window.ExeBrowser&&window.ExeBrowser.isReady()){await window.ExeBrowser.exportStagedExe();return}
 const stagedDos=dos&&window.DosEmbed&&window.DosEmbed.getBundle&&window.DosEmbed.getBundle();
 if(!appUrl&&!stagedDos)throw Error("This game has no downloadable EXE package.");
 const Z=await loadJSZip(),z=await Z.loadAsync(appUrl?await bytes(appUrl):stagedDos),names=Object.keys(z.files).filter(n=>!z.files[n].dir&&/\.exe$/i.test(n));
 if(!names.length)throw Error("This package contains no .EXE file.");
 const chosen=names.find(n=>entry&&n.split("/").pop().toLowerCase()===entry.toLowerCase())||names[0];
 download(await z.files[chosen].async("blob"),chosen.split("/").pop())
}
async function exportWineHTML(){
 if(!window.ExeBrowser)throw Error("Wine runner is still loading.");
 if(appUrl){await window.ExeBrowser.stageHostedZip(appUrl);if(entry)window.ExeBrowser.preferEntry(entry)}
 if(!window.ExeBrowser.isReady())throw Error("Load the game's EXE or folder first.");
 if((host.dataset.variant||"default")!=="default")throw Error("Standalone HTML currently supports Wine 1.7.55 (default) only.");
 if(!window.ExeBrowserSingleFile)await new Promise((ok,no)=>{const s=document.createElement("script");s.src="/singlefile.js?v=11";s.onload=ok;s.onerror=()=>no(Error("Could not load standalone HTML exporter"));document.head.appendChild(s)});
 await window.ExeBrowser.exportSingleHTML({toolbar:true,screen:true,console:true,status:true})
}
function b64(a){let s="";for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)}
async function compress(o){if(!("CompressionStream"in window))throw Error("Gzip compression is not supported in this browser.");const stream=new Blob([new TextEncoder().encode(JSON.stringify(o))]).stream().pipeThrough(new CompressionStream("gzip"));return b64(new Uint8Array(await new Response(stream).arrayBuffer()))}
async function exportDosHTML(){
 const stagedDos=window.DosEmbed&&window.DosEmbed.getBundle&&window.DosEmbed.getBundle();
 if(!appUrl&&!stagedDos)throw Error("Load a DOS program first so its files can be embedded.");
 note("Bundling DOSBox runtime and game files…");
 const urls=["/dosbox/emulators.js","/dosbox/wdosbox.js","/dosbox/wdosbox.wasm","/dos-embed.js"],loaded=await Promise.all(urls.map(bytes)),game=appUrl?await bytes(appUrl):new Uint8Array(stagedDos);
 const payload=await compress({game:b64(game),emulators:b64(loaded[0]),dosjs:b64(loaded[1]),doswasm:b64(loaded[2]),embed:b64(loaded[3]),name:appName});
 const clean=String(appName).replace(/[&<>"]/g,"");
 const html="<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+clean+" — standalone</title><style>body{margin:0;padding:1rem;background:#17191d;color:#eee;font:16px system-ui}main{max-width:1100px;margin:auto}#dos-stage{position:relative;width:100%;background:#000;aspect-ratio:4/3;overflow:hidden}#dos-canvas{width:100%;height:100%;display:block;image-rendering:pixelated}button{font:inherit;padding:.55rem .9rem;border:1px solid #555;border-radius:6px;background:#30343b;color:#fff}.muted{color:#aaa;font-size:.85rem}</style></head><body><main><h1>"+clean+"</h1><div id='dos-embed' data-app-url='embedded-game.zip' data-app-name='"+clean.replace(/'/g,"&#39;")+"' data-slug='standalone-game' data-autoboot='false'></div><details><summary>Console</summary><pre id='dos-log'></pre></details></main><script id='eb-package' type='application/octet-stream'>"+payload+"</script><script>(async function(){function un64(s){var b=atob(s),a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a}function inject(src){var s=document.createElement('script');s.textContent=src;document.head.appendChild(s)}try{var packed=un64(document.getElementById('eb-package').textContent.trim()),raw=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),p=JSON.parse(new TextDecoder().decode(raw)),game=un64(p.game),dosjs=un64(p.dosjs),doswasm=un64(p.doswasm),originalFetch=window.fetch.bind(window);window.fetch=function(url,opts){if(String(url).indexOf('embedded-game.zip')>=0)return Promise.resolve(new Response(game,{status:200,headers:{'Content-Type':'application/zip','Content-Length':String(game.length)}}));return originalFetch(url,opts)};var X=XMLHttpRequest,open=X.prototype.open,send=X.prototype.send;X.prototype.open=function(m,u){this.__ebUrl=String(u);return open.apply(this,arguments)};X.prototype.send=function(body){var u=this.__ebUrl||'',key=/wdosbox\\.js(?:\\?|$)/i.test(u)?'js':/wdosbox\\.wasm(?:\\?|$)/i.test(u)?'wasm':null;if(!key)return send.call(this,body);var x=this,a=key==='js'?dosjs:doswasm,isText=key==='js';queueMicrotask(function(){try{var ab=a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength);Object.defineProperty(x,'readyState',{configurable:true,value:4});Object.defineProperty(x,'status',{configurable:true,value:200});Object.defineProperty(x,'response',{configurable:true,value:isText?new TextDecoder().decode(a):ab});if(isText)Object.defineProperty(x,'responseText',{configurable:true,value:new TextDecoder().decode(a)});x.getResponseHeader=function(n){return String(n).toLowerCase()==='content-length'?String(a.length):'application/octet-stream'};x.getAllResponseHeaders=function(){return 'content-length: '+a.length+'\\r\\n'};x.dispatchEvent(new Event('readystatechange'));x.dispatchEvent(new Event('load'));x.dispatchEvent(new Event('loadend'))}catch(e){console.error(e)}})};inject(new TextDecoder().decode(un64(p.emulators)));if(!window.emulators)throw Error('DOSBox runtime did not initialize');window.emulators.pathPrefix='';var embed=new TextDecoder().decode(un64(p.embed)).replace('const snapshotParam = new URLSearchParams(location.search).get(\"snapshot\");','const snapshotParam = \"0\";');inject(embed)}catch(e){document.body.insertAdjacentHTML('beforeend','<pre style=\"color:#f88\">Standalone startup failed: '+String(e&&e.stack||e).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c]})+'</pre>')}})();</script></body></html>";
 download(new Blob([html],{type:"text/html;charset=utf-8"}),safeName(appName)+"-standalone.html");
 note("Standalone HTML includes the DOSBox runtime and game package.")
}
function b64Data(a,mime){return "data:"+mime.split(";")[0]+";base64,"+b64(a)}
async function inlineCss(css,base){
 const matches=[...css.matchAll(/url\((['"]?)(.*?)\1\)/gi)];
 for(const m of matches){const raw=m[2].trim();if(!raw||/^(data:|#)/i.test(raw))continue;const u=new URL(raw,base);if(u.origin!==location.origin)throw Error("External CSS asset "+u.hostname+" prevents a fully offline export.");const r=await fetch(u.href);if(!r.ok)throw Error("Could not fetch CSS asset "+u.href);css=css.replace(m[0],"url("+b64Data(new Uint8Array(await r.arrayBuffer()),r.headers.get("content-type")||"application/octet-stream")+")")}
 return css
}
async function buildIframeHTML(){
 if(!iframeUrl)throw Error("No embedded game was found.");
 const url=new URL(iframeUrl,location.href);if(url.origin!==location.origin)throw Error("This embedded game is hosted on another origin and cannot be packed offline.");
 const response=await fetch(url.href);if(!response.ok)throw Error("Could not fetch game page (HTTP "+response.status+")");
 const doc=new DOMParser().parseFromString(await response.text(),"text/html"),resources=[...doc.querySelectorAll("script[src],link[rel~='stylesheet'][href],img[src],source[src],audio[src],video[src]")];
 for(const el of resources){const attr=el.tagName==="LINK"?"href":"src",raw=el.getAttribute(attr);if(!raw||/^(data:|blob:|#|javascript:)/i.test(raw))continue;const u=new URL(raw,url.href);if(u.origin!==location.origin)throw Error("External asset "+u.hostname+" prevents a fully offline export.");const r=await fetch(u.href);if(!r.ok)throw Error("Could not fetch "+u.href);const mime=r.headers.get("content-type")||"application/octet-stream",data=new Uint8Array(await r.arrayBuffer());if(el.tagName==="SCRIPT"){const code=new TextDecoder().decode(data);if(/\b(import\s*\(|from\s*["']\.{1,2}\/|fetch\s*\(|XMLHttpRequest)\b/.test(code))throw Error("This game loads files dynamically; it needs a dedicated standalone build.");const n=doc.createElement("script");if(el.type)n.type=el.type;n.textContent=code;el.replaceWith(n)}else if(el.tagName==="LINK"){const n=doc.createElement("style");n.textContent=await inlineCss(new TextDecoder().decode(data),u.href);el.replaceWith(n)}else el.setAttribute(attr,b64Data(data,mime))}
 doc.querySelectorAll("base").forEach(x=>x.remove());return "<!doctype html>\n"+doc.documentElement.outerHTML
}
if(frame){button("Export ZIP","Package the offline game page",exportZip);button("Export single HTML","Inline the game's local assets",async()=>download(new Blob([await buildIframeHTML()],{type:"text/html;charset=utf-8"}),safeName(appName)+"-standalone.html"))}
else{button("Export ZIP","Download the complete game package",exportZip);button("Export EXE","Extract the game's executable",exportExe);button("Export single HTML","Package the game and runtime into one HTML file",async()=>dos?exportDosHTML():exportWineHTML())}
host.insertAdjacentElement("afterend",tools)
})();