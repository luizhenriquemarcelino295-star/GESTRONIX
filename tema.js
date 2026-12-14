/* Gestronix — tema claro/escuro.
   Carrega ANTES de tudo (no <head>) para aplicar o tema antes de pintar a tela (sem "piscar").
   Regra: se a pessoa nunca escolheu, segue o tema do aparelho; ao clicar no botão, a escolha fica salva. */
(function (raiz) {
    'use strict';
    var CHAVE = 'gestronix_tema';

    function lerSalvo() { try { var v = localStorage.getItem(CHAVE); return v === 'claro' || v === 'escuro' ? v : null; } catch (e) { return null; } }
    function gravar(v) { try { if (v) localStorage.setItem(CHAVE, v); else localStorage.removeItem(CHAVE); } catch (e) {} }
    function doSistema() { try { return raiz.matchMedia && raiz.matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'; } catch (e) { return 'claro'; } }
    // função pura (testável): decide o tema final
    function resolver(salvo, sistema) { return salvo === 'claro' || salvo === 'escuro' ? salvo : (sistema === 'escuro' ? 'escuro' : 'claro'); }

    var TEMA = {
        resolver: resolver,
        atual: function () { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'escuro' : 'claro'; },
        aplicar: function (t) {
            var el = document.documentElement;
            el.setAttribute('data-theme', t === 'escuro' ? 'dark' : 'light');
            el.style.colorScheme = t === 'escuro' ? 'dark' : 'light';
            var m = document.querySelector('meta[name="theme-color"]');
            if (m) m.setAttribute('content', t === 'escuro' ? '#0f1520' : '#ffffff');
            TEMA.rotular();
            TEMA.graficos();
            try { raiz.dispatchEvent(new CustomEvent('tema:mudou', { detail: { tema: t } })); } catch (e) {}
        },
        alternar: function () { var n = TEMA.atual() === 'escuro' ? 'claro' : 'escuro'; gravar(n); TEMA.aplicar(n); return n; },
        usarSistema: function () { gravar(null); TEMA.aplicar(doSistema()); },
        rotular: function () {
            var esc = TEMA.atual() === 'escuro';
            var bs = document.querySelectorAll('.tema-btn');
            for (var i = 0; i < bs.length; i++) {
                bs[i].setAttribute('aria-label', esc ? 'Ativar modo claro' : 'Ativar modo escuro');
                bs[i].setAttribute('title', esc ? 'Modo claro' : 'Modo escuro');
                bs[i].setAttribute('aria-pressed', esc ? 'true' : 'false');
            }
        },
        // Cores dos gráficos (Chart.js) acompanham o tema na tela
        paletaGrafico: function () {
            return TEMA.atual() === 'escuro' ? { texto: '#a9b4c8', grade: 'rgba(169,180,200,.16)' } : { texto: '#546e7a', grade: 'rgba(0,0,0,.08)' };
        },
        graficos: function () {
            var C = raiz.Chart; if (!C || !C.defaults) return;
            var p = TEMA.paletaGrafico();
            C.defaults.color = p.texto; C.defaults.borderColor = p.grade;
            try { Object.keys(C.instances || {}).forEach(function (k) { var ch = C.instances[k]; if (ch && ch.canvas && ch.canvas.isConnected) ch.update('none'); }); } catch (e) {}
        }
    };
    raiz.TEMA = TEMA;
    if (typeof module !== 'undefined' && module.exports) module.exports = { resolver: resolver };

    if (typeof document === 'undefined') return;
    TEMA.aplicar(resolver(lerSalvo(), doSistema()));
    // se a pessoa nunca escolheu, acompanha o sistema em tempo real
    try {
        var mq = raiz.matchMedia('(prefers-color-scheme: dark)');
        var ouvir = function () { if (!lerSalvo()) TEMA.aplicar(doSistema()); };
        mq.addEventListener ? mq.addEventListener('change', ouvir) : mq.addListener(ouvir);
    } catch (e) {}
    document.addEventListener('DOMContentLoaded', function () { TEMA.rotular(); TEMA.graficos(); });
    raiz.addEventListener('load', function () { TEMA.graficos(); });
    // botões criados depois (ex.: tela de login) ganham o rótulo certo
    new MutationObserver(function () { TEMA.rotular(); }).observe(document.documentElement, { childList: true, subtree: true });
})(typeof window !== 'undefined' ? window : globalThis);
