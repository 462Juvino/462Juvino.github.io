/* phone-bridge.js — celular como controle em qualquer jogo de câmera.
   Config: window.RDM_PHONE={slug:'pato',nome:'Pato na Mira',modo:'aim'|'drag'|'keys'|'hold'|'swipe',acao:'ATIRAR'}
   Host mostra QR/código (PeerJS via camera-core), celular abre
   controle-celular.html?jogo=<slug>. Sensor giroscópio move ponteiro
   proporcional; sem sensor, modo dedo no celular manda o mesmo sinal.
   Ponteiro vira pointer/mouse reais + setas/espaço no modo keys;
   botão grande = ação (clique, arrasto com força da velocidade do
   ponteiro, ou segurar). Câmera/gestos do jogo ficam intactos. */
(function(){"use strict";
var CFG=window.RDM_PHONE||{}; if(!CFG.slug)return;
var CORE="https://462juvino.github.io/camera-core.js?v=2";
var CTRL="https://462juvino.github.io/controle-celular.html";
var CDNS=["https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"];
var ctl=null,transport=null,connected=false,started=false;
var px=.5,py=.5,vx=0,vy=0,lastT=0,down=false,keysDown={};
function el(tag,css,html){var e=document.createElement(tag);if(css)e.style.cssText=css;if(html!=null)e.innerHTML=html;return e;}
var css="#rdmPhoneBtn{position:fixed;left:max(28px,env(safe-area-inset-left));bottom:max(28px,env(safe-area-inset-bottom));z-index:99970;font:inherit;font-size:clamp(13px,1.4vw,17px);font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:9px 15px;white-space:nowrap;max-width:42vw;background:rgba(37,99,235,.88);color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.35);opacity:.92;transition:opacity .3s,transform .3s}#rdmPhoneBtn.oculto{opacity:0;pointer-events:none;transform:translateY(8px)}#rdmPhoneBtn:active{transform:translateY(3px)}"+
"#rdmPhoneLobby{position:fixed;inset:0;z-index:99990;display:none;place-items:center;background:rgba(4,12,24,.72);backdrop-filter:blur(3px);font-family:system-ui,sans-serif}"+
"#rdmPhoneLobby.on{display:grid}#rdmPhoneCard{background:#0f2038;color:#eef6ff;border:2px solid #38bdf8;border-radius:24px;padding:20px;max-width:min(92vw,430px);max-height:94vh;overflow:auto;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.5)}"+
"#rdmPhoneCard h2{margin:0 0 8px;font-size:24px}#rdmPhoneCard p{line-height:1.45;color:#bcd6ee;margin:8px 0}"+
"#rdmPhoneQr{width:min(56vw,230px);border-radius:16px;background:#fff;padding:8px}"+
"#rdmPhoneCode{font-size:32px;font-weight:900;letter-spacing:.22em;color:#ffd23e}"+
"#rdmPhoneStatus{font-weight:800;min-height:42px}#rdmPhoneStatus.ok{color:#4ade80}#rdmPhoneStatus.erro{color:#ffb3ab}"+
"#rdmPhoneDotWrap{position:relative;height:90px;border:2px dashed #38bdf8;border-radius:14px;background:rgba(56,189,248,.08)}"+
"#rdmPhoneDot{position:absolute;width:24px;height:24px;border-radius:50%;background:#38bdf8;border:3px solid #fff;left:50%;top:50%;transform:translate(-50%,-50%)}"+
".rdmPhoneRow{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px}"+
".rdmPhoneRow button{font:inherit;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:12px 18px;background:#1c3a5c;color:#dcecfb}"+
"#rdmPhoneStart{background:linear-gradient(180deg,#4ade80,#16a34a);color:#052e12;font-size:18px}#rdmPhoneStart:disabled{opacity:.45}"+
"#rdmPhoneCursor{position:fixed;z-index:99980;width:34px;height:34px;border:3px solid #38bdf8;border-radius:50%;pointer-events:none;display:none;transform:translate(-50%,-50%);box-shadow:0 0 0 2px rgba(255,255,255,.7),0 4px 14px rgba(0,0,0,.4)}";
var style=el("style",null,css);document.head.appendChild(style);
var cursor=el("div");cursor.id="rdmPhoneCursor";document.body.appendChild(cursor);
var lobby=el("div");lobby.id="rdmPhoneLobby";
lobby.innerHTML='<div id="rdmPhoneCard"><h2>📱 Celular é o controle</h2>'+
 '<p>1️⃣ Escaneia o QR com o celular<br>2️⃣ Toca em <b>Ativar sensor</b> e <b>Calibrar centro</b> apontando pra tela (sem sensor, usa o <b>modo dedo</b>)<br>'+
 '3️⃣ Mexer o celular move · botão grande <b>'+(CFG.acao||"AÇÃO")+'</b>. Balanço <b>fraco/forte</b> muda a força 💪</p>'+
 '<img id="rdmPhoneQr" alt="QR do controle"><div id="rdmPhoneCode">······</div>'+
 '<div id="rdmPhoneDotWrap"><div id="rdmPhoneDot"></div></div>'+
 '<p id="rdmPhoneStatus">Preparando a sala…</p>'+
 '<div class="rdmPhoneRow"><button id="rdmPhoneStart" disabled>▶ Começar com celular</button></div>'+
 '<div class="rdmPhoneRow"><button id="rdmPhoneCalib">◎ Calibrar centro</button>'+
 '<button id="rdmPhoneRetry">🔁 Nova sala</button><button id="rdmPhoneBack">↩️ Voltar</button></div></div>';
document.body.appendChild(lobby);
var $=function(id){return document.getElementById(id);};
function status(m,c){var s=$("rdmPhoneStatus");s.textContent=m;s.className=c||"";}
function loadScript(src){return new Promise(function(res,rej){var s=document.createElement("script");s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
function loadPeer(i){if(window.Peer)return Promise.resolve();if(i>=CDNS.length)return Promise.reject(new Error("PeerJS não baixou — confere a internet desta tela."));return loadScript(CDNS[i]).then(function(){if(!window.Peer)throw 0;}).catch(function(){return loadPeer(i+1);});}
function stop(){if(ctl){try{ctl.stop();}catch(e){}ctl=null;}if(transport){try{transport.close();}catch(e){}transport=null;}connected=false;releaseAll();}
function onStatus(estado,det){
 if(estado==="aguardando"){connected=false;$("rdmPhoneStart").disabled=true;status("⏳ Sala aberta! Escaneia o QR e toca em Ativar sensor no celular…");}
 else if(estado==="conectado"){connected=true;status("✅ Celular conectado! Toca em Ativar sensor lá (ou usa o dedo)…","ok");}
 else if(estado==="desconectado"){connected=false;$("rdmPhoneStart").disabled=true;status("⚠️ Celular desconectou. Recarrega a página do controle que aceito de novo.","erro");}
 else if(estado==="erro"){connected=false;$("rdmPhoneStart").disabled=true;
  if(det&&det.code==="SALA_OCUPADA"){status("Sala ocupada em outra tela — gerando código novo…");setTimeout(openLobby,400);return;}
  status("❌ "+((det&&det.message)||"Conexão falhou.")+" Toca em Nova sala.","erro");}
}
function openLobby(){
 lobby.classList.add("on");stop();started=false;
 $("rdmPhoneStart").disabled=true;$("rdmPhoneCode").textContent="······";status("Preparando a sala…");
 var jobs=[];if(!window.CameraCore)jobs.push(loadScript(CORE));jobs.push(loadPeer(0));
 Promise.all(jobs).then(function(){
  if(!window.CameraCore||!CameraCore.PhoneController)throw new Error("camera-core.js não carregou — confere a internet e toca em Nova sala.");
  transport=CameraCore.createPeerTransport({role:"host",onStatus:onStatus});
  ctl=new CameraCore.PhoneController({transport:transport,
   baseUrl:CTRL+"?jogo="+encodeURIComponent(CFG.slug)+"&v=2",rangeDeg:CFG.rangeDeg||46,
   onShoot:onShoot,onState:onState,onError:function(e){onStatus("erro",e);}});
  $("rdmPhoneCode").textContent=ctl.sala;
  var qr=$("rdmPhoneQr");qr.onerror=function(){qr.onerror=null;
   qr.src="https://quickchart.io/qr?size=260&margin=8&text="+encodeURIComponent(ctl.url);};
  qr.src=CameraCore.qrImageUrl(ctl.url,260);
  ctl.start();
 }).catch(function(e){status("❌ "+(e&&e.message||e),"erro");});
}
/* ---- ponteiro -> eventos reais do jogo ---- */
function targetAt(x,y){var t=document.elementFromPoint(x,y);return t&&t!==cursor?t:document.body;}
function fire(type,x,y,buttons){
 var t=targetAt(x,y),o={bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,buttons:buttons||0,pointerId:99,pointerType:"touch",isPrimary:true};
 try{t.dispatchEvent(new PointerEvent(type,o));}catch(e){}
 var mt={pointermove:"mousemove",pointerdown:"mousedown",pointerup:"mouseup"}[type];
 if(mt)t.dispatchEvent(new MouseEvent(mt,o));
 /* overlay/topbar interceptando: jogos ouvem no canvas — entrega direto nele */
 if(t.tagName!=="CANVAS"&&t.tagName!=="BUTTON"&&t.tagName!=="A"){
  var cvs=[].slice.call(document.querySelectorAll("canvas")).sort(function(a,b){return b.width*b.height-a.width*a.height;})[0];
  if(cvs){try{cvs.dispatchEvent(new PointerEvent(type,o));}catch(e){}
   if(mt)cvs.dispatchEvent(new MouseEvent(mt,o));}}
}
function key(code,downK){
 if(!!keysDown[code]===downK)return;keysDown[code]=downK;
 var k=code==="Space"?" ":code;
 document.dispatchEvent(new KeyboardEvent(downK?"keydown":"keyup",{key:k,code:code,bubbles:true,cancelable:true}));
 window.dispatchEvent(new KeyboardEvent(downK?"keydown":"keyup",{key:k,code:code,bubbles:true,cancelable:true}));
}
function releaseAll(){if(down){fire("pointerup",px*innerWidth,py*innerHeight,0);down=false;}
 Object.keys(keysDown).forEach(function(c){if(keysDown[c])key(c,false);});}
function onState(st){
 var now=performance.now(),dt=Math.max(1,now-(lastT||now))/1000;lastT=now;
 var nx=st.pointer.x,ny=st.pointer.y;
 vx=vx*.6+((nx-px)/dt)*.4;vy=vy*.6+((ny-py)/dt)*.4;px=nx;py=ny;
 var dot=$("rdmPhoneDot");if(dot){dot.style.left=(px*100)+"%";dot.style.top=(py*100)+"%";}
 if(!started)return;
 cursor.style.display="block";cursor.style.left=(px*innerWidth)+"px";cursor.style.top=(py*innerHeight)+"px";
 fire("pointermove",px*innerWidth,py*innerHeight,down?1:0);
 if(CFG.modo==="swipe"&&!down){fire("pointerdown",px*innerWidth,py*innerHeight,1);down=true;}
 if(CFG.modo==="keys"){
  key("ArrowLeft",px<.38);key("ArrowRight",px>.62);
  key("ArrowUp",py<.34);key("ArrowDown",py>.72);
 }
 var pl=st.payload||{};
 if(lobby.classList.contains("on")&&connected){$("rdmPhoneStart").disabled=false;
  status("✅ Pronto! Aponta pro meio da tela, calibra o centro e toca em Começar.","ok");}
 var upKey=(pl.sess||"")+"|"+pl.shootUpSeq;
 if(typeof pl.shootUpSeq==="number"&&pl.shootUpSeq>0&&upKey!==onState._up){
  onState._up=upKey;if(down&&CFG.modo!=="swipe"){fire("pointerup",px*innerWidth,py*innerHeight,0);down=false;}
  if(CFG.modo==="keys")key("Space",false);
 }
}
function force(){return Math.min(1,Math.hypot(vx,vy)/2.2);}
function onShoot(){
 if(!started){ /* botão do celular também clica nos menus */
  fire("pointerdown",px*innerWidth,py*innerHeight,1);
  setTimeout(function(){fire("pointerup",px*innerWidth,py*innerHeight,0);
   var t=targetAt(px*innerWidth,py*innerHeight);if(t&&t.click)t.click();},70);return;}
 var x=px*innerWidth,y=py*innerHeight,f=.35+.65*force();
 if(CFG.modo==="swipe"){if(!down){fire("pointerdown",x,y,1);down=true;}return;}
 if(CFG.modo==="keys"){key("Space",true);key("ArrowUp",true);
  setTimeout(function(){key("Space",false);},120);return;}
 if(CFG.modo==="drag"){ /* arrasto pra cima, força do balanço */
  fire("pointerdown",x,y,1);var steps=6,len=(.18+.5*f)*innerHeight;
  for(var i=1;i<=steps;i++)(function(i){setTimeout(function(){
   fire("pointermove",Math.max(0,Math.min(innerWidth,x+(vx*30*i/steps))),Math.max(0,y-len*i/steps),1);
   if(i===steps)fire("pointerup",Math.max(0,Math.min(innerWidth,x+vx*30)),Math.max(0,y-len),0);},i*28);})(i);return;}
 /* aim/hold: aperta onde aponta; hold solta no shootUp do celular */
 fire("pointerdown",x,y,1);down=true;
 if(CFG.modo!=="hold")setTimeout(function(){if(down){fire("pointerup",x,y,0);down=false;}},90);
}
/* ---- começar: clica o caminho sem câmera do próprio jogo ---- */
function visible(b){var r=b.getBoundingClientRect(),s=getComputedStyle(b);
 return r.width>0&&r.height>0&&s.display!=="none"&&s.visibility!=="hidden"&&!b.disabled;}
function clickBest(){
 var btns=[].slice.call(document.querySelectorAll("button,[role=button],a")).filter(visible)
  .filter(function(b){return !b.closest("#rdmPhoneLobby")&&b.id!=="rdmPhoneBtn";});
 var txt=function(b){return (b.textContent||"").replace(/\s+/g," ").trim();};
 var bad=/câmera|camera|celular|painel|host|voltar|ajuda|ranking|como jogar|lente|frontal|traseira|som|tela cheia/i;
 var prefs=[/sem câmera|sem camera|teste sem|testar sem|modo teste/i,
            /tô pronto|to pronto|começar|comecar|iniciar|jogar|start|pronto/i,
            /continuar|ok|entendi/i];
 for(var p=0;p<prefs.length;p++)for(var i=0;i<btns.length;i++){
  var t=txt(btns[i]);if(prefs[p].test(t)&&!(p>0&&bad.test(t))){btns[i].click();return t;}}
 return null;
}
$("rdmPhoneStart").addEventListener("click",function(){
 lobby.classList.remove("on");started=true;cursor.style.display="block";hideBtn();
 var n=0;(function step(){if(n++>=7)return;var t=clickBest();
  if(t){setTimeout(step,750);return;}
  /* menu desenhado no canvas (Ninja/Bateria/Quebra/Surf): cliques
     nas posições do modo sem câmera + modo de jogo, por orientação */
  var seq=(innerWidth>innerHeight?CFG.canvasStartLand:CFG.canvasStartPort)||CFG.canvasStart||[];
  seq.forEach(function(pt,i){setTimeout(function(){
   var x=pt[0]*innerWidth,y=pt[1]*innerHeight;
   fire("pointerdown",x,y,1);
   setTimeout(function(){fire("pointerup",x,y,0);},80);},i*900);});
 })();});
$("rdmPhoneCalib").addEventListener("click",function(){if(ctl){ctl.calibrate();status("◎ Centro recalibrado: próximo movimento vira o meio da tela.","ok");}});
$("rdmPhoneRetry").addEventListener("click",openLobby);
$("rdmPhoneBack").addEventListener("click",function(){lobby.classList.remove("on");stop();started=false;cursor.style.display="none";showBtn();});
/* botão de entrada junto do LIGAR CÂMERA (ou flutuante) */
var btnOculto=false,btnTimer=null;
function hideBtn(){btnOculto=true;var b=$("rdmPhoneBtn");if(b)b.classList.add("oculto");}
function showBtn(){btnOculto=false;var b=$("rdmPhoneBtn");if(b)b.classList.remove("oculto");}
function mount(){
 if($("rdmPhoneBtn"))return;
 var b=el("button",null,"📱 Controle");b.id="rdmPhoneBtn";b.type="button";
 b.title="Jogar com celular como controle";
 b.addEventListener("click",openLobby);
 document.body.appendChild(b);
 /* some durante o jogo: começou (celular, câmera, teste, jogar) esconde;
    encostar o mouse/dedo no cantinho inferior esquerdo traz de volta */
 document.addEventListener("click",function(e){
  var t=e.target.closest?e.target.closest("button"):null;
  if(t&&t.id!=="rdmPhoneBtn"&&/começar|comecar|iniciar|jogar|modo teste|ligar câmera|ligar camera|continuar|tô pronto|to pronto/i.test(t.textContent||""))
   setTimeout(hideBtn,350);},true);
 document.addEventListener("pointermove",function(e){
  if(btnOculto&&e.clientX<64&&e.clientY>innerHeight-64){showBtn();
   clearTimeout(btnTimer);btnTimer=setTimeout(function(){if(started)hideBtn();},4000);}},true);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
setTimeout(mount,1200);
window.RDMPhoneBridge={open:openLobby,_test:{onState:onState,onShoot:onShoot,clickBest:clickBest,
 setStarted:function(v){started=v;},state:function(){return{px:px,py:py,force:force(),started:started};}}};
})();
