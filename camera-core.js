/* ============================================================
   camera-core.js — módulo compartilhado dos jogos de câmera
   do Rafael (15 normais + 15 LIVE). Puro e testável: nada de
   DOM/Firebase na carga do arquivo; quem usa injeta canvas,
   transporte etc. Funciona no navegador (window.CameraCore)
   e no Node (require) pros testes.

   Peças:
   - OneEuroFilter / OneEuroFilter2D — suaviza sem atrasar:
     parado tira a tremida, mexendo rápido acompanha 1:1.
   - palmCenter(landmarks) — centro da palma (21 pontos da mão).
   - HysteresisGate — limiar de abrir ≠ limiar de fechar
     (anti-piscar de gesto: punho, mão aberta, etc.).
   - IdentityLock2P — 2 jogadores (numPoses: 2): casa cada
     pose pelo centroide ombros+quadril com previsão de
     movimento; o lado de cada um trava na calibração e a
     identidade segue a PESSOA quando cruzam, não o lado.
   - Sparks — faíscas em canvas ao acertar/clicar.
   - createWithDelegateFallback — tenta WebGPU → GPU → CPU
     pro MediaPipe Tasks Vision, caindo sem quebrar.
   - PhoneController / PhoneSender — celular como controle
     (giroscópio + toque = atirar) com transporte plugável;
     createPeerTransport usa WebRTC via PeerJS cloud público
     (grátis, sem servidor nosso — o caminho em uso, porque as
     regras do Firebase bloquearam controleCelular com 401);
     createFirebaseTransport usa o RTDB existente via REST,
     createMemoryTransport serve pra teste/demo local.
   ============================================================ */
