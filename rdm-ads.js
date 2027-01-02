/* RDM Studio — propaganda leve (cantos + rodapé + pré-jogo)
   Regras do Rafael (2026-12-28):
   - Gratuito e Light (15 dias): propaganda leve, sem atrapalhar.
   - Pro (30 dias) e ADM: nenhuma propaganda (nem carrega o AdSense).
   - Dentro do jogo de live: nada na tela principal; só no Painel Host.
   - Ao sair do RDM pra um jogo em outro domínio (Cangaço Z,
     Eco Vínculo e os demais *.pages.dev): propaganda NESTA tela,
     em toda saída, com contagem de 5s liberando o botão
     "Continuar pro jogo" (pedido do Rafael em 2026-12-28: o bloco
     novo demorava a preencher e ele clicava sem ver propaganda).
     Nunca pedir clique no anúncio. Sem trava entre saídas: a de
     30 min fazia o segundo jogo abrir sem propaganda.
   - Equilíbrio (Rafael, 2026-12-31, print da caixa vazia): espera
     de 5s só quando o anúncio PREENCHE. Se em ~2,5s o Google não
     preencheu (unfilled/bloqueador), libera o botão na hora e a
     caixa vazia vira aviso da casa (Pro/Semana Grátis), sem buraco
     gigante. Rodapé/canto não preenchidos somem em vez de ficar
     "Publicidade" sobre nada. Sites pages.dev recusados no AdSense
     (painel-do-host, Pula) ficam sem caixa — propaganda só aqui no
     RDM, que está aprovado.
   - Caixa vazia de novo na TV (Rafael, 2027-01-02): o push do
     AdSense rodava ANTES da caixa entrar na página; com o script
     já carregado o pedido se perdia e o bloco nunca preenchia nem
     marcava unfilled. Agora o push só acontece com a caixa já no
     DOM, e sem sinal nenhum em ~6s a caixa vira aviso da casa
     mesmo assim (antes a vigia morria aos 2,5s e o buraco ficava).
   - NatalZou! igual a todos (Rafael, 2026-12-28): sair do RDM
     pra ele também passa pelo pré-jogo; lá dentro, rodapé
     pequeno e leve só no hub de jogos, dentro dos jogos nada.
   - ?rdm_ads_preview=1 mostra a prévia com caixa de mentira (sem
     impressão real), mesmo logado como ADM/Pro, pra testar.

   Blocos Display criados no AdSense em 2026-12-28 e IDs inseridos
   em SLOTS abaixo (rodapé, canto e pré-jogo).
*/
(function () {
  'use strict';

  var CLIENT = 'ca-pub-7445704187291505';
  var SLOTS = {
    rodape: '3908297596',   // bloco display horizontal (rodapé)
    canto: '1209982061',    // bloco display vertical (canto, só tela bem larga)
    prejogo: '1064164913'   // bloco display (antes de entrar no jogo)
  };

  var scriptTag = document.currentScript;
  var modo = (scriptTag && scriptTag.dataset.rdmAds) || 'site'; // site | host
  var preview = /[?&]rdm_ads_preview=1\b/.test(location.search) ||
    location.hostname === 'localhost' || location.hostname === '127.0.0.1' ||
    location.protocol === 'file:';

  function planoAtual() {
    var perfil = '', pacote = '', expiracao = 0;
    try {
      perfil = localStorage.getItem('rdm_perfil') || '';
      pacote = localStorage.getItem('rdm_pacote') || '';
      expiracao = Number(localStorage.getItem('rdm_expiracao')) || 0;
    } catch (e) { /* sem storage: trata como visitante */ }
    var vigente = !expiracao || Date.now() <= expiracao;
    if (perfil === 'adm') return 'adm';
    if (vigente && pacote === 'acesso_30_dias') return 'pro';
    if (vigente && pacote === 'acesso_15_dias') return 'light';
    // Legado: 'pro' sem pacote era o acesso completo antigo — sem propaganda.
    if (vigente && perfil === 'pro' && !pacote) return 'pro';
    return 'gratuito'; // visitante, gratuito ou plano vencido
  }

  var plano = planoAtual();
  window.RDM_PLANO = plano;

  // Eco Vínculo/Cangaço Z/painel do host são outros domínios: o plano
  // vai na URL (?rdm_plano=) pra lá dentro saber se mostra propaganda.
  function comPlano(href) {
    try {
      var u = new URL(href, location.href);
      if (/\.pages\.dev$/.test(u.hostname)) u.searchParams.set('rdm_plano', planoAtual());
      return u.href;
    } catch (e) { return href; }
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest ? ev.target.closest('a[href]') : null;
    if (a && /\.pages\.dev\//.test(a.href) && a.href.indexOf('rdm_plano=') === -1) a.href = comPlano(a.href);
  }, true);
  // Jogos de live abrem com window.open(linkDoJogo): plano vai junto
  // pra propaganda do painel host sumir no Pro/ADM.
  var abrirOriginal = window.open;
  window.open = function (url) {
    var args = Array.prototype.slice.call(arguments);
    if (typeof url === 'string' && /\.pages\.dev/.test(url)) args[0] = comPlano(url);
    return abrirOriginal.apply(window, args);
  };

  // Sem retorno antecipado pra Pro/ADM: o plano pode mudar depois do
  // carregamento (auth.js grava no login), então cada exibição confere
  // o plano na hora. Pro/ADM continuam sem ver propaganda nenhuma
  // (só a prévia ?rdm_ads_preview=1, com caixa de mentira).

  var style = document.createElement('style');
  style.textContent =
    '.rdm-ad{margin:28px auto 8px;max-width:760px;padding:0 16px;text-align:center}' +
    '.rdm-ad-rotulo{display:block;font-size:10px;letter-spacing:.14em;text-transform:uppercase;opacity:.55;margin-bottom:4px}' +
    '.rdm-ad-caixa{display:flex;align-items:center;justify-content:center;min-height:60px;border:1px dashed rgba(148,163,184,.35);border-radius:10px;color:#94a3b8;font-size:13px;padding:10px}' +
    '.rdm-ad ins{display:block;margin:0 auto}' +
    '.rdm-ad-canto{position:fixed;right:10px;bottom:10px;width:160px;z-index:40;margin:0;padding:0;display:none}' +
    '.rdm-ad-canto .rdm-ad-caixa{min-height:300px;background:rgba(15,23,42,.92)}' +
    '.rdm-ad-fechar{position:absolute;top:-10px;right:-6px;width:22px;height:22px;border-radius:50%;border:1px solid rgba(148,163,184,.5);background:#0f172a;color:#cbd5e1;cursor:pointer;line-height:1}' +
    '@media(min-width:1500px){.rdm-ad-canto{display:block}}' +
    '.rdm-prejogo{position:fixed;inset:0;z-index:999;background:rgba(2,6,23,.88);display:flex;align-items:center;justify-content:center;padding:18px}' +
    '.rdm-prejogo-card{background:#0f172a;border:1px solid rgba(148,163,184,.35);border-radius:16px;max-width:520px;width:100%;padding:22px;text-align:center;color:#e2e8f0}' +
    '.rdm-prejogo-card h2{margin:0 0 6px;font-size:20px}' +
    '.rdm-prejogo-card p{margin:0 0 14px;color:#94a3b8;font-size:14px}' +
    '.rdm-prejogo-ad .rdm-ad-caixa{min-height:250px}' +
    '.rdm-prejogo-ad ins{min-height:250px}' +
    '.rdm-prejogo-continuar{display:inline-block;margin-top:16px;background:#22c55e;color:#052e16;font-weight:800;border:0;border-radius:10px;padding:13px 22px;font-size:16px;cursor:pointer;text-decoration:none}' +
    '.rdm-prejogo-continuar:disabled{background:#334155;color:#94a3b8;cursor:wait}' +
    '.rdm-prejogo-casa{border:1px dashed rgba(148,163,184,.4);border-radius:12px;padding:16px 14px;color:#cbd5e1;font-size:15px;line-height:1.45}' +
    '.rdm-prejogo-casa b{color:#facc15}' +
    '.rdm-ad-vazia{display:none!important}' +
    '.rdm-prejogo-fechar{display:block;margin:12px auto 0;background:none;border:0;color:#94a3b8;cursor:pointer;font-size:13px;text-decoration:underline}';
  document.head.appendChild(style);

  function carregarAdSense() {
    if (preview) return; // prévia não gera impressão real
    if (document.querySelector('script[src*="adsbygoogle.js"]')) return;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + CLIENT;
    s.crossOrigin = 'anonymous';
    document.head.appendChild(s);
  }

  function caixa(slot, textoPreview) {
    var wrap = document.createElement('div');
    var rotulo = document.createElement('span');
    rotulo.className = 'rdm-ad-rotulo';
    rotulo.textContent = 'Publicidade';
    wrap.appendChild(rotulo);
    if (preview) {
      var ph = document.createElement('div');
      ph.className = 'rdm-ad-caixa';
      ph.textContent = textoPreview;
      wrap.appendChild(ph);
    } else if (slot) {
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', CLIENT);
      ins.setAttribute('data-ad-slot', slot);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      wrap.appendChild(ins);
      wrap._ins = ins;
      // Push SÓ depois que a caixa estiver na página (quem chama
      // ativa): com o adsbygoogle.js já carregado, push com o ins
      // fora do DOM não encontra bloco nenhum e o pedido se perde —
      // o anúncio nunca preenche nem marca unfilled (TV, 2027-01-02).
      wrap._ativar = function () {
        if (wrap._ativado) return;
        wrap._ativado = true;
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
      };
    }
    return wrap;
  }
  function ativar(wrap) { if (wrap && wrap._ativar) wrap._ativar(); }

  // Anúncio não preenchido: o Google marca data-ad-status=unfilled
  // e colapsa o ins. Sem isso sobra o rótulo sobre um buraco.
  function estadoAnuncio(wrap) {
    var ins = wrap && wrap._ins;
    if (!ins) return 'sem-caixa';
    var st = ins.getAttribute('data-ad-status');
    if (st === 'unfilled') return 'vazio';
    if (st === 'filled' || ins.querySelector('iframe')) return 'preencheu';
    return 'esperando';
  }
  function vigiarVazio(wrap, aoVazio) {
    if (preview || !wrap._ins) return;
    var tentativas = 0;
    var vigia = setInterval(function () {
      tentativas += 1;
      var estado = estadoAnuncio(wrap);
      if (estado === 'vazio') { clearInterval(vigia); aoVazio(); }
      else if (estado === 'preencheu') clearInterval(vigia);
      // 8s sem sinal nenhum (bloqueador/script barrado): some também,
      // senão fica "Publicidade" sobre um buraco pra sempre.
      else if (tentativas >= 16) { clearInterval(vigia); aoVazio(); }
    }, 500);
  }

  function montarRodapeECanto() {
    // auth.js pode atualizar o plano logo apos o carregamento: reconfere.
    plano = planoAtual(); window.RDM_PLANO = plano;
    if (!preview && (plano === 'pro' || plano === 'adm')) return;
    carregarAdSense();
    // Rodapé: antes do <footer> da página (no fluxo, sem cobrir nada).
    if (SLOTS.rodape || preview) {
      var rodape = caixa(SLOTS.rodape, 'Propaganda leve no rodapé (prévia)');
      rodape.className = 'rdm-ad rdm-ad-rodape';
      var footer = document.querySelector('footer');
      if (footer && footer.parentNode) footer.parentNode.insertBefore(rodape, footer);
      else document.body.appendChild(rodape);
      ativar(rodape);
      vigiarVazio(rodape, function () { rodape.classList.add('rdm-ad-vazia'); });
    }
    // Canto: só em tela bem larga (>=1500px), fechável, fora do conteúdo.
    var cantoFechado = false;
    try { cantoFechado = sessionStorage.getItem('rdm_ad_canto_fechado') === '1'; } catch (e) {}
    if (!cantoFechado && (SLOTS.canto || preview)) {
      var canto = caixa(SLOTS.canto, 'Propaganda leve no canto (prévia)');
      canto.className = 'rdm-ad rdm-ad-canto';
      var fechar = document.createElement('button');
      fechar.className = 'rdm-ad-fechar';
      fechar.type = 'button';
      fechar.setAttribute('aria-label', 'Fechar propaganda');
      fechar.textContent = '×';
      fechar.addEventListener('click', function () {
        canto.remove();
        try { sessionStorage.setItem('rdm_ad_canto_fechado', '1'); } catch (e) {}
      });
      canto.appendChild(fechar);
      document.body.appendChild(canto);
      ativar(canto);
      vigiarVazio(canto, function () { canto.classList.add('rdm-ad-vazia'); });
    }
  }

  // Pré-jogo: em toda saída pra jogo em outro domínio, sem trava de
  // tempo. Contagem de 5s libera o botão. Plano conferido no
  // clique (login pode ter mudado depois do carregamento).
  function deveMostrarPrejogo() {
    if (!SLOTS.prejogo && !preview) return false;
    plano = planoAtual(); window.RDM_PLANO = plano;
    if (!preview && (plano === 'pro' || plano === 'adm')) return false;
    return true;
  }

  function mostrarPrejogo(destino, novaAba) {
    carregarAdSense();
    var antigo = document.querySelector('.rdm-prejogo');
    if (antigo) antigo.remove();
    var overlay = document.createElement('div');
    overlay.className = 'rdm-prejogo';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Publicidade antes do jogo');
    var card = document.createElement('div');
    card.className = 'rdm-prejogo-card';
    var h = document.createElement('h2');
    h.textContent = '🎮 Seu jogo já vai abrir';
    var p = document.createElement('p');
    p.textContent = preview
      ? 'Prévia da propaganda que aparece antes de sair pro jogo.'
      : plano === 'light'
      ? 'No plano Light aparece uma propaganda rapidinha antes de entrar. No Pro, nada disso.'
      : 'Uma propaganda rapidinha ajuda a manter o plano gratuito. No Pro, nada disso.';
    var adBox = caixa(SLOTS.prejogo, 'Propaganda antes do jogo (prévia)');
    adBox.className = 'rdm-prejogo-ad';
    card.append(h, p, adBox);
    // Contagem de 5s só com anúncio na tela. Não preencheu em
    // ~2,5s: libera já e troca o buraco por aviso da casa — o
    // jogador não paga espera por propaganda que não veio.
    var ESPERA = 5, restante = ESPERA, timer = null, vigia = null;
    var continuar = document.createElement('button');
    continuar.className = 'rdm-prejogo-continuar';
    continuar.type = 'button';
    continuar.disabled = true;
    continuar.textContent = '⏳ Aguarde ' + restante + 's…';
    function liberar() {
      if (timer) { clearInterval(timer); timer = null; }
      // A vigia NÃO morre aqui: liberar aos 2,5s sem sinal e matar a
      // vigia deixava a caixa vazia pra sempre se o Google nunca
      // respondesse (print da TV, 2027-01-02). Ela segue até
      // preencher, marcar vazio ou estourar o prazo do aviso da casa.
      continuar.disabled = false;
      continuar.textContent = '▶ Continuar pro jogo';
    }
    var virouCasa = false;
    function trocarPorCasa() {
      if (virouCasa) return;
      virouCasa = true;
      var casa = document.createElement('div');
      casa.className = 'rdm-prejogo-casa';
      casa.innerHTML = Date.now() < Date.UTC(2027, 0, 2, 3)
        ? '🎁 <b>Semana Grátis até 01/01</b>: todos os jogos liberados pra todo mundo. Aproveita e chama a galera pra live!'
        : '🎁 No plano <b>Pro</b> não tem espera nem propaganda: clica e já entra no jogo.';
      adBox.replaceWith(casa);
      p.textContent = 'Sem propaganda desta vez — bom jogo!';
    }
    if (!preview) {
      var checagens = 0;
      vigia = setInterval(function () {
        checagens += 1;
        var estado = estadoAnuncio(adBox);
        if (estado === 'vazio') {
          clearInterval(vigia); vigia = null;
          trocarPorCasa(); liberar(); continuar.focus();
        } else if (estado === 'preencheu') { clearInterval(vigia); vigia = null; }
        else if (checagens === 5) {
          // 2,5s sem sinal (bloqueador/rede lenta): não segura o
          // jogador, mas a vigia continua — se preencher, preencheu.
          liberar(); continuar.focus();
        } else if (checagens >= 12) {
          // 6s sem sinal nenhum: não vai vir. Troca o buraco pelo
          // aviso da casa em vez de deixar "Publicidade" sobre nada.
          clearInterval(vigia); vigia = null;
          trocarPorCasa(); liberar();
        }
      }, 500);
    }
    timer = setInterval(function () {
      restante -= 1;
      if (restante > 0) {
        if (continuar.disabled) continuar.textContent = '⏳ Aguarde ' + restante + 's…';
      } else {
        liberar();
        continuar.focus();
      }
    }, 1000);
    continuar.addEventListener('click', function () {
      if (continuar.disabled) return;
      if (timer) clearInterval(timer);
      if (vigia) clearInterval(vigia);
      overlay.remove();
      if (novaAba) window.open(destino, '_blank', 'noopener,noreferrer');
      else location.href = destino;
    });
    var voltar = document.createElement('button');
    voltar.className = 'rdm-prejogo-fechar';
    voltar.type = 'button';
    voltar.textContent = 'Voltar';
    voltar.addEventListener('click', function () {
      if (timer) clearInterval(timer);
      if (vigia) clearInterval(vigia);
      overlay.remove();
    });
    card.append(continuar, voltar);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    ativar(adBox); // push só com a caixa já na página
    continuar.focus();
  }

  // Jogos normais em outro domínio: a propaganda é só na saída do
  // RDM, antes de abrir o link — dentro deles, nada daqui.
  var JOGOS_EXTERNOS = {
    'natalzou.pages.dev': true,
    'canga-o-z.pages.dev': true,
    'eco-vinculo.pages.dev': true,
    'rdm-fc-pro.pages.dev': true,
    'bolao-copa-4tt.pages.dev': true
  };

  function ehLinkDeJogo(a) {
    if (!a || !a.href) return false;
    if (a.classList.contains('rdm-prejogo-continuar')) return false;
    if (a.closest && a.closest('.rdm-prejogo')) return false;
    var url;
    try { url = new URL(a.href, location.href); } catch (e) { return false; }
    if (!/\.pages\.dev$/.test(url.hostname)) return false;
    if (url.hostname === 'painel-do-host.pages.dev') return false; // host: só rodapé/canto
    if (JOGOS_EXTERNOS[url.hostname]) return true; // inclui NatalZou: igual a todos
    if (a.dataset && a.dataset.rdmPrejogo === '1') return true;
    var texto = (a.textContent || '').toLowerCase();
    return a.classList.contains('card-normal') ||
      /jogar|abrir jogo|continuar jogando|entrar/.test(texto);
  }

  document.addEventListener('click', function (ev) {
    if (ev.defaultPrevented || (ev.button && ev.button !== 0) ||
        ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var a = ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!ehLinkDeJogo(a) || !deveMostrarPrejogo()) return;
    ev.preventDefault();
    ev.stopPropagation();
    mostrarPrejogo(comPlano(a.href), a.target === '_blank');
  }, true);

  setTimeout(montarRodapeECanto, 1200);
})();
