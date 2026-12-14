/* Gestronix — estrutura do menu lateral (puro, sem DOM; roda no navegador e no Node).
 * Para adicionar um módulo novo no futuro: MENU.registrar('grupoId', { pagina:'compras', titulo:'Compras', icone:'shopping-cart' })
 * (ou, para virar submenu, passe pai:'financeiro'). Nada mais precisa mudar no menu. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.MENU = factory(); })(typeof self !== 'undefined' ? self : this, function () {
    const M = {};
    // icone = nome do ícone Lucide; palavras = termos extras para a busca rápida
    M.GRUPOS = [
        { id: 'inteligencia', titulo: 'Inteligência e Gestão', icone: 'brain', itens: [
            { pagina: 'inteligencia', titulo: 'Gestronix Intelligence', icone: 'message-circle', palavras: 'perguntas ia consulta' },
            { pagina: 'bi', titulo: 'Gestronix BI', icone: 'chart-column', palavras: 'indicadores kpi dashboard painel' },
            { pagina: 'desempenho', titulo: 'Desempenho', icone: 'gauge', palavras: 'metricas resultados' },
            { pagina: 'central', titulo: 'Central de Relatórios', icone: 'file-chart-column', palavras: 'pdf excel exportar relatorio' }] },
        { id: 'operacoes', titulo: 'Operações', icone: 'route', itens: [
            { pagina: 'agenda', titulo: 'Agenda', icone: 'calendar-days', palavras: 'compromissos escala' },
            { pagina: 'controle', titulo: 'Controle de Rotas', icone: 'timer', palavras: 'horarios saida chegada' },
            { pagina: 'rotas', titulo: 'Rotas', icone: 'map', palavras: 'trajeto linha', filhos: [
                { pagina: 'kmfolha', titulo: 'Folha de KM', icone: 'clipboard-list', palavras: 'foto quilometragem odometro calcular planilha controle km' }] },
            { pagina: 'turismo', titulo: 'Turismo', icone: 'bus', palavras: 'viagem excursao fretamento' }] },
        { id: 'cadastros', titulo: 'Cadastros', icone: 'users', itens: [
            { pagina: 'clientes', titulo: 'Clientes', icone: 'contact', palavras: 'cliente empresa' },
            { pagina: 'veiculos', titulo: 'Veículos', icone: 'bus-front', palavras: 'onibus van placa frota carro' },
            { pagina: 'funcionarios', titulo: 'Funcionários', icone: 'id-card', palavras: 'motorista colaborador rh', filhos: [
                { pagina: 'aniversarios', titulo: 'Aniversários', icone: 'cake', palavras: 'aniversariantes nascimento' }] }] },
        { id: 'financeiro', titulo: 'Financeiro', icone: 'wallet', itens: [
            { pagina: 'financeiro', titulo: 'Financeiro', icone: 'receipt-text', palavras: 'contas pagar receber despesas receitas' },
            { pagina: 'bancos', titulo: 'Bancos', icone: 'landmark', palavras: 'conta saldo', filhos: [
                { pagina: 'extrato', titulo: 'Extrato Bancário', icone: 'file-text', palavras: 'ofx csv importar conciliacao movimentacoes' }] }] },
        { id: 'frota', titulo: 'Frota e Manutenção', icone: 'wrench', itens: [
            { pagina: 'manutencoes', titulo: 'Manutenções', icone: 'wrench', palavras: 'oficina revisao oleo pneu pecas' },
            { pagina: 'multas', titulo: 'Multas', icone: 'triangle-alert', palavras: 'infracao detran' },
            { pagina: 'estoque', titulo: 'Estoque', icone: 'package', palavras: 'pecas produtos almoxarifado' }] },
        { id: 'administracao', titulo: 'Administração', icone: 'shield-check', itens: [
            { pagina: 'documentos', titulo: 'Central de Documentos', icone: 'folder-check', palavras: 'vencimento cnh crlv apolice licenca' },
            { pagina: 'alertas', titulo: 'Alertas', icone: 'bell', palavras: 'avisos pendencias notificacoes' }] }
    ];

    const clone = o => JSON.parse(JSON.stringify(o));
    const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    M.copia = () => clone(M.GRUPOS);

    // Registrar módulo novo sem mexer no resto do menu. Retorna true se encaixou.
    M.registrar = (grupoId, item, grupos) => {
        grupos = grupos || M.GRUPOS; if (!item || !item.pagina) return false;
        const g = grupos.find(x => x.id === grupoId); if (!g) return false;
        if (M.paginas(grupos).includes(item.pagina)) return false;
        if (item.pai) { const pai = g.itens.find(i => i.pagina === item.pai); if (!pai) return false; (pai.filhos = pai.filhos || []).push(item); }
        else g.itens.push(item);
        return true;
    };
    M.registrarGrupo = (grupo, grupos) => { grupos = grupos || M.GRUPOS; if (!grupo || !grupo.id || grupos.some(g => g.id === grupo.id)) return false; grupos.push(Object.assign({ itens: [] }, grupo)); return true; };

    M.paginas = grupos => { const o = []; (grupos || M.GRUPOS).forEach(g => g.itens.forEach(i => { o.push(i.pagina); (i.filhos || []).forEach(f => o.push(f.pagina)); })); return o; };

    // Aplica as permissões: item proibido some; se o "pai" some mas o submenu é permitido, o submenu sobe para o nível principal; grupo vazio some.
    M.filtrar = (permitida, grupos) => {
        permitida = permitida || (() => true);
        return clone(grupos || M.GRUPOS).map(g => {
            const itens = [];
            g.itens.forEach(i => {
                const filhos = (i.filhos || []).filter(f => permitida(f.pagina));
                if (permitida(i.pagina)) itens.push(Object.assign({}, i, { filhos }));
                else filhos.forEach(f => itens.push(Object.assign({}, f, { filhos: [] })));
            });
            return Object.assign({}, g, { itens });
        }).filter(g => g.itens.length);
    };

    // Caminho de uma página: { grupo, item, pai }
    M.achar = (pagina, grupos) => {
        for (const g of (grupos || M.GRUPOS)) for (const i of g.itens) {
            if (i.pagina === pagina) return { grupo: g, item: i, pai: null };
            const f = (i.filhos || []).find(x => x.pagina === pagina); if (f) return { grupo: g, item: f, pai: i };
        } return null;
    };

    // Busca rápida (sem acento, várias palavras): devolve itens já filtrados
    M.buscar = (termo, grupos) => {
        const ps = semAcento(termo).split(/\s+/).filter(Boolean); if (!ps.length) return [];
        const out = [];
        (grupos || M.GRUPOS).forEach(g => g.itens.forEach(i => [[i, null]].concat((i.filhos || []).map(f => [f, i])).forEach(([x, pai]) => {
            const alvo = semAcento([x.titulo, x.palavras, g.titulo, pai ? pai.titulo : ''].join(' '));
            if (ps.every(p => alvo.includes(p))) out.push({ pagina: x.pagina, titulo: x.titulo, icone: x.icone, grupo: g.titulo, pai: pai ? pai.titulo : '' });
        })));
        return out;
    };

    // Contadores: recebe alertas [{pagina, nivel}] → { pagina: {total, critico} }
    M.contadores = alertas => { const m = {}; (alertas || []).forEach(a => { if (!a || !a.pagina) return; const c = m[a.pagina] = m[a.pagina] || { total: 0, critico: 0 }; c.total++; if (a.nivel === 3) c.critico++; }); return m; };
    // Soma do grupo (itens + submenus)
    M.somaGrupo = (g, cont) => { let t = 0, c = 0; const add = p => { const x = cont[p]; if (x) { t += x.total; c += x.critico; } }; g.itens.forEach(i => { add(i.pagina); (i.filhos || []).forEach(f => add(f.pagina)); }); return { total: t, critico: c }; };
    return M;
});
