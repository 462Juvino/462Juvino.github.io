/* phone-unified-bridge.js — UM botão 📱 Usar celular, UM QR (Rafael 2027-01-02).
   O celular escaneia, escolhe Jogador 1/2 e Controle/Câmera; esta ponte
   prepara a sala certa na ponte multiplayer (solo = P2 máquina) e devolve
   ao celular a URL do controle/câmera. Botões antigos ficam escondidos;
   câmera local do jogo e LIVE intactos. */
(function(){"use strict";
if(window.RDMUnified)return;
var CFG=window.RDM_MULTI||window.RDM_PHONE||{}; if(!CFG.slug)return;
var PAGE="https://462juvino.github.io/celular.html";
var CTRL="https://462juvino.github.io/controle-celular.html";
var CAMPAGE="https://462juvino.github.io/camera-celular.html";
var CDNS=["https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js"];
function el(t,css,html){var e=document.createElement(t);if(css)e.style.cssText=css;if(html!=null)e.innerHTML=html;return e;}
var css="#rdmPhoneBtn,#rdmCamBtn,#rdmMultiBtn,#rdmPhoneLobby,#rdmCamLobby,#rdmMultiLobby{display:none!important}"+
"#rdmUniBtn{position:fixed;left:max(28px,env(safe-area-inset-left));bottom:max(28px,env(safe-area-inset-bottom));z-index:99975;font:inherit;font-size:clamp(14px,1.5vw,18px);font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:11px 18px;white-space:nowrap;background:linear-gradient(180deg,#38bdf8,#2563eb);color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.4);transition:opacity .3s}"+
"#rdmUniBtn.oculto{opacity:0;pointer-events:none}"+
"#rdmUniLobby{position:fixed;inset:0;z-index:99997;display:none;place-items:center;background:rgba(4,12,24,.78);backdrop-filter:blur(3px);font-family:system-ui,sans-serif}"+
"#rdmUniLobby.on{display:grid}#rdmUniCard{background:#0f2038;color:#eef6ff;border:2px solid #38bdf8;border-radius:24px;padding:20px;width:min(94vw,440px);max-height:96vh;overflow:auto;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.5)}"+
"#rdmUniCard h2{margin:0 0 6px;font-size:25px}#rdmUniCard p{line-height:1.45;color:#bcd6ee;margin:8px 0}"+
"#rdmUniQr{width:min(58vw,240px);border-radius:16px;background:#fff;padding:8px}"+
"#rdmUniCode{font-size:32px;font-weight:900;letter-spacing:.22em;color:#ffd23e}"+
".rdmUniSlot{font-weight:900;border-radius:14px;padding:10px;margin:8px 0;background:rgba(255,255,255,.06);border:2px solid rgba(255,255,255,.15)}"+
"#rdmUniStatus{font-weight:800;min-height:24px}#rdmUniStatus.ok{color:#4ade80}#rdmUniStatus.erro{color:#ffb3ab}"+
".rdmUniRow{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px}"+
".rdmUniRow button{font:inherit;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:12px 18px;background:#1c3a5c;color:#dcecfb}"+
"#rdmUniStart{background:linear-gradient(180deg,#4ade80,#16a34a);color:#052e12;font-size:18px}#rdmUniStart:disabled{opacity:.45}"+
"#rdmUniLive{position:fixed;top:max(14px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:99975;display:none;font:inherit;font-size:12px;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:6px 12px;background:rgba(37,99,235,.92);color:#fff}";
var style=el("style",null,css);document.head.appendChild(style);
var lobby=el("div");lobby.id="rdmUniLobby";
lobby.innerHTML='<div id="rdmUniCard"><h2>📱 Usar celular</h2>'+
 '<p>Escaneia <b>este QR</b> com cada celular.<br>Lá cada um escolhe <b>Jogador 1 ou 2</b> e <b>controle ou câmera</b>.</p>'+
 '<img id="rdmUniQr" alt="QR único do celular"><div id="rdmUniCode">······</div>'+
 '<div class="rdmUniSlot" id="rdmUniSlot0" style="border-color:#38bdf8">🔵 Jogador 1 — aguardando celular…</div>'+
 '<div class="rdmUniSlot" id="rdmUniSlot1" style="border-color:#fb7185">🔴 Jogador 2 — opcional (2 jogadores)</div>'+
 '<p id="rdmUniStatus">Preparando a sala…</p>'+
 '<div class="rdmUniRow"><button id="rdmUniStart" disabled>▶ Começar</button></div>'+
 '<div class="rdmUniRow"><button id="rdmUniRetry">🔁 Nova sala</button>'+
 '<button id="rdmUniBack">↩️ Voltar</button></div></div>';
document.body.appendChild(lobby);
var live=el("button",null,"📱 celular");live.id="rdmUniLive";live.type="button";
live.title="Celular conectado — toca pra gerenciar";document.body.appendChild(live);
var $=function(id){return document.getElementById(id);};
var peer=null,sala="",slots=[null,null],started=false,pollTimer=null;
function status(m,c){var s=$("rdmUniStatus");s.textContent=m;s.className=c||"";}
function loadScript(src){return new Promise(function(res,rej){var s=document.createElement("script");s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
function loadPeer(i){if(window.Peer)return Promise.resolve();
 if(i>=CDNS.length)return Promise.reject(new Error("Conexão não baixou — confere a internet desta tela."));
 return loadScript(CDNS[i]).then(function(){if(!window.Peer)throw 0;}).catch(function(){return loadPeer(i+1);});}
function newCode(){var a="ABCDEFGHJKMNPQRSTUVWXYZ23456789",s="";
 for(var k=0;k<6;k++)s+=a[Math.floor(Math.random()*a.length)];return s;}
function qr(url){var img=$("rdmUniQr");img.onerror=function(){img.onerror=null;
 img.src="https://quickchart.io/qr?size=260&margin=8&text="+encodeURIComponent(url);};
 img.src="https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data="+encodeURIComponent(url);}
function slotTxt(){
 var nomes=["🔵 Jogador 1","🔴 Jogador 2"];
 slots.forEach(function(s,i){var d=$("rdmUniSlot"+i);if(!d)return;
  d.textContent=s?nomes[i]+" — "+(s.modo==="camera"?"📷 câmera":"📱 controle")+" ✓"
   :(i===0?nomes[i]+" — aguardando celular…":nomes[i]+" — opcional (2 jogadores)");});}
function multiLobbyOn(){var l=$("rdmMultiLobby");if(l)l.classList.add("on");}
function clicaFonte(i,fonte){
 multiLobbyOn();
 var b=document.querySelector('#rdmMultiFontes'+i+' button[data-fonte="'+fonte+'"]');
 if(b)b.click();return !!b;}
function esperaCodigo(i,cb){
 var n=0;(function passo(){
  var c=$("rdmMultiCode"+i),code=c?c.textContent.trim():"";
  if(/^[A-Z0-9]{6}$/.test(code)){cb(code);return;}
  if(++n>60){cb(null);return;}
  setTimeout(passo,250);})();}
function trataEscolha(conn,d){
 var player=(d.player===2)?1:0,modo=d.modo==="camera"?"camera":"controle";
 slots[player]={modo:modo};slotTxt();
 var outro=slots[1-player];
 if(player===0&&!outro)clicaFonte(1,"maquina"); /* solo por enquanto */
 if(player===1&&!slots[0]){status("Jogador 2 entrou — falta o Jogador 1 escanear o mesmo QR.");}
 clicaFonte(player,modo);
 status("Preparando "+(player===0?"🔵 Jogador 1":"🔴 Jogador 2")+"…");
 esperaCodigo(player,function(code){
  if(!code){status("❌ Sala não abriu — toca em Nova sala e escaneia de novo.","erro");
   try{conn.send({erro:"sala"});}catch(e){}return;}
  var url=modo==="camera"
   ?CAMPAGE+"?sala="+code+"&p="+(player+1)
   :CTRL+"?jogo="+encodeURIComponent(CFG.slug)+"&p="+(player+1)+"&v=3&sala="+code;
  try{conn.send({url:url,player:player+1,modo:modo});}catch(e){}
  status("✅ "+(player===0?"Jogador 1":"Jogador 2")+" a caminho — ativa lá no celular. Começar libera quando responder.","ok");});}
function abreSala(){
 if(peer){try{peer.destroy();}catch(e){}peer=null;}
 sala=newCode();$("rdmUniCode").textContent="······";
 status("Preparando a sala…");
 loadPeer(0).then(function(){
  peer=new Peer("rdm-uni-"+sala.toLowerCase(),{debug:0});
  peer.on("open",function(){$("rdmUniCode").textContent=sala;
   qr(PAGE+"?jogo="+encodeURIComponent(CFG.slug)+"&sala="+sala);
   status("Escaneia o QR com o celular 👆");});
  peer.on("connection",function(conn){
   conn.on("data",function(d){if(d&&d.tipo==="escolha")trataEscolha(conn,d);});});
  peer.on("error",function(e){
   if(e&&e.type==="unavailable-id"){setTimeout(abreSala,350);return;}
   status("❌ Conexão falhou ("+((e&&e.type)||e)+"). Nova sala pra tentar.","erro");});
  peer.on("disconnected",function(){try{peer.reconnect();}catch(e){}});
 }).catch(function(e){status("❌ "+(e&&e.message||e),"erro");});}
function pollStart(){
 clearInterval(pollTimer);
 pollTimer=setInterval(function(){
  var m=$("rdmMultiStart"),b=$("rdmUniStart");
  if(m&&b)b.disabled=m.disabled;
  if(!lobby.classList.contains("on"))clearInterval(pollTimer);},400);}
function openLobby(){lobby.classList.add("on");slotTxt();pollStart();
 if(!peer)abreSala();}
function hideBtn(){var b=$("rdmUniBtn");if(b)b.classList.add("oculto");}
function showBtn(){var b=$("rdmUniBtn");if(b)b.classList.remove("oculto");}
$("rdmUniStart").addEventListener("click",function(){
 var m=$("rdmMultiStart");if(!m||m.disabled)return;
 started=true;lobby.classList.remove("on");hideBtn();live.style.display="block";
 m.click();});
$("rdmUniRetry").addEventListener("click",function(){slots=[null,null];slotTxt();abreSala();});
$("rdmUniBack").addEventListener("click",function(){lobby.classList.remove("on");});
live.addEventListener("click",openLobby);
/* esconde botões nativos de celular do menu (o unificado substitui) */
function escondeNativos(){
 [].forEach.call(document.querySelectorAll("button"),function(b){
  if(b.id==="rdmUniBtn"||b.id==="rdmUniLive")return;
  if(/jogar com celular|celular — sem câmera|celular - sem camera/i.test(b.textContent||""))
   b.style.display="none";});}
function mount(){
 if($("rdmUniBtn"))return;
 var b=el("button",null,"📱 Usar celular");b.id="rdmUniBtn";b.type="button";
 b.title="Celular como controle ou câmera — 1 ou 2 jogadores, um QR só";
 b.addEventListener("click",openLobby);document.body.appendChild(b);
 escondeNativos();setInterval(escondeNativos,1500);
 document.addEventListener("click",function(e){
  var t=e.target.closest?e.target.closest("button"):null;
  if(t&&t.id!=="rdmUniBtn"&&/começar|comecar|iniciar|jogar|modo teste|ligar câmera|ligar camera|continuar|tô pronto|to pronto/i.test(t.textContent||""))
   setTimeout(function(){if(!started)hideBtn();},350);},true);
 document.addEventListener("pointermove",function(e){
  if(e.clientX<90&&e.clientY>innerHeight-90)showBtn();},true);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
setTimeout(mount,1200);
window.RDMUnified={open:openLobby,_test:{state:function(){return{sala:sala,slots:slots,started:started};},
 escolha:trataEscolha}};
})();
