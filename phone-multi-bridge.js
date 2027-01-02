/* phone-multi-bridge.js v1.1 — multiplayer misto P1/P2 (Rafael 2027-01-02).
   Cada jogador escolhe a fonte: 📱 controle (QR próprio), 📷 câmera do
   celular (QR próprio), webcam local (só P1) ou máquina/ninguém (P2).
   Misturas livres: controle+controle, câmera+câmera, webcam+celular,
   controle+câmera. 1 câmera só = jogo intacto (stream direto).
   2 câmeras = imagem composta lado a lado (P1 esquerda 🔵, P2 direita 🔴)
   entregue ao jogo no lugar da webcam: o rastreamento 2P que já separa
   por lado enxerga cada pessoa na sua metade, sem trocar identidade.
   Config do jogo: window.RDM_MULTI={slug,nome,acao,onStart,onState,onShoot}
   onState(jogador 1|2,{pointer,payload}) · onShoot(jogador) ·
   onStart({fontes:['controle','camera'],cameras:2}) */
(function(){"use strict";
if(window.RDMMulti)return;
var CFG=window.RDM_MULTI||{}; if(!CFG.slug)return;
var CORE="https://462juvino.github.io/camera-core.js?v=3";
var CTRL="https://462juvino.github.io/controle-celular.html";
var CAMPAGE="https://462juvino.github.io/camera-celular.html";
var CDNS=["https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
 "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js"];
var CORES=["#38bdf8","#fb7185"], NOMES=["🔵 JOGADOR 1","🔴 JOGADOR 2"];
function novoJogador(i){return{idx:i,fonte:i===0?"controle":"controle",pronto:false,
 conectado:false,pointer:{x:.5,y:.5},payload:null,stream:null,ctl:null,transport:null,
 peer:null,call:null,sala:"",ultimo:0};}
var J=[novoJogador(0),novoJogador(1)];
var ativo=false,compCanvas=null,compCtx=null,compStream=null,compTimer=null,localStream=null;
function el(t,css,html){var e=document.createElement(t);if(css)e.style.cssText=css;if(html!=null)e.innerHTML=html;return e;}
var css="#rdmMultiBtn{position:fixed;left:calc(max(28px,env(safe-area-inset-left)) + 158px);bottom:max(28px,env(safe-area-inset-bottom));z-index:99970;font:inherit;font-size:clamp(13px,1.4vw,17px);font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:9px 15px;white-space:nowrap;max-width:42vw;background:rgba(124,58,237,.92);color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.35);transition:opacity .3s}#rdmMultiBtn.oculto{opacity:0;pointer-events:none}@media(max-width:680px){#rdmMultiBtn{left:max(20px,env(safe-area-inset-left));bottom:calc(max(20px,env(safe-area-inset-bottom)) + 52px)}}"+
"#rdmMultiLobby{position:fixed;inset:0;z-index:99996;display:none;place-items:center;background:rgba(8,6,24,.78);backdrop-filter:blur(3px);font-family:system-ui,sans-serif}"+
"#rdmMultiLobby.on{display:grid}#rdmMultiCard{background:#14102e;color:#f1efff;border:2px solid #a78bfa;border-radius:24px;padding:18px;width:min(96vw,760px);max-height:96vh;overflow:auto;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.5)}"+
"#rdmMultiCard h2{margin:0 0 4px;font-size:24px}#rdmMultiCard p{line-height:1.4;color:#c9c2f5;margin:6px 0}"+
".rdmMultiCols{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px}@media(max-width:560px){.rdmMultiCols{grid-template-columns:1fr}}"+
".rdmMultiCol{border:2px solid;border-radius:18px;padding:12px;background:rgba(255,255,255,.04)}"+
".rdmMultiCol h3{margin:0 0 8px;font-size:18px}.rdmMultiFontes{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}"+
".rdmMultiFontes button{font:inherit;font-size:13px;font-weight:900;border:2px solid rgba(255,255,255,.25);cursor:pointer;border-radius:999px;padding:8px 11px;background:rgba(255,255,255,.07);color:#e7e3ff}"+
".rdmMultiFontes button.sel{background:#fff;color:#14102e;border-color:#fff}"+
".rdmMultiQr{width:min(38vw,170px);border-radius:14px;background:#fff;padding:6px;margin-top:10px}"+
".rdmMultiCode{font-size:26px;font-weight:900;letter-spacing:.2em;color:#ffd23e}"+
".rdmMultiStatus{font-weight:800;min-height:40px;font-size:14px}.rdmMultiStatus.ok{color:#4ade80}.rdmMultiStatus.erro{color:#ffb3ab}"+
".rdmMultiPrev{width:100%;max-height:130px;object-fit:cover;border-radius:12px;background:#000;display:none;transform:scaleX(-1)}"+
".rdmMultiRow{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px}"+
".rdmMultiRow button{font:inherit;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:12px 18px;background:#2a2160;color:#e7e3ff}"+
"#rdmMultiStart{background:linear-gradient(180deg,#4ade80,#16a34a);color:#052e12;font-size:18px}#rdmMultiStart:disabled{opacity:.45}"+
"#rdmMultiLive{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:99971;display:none;font:inherit;font-size:11px;font-weight:900;border:0;cursor:pointer;border-radius:999px;padding:5px 10px;background:rgba(124,58,237,.92);color:#fff}";
var style=el("style",null,css);document.head.appendChild(style);
var lobby=el("div");lobby.id="rdmMultiLobby";
function coluna(i){
 var fontes=i===0?[["controle","📱 Controle"],["camera","📷 Câmera celular"],["webcam","🎥 Webcam daqui"]]
                  :[["controle","📱 Controle"],["camera","📷 Câmera celular"],["maquina","🤖 Máquina"]];
 return '<div class="rdmMultiCol" style="border-color:'+CORES[i]+'"><h3 style="color:'+CORES[i]+'">'+NOMES[i]+'</h3>'+
  '<div class="rdmMultiFontes" id="rdmMultiFontes'+i+'">'+fontes.map(function(f){
   return '<button type="button" data-fonte="'+f[0]+'">'+f[1]+'</button>';}).join("")+'</div>'+
  '<img class="rdmMultiQr" id="rdmMultiQr'+i+'" alt="QR do jogador '+(i+1)+'">'+
  '<div class="rdmMultiCode" id="rdmMultiCode'+i+'">······</div>'+
  '<video class="rdmMultiPrev" id="rdmMultiPrev'+i+'" autoplay playsinline muted></video>'+
  '<p class="rdmMultiStatus" id="rdmMultiStatus'+i+'"></p></div>';}
lobby.innerHTML='<div id="rdmMultiCard"><h2>👥 Multiplayer — cada um no seu celular</h2>'+
 '<p>Cada jogador escaneia <b>o seu QR</b>: controle ou câmera, pode misturar. '+
 'Duas câmeras viram uma imagem só, 🔵 esquerda e 🔴 direita.</p>'+
 '<div class="rdmMultiCols">'+coluna(0)+coluna(1)+'</div>'+
 '<div class="rdmMultiRow"><button id="rdmMultiStart" disabled>▶ Começar 2 jogadores</button></div>'+
 '<div class="rdmMultiRow"><button id="rdmMultiRetry">🔁 Novas salas</button>'+
 '<button id="rdmMultiBack">↩️ Voltar</button></div></div>';
document.body.appendChild(lobby);
var live=el("button",null,"👥 multiplayer");live.id="rdmMultiLive";live.type="button";
live.title="Multiplayer ativo — toca pra gerenciar";document.body.appendChild(live);
var $=function(id){return document.getElementById(id);};
function status(i,m,c){var s=$("rdmMultiStatus"+i);if(s){s.textContent=m;s.className="rdmMultiStatus "+(c||"");}atualizaStart();}
function loadScript(src){return new Promise(function(res,rej){var s=document.createElement("script");s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
function loadPeer(i){if(window.Peer)return Promise.resolve();
 if(i>=CDNS.length)return Promise.reject(new Error("Conexão não baixou — confere a internet desta tela."));
 return loadScript(CDNS[i]).then(function(){if(!window.Peer)throw 0;}).catch(function(){return loadPeer(i+1);});}
function newCode(){var a="ABCDEFGHJKMNPQRSTUVWXYZ23456789",s="";
 for(var k=0;k<6;k++)s+=a[Math.floor(Math.random()*a.length)];return s;}
function qr(img,url){img.style.display="";img.onerror=function(){img.onerror=null;
 img.src="https://quickchart.io/qr?size=240&margin=8&text="+encodeURIComponent(url);};
 img.src="https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data="+encodeURIComponent(url);}
function atualizaStart(){
 var ok=J.every(function(j){return j.pronto;});
 var b=$("rdmMultiStart");if(b)b.disabled=!ok;}
function paraJogador(j){
 if(j.ctl){try{j.ctl.stop();}catch(e){}j.ctl=null;}
 if(j.transport){try{j.transport.close();}catch(e){}j.transport=null;}
 if(j.call){try{j.call.close();}catch(e){}j.call=null;}
 if(j.peer){try{j.peer.destroy();}catch(e){}j.peer=null;}
 j.stream=null;j.pronto=false;j.conectado=false;
 var v=$("rdmMultiPrev"+j.idx);if(v){v.style.display="none";v.srcObject=null;}}
function marcaFontes(){J.forEach(function(j){
 var box=$("rdmMultiFontes"+j.idx);if(!box)return;
 [].forEach.call(box.querySelectorAll("button"),function(b){
  b.classList.toggle("sel",b.getAttribute("data-fonte")===j.fonte);});});}
function prepara(i){
 var j=J[i];paraJogador(j);marcaFontes();
 var img=$("rdmMultiQr"+i),code=$("rdmMultiCode"+i);
 if(j.fonte==="maquina"){img.style.display="none";code.textContent="🤖";
  j.pronto=true;status(i,"Máquina joga no lugar do jogador 2.","ok");return;}
 if(j.fonte==="webcam"){img.style.display="none";code.textContent="🎥";
  j.pronto=true;status(i,"Webcam desta tela — permissão só ao começar.","ok");return;}
 status(i,"Preparando a sala…");code.textContent="······";
 var jobs=[];if(!window.CameraCore)jobs.push(loadScript(CORE));jobs.push(loadPeer(0));
 Promise.all(jobs).then(function(){
  if(J[i]!==j||lobby.classList.contains("on")===false&&!ativo)return;
  if(j.fonte==="controle"){
   if(!window.CameraCore||!CameraCore.PhoneController)throw new Error("camera-core não carregou.");
   j.transport=CameraCore.createPeerTransport({role:"host",onStatus:function(est,det){
    if(est==="aguardando")status(i,"⏳ Escaneia o QR e toca em Ativar sensor…");
    else if(est==="conectado"){j.conectado=true;status(i,"✅ Conectado! Ativa o sensor ou usa o dedo…","ok");}
    else if(est==="desconectado"){j.conectado=false;j.pronto=false;status(i,"⚠️ Desconectou — recarrega a página do controle.","erro");}
    else if(est==="erro"){j.pronto=false;
     if(det&&det.code==="SALA_OCUPADA"){status(i,"Sala ocupada — gerando outra…");setTimeout(function(){prepara(i);},400);return;}
     status(i,"❌ "+((det&&det.message)||"Conexão falhou."),"erro");}}});
   j.ctl=new CameraCore.PhoneController({transport:j.transport,
    baseUrl:CTRL+"?jogo="+encodeURIComponent(CFG.slug)+"&p="+(i+1)+"&v=3",
    rangeDeg:CFG.rangeDeg||46,
    onShoot:function(){if(CFG.onShoot)CFG.onShoot(i+1);else defShoot(i);
     document.dispatchEvent(new CustomEvent("rdm-multi-shoot",{detail:{jogador:i+1}}));},
    onState:function(st){j.pointer=st.pointer;j.payload=st.payload;j.ultimo=Date.now();
     if(!j.pronto){j.pronto=true;status(i,"✅ Controle respondendo!","ok");}
     if(CFG.onState)CFG.onState(i+1,st);else defState(i,st);
     document.dispatchEvent(new CustomEvent("rdm-multi-state",{detail:{jogador:i+1,state:st}}));},
    onError:function(e){status(i,"❌ "+(e&&e.message||e),"erro");}});
   j.sala=j.ctl.sala;code.textContent=j.sala;qr(img,j.ctl.url);j.ctl.start();
  }else{ /* câmera do celular */
   j.sala=newCode();
   j.peer=new Peer("rdm-cam-"+j.sala.toLowerCase(),{debug:0});
   j.peer.on("open",function(){code.textContent=j.sala;
    qr(img,CAMPAGE+"?sala="+j.sala+"&p="+(i+1));
    status(i,"⏳ Escaneia o QR e liga a câmera no celular…");});
   j.peer.on("call",function(c){if(j.call)try{j.call.close();}catch(e){}
    j.call=c;c.answer();
    c.on("stream",function(s){j.stream=s;j.pronto=true;j.conectado=true;
     var v=$("rdmMultiPrev"+i);v.srcObject=s;v.style.display="block";
     status(i,"✅ Câmera ao vivo! Apoia o celular apontando pra você.","ok");
     s.getTracks().forEach(function(t){t.addEventListener("ended",function(){
      j.stream=null;j.pronto=false;status(i,"⚠️ Câmera parou — liga de novo lá, sem novo QR.","erro");});});});
    c.on("close",function(){j.stream=null;j.pronto=false;
     status(i,"⚠️ Câmera desconectou.","erro");});});
   j.peer.on("error",function(e){
    if(e&&e.type==="unavailable-id"){paraJogador(j);setTimeout(function(){prepara(i);},350);return;}
    status(i,"❌ Conexão falhou ("+((e&&e.type)||e)+"). Novas salas pra tentar.","erro");});
   j.peer.on("disconnected",function(){try{j.peer.reconnect();}catch(e){}});
  }
 }).catch(function(e){status(i,"❌ "+(e&&e.message||e),"erro");});
 atualizaStart();}
function openLobby(){lobby.classList.add("on");prepara(0);prepara(1);}
/* ---- imagem composta das câmeras ---- */
var md=navigator.mediaDevices,origGUM=null;
if(md&&md.getUserMedia&&!md.__rdmMulti){
 origGUM=md.getUserMedia.bind(md);md.__rdmMulti=true;
 md.getUserMedia=function(c){
  if(ativo&&(!c||c.video)){
   var cams=fontesCamera();
   if(cams.length===1&&cams[0].stream)
    return Promise.resolve(new MediaStream(cams[0].stream.getTracks().map(function(t){return t.clone();})));
   if(cams.length>=2)return Promise.resolve(streamComposta());
   if(cams.length===1&&cams[0].fonte==="webcam")return origGUM(c);
  }
  return origGUM(c);};}
function fontesCamera(){return J.filter(function(j){return j.fonte==="camera"||j.fonte==="webcam";});}
function videoDe(j){
 if(j._vid&&j._vid.srcObject===j.stream)return j._vid;
 var v=document.createElement("video");v.autoplay=true;v.playsInline=true;v.muted=true;
 v.srcObject=j.stream;v.play().catch(function(){});j._vid=v;return v;}
function desenhaCover(ctx,v,x,y,w,h){
 if(!v||!v.videoWidth){ctx.fillStyle="#111";ctx.fillRect(x,y,w,h);return;}
 var s=Math.max(w/v.videoWidth,h/v.videoHeight),dw=v.videoWidth*s,dh=v.videoHeight*s;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
 ctx.translate(x+w,y);ctx.scale(-1,1); /* espelho igual webcam frontal */
 ctx.drawImage(v,(w-dw)/2,(h-dh)/2,dw,dh);ctx.restore();}
function streamComposta(){
 if(compStream&&compStream.active)return compStream;
 compCanvas=document.createElement("canvas");compCanvas.width=960;compCanvas.height=540;
 compCtx=compCanvas.getContext("2d");
 var passo=function(){
  var cams=fontesCamera();
  cams.slice(0,2).forEach(function(j,k){
   desenhaCover(compCtx,j.stream?videoDe(j):null,k*480,0,480,540);
   compCtx.fillStyle=CORES[j.idx];compCtx.font="900 30px system-ui";
   compCtx.fillText(k===0?"🔵 P1":"🔴 P2",k*480+16,42);});
  compCtx.fillStyle="#fff";compCtx.fillRect(478,0,4,540);};
 passo();clearInterval(compTimer);compTimer=setInterval(passo,33);
 compStream=compCanvas.captureStream(30);return compStream;}
function garanteWebcam(){
 var j=J[0];if(j.fonte!=="webcam"||j.stream)return Promise.resolve();
 if(!origGUM)return Promise.reject(new Error("Sem webcam neste navegador."));
 return origGUM({video:{width:{ideal:640},height:{ideal:480},facingMode:{ideal:"user"}},audio:false})
  .then(function(s){j.stream=s;localStream=s;});}

/* ---- comportamento padrão (jogos sem onState próprio) ----
   P1/P2 controle viram ponteiros reais com pointerId próprio;
   modo keys: P1 setas+espaço, P2 WASD+Enter. */
var defDown=[false,false],defKeys=[{},{}];
function defFire(i,type,x,y,buttons){
 var t=document.elementFromPoint(x,y)||document.body;
 var o={bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,buttons:buttons||0,
  pointerId:91+i,pointerType:"touch",isPrimary:i===0};
 try{t.dispatchEvent(new PointerEvent(type,o));}catch(e){}
 var mt={pointermove:"mousemove",pointerdown:"mousedown",pointerup:"mouseup"}[type];
 if(mt&&i===0)t.dispatchEvent(new MouseEvent(mt,o));
 if(t.tagName!=="CANVAS"&&t.tagName!=="BUTTON"&&t.tagName!=="A"){
  var cvs=[].slice.call(document.querySelectorAll("canvas")).sort(function(a,b){return b.width*b.height-a.width*a.height;})[0];
  if(cvs){try{cvs.dispatchEvent(new PointerEvent(type,o));}catch(e){}
   if(mt&&i===0)cvs.dispatchEvent(new MouseEvent(mt,o));}}}
function defKey(i,code,downK){
 if(!!defKeys[i][code]===downK)return;defKeys[i][code]=downK;
 var k=code==="Space"?" ":code==="Enter"?"Enter":code.length===4?code.slice(3).toLowerCase():code;
 [document,window].forEach(function(alvo){
  alvo.dispatchEvent(new KeyboardEvent(downK?"keydown":"keyup",{key:k,code:code,bubbles:true,cancelable:true}));});}
function defState(i,st){
 if(!ativo)return;
 var x=st.pointer.x*innerWidth,y=st.pointer.y*innerHeight;
 defFire(i,"pointermove",x,y,defDown[i]?1:0);
 if(CFG.modo==="swipe"&&!defDown[i]){defFire(i,"pointerdown",x,y,1);defDown[i]=true;}
 if(CFG.modo==="keys"){
  var m=i===0?["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"]:["KeyA","KeyD","KeyW","KeyS"];
  defKey(i,m[0],st.pointer.x<.38);defKey(i,m[1],st.pointer.x>.62);
  defKey(i,m[2],st.pointer.y<.34);defKey(i,m[3],st.pointer.y>.72);}
 var pl=st.payload||{},up=(pl.sess||"")+"|"+pl.shootUpSeq;
 if(typeof pl.shootUpSeq==="number"&&pl.shootUpSeq>0&&up!==defState["u"+i]){
  defState["u"+i]=up;
  if(defDown[i]&&CFG.modo!=="swipe"){defFire(i,"pointerup",x,y,0);defDown[i]=false;}
  if(CFG.modo==="keys")defKey(i,i===0?"Space":"Enter",false);}}
function defShoot(i){
 var j=J[i],x=j.pointer.x*innerWidth,y=j.pointer.y*innerHeight;
 if(!ativo){defFire(i,"pointerdown",x,y,1);
  setTimeout(function(){defFire(i,"pointerup",x,y,0);
   var t=document.elementFromPoint(x,y);if(t&&t.click)t.click();},70);return;}
 if(CFG.modo==="keys"){var c=i===0?"Space":"Enter";defKey(i,c,true);
  setTimeout(function(){defKey(i,c,false);},120);return;}
 if(CFG.modo==="drag"){defFire(i,"pointerdown",x,y,1);var len=.45*innerHeight;
  for(var k=1;k<=6;k++)(function(k){setTimeout(function(){
   defFire(i,"pointermove",x,Math.max(0,y-len*k/6),1);
   if(k===6)defFire(i,"pointerup",x,Math.max(0,y-len),0);},k*28);})(k);return;}
 defFire(i,"pointerdown",x,y,1);defDown[i]=true;
 if(CFG.modo!=="hold")setTimeout(function(){
  if(defDown[i]){defFire(i,"pointerup",x,y,0);defDown[i]=false;}},90);}
function defStart(info){
 var btns=[].slice.call(document.querySelectorAll("button,[role=button],a"))
  .filter(function(b){return !b.closest("#rdmMultiLobby")&&b.id!=="rdmMultiBtn"&&!b.disabled;});
 var clica=function(re){var b=btns.filter(function(x){return re.test(x.textContent||"");})[0];
  if(b){b.click();return true;}return false;};
 var seq=[];
 if(info.fontes[1]!=="maquina")seq.push(/2 jogadores|dois jogadores|duo|família|familia/i);
 if(info.cameras>0)seq.push(/ligar câmera|ligar camera/i);
 else seq.push(/sem câmera|sem camera|modo teste|testar sem/i);
 seq.push(/tô pronto|to pronto|começar|comecar|iniciar|jogar/i);
 var n=0;(function passo(){if(n>=seq.length)return;
  if(clica(seq[n])){n++;setTimeout(passo,800);}else{n++;passo();}})();}
function comecar(){
 garanteWebcam().then(function(){
  ativo=true;lobby.classList.remove("on");hideBtn();live.style.display="block";
  var info={fontes:[J[0].fonte,J[1].fonte],cameras:fontesCamera().length};
  document.dispatchEvent(new CustomEvent("rdm-multi-start",{detail:info}));
  if(CFG.onStart)CFG.onStart(info);
  else defStart(info);
 }).catch(function(e){status(0,"❌ Webcam: "+(e&&e.message||e),"erro");});}
function parar(){ativo=false;live.style.display="none";
 clearInterval(compTimer);compTimer=null;
 if(compStream){compStream.getTracks().forEach(function(t){t.stop();});compStream=null;}
 J.forEach(paraJogador);showBtn();}
J.forEach(function(j,i){
 var box=$("rdmMultiFontes"+i);
 box.addEventListener("click",function(e){
  var b=e.target.closest?e.target.closest("button[data-fonte]"):null;if(!b)return;
  j.fonte=b.getAttribute("data-fonte");prepara(i);});});
$("rdmMultiStart").addEventListener("click",comecar);
$("rdmMultiRetry").addEventListener("click",function(){prepara(0);prepara(1);});
$("rdmMultiBack").addEventListener("click",function(){lobby.classList.remove("on");
 if(!ativo){J.forEach(paraJogador);}showBtn();});
live.addEventListener("click",openLobby);
var btnOculto=false;
function hideBtn(){btnOculto=true;var b=$("rdmMultiBtn");if(b)b.classList.add("oculto");}
function showBtn(){btnOculto=false;var b=$("rdmMultiBtn");if(b)b.classList.remove("oculto");}
function mount(){
 if($("rdmMultiBtn"))return;
 var b=el("button",null,"👥 2P celular");b.id="rdmMultiBtn";b.type="button";
 b.title="Multiplayer: cada jogador com seu celular (controle ou câmera)";
 b.addEventListener("click",openLobby);document.body.appendChild(b);
 document.addEventListener("click",function(e){
  var t=e.target.closest?e.target.closest("button"):null;
  if(t&&t.id!=="rdmMultiBtn"&&/começar|comecar|iniciar|jogar|modo teste|ligar câmera|ligar camera|continuar|tô pronto|to pronto/i.test(t.textContent||""))
   setTimeout(hideBtn,350);},true);
 document.addEventListener("pointermove",function(e){
  if(btnOculto&&e.clientX<340&&e.clientY>innerHeight-120){
   showBtn();setTimeout(function(){if(ativo)hideBtn();},4000);}},true);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
setTimeout(mount,1200);
window.RDMMulti={open:openLobby,stop:parar,jogadores:J,
 _test:{state:function(){return{ativo:ativo,fontes:[J[0].fonte,J[1].fonte],
   prontos:[J[0].pronto,J[1].pronto]};},
  simula:function(i,pointer,payload){var j=J[i-1];j.pointer=pointer;j.payload=payload||{};j.pronto=true;
   if(CFG.onState)CFG.onState(i,{pointer:pointer,payload:payload||{}});},
  simulaShoot:function(i){if(CFG.onShoot)CFG.onShoot(i);},
  setFonte:function(i,f){J[i-1].fonte=f;marcaFontes();},
  composta:streamComposta}};
})();