(function (global) {
  "use strict";

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }

  /* ---------------- One Euro ----------------
     minCutoff (Hz): corte com a mão parada — menor = mais liso
       parado, mas mais atraso ao começar a mexer.
     beta: quanto o corte sobe com a velocidade — ALTO = sem
       atraso perceptível mexendo (cursor de menu: 18–30).
     dCutoff (Hz): corte do filtro da velocidade (padrão 1;
       o Pula usa 4, resposta mais viva).
     Tempos em milissegundos (performance.now / Date.now). */
  function alphaFor(cutoffHz, dtSec) {
    var tau = 1 / (2 * Math.PI * cutoffHz);
    return 1 / (1 + tau / dtSec);
  }
  function OneEuroFilter(opts) {
    opts = opts || {};
    this.minCutoff = isNum(opts.minCutoff) ? opts.minCutoff : 1.0;
    this.beta = isNum(opts.beta) ? opts.beta : 0.0;
    this.dCutoff = isNum(opts.dCutoff) ? opts.dCutoff : 1.0;
    this.reset();
  }
  OneEuroFilter.prototype.reset = function (value, tMs) {
    this.x = isNum(value) ? value : null;   // último valor filtrado
    this.dx = 0;                            // velocidade filtrada (unid./s)
    this.t = isNum(tMs) ? tMs : null;
  };
  OneEuroFilter.prototype.filter = function (value, tMs) {
    if (!isNum(value)) return this.x;
    if (this.x === null || !isNum(tMs) || this.t === null || tMs <= this.t) {
      this.x = value; this.dx = 0;
      if (isNum(tMs)) this.t = tMs;
      return this.x;
    }
    var dt = Math.max(0.001, (tMs - this.t) / 1000);
    this.t = tMs;
    var rawDx = (value - this.x) / dt;
    this.dx += (rawDx - this.dx) * alphaFor(this.dCutoff, dt);
    var cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += (value - this.x) * alphaFor(cutoff, dt);
    return this.x;
  };

  function OneEuroFilter2D(opts) {
    this.fx = new OneEuroFilter(opts);
    this.fy = new OneEuroFilter(opts);
  }
  OneEuroFilter2D.prototype.reset = function (x, y, tMs) {
    this.fx.reset(x, tMs); this.fy.reset(y, tMs);
  };
  OneEuroFilter2D.prototype.filter = function (x, y, tMs) {
    return { x: this.fx.filter(x, tMs), y: this.fy.filter(y, tMs) };
  };

  /* ---------------- centro da palma ----------------
     Média de pulso (0) + bases dos 4 dedos (5, 9, 13, 17) dos
     21 landmarks do MediaPipe Hands — é o centro que o cursor
     usa (centro da palma = centro do cursor). Retorna null se
     faltar ponto. z só entra se todos tiverem z. */
  var PALM_IDX = [0, 5, 9, 13, 17];
  function palmCenter(landmarks) {
    if (!landmarks || landmarks.length < 21) return null;
    var sx = 0, sy = 0, sz = 0, hasZ = true;
    for (var i = 0; i < PALM_IDX.length; i++) {
      var p = landmarks[PALM_IDX[i]];
      if (!p || !isNum(p.x) || !isNum(p.y)) return null;
      sx += p.x; sy += p.y;
      if (isNum(p.z)) sz += p.z; else hasZ = false;
    }
    var n = PALM_IDX.length;
    var out = { x: sx / n, y: sy / n };
    if (hasZ) out.z = sz / n;
    return out;
  }

  /* ---------------- histerese ----------------
     Dois limiares diferentes: liga em `on`, só desliga em
     `off`; entre os dois, mantém o estado (não pisca).
     on > off: liga subindo (ex.: punho, score ≥ 0.70 liga,
       ≤ 0.40 desliga).
     on < off: liga descendo (ex.: mão aberta, distância
       ≤ 0.20 liga, ≥ 0.35 desliga). */
  function HysteresisGate(opts) {
    opts = opts || {};
    if (!isNum(opts.on) || !isNum(opts.off) || opts.on === opts.off)
      throw new Error("HysteresisGate: limiares on/off precisam ser números diferentes");
    this.on = opts.on; this.off = opts.off;
    this.rising = opts.on > opts.off;
    this.active = !!opts.initial;
    this.changed = false;
  }
  HysteresisGate.prototype.update = function (value) {
    this.changed = false;
    if (!isNum(value)) return this.active;
    var next = this.active;
    if (this.rising) {
      if (!this.active && value >= this.on) next = true;
      else if (this.active && value <= this.off) next = false;
    } else {
      if (!this.active && value <= this.on) next = true;
      else if (this.active && value >= this.off) next = false;
    }
    if (next !== this.active) { this.active = next; this.changed = true; }
    return this.active;
  };
  HysteresisGate.prototype.reset = function (active) {
    this.active = !!active; this.changed = false;
  };

  /* ---------------- identidade 2 jogadores ----------------
     Entrada: poses do Tasks Vision (numPoses: 2), cada pose é
     array de landmarks (33) ou { landmarks: [...] }.
     Centroide = média ombros (11, 12) + quadril (23, 24);
     se faltar quadril, usa só os ombros.
     calibrate(poses): trava quem é quem pelo lado na tela —
       slot 0 = pessoa à esquerda, slot 1 = à direita
       (lado gravado em slot.side: "left"/"right").
     update(poses, tMs): casa as poses aos slots pelo menor
       custo total (as 2 permutações) usando posição prevista
       (centroide + velocidade × dt) — cruzando de lado, cada
       slot segue a sua pessoa. Pose longe demais de qualquer
       slot (> maxJump) não rouba identidade: slot fica null
       e conta missed. Retorna [{pose, centroid, side, missed}
       | null, ...] sempre com 2 posições. */
  var TORSO_IDX = [11, 12, 23, 24];
  function poseLandmarks(pose) {
    if (!pose) return null;
    if (Array.isArray(pose)) return pose;
    if (Array.isArray(pose.landmarks)) return pose.landmarks;
    return null;
  }
  function torsoCentroid(pose) {
    var lm = poseLandmarks(pose);
    if (!lm || lm.length < 13) return null;
    var sx = 0, sy = 0, n = 0;
    for (var i = 0; i < TORSO_IDX.length; i++) {
      var p = lm[TORSO_IDX[i]];
      if (p && isNum(p.x) && isNum(p.y) &&
          (p.visibility === undefined || p.visibility > 0.3)) {
        sx += p.x; sy += p.y; n++;
      }
    }
    if (n < 2) return null;
    return { x: sx / n, y: sy / n };
  }
  function IdentityLock2P(opts) {
    opts = opts || {};
    this.maxJump = isNum(opts.maxJump) ? opts.maxJump : 0.45;
    this.velSmooth = isNum(opts.velSmooth) ? opts.velSmooth : 0.5;
    this.slots = [null, null];
    this.calibrated = false;
  }
  IdentityLock2P.prototype.calibrate = function (poses) {
    var found = [];
    (poses || []).forEach(function (pose) {
      var c = torsoCentroid(pose);
      if (c) found.push({ pose: pose, centroid: c });
    });
    found.sort(function (a, b) { return a.centroid.x - b.centroid.x; });
    this.slots = [0, 1].map(function (i) {
      var f = found[i];
      return f ? {
        side: i === 0 ? "left" : "right",
        centroid: f.centroid, vx: 0, vy: 0, t: null, missed: 0
      } : null;
    });
    this.calibrated = !!(this.slots[0] && this.slots[1]);
    return this.calibrated;
  };
  IdentityLock2P.prototype.update = function (poses, tMs) {
    var self = this;
    var found = [];
    (poses || []).slice(0, 2).forEach(function (pose) {
      var c = torsoCentroid(pose);
      if (c) found.push({ pose: pose, centroid: c });
    });
    if (!this.calibrated) {
      // sem calibração de 2: calibra se der; senão devolve cru
      if (found.length === 2) this.calibrate(poses);
      else return [found[0] ? { pose: found[0].pose, centroid: found[0].centroid, side: null, missed: 0 } : null, null];
    }
    function predicted(slot) {
      if (!slot || slot.t === null || !isNum(tMs)) return slot && slot.centroid;
      var dt = clamp((tMs - slot.t) / 1000, 0, 0.5);
      return { x: slot.centroid.x + slot.vx * dt, y: slot.centroid.y + slot.vy * dt };
    }
    function cost(slot, f) {
      if (!slot || !f) return 0;
      var p = predicted(slot);
      return Math.hypot(p.x - f.centroid.x, p.y - f.centroid.y);
    }
    // as duas permutações possíveis (identidade x trocado)
    var assign = [0, 1];
    if (found.length === 2) {
      var straight = cost(this.slots[0], found[0]) + cost(this.slots[1], found[1]);
      var swapped = cost(this.slots[0], found[1]) + cost(this.slots[1], found[0]);
      if (swapped < straight) assign = [1, 0];
    } else if (found.length === 1) {
      assign = cost(this.slots[0], found[0]) <= cost(this.slots[1], found[0])
        ? [0, -1] : [-1, 0];
    } else assign = [-1, -1];

    return this.slots.map(function (slot, i) {
      var f = assign[i] >= 0 ? found[assign[i]] : null;
      if (!slot) return null;
      if (!f || cost(slot, f) > self.maxJump) {
        slot.missed++;
        return null;
      }
      if (slot.t !== null && isNum(tMs) && tMs > slot.t) {
        var dt = (tMs - slot.t) / 1000;
        var ivx = (f.centroid.x - slot.centroid.x) / dt;
        var ivy = (f.centroid.y - slot.centroid.y) / dt;
        slot.vx += (ivx - slot.vx) * self.velSmooth;
        slot.vy += (ivy - slot.vy) * self.velSmooth;
      }
      slot.centroid = f.centroid;
      if (isNum(tMs)) slot.t = tMs;
      slot.missed = 0;
      return { pose: f.pose, centroid: f.centroid, side: slot.side, missed: 0 };
    });
  };

  /* ---------------- faíscas ----------------
     Partículas puras (testáveis sem canvas): burst/update.
     Com canvas, attach() roda o rAF só enquanto há partícula
     viva e limpa ao acabar — custo zero parado. */
  var SPARK_COLORS = ["#ffd23e", "#ff9f1c", "#ffffff", "#7ee0ff"];
  function Sparks(opts) {
    opts = opts || {};
    this.max = opts.max || 240;
    this.gravity = isNum(opts.gravity) ? opts.gravity : 900; // px/s²
    this.rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    this.particles = [];
    this.canvas = null; this.ctx = null; this.raf = 0; this.lastT = 0;
    if (opts.canvas) this.attach(opts.canvas);
  }
  Sparks.prototype.burst = function (x, y, opts) {
    opts = opts || {};
    var count = opts.count || 22;
    var colors = opts.colors || SPARK_COLORS;
    var speed = opts.speed || 340;      // px/s
    var life = opts.life || 520;        // ms
    var size = opts.size || 3.2;        // px
    for (var i = 0; i < count && this.particles.length < this.max; i++) {
      var ang = this.rng() * Math.PI * 2;
      var sp = speed * (0.25 + this.rng() * 0.95);
      this.particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - speed * 0.25,
        age: 0, life: life * (0.55 + this.rng() * 0.8),
        size: size * (0.5 + this.rng()),
        color: colors[(this.rng() * colors.length) | 0]
      });
    }
    this._kick();
    return this.particles.length;
  };
  Sparks.prototype.update = function (dtMs) {
    var dt = Math.min(50, Math.max(0, dtMs)) / 1000;
    var alive = [];
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      p.age += dtMs;
      if (p.age >= p.life) continue;
      p.vy += this.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      alive.push(p);
    }
    this.particles = alive;
    return alive.length;
  };
  Sparks.prototype.draw = function (ctx) {
    if (!ctx) return;
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var k = 1 - p.age / p.life;
      ctx.globalAlpha = Math.max(0, k);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.4, p.size * k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  Sparks.prototype.attach = function (canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext ? canvas.getContext("2d") : null;
    this._resize();
    return this;
  };
  Sparks.prototype._resize = function () {
    if (!this.canvas || typeof window === "undefined") return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  Sparks.prototype._kick = function () {
    if (!this.canvas || !this.ctx || this.raf ||
        typeof requestAnimationFrame === "undefined") return;
    var self = this;
    this._resize();
    this.lastT = 0;
    var frame = function (t) {
      var dt = self.lastT ? t - self.lastT : 16;
      self.lastT = t;
      self.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (self.update(dt) > 0) {
        self.draw(self.ctx);
        self.raf = requestAnimationFrame(frame);
      } else {
        self.raf = 0; self.lastT = 0;
      }
    };
    this.raf = requestAnimationFrame(frame);
  };
  Sparks.prototype.clear = function () {
    this.particles = [];
    if (this.ctx && typeof window !== "undefined")
      this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  };
  /* canvas de tela cheia por cima de tudo, sem roubar toque */
  Sparks.overlay = function (parent, zIndex) {
    var canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;" +
      "pointer-events:none;z-index:" + (zIndex || 9999);
    (parent || document.body).appendChild(canvas);
    return new Sparks({ canvas: canvas });
  };

  /* ---------------- delegate Tasks Vision ----------------
     Tenta na ordem (padrão WebGPU → GPU → CPU) e cai pro
     próximo se o runtime recusar — o jogo nunca quebra por
     delegate. `create(delegate)` é quem chama de verdade o
     PoseLandmarker/HandLandmarker.createFromOptions com
     { baseOptions: { delegate: delegate, modelAssetPath } }.
     Honesto: o Tasks Vision JS documenta "GPU"/"CPU"; se a
     versão em uso não aceitar "WEBGPU", ela rejeita e cai pra
     GPU sozinha — por isso a tentativa é segura. WebGPU sem
     navigator.gpu/adapter nem tenta (registra o motivo). */
  function probeWebGPU() {
    if (typeof navigator === "undefined" || !navigator.gpu)
      return Promise.resolve(false);
    return navigator.gpu.requestAdapter()
      .then(function (a) { return !!a; })
      .catch(function () { return false; });
  }
  function createWithDelegateFallback(create, opts) {
    opts = opts || {};
    var delegates = opts.delegates || ["WEBGPU", "GPU", "CPU"];
    var probe = typeof opts.probeWebGPU === "function" ? opts.probeWebGPU : probeWebGPU;
    var attempts = [];
    function tryNext(i) {
      if (i >= delegates.length) {
        var err = new Error("Nenhum delegate funcionou: " +
          attempts.map(function (a) { return a.delegate; }).join(", "));
        err.attempts = attempts;
        throw err;
      }
      var delegate = delegates[i];
      var go = function () {
        return Promise.resolve()
          .then(function () { return create(delegate); })
          .then(function (instance) {
            attempts.push({ delegate: delegate, ok: true });
            return { instance: instance, delegate: delegate, attempts: attempts };
          })
          .catch(function (e) {
            attempts.push({ delegate: delegate, ok: false,
              error: String(e && e.message || e) });
            return tryNext(i + 1);
          });
      };
      if (delegate === "WEBGPU") {
        return Promise.resolve(probe()).then(function (ok) {
          if (!ok) {
            attempts.push({ delegate: delegate, ok: false,
              error: "sem navigator.gpu/adapter neste aparelho" });
            return tryNext(i + 1);
          }
          return go();
        });
      }
      return go();
    }
    return tryNext(0);
  }

  /* ---------------- celular como controle ----------------
     Host (TV/PC): PhoneController gera sala/código, mostra QR
     e recebe {alpha,beta,gamma,shootSeq,calibSeq,ts}.
     Celular: PhoneSender manda o giroscópio e o toque.
     Transporte plugável: { send(sala, payload) -> Promise,
     subscribe(sala, onPayload, onError) -> unsubscribe }.
     Sem transporte, o padrão é memória (só mesma página). */
  var ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I/L
  function generateRoomCode(len, rng) {
    len = len || 6;
    var rand = typeof rng === "function" ? rng : null;
    var out = "";
    for (var i = 0; i < len; i++) {
      var r;
      if (rand) r = rand();
      else if (typeof crypto !== "undefined" && crypto.getRandomValues) {
        var buf = new Uint32Array(1);
        crypto.getRandomValues(buf);
        r = buf[0] / 4294967296;
      } else r = Math.random();
      out += ROOM_ALPHABET[Math.floor(r * ROOM_ALPHABET.length) % ROOM_ALPHABET.length];
    }
    return out;
  }
  function roomUrl(baseUrl, sala) {
    var sep = baseUrl.indexOf("?") >= 0 ? "&" : "?";
    return baseUrl + sep + "sala=" + encodeURIComponent(sala);
  }
  /* QR por API pública gratuita (sem chave). A URL da sala vai
     pra api.qrserver.com gerar a imagem — sala é código curto
     e descartável, sem dado pessoal. Quem não quiser, injeta
     qrRenderer próprio no PhoneController. */
  function qrImageUrl(url, size) {
    return "https://api.qrserver.com/v1/create-qr-code/?size=" +
      (size || 240) + "x" + (size || 240) + "&margin=8&data=" +
      encodeURIComponent(url);
  }
  function wrap180(deg) {
    var d = ((deg + 180) % 360 + 360) % 360 - 180;
    return d;
  }

  function createMemoryTransport() {
    var rooms = {};
    return {
      kind: "memory",
      send: function (sala, payload) {
        var r = rooms[sala] || (rooms[sala] = { state: {}, subs: [] });
        Object.assign(r.state, payload);
        var snap = Object.assign({}, r.state);
        r.subs.slice().forEach(function (cb) { cb(snap); });
        return Promise.resolve(snap);
      },
      subscribe: function (sala, onPayload) {
        var r = rooms[sala] || (rooms[sala] = { state: {}, subs: [] });
        r.subs.push(onPayload);
        if (Object.keys(r.state).length) onPayload(Object.assign({}, r.state));
        return function () {
          r.subs = r.subs.filter(function (cb) { return cb !== onPayload; });
        };
      }
    };
  }

  /* Transporte Firebase RTDB via REST (sem SDK, sem chave):
     send = PATCH em <path>/<sala>.json; subscribe = stream
     SSE do RTDB (EventSource) com fallback de polling.
     Se as regras do banco não liberarem escrita/leitura no
     caminho novo, o erro volta com code "PERMISSION_DENIED"
     e status 401/403 — quem chama mostra o bloqueio e pode
     trocar o transporte sem mudar o resto. */
  function createFirebaseTransport(opts) {
    opts = opts || {};
    if (!opts.databaseURL) throw new Error("createFirebaseTransport: falta databaseURL");
    var base = String(opts.databaseURL).replace(/\/+$/, "");
    var path = String(opts.path || "controleCelular").replace(/^\/+|\/+$/g, "");
    var fetchImpl = opts.fetchImpl ||
      (typeof fetch !== "undefined" ? fetch.bind(global) : null);
    var EventSourceImpl = opts.EventSourceImpl ||
      (typeof EventSource !== "undefined" ? EventSource : null);
    var pollMs = opts.pollMs || 250;
    function url(sala) {
      return base + "/" + path + "/" + encodeURIComponent(sala) + ".json";
    }
    function denied(status) {
      var e = new Error("Firebase bloqueou o caminho " + path +
        "/<sala> (HTTP " + status + "). As regras do RTDB precisam " +
        "liberar leitura/escrita nesse caminho novo.");
      e.code = "PERMISSION_DENIED"; e.status = status;
      return e;
    }
    return {
      kind: "firebase",
      path: path,
      send: function (sala, payload) {
        if (!fetchImpl) return Promise.reject(new Error("sem fetch neste ambiente"));
        return fetchImpl(url(sala), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }).then(function (res) {
          if (res.status === 401 || res.status === 403) throw denied(res.status);
          if (!res.ok) throw new Error("Firebase HTTP " + res.status);
          return res.json().catch(function () { return payload; });
        });
      },
      subscribe: function (sala, onPayload, onError) {
        var state = {}, closed = false;
        function emit(patch) {
          if (patch && typeof patch === "object") Object.assign(state, patch);
          onPayload(Object.assign({}, state));
        }
        if (EventSourceImpl) {
          var es = new EventSourceImpl(url(sala));
          es.addEventListener("put", function (ev) {
            try {
              var d = JSON.parse(ev.data);
              if (d && d.path === "/") { state = d.data || {}; onPayload(Object.assign({}, state)); }
              else if (d) { var p = {}; p[String(d.path).replace(/^\//, "")] = d.data; emit(p); }
            } catch (e) { /* evento parcial: ignora */ }
          });
          es.addEventListener("patch", function (ev) {
            try { var d = JSON.parse(ev.data); if (d) emit(d.data || {}); }
            catch (e) { /* ignora */ }
          });
          es.onerror = function () {
            // EventSource não expõe status: pode ser regra negando.
            if (!closed && onError) onError(denied(403));
          };
          return function () { closed = true; es.close(); };
        }
        var timer = setInterval(function () {
          if (closed || !fetchImpl) return;
          fetchImpl(url(sala)).then(function (res) {
            if (res.status === 401 || res.status === 403) throw denied(res.status);
            return res.json();
          }).then(function (data) { if (data) emit(data); })
            .catch(function (e) { if (!closed && onError) onError(e); });
        }, pollMs);
        return function () { closed = true; clearInterval(timer); };
      }
    };
  }

  /* Transporte WebRTC via PeerJS cloud público (grátis):
     o host (TV/PC) registra o peer id derivado da sala e
     aguarda; o celular conecta nesse id. Sinalização é do
     servidor público do PeerJS (0.peerjs.com) e os dados vão
     direto entre os aparelhos (WebRTC) — sem Firebase, sem
     servidor nosso. Precisa da lib peerjs carregada na página
     (window.Peer) ou injetada em opts.Peer (testes).
     opts: { role: "host"|"guest", prefix, Peer, onStatus,
             maxRetries, retryMs }
     onStatus(estado, detalhe): "aguardando" (host no ar,
     esperando o celular), "conectando", "aguardando-host"
     (celular tentando de novo), "conectado", "desconectado",
     "erro" (detalhe = Error com .code). Nada finge conexão:
     "conectado" só quando o canal de dados abre de verdade. */
  function peerIdForRoom(sala, prefix) {
    return (prefix || "rdm-ctrl-") +
      String(sala || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  function createPeerTransport(opts) {
    opts = opts || {};
    var role = opts.role === "host" ? "host" : "guest";
    var prefix = opts.prefix || "rdm-ctrl-";
    var maxRetries = isNum(opts.maxRetries) ? opts.maxRetries : 10;
    var retryMs = isNum(opts.retryMs) ? opts.retryMs : 2000;
    var onStatus = typeof opts.onStatus === "function" ? opts.onStatus : function () {};
    var peer = null, conn = null, sala = null, closed = false;
    var onPayload = null, onError = null, pending = null;
    var retries = 0, retryTimer = null, everConnected = false;

    function status(estado, detalhe) {
      try { onStatus(estado, detalhe); } catch (e) { /* status não quebra o transporte */ }
    }
    function fail(code, msg) {
      var e = new Error(msg); e.code = code;
      status("erro", e);
      if (onError) onError(e);
      return e;
    }
    function peerImpl() {
      return opts.Peer || (typeof global !== "undefined" ? global.Peer : null);
    }
    function wireConn(c) {
      conn = c;
      c.on("open", function () {
        retries = 0; everConnected = true;
        status("conectado", { sala: sala });
        if (pending) { var p = pending; pending = null; try { c.send(p); } catch (e) {} }
      });
      c.on("data", function (data) {
        if (onPayload && data && typeof data === "object") onPayload(data);
      });
      c.on("close", function () {
        if (conn === c) conn = null;
        if (!closed) status("desconectado", { sala: sala });
      });
      c.on("error", function (err) {
        if (!closed) fail("PEER_CONN_ERROR",
          "Erro no canal com o outro aparelho: " + (err && err.message || err));
      });
    }
    function guestConnect() {
      if (closed || !peer || peer.destroyed) return;
      status(retries ? "aguardando-host" : "conectando", { sala: sala, tentativa: retries + 1 });
      var c;
      try {
        c = peer.connect(peerIdForRoom(sala, prefix),
          { reliable: true, serialization: "json" });
      } catch (e) {
        fail("PEER_CONNECT_ERROR", "Não consegui iniciar a conexão: " + (e && e.message || e));
        return;
      }
      if (!c) { fail("PEER_CONNECT_ERROR", "O PeerJS não abriu a conexão."); return; }
      wireConn(c);
    }
    function ensurePeer() {
      if (peer && !peer.destroyed) return peer;
      var PeerImpl = peerImpl();
      if (!PeerImpl) {
        fail("PEERJS_MISSING",
          "A biblioteca PeerJS não carregou (CDN fora do ar ou sem internet).");
        return null;
      }
      try {
        peer = role === "host" ? new PeerImpl(peerIdForRoom(sala, prefix))
                               : new PeerImpl();
      } catch (e) {
        fail("PEER_INIT_ERROR", "Não consegui iniciar o PeerJS: " + (e && e.message || e));
        return null;
      }
      peer.on("open", function () {
        if (closed) return;
        if (role === "host") status("aguardando", { sala: sala });
        else guestConnect();
      });
      peer.on("connection", function (c) {
        if (role !== "host") { try { c.close(); } catch (e) {} return; }
        if (conn && conn.open) { try { c.close(); } catch (e) {} return; } // 1 celular por sala
        wireConn(c);
      });
      peer.on("disconnected", function () {
        // caiu do servidor de sinalização; canal já aberto segue vivo
        if (!closed && peer && !peer.destroyed) {
          try { peer.reconnect(); } catch (e) {}
        }
      });
      peer.on("error", function (err) {
        if (closed) return;
        var type = err && err.type;
        if (type === "unavailable-id") {
          fail("SALA_OCUPADA",
            "Essa sala já está aberta em outra tela. Fecha a outra ou gera um código novo.");
        } else if (type === "peer-unavailable" && role === "guest") {
          // host ainda não abriu (ou já fechou): tenta de novo um tempo
          if (conn) { try { conn.close(); } catch (e) {} conn = null; }
          if (retries < maxRetries) {
            retries++;
            status("aguardando-host", { sala: sala, tentativa: retries + 1 });
            clearTimeout(retryTimer);
            retryTimer = setTimeout(guestConnect, retryMs);
          } else {
            fail("HOST_NAO_ENCONTRADO",
              "Não achei a tela do jogo com esse código. Confere se o jogo está " +
              "aberto na tela do QR/código e se o código é o mesmo.");
          }
        } else if (type === "browser-incompatible") {
          fail("SEM_WEBRTC", "Este navegador não suporta WebRTC, então o controle não conecta aqui.");
        } else if (type === "network" || type === "server-error" || type === "socket-error" || type === "socket-closed") {
          fail("PEER_REDE",
            "Falha de rede com o servidor de conexão do PeerJS. Confere a internet dos dois aparelhos.");
        } else {
          fail("PEER_ERROR", "Erro de conexão (" + (type || (err && err.message) || err) + ").");
        }
      });
      return peer;
    }
    var api = {
      kind: "peerjs",
      role: role,
      /* guest: começa a conectar já (antes do 1º envio);
         host: registra a sala e aguarda o celular. */
      connect: function (room) {
        sala = String(room || "").toUpperCase();
        closed = false;
        ensurePeer();
        if (role === "guest" && peer && peer.open && !conn) guestConnect();
        return api;
      },
      send: function (room, payload) {
        if (room && String(room).toUpperCase() !== sala) api.connect(room);
        if (conn && conn.open) {
          try { conn.send(payload); }
          catch (e) { pending = Object.assign({}, pending, payload); }
        } else {
          // guarda o último estado pra entregar quando o canal abrir
          pending = Object.assign({}, pending, payload);
          if (!peer || peer.destroyed) ensurePeer();
          else if (role === "guest" && peer.open && !conn) guestConnect();
        }
        return Promise.resolve(payload);
      },
      subscribe: function (room, payloadCb, errorCb) {
        onPayload = payloadCb; onError = errorCb || null;
        api.connect(room);
        return function () { api.close(); };
      },
      isConnected: function () { return !!(conn && conn.open); },
      close: function () {
        closed = true;
        clearTimeout(retryTimer);
        if (conn) { try { conn.close(); } catch (e) {} conn = null; }
        if (peer) { try { peer.destroy(); } catch (e) {} peer = null; }
        pending = null;
      }
    };
    return api;
  }

  function PhoneController(opts) {
    opts = opts || {};
    this.transport = opts.transport || createMemoryTransport();
    this.baseUrl = opts.baseUrl || "controle-celular.html";
    this.sala = opts.sala || generateRoomCode(opts.codeLen);
    this.url = roomUrl(this.baseUrl, this.sala);
    this.rangeDeg = opts.rangeDeg || 50;  // graus p/ atravessar a tela
    this.invertX = !!opts.invertX;
    this.invertY = !!opts.invertY;
    this.qrRenderer = typeof opts.qrRenderer === "function" ? opts.qrRenderer : null;
    this.onState = opts.onState || function () {};
    this.onShoot = opts.onShoot || function () {};
    this.onError = opts.onError || function () {};
    this.pointer = { x: 0.5, y: 0.5 };
    this.connected = false;
    this.lastAt = 0;
    this._center = null;      // {alpha,beta} da calibração
    this._shootSeq = null;
    this._calibSeq = null;
    this._sess = null;
    this._unsub = null;
  }
  PhoneController.prototype.renderQR = function (el, size) {
    if (!el || typeof document === "undefined") return this.url;
    el.innerHTML = "";
    if (this.qrRenderer) { this.qrRenderer(el, this.url, this.sala); return this.url; }
    var img = document.createElement("img");
    img.alt = "QR pra abrir o controle no celular";
    img.width = img.height = size || 240;
    img.src = qrImageUrl(this.url, size);
    var code = document.createElement("div");
    code.textContent = "Sala: " + this.sala;
    el.appendChild(img); el.appendChild(code);
    return this.url;
  };
  PhoneController.prototype.calibrate = function () { this._center = null; };
  PhoneController.prototype.handlePayload = function (p, nowMs) {
    if (!p || typeof p !== "object") return;
    this.connected = true;
    this.lastAt = isNum(nowMs) ? nowMs : Date.now();
    if (p.sess && p.sess !== this._sess) {
      // pagina do celular recarregou: seqs voltam a 0; sem reset,
      // toque/calibracao novos ficavam abaixo do seq antigo e sumiam
      if (this._sess !== null) {
        this._center = null; this._shootSeq = null; this._calibSeq = null;
      }
      this._sess = p.sess;
    }
    if (isNum(p.calibSeq) &&
        (this._calibSeq === null || p.calibSeq > this._calibSeq)) {
      // seq só sobe: celular que reconectou recomeça do 0 e não
      // pode disparar calibração/toque fantasma no host
      if (this._calibSeq !== null) this._center = null; // próximo giro vira o centro
      this._calibSeq = p.calibSeq;
    }
    if (isNum(p.alpha) && isNum(p.beta)) {
      if (!this._center) this._center = { alpha: p.alpha, beta: p.beta };
      var dx = wrap180(p.alpha - this._center.alpha);
      var dy = p.beta - this._center.beta;
      // girar o celular pra direita diminui o alpha: x sobe com -dx.
      // levantar a ponta aumenta o beta: y (tela) desce com -dy.
      var x = 0.5 + (this.invertX ? dx : -dx) / this.rangeDeg;
      var y = 0.5 + (this.invertY ? dy : -dy) / this.rangeDeg;
      this.pointer = { x: clamp(x, 0, 1), y: clamp(y, 0, 1) };
    }
    if (isNum(p.shootSeq)) {
      if ((this._shootSeq !== null && p.shootSeq > this._shootSeq) ||
          (this._shootSeq === null && p.tap))
        this.onShoot({ x: this.pointer.x, y: this.pointer.y, seq: p.shootSeq });
      this._shootSeq = p.shootSeq;
    }
    this.onState({ pointer: this.pointer, payload: p, sala: this.sala });
  };
  PhoneController.prototype.isStale = function (nowMs, limitMs) {
    return !this.lastAt || (nowMs || Date.now()) - this.lastAt > (limitMs || 2000);
  };
  PhoneController.prototype.start = function () {
    var self = this;
    this.stop();
    this._unsub = this.transport.subscribe(this.sala,
      function (p) { self.handlePayload(p); },
      function (e) { self.onError(e); });
    return this;
  };
  PhoneController.prototype.stop = function () {
    if (this._unsub) { this._unsub(); this._unsub = null; }
  };

  function PhoneSender(opts) {
    opts = opts || {};
    if (!opts.sala) throw new Error("PhoneSender: falta a sala (?sala=)");
    this.transport = opts.transport || createMemoryTransport();
    this.sala = String(opts.sala).toUpperCase();
    this.shootSeq = 0;
    this.calibSeq = 0;
    this.sess = Math.random().toString(36).slice(2, 10);
    this._lastSent = 0;
    this.throttleMs = isNum(opts.throttleMs) ? opts.throttleMs : 50;
  }
  PhoneSender.prototype.sendOrientation = function (o, nowMs) {
    var now = isNum(nowMs) ? nowMs : Date.now();
    if (now - this._lastSent < this.throttleMs) return Promise.resolve(null);
    this._lastSent = now;
    return this.transport.send(this.sala, {
      alpha: o.alpha, beta: o.beta, gamma: o.gamma,
      shootSeq: this.shootSeq, calibSeq: this.calibSeq, sess: this.sess, tap: 0, ts: now
    });
  };
  PhoneSender.prototype.shoot = function () {
    this.shootSeq++;
    return this.transport.send(this.sala,
      { shootSeq: this.shootSeq, sess: this.sess, tap: 1, ts: Date.now() });
  };
  PhoneSender.prototype.calibrate = function () {
    this.calibSeq++;
    return this.transport.send(this.sala,
      { calibSeq: this.calibSeq, sess: this.sess, ts: Date.now() });
  };

  var CameraCore = {
    OneEuroFilter: OneEuroFilter,
    OneEuroFilter2D: OneEuroFilter2D,
    palmCenter: palmCenter,
    HysteresisGate: HysteresisGate,
    IdentityLock2P: IdentityLock2P,
    torsoCentroid: torsoCentroid,
    Sparks: Sparks,
    createWithDelegateFallback: createWithDelegateFallback,
    probeWebGPU: probeWebGPU,
    PhoneController: PhoneController,
    PhoneSender: PhoneSender,
    createMemoryTransport: createMemoryTransport,
    createFirebaseTransport: createFirebaseTransport,
    createPeerTransport: createPeerTransport,
    peerIdForRoom: peerIdForRoom,
    generateRoomCode: generateRoomCode,
    roomUrl: roomUrl,
    qrImageUrl: qrImageUrl,
    wrap180: wrap180
  };
  if (typeof module !== "undefined" && module.exports) module.exports = CameraCore;
  global.CameraCore = CameraCore;
})(typeof window !== "undefined" ? window : globalThis);
