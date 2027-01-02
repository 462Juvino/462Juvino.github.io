/* phone-camera-bridge.js — celular como CÂMERA do jogo (TV/PC sem câmera).
   QR -> camera-celular.html transmite vídeo WebRTC ponto a ponto
   (PeerJS, gratuito). O host entrega esse stream ao jogo no lugar
   da webcam: getUserMedia é interceptado SÓ depois que o jogador
   escolhe este modo, então todo o rastreamento/gestos do jogo
   funciona igual. Vídeo não é gravado nem passa por servidor nosso
   (só a sinalização gratuita do PeerJS). */
(function(){"use strict";
if(window.RDMPhoneCamera)return;
var PAGE="https://462juvino.github.io/camera-celular.html";
var CDNS=["https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js"];
var peer=null,call=null,dataConn=null,remote=null,mode=false,sala="",waiters=[];
function el(t,css,html){var e=document.createElement(t);if(css)e.style.cssText=css;if(html!=null)e.innerHTML=html;return e;}
var css="#rdmCamBtn{position:fixed;right:max(28px,env(safe-area-inset-right));bottom:max(28px,env(safe-area-inset-bottom));z-index:99970;font:inherit;font-size:clamp(13px,1.4vw,17px);font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:9px 15px;white-space:nowrap;max-width:42vw;background:rgba(190,24,93,.9);color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.35);opacity:.94;transition:opacity .3s,transform .3s}#rdmCamBtn.oculto{opacity:0;pointer-events:none;transform:translateY(8px)}"+
"#rdmCamLobby{position:fixed;inset:0;z-index:99995;display:none;place-items:center;background:rgba(10,4,18,.76);backdrop-filter:blur(3px);font-family:system-ui,sans-serif}"+
"#rdmCamLobby.on{display:grid}#rdmCamCard{background:#1d1030;color:#fdf4ff;border:2px solid #f472b6;border-radius:24px;padding:20px;max-width:min(92vw,440px);max-height:94vh;overflow:auto;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.5)}"+
"#rdmCamCard h2{margin:0 0 8px;font-size:24px}#rdmCamCard p{line-height:1.45;color:#f5d0fe;margin:8px 0}"+
"#rdmCamQr{width:min(52vw,220px);border-radius:16px;background:#fff;padding:8px}"+
"#rdmCamCode{font-size:32px;font-weight:900;letter-spacing:.22em;color:#ffd23e}"+
"#rdmCamStatus{font-weight:800;min-height:44px}#rdmCamStatus.ok{color:#4ade80}#rdmCamStatus.erro{color:#ffb3ab}"+
"#rdmCamPrev{width:100%;max-height:190px;object-fit:cover;border-radius:14px;background:#000;display:none;transform:scaleX(-1)}"+
".rdmCamRow{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px}"+
".rdmCamRow button{font:inherit;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:12px 18px;background:#3b1d5c;color:#fae8ff}"+
"#rdmCamStart{background:linear-gradient(180deg,#4ade80,#16a34a);color:#052e12;font-size:17px}#rdmCamStart:disabled{opacity:.45}"+
"#rdmCamLive{position:fixed;top:8px;right:8px;z-index:99971;display:none;font:inherit;font-size:11px;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:5px 9px;background:rgba(190,24,93,.92);color:#fff}";
var style=el("style",null,css);document.head.appendChild(style);
var lobby=el("div");lobby.id="rdmCamLobby";
lobby.innerHTML='<div id="rdmCamCard"><h2>📷 Celular é a câmera</h2>'+
 '<p>Pra TV/PC <b>sem câmera</b>: escaneia o QR, apoia o celular apontando pra você e toca em <b>Ligar câmera do celular</b> lá. O jogo enxerga seu corpo igualzinho à webcam.</p>'+
 '<p style="font-size:13px">🔒 Vídeo direto celular → esta tela, sem gravar nada.</p>'+
 '<img id="rdmCamQr" alt="QR da câmera do celular"><div id="rdmCamCode">······</div>'+
 '<video id="rdmCamPrev" autoplay playsinline muted></video>'+
 '<p id="rdmCamStatus">Preparando a sala…</p>'+
 '<div class="rdmCamRow"><button id="rdmCamStart" disabled>▶ Jogar com esta câmera</button></div>'+
 '<div class="rdmCamRow"><button id="rdmCamRetry">🔁 Nova sala</button>'+
 '<button id="rdmCamStop">⏹ Parar câmera</button><button id="rdmCamBack">↩️ Voltar</button></div></div>';
document.body.appendChild(lobby);
var live=el("button",null,"🔴📷 câmera do celular");live.id="rdmCamLive";live.type="button";
live.title="Celular transmitindo — toca pra gerenciar";document.body.appendChild(live);
var $=function(id){return document.getElementById(id);};
function status(m,c){var s=$("rdmCamStatus");s.textContent=m;s.className=c||"";}
function loadScript(src){return new Promise(function(res,rej){var s=document.createElement("script");s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
function loadPeer(i){if(window.Peer)return Promise.resolve();
 if(i>=CDNS.length)return Promise.reject(new Error("Conexão não baixou — confere a internet desta tela."));
 return loadScript(CDNS[i]).then(function(){if(!window.Peer)throw 0;}).catch(function(){return loadPeer(i+1);});}
function newCode(){var a="ABCDEFGHJKMNPQRSTUVWXYZ23456789",s="";
 for(var i=0;i<6;i++)s+=a[Math.floor(Math.random()*a.length)];return s;}
function cloneRemote(){return new MediaStream(remote.getTracks().map(function(t){return t.clone();}));}
/* intercepta getUserMedia só neste modo */
var md=navigator.mediaDevices;
if(md&&md.getUserMedia&&!md.__rdmCam){
 var orig=md.getUserMedia.bind(md);md.__rdmCam=true;
 md.getUserMedia=function(c){
  if(mode&&(!c||c.video)){
   if(remote&&remote.active)return Promise.resolve(cloneRemote());
   return new Promise(function(res,rej){
    var w={res:res,rej:rej};waiters.push(w);
    setTimeout(function(){var i=waiters.indexOf(w);
     if(i>=0){waiters.splice(i,1);
      rej(new DOMException("Celular ainda não transmitiu — escaneia o QR e liga a câmera lá.","NotFoundError"));}},60000);
   });
  }
  return orig(c);
 };
}
function flushWaiters(){var w=waiters;waiters=[];
 w.forEach(function(x){try{x.res(cloneRemote());}catch(e){x.rej(e);}});}
function onRemote(stream){
 remote=stream;mode=true;
 var v=$("rdmCamPrev");v.srcObject=stream;v.style.display="block";
 $("rdmCamStart").disabled=false;live.style.display="block";
 status("✅ Câmera do celular ao vivo! Confere o enquadramento e toca em Jogar.","ok");
 flushWaiters();
 stream.getTracks().forEach(function(t){t.addEventListener("ended",onGone);});
}
function onGone(){
 if(!remote)return;remote=null;
 $("rdmCamStart").disabled=true;live.style.display="none";
 var v=$("rdmCamPrev");v.style.display="none";v.srcObject=null;
 status("⚠️ Celular parou de transmitir. Liga de novo lá que aceito sem novo QR.","erro");
 if(!lobby.classList.contains("on"))lobby.classList.add("on");
}
function openLobby(){
 lobby.classList.add("on");mode=true;
 if(remote){status("✅ Câmera do celular ao vivo!","ok");$("rdmCamStart").disabled=false;return;}
 status("Preparando a sala…");$("rdmCamStart").disabled=true;
 loadPeer(0).then(function(){
  if(peer&&!peer.destroyed)return;
  sala=newCode();
  peer=new Peer("rdm-cam-"+sala.toLowerCase(),{debug:0});
  peer.on("open",function(){
   var url=PAGE+"?sala="+sala;
   $("rdmCamCode").textContent=sala;
   var qr=$("rdmCamQr");
   qr.onerror=function(){qr.onerror=null;
    qr.src="https://quickchart.io/qr?size=260&margin=8&text="+encodeURIComponent(url);};
   qr.src="https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data="+encodeURIComponent(url);
   status("⏳ Sala aberta! Escaneia o QR e liga a câmera no celular…");
  });
  peer.on("call",function(c){
   if(call)try{call.close();}catch(e){}
   call=c;c.answer(); /* host não manda vídeo, só recebe */
   c.on("stream",onRemote);c.on("close",onGone);c.on("error",onGone);
  });
  peer.on("connection",function(conn){dataConn=conn;
   conn.on("data",function(d){if(d&&d.type==="stop")onGone();});});
  peer.on("error",function(e){
   if(e&&e.type==="unavailable-id"){try{peer.destroy();}catch(x){}peer=null;setTimeout(openLobby,350);return;}
   status("❌ Conexão falhou ("+((e&&e.type)||e)+"). Toca em Nova sala.","erro");
  });
  peer.on("disconnected",function(){try{peer.reconnect();}catch(e){}});
 }).catch(function(e){status("❌ "+(e&&e.message||e),"erro");});
}
function stopAll(){
 mode=false;remote=null;
 if(dataConn)try{dataConn.send({type:"stop"});}catch(e){}
 if(call)try{call.close();}catch(e){}call=null;
 if(peer)try{peer.destroy();}catch(e){}peer=null;
 live.style.display="none";
 var v=$("rdmCamPrev");v.style.display="none";v.srcObject=null;
 $("rdmCamStart").disabled=true;
 status("Câmera do celular desligada. Nova sala pra ligar de novo.");
}
function clickGameCamera(){
 var btns=[].slice.call(document.querySelectorAll("button,[role=button]"));
 var prefs=[/ligar câmera|ligar camera/i,/câmera|camera/i,/começar|comecar|iniciar|jogar/i];
 for(var p=0;p<prefs.length;p++)for(var i=0;i<btns.length;i++){
  var b=btns[i];if(b.closest("#rdmCamLobby")||b.id==="rdmCamBtn"||b.id==="rdmCamLive")continue;
  if(b.disabled)continue;
  if(prefs[p].test(b.textContent||"")){b.click();return true;}}
 return false;
}
$("rdmCamStart").addEventListener("click",function(){
 lobby.classList.remove("on");hideBtn();
 if(!clickGameCamera())
  setTimeout(clickGameCamera,600);
});
$("rdmCamRetry").addEventListener("click",function(){stopAll();openLobby();});
$("rdmCamStop").addEventListener("click",stopAll);
$("rdmCamBack").addEventListener("click",function(){
 lobby.classList.remove("on");
 if(!remote)mode=false; /* voltar sem conectar devolve a webcam local */
 showBtn();});
live.addEventListener("click",openLobby);
var btnOculto=false,btnTimer=null;
function hideBtn(){btnOculto=true;var b=$("rdmCamBtn");if(b)b.classList.add("oculto");}
function showBtn(){btnOculto=false;var b=$("rdmCamBtn");if(b)b.classList.remove("oculto");}
function mount(){
 if($("rdmCamBtn"))return;
 var b=el("button",null,"📷 Celular câmera");b.id="rdmCamBtn";b.type="button";
 b.title="Usar o celular como câmera (TV/PC sem câmera)";
 b.addEventListener("click",openLobby);
 document.body.appendChild(b);
 document.addEventListener("click",function(e){
  var t=e.target.closest?e.target.closest("button"):null;
  if(t&&t.id!=="rdmCamBtn"&&/começar|comecar|iniciar|jogar|modo teste|ligar câmera|ligar camera|continuar|tô pronto|to pronto/i.test(t.textContent||""))
   setTimeout(hideBtn,350);},true);
 document.addEventListener("pointermove",function(e){
  if(btnOculto&&e.clientX>innerWidth-80&&e.clientY>innerHeight-64){showBtn();
   clearTimeout(btnTimer);btnTimer=setTimeout(function(){if(remote)hideBtn();},4000);}},true);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
setTimeout(mount,1200);
window.RDMPhoneCamera={open:openLobby,stop:stopAll,
 _test:{state:function(){return{mode:mode,remote:!!remote,sala:sala};},
 setRemote:function(s){onRemote(s);}}};
})();
