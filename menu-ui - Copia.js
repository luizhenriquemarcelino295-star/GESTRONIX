/* Gestronix — menu lateral (interface). Usa MENU (menu-core.js). Ícones Lucide com plano B em texto se a biblioteca não carregar. */
(function () {
    const LS = 'gestronix_menu_estado';
    let estado = { fechados: {}, recolhido: false }; // fechados: grupos/itens recolhidos
    try { Object.assign(estado, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { }
    const salvar = () => { try { localStorage.setItem(LS, JSON.stringify(estado)); } catch (e) { } };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ehMovel = () => window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
    let arvore = [], contadores = {}, atual = null;

    const ico = (nome, fb) => `<i data-lucide="${esc(nome)}" class="mn-ico"><span class="mn-fb">${esc(fb)}</span></i>`;
    const badge = (c, id) => c && c.total ? `<span class="mn-badge ${c.critico ? 'crit' : 'aten'}" ${id ? `id="${id}"` : ''} title="${c.total} alerta(s)${c.critico ? ', ' + c.critico + ' crítico(s)' : ''}">${c.critico || c.total}</span>` : (id ? `<span id="${id}" class="mn-badge" style="display:none"></span>` : '');

    function itemHtml(i, nivel) {
        const f = i.filhos || [], fechado = estado.fechados['i:' + i.pagina];
        const c = contadores[i.pagina];
        const id = i.pagina === 'alertas' ? 'alertasBadge' : '';
        const cab = `<div class="menu-item mn-item nivel${nivel}" data-pagina="${esc(i.pagina)}" data-tip="${esc(i.titulo)}" onclick="showPage('${esc(i.pagina)}')" role="link" tabindex="0">
            ${ico(i.icone, i.titulo.charAt(0))}<span class="mn-txt">${esc(i.titulo)}</span>${badge(i.pagina === 'alertas' ? { total: (contadores.__criticos || 0), critico: (contadores.__criticos || 0) } : c, id)}
            ${f.length ? `<button class="mn-seta" type="button" aria-label="Mostrar ou esconder ${esc(i.titulo)}" aria-expanded="${!fechado}" onclick="event.stopPropagation();MENU_UI.alternar('i:${esc(i.pagina)}')"><i data-lucide="chevron-down"></i></button>` : ''}</div>`;
        return f.length ? `<div class="mn-bloco ${fechado ? 'fechado' : ''}">${cab}<div class="mn-sub"><div class="mn-int">${f.map(x => itemHtml(x, 2)).join('')}</div></div></div>` : cab;
    }
    function grupoHtml(g) {
        const fechado = estado.fechados['g:' + g.id], s = MENU.somaGrupo(g, contadores);
        return `<div class="mn-grupo ${fechado ? 'fechado' : ''}" data-grupo="${esc(g.id)}">
            <button class="mn-grupo-cab" type="button" aria-expanded="${!fechado}" data-tip="${esc(g.titulo)}" onclick="MENU_UI.alternar('g:${esc(g.id)}')">
                ${ico(g.icone, g.titulo.charAt(0))}<span class="mn-txt">${esc(g.titulo)}</span>${s.total ? `<span class="mn-badge mini ${s.critico ? 'crit' : 'aten'} mn-so-fechado">${s.critico || s.total}</span>` : ''}<i data-lucide="chevron-down" class="mn-seta2"></i></button>
            <div class="mn-corpo"><div class="mn-int">${g.itens.map(i => itemHtml(i, 1)).join('')}</div></div></div>`;
    }

    function desenhar() {
        const raiz = document.querySelector('.sidebar'); if (!raiz) return;
        const perm = typeof paginaPermitida === 'function' ? paginaPermitida : () => true;
        arvore = MENU.filtrar(perm);
        raiz.classList.add('mn-sidebar'); raiz.classList.toggle('recolhida', !!estado.recolhido && !ehMovel());
        raiz.innerHTML = `<div class="mn-topo"><button class="mn-recolher" type="button" onclick="MENU_UI.recolher()" data-tip="Recolher menu" aria-label="Recolher ou expandir o menu"><i data-lucide="${estado.recolhido ? 'panel-left-open' : 'panel-left-close'}"></i></button>
            <label class="mn-busca"><i data-lucide="search"></i><input id="menuBusca" type="search" placeholder="Buscar módulo…" autocomplete="off" aria-label="Buscar módulo" oninput="MENU_UI.buscar(this.value)" onkeydown="MENU_UI.teclaBusca(event)"></label></div>
            <div id="menuBuscaRes" class="mn-res" style="display:none"></div>
            <nav class="mn-nav" id="menuNav" aria-label="Menu principal">${arvore.map(grupoHtml).join('')}</nav>`;
        icones(); marcar(atual);
    }
    function icones() {
        try { if (window.lucide && lucide.createIcons) lucide.createIcons({ attrs: { 'stroke-width': 1.8 } }); } catch (e) { }
        document.querySelectorAll('.mn-sidebar svg.lucide').forEach(s => { const p = s.parentElement; if (p) p.classList.add('mn-ok'); });
    }
    function marcar(pagina) {
        atual = pagina || atual; const nav = document.getElementById('menuNav'); if (!nav) return;
        nav.querySelectorAll('.menu-item').forEach(m => m.classList.toggle('active', m.dataset.pagina === atual));
        const a = atual && MENU.achar(atual, arvore);
        nav.querySelectorAll('.mn-pai-ativo').forEach(x => x.classList.remove('mn-pai-ativo'));
        if (a) { const g = nav.querySelector(`[data-grupo="${a.grupo.id}"]`); if (g) g.classList.add('mn-grupo-ativo'); nav.querySelectorAll('.mn-grupo-ativo').forEach(x => { if (x !== g) x.classList.remove('mn-grupo-ativo'); });
            if (a.pai) { const p = nav.querySelector(`.menu-item[data-pagina="${a.pai.pagina}"]`); if (p) p.classList.add('mn-pai-ativo'); } }
    }
    function abrirCaminho(pagina) { // garante que o grupo da página atual esteja aberto
        const a = MENU.achar(pagina, arvore); if (!a) return; let mudou = false;
        if (estado.fechados['g:' + a.grupo.id]) { delete estado.fechados['g:' + a.grupo.id]; mudou = true; }
        if (a.pai && estado.fechados['i:' + a.pai.pagina]) { delete estado.fechados['i:' + a.pai.pagina]; mudou = true; }
        if (mudou) { salvar(); desenhar(); }
    }

    const API = {
        iniciar() { desenhar(); botaoMovel(); window.addEventListener('resize', () => { const r = document.querySelector('.sidebar'); if (r) r.classList.toggle('recolhida', !!estado.recolhido && !ehMovel()); if (!ehMovel()) API.fecharMovel(); }); },
        redesenhar: desenhar,
        alternar(chave) { estado.fechados[chave] = !estado.fechados[chave]; if (!estado.fechados[chave]) delete estado.fechados[chave]; salvar();
            const [t, id] = chave.split(':'); const el = t === 'g' ? document.querySelector(`[data-grupo="${id}"]`) : (document.querySelector(`.menu-item[data-pagina="${id}"]`) || {}).parentElement;
            if (el) { const f = !!estado.fechados[chave]; el.classList.toggle('fechado', f); const b = el.querySelector('[aria-expanded]'); if (b) b.setAttribute('aria-expanded', String(!f)); } },
        recolher() { estado.recolhido = !estado.recolhido; salvar(); const r = document.querySelector('.sidebar'); if (r) r.classList.toggle('recolhida', estado.recolhido && !ehMovel());
 desenhar(); },
        aoNavegar(pagina) { atual = pagina; abrirCaminho(pagina); marcar(pagina); API.fecharMovel(); const b = document.getElementById('menuBusca'); if (b && b.value) { b.value = ''; API.buscar(''); } },
        definirAlertas(lista) { contadores = MENU.contadores(lista); contadores.__criticos = (lista || []).filter(a => a.nivel === 3).length; if (document.getElementById('menuNav')) { const y = document.getElementById('menuNav').scrollTop; desenhar(); document.getElementById('menuNav').scrollTop = y; } },
        buscar(t) { const res = document.getElementById('menuBuscaRes'), nav = document.getElementById('menuNav'); if (!res) return;
            if (!String(t).trim()) { res.style.display = 'none'; nav.style.display = ''; return; }
            const r = MENU.buscar(t, arvore); nav.style.display = 'none'; res.style.display = '';
            res.innerHTML = r.length ? r.map((x, k) => `<div class="menu-item mn-item mn-resitem ${k === 0 ? 'sel' : ''}" data-pagina="${esc(x.pagina)}" onclick="showPage('${esc(x.pagina)}')" role="link" tabindex="0">${ico(x.icone, x.titulo.charAt(0))}<span class="mn-txt">${esc(x.titulo)}<small>${esc(x.pai ? x.pai + ' › ' : '')}${esc(x.grupo)}</small></span></div>`).join('') : '<div class="mn-vazio">Nenhum módulo encontrado.</div>';
            icones(); },
        teclaBusca(e) { const res = document.getElementById('menuBuscaRes'); if (e.key === 'Enter') { const p = res && res.querySelector('.mn-resitem.sel, .mn-resitem'); if (p) p.click(); } else if (e.key === 'Escape') { e.target.value = ''; API.buscar(''); } },
        abrirMovel() { document.body.classList.add('mn-aberto'); }, fecharMovel() { document.body.classList.remove('mn-aberto'); }
    };
    function botaoMovel() {
        const h = document.querySelector('.header'); if (!h || document.getElementById('menuHamb')) return;
        const b = document.createElement('button'); b.id = 'menuHamb'; b.type = 'button'; b.className = 'mn-hamb'; b.setAttribute('aria-label', 'Abrir menu'); b.innerHTML = '<i data-lucide="menu"><span class="mn-fb">☰</span></i>';
        b.onclick = () => document.body.classList.toggle('mn-aberto'); h.insertBefore(b, h.firstChild);
        const f = document.createElement('div'); f.className = 'mn-fundo'; f.onclick = API.fecharMovel; document.body.appendChild(f); icones();
    }
    // dica (tooltip) do menu recolhido: posiciona ao lado do ícone
    document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('.mn-sidebar.recolhida [data-tip]'); if (el) el.style.setProperty('--tt', (el.getBoundingClientRect().top + el.offsetHeight / 2) + 'px'); });
    // teclado: Enter/Espaço nos itens
    document.addEventListener('keydown', e => { const t = e.target; if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('mn-item')) { e.preventDefault(); t.click(); } });
    window.MENU_UI = API;
})();
