/* Gestronix BI — telas (painel executivo + dashboards por módulo).
 * Usa os dados já carregados em `data` (script.js) e os cálculos de bi-core.js.
 * Nenhum número é inventado: sem dados suficientes, o indicador mostra "indisponível". */
(function () {
    'use strict';
    const PAL = ['#0066cc', '#2e7d32', '#c62828', '#f9a825', '#00838f', '#6a1b9a', '#ef6c00', '#455a64', '#ad1457', '#558b2f'];
    const VERDE = '#2e7d32', VERMELHO = '#c62828', AZUL = '#0066cc', AMARELO = '#f9a825';
    const ABAS = [['exec', '📊 Executivo'], ['fin', '💰 Financeiro'], ['frota', '🚐 Frota'], ['abast', '⛽ Abastecimentos'], ['tur', '🚌 Turismo e Rotas'], ['manut', '🔧 Manutenções'], ['est', '📦 Estoque'], ['func', '👨‍✈️ Funcionários']];
    const ORIGEM = { abastecimentos: 'Abastecimentos', pneus: 'Pneus', oleos: 'Óleos', preventivas: 'Manutenção preventiva', corretivas: 'Manutenção corretiva', multas: 'Multas', financeiro: 'Financeiro (manual)', contas_pagar: 'Contas a pagar', movimentacoes: 'Financeiro' };
    const num = BI.num;

    const estado = { filtros: {}, gran: 'mensal' };
    const novoFiltro = () => ({ preset: '90d', ini: '', fim: '', veiculo: '', categoria: '' });
    [...ABAS.map(a => a[0]), 'dash'].forEach(k => { estado.filtros[k] = novoFiltro(); });
    // Duas telas usam o mesmo motor: a página "Gestronix BI" (abas por módulo) e o Dashboard principal (painel executivo).
    const INST_BI = { rootId: 'biRoot', abas: ABAS.filter(a => a[0] !== 'exec'), aba: 'fin', fixa: false, charts: [], pend: [], acoes: {} };
    const INST_DASH = { rootId: 'dashBiRoot', abas: [], aba: 'exec', fixa: true, fkey: 'dash', charts: [], pend: [], acoes: {} };
    let cur = INST_BI, seq = 0;
    const fkey = i => i.fixa ? i.fkey : i.aba;

    // ---------- utilidades ----------
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const brl = n => num(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const n1 = (n, d = 1) => num(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const pct = n => (n === null || n === undefined) ? '—' : (n * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    const fd = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
    const D = () => (typeof data !== 'undefined' ? data : {});
    const placa = id => (D().veiculos || []).find(v => v.id === id)?.placa || '—';
    const motorista = id => (D().motoristas || []).find(m => m.id === id)?.nome || 'Sem motorista';
    const cliente = id => (D().clientes || []).find(c => c.id === id)?.nome || 'Sem cliente';
    const movDisp = () => typeof movimentacoesDisponiveis !== 'undefined' && movimentacoesDisponiveis;
    const reg = fn => { const k = 'a' + (++seq); cur.acoes[k] = fn; return k; };

    function intervalo(f, datas) {
        const hoje = BI.hoje();
        let ini = f.ini, fim = f.fim;
        if (f.preset === 'mes') { ini = hoje.slice(0, 8) + '01'; fim = hoje; }
        else if (f.preset === '90d') { ini = BI.addDias(hoje, -89); fim = hoje; }
        else if (f.preset === 'ano') { ini = hoje.slice(0, 4) + '-01-01'; fim = hoje; }
        else if (f.preset === 'tudo') { ini = ''; fim = ''; }
        const todas = datas.filter(Boolean).sort();
        return { ini, fim, iniEf: ini || todas[0] || hoje, fimEf: fim || todas[todas.length - 1] || hoje };
    }

    // ---------- componentes ----------
    function kpi(rotulo, valor, o = {}) {
        const def = o.def ? `<span class="bi-info" title="${esc(o.def)}">ⓘ</span>` : '';
        const k = o.drill ? reg(o.drill) : '';
        const indisp = valor === null || valor === undefined;
        return `<div class="bi-kpi ${o.drill ? 'click' : ''} ${o.cor || ''}" ${k ? `data-k="${k}" tabindex="0"` : ''}>
            <div class="bi-kpi-l">${esc(rotulo)} ${def}</div>
            <div class="bi-kpi-v">${indisp ? '<span class="bi-nd">Dados insuficientes</span>' : esc(valor)}</div>
            ${o.sub ? `<div class="bi-kpi-s">${o.sub}</div>` : ''}</div>`;
    }
    const delta = (a, b, inverter) => {
        const v = BI.variacao(a, b); if (v === null) return '';
        const sobe = v > 0, bom = inverter ? !sobe : sobe;
        return `<span class="bi-delta ${v === 0 ? '' : bom ? 'bom' : 'ruim'}">${sobe ? '▲' : '▼'} ${pct(Math.abs(v))} vs. anterior</span>`;
    };
    function grafico(id, titulo, tipo, labels, datasets, o = {}) {
        const vazio = !labels.length || datasets.every(d => d.data.every(v => !num(v)));
        if (vazio) return `<div class="bi-card"><h4>${esc(titulo)}</h4><p class="bi-vazio">Dados insuficientes para este gráfico no período.</p></div>`;
        cur.pend.push({ id, tipo, labels, datasets, ...o });
        return `<div class="bi-card"><h4>${esc(titulo)}</h4>${o.sub ? `<p class="bi-sub">${esc(o.sub)}</p>` : ''}
            <div class="bi-canvas" style="height:${o.altura || 260}px"><canvas id="${id}"></canvas></div>${o.drill ? '<p class="bi-dica">Clique numa barra/ponto para ver os registros.</p>' : ''}</div>`;
    }
    function tabela(cols, linhas, o = {}) {
        if (!linhas.length) return `<p class="bi-vazio">${esc(o.vazio || 'Nenhum registro no período.')}</p>`;
        return `<div class="bi-scroll"><table class="bi-tab"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map(l => {
            const k = l.drill ? reg(l.drill) : '';
            return `<tr ${k ? `class="click" data-k="${k}"` : ''}>${l.c.map(c => (c && c.h !== undefined) ? `<td>${c.h}</td>` : `<td>${esc(c)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
    }
    const secao = (t, extra = '') => `<h3 class="bi-sec">${esc(t)}${extra}</h3>`;
    const grade = (h, cls = '') => `<div class="bi-grid ${cls}">${h}</div>`;

    // ---------- drill-through ----------
    function drillFatos(titulo, lista) {
        return { titulo, cols: ['Data', 'Origem', 'Descrição', 'Veículo', 'Status', 'Valor'],
            rows: lista.slice().sort((a, b) => b.data.localeCompare(a.data)).map(x => [fd(x.data), ORIGEM[x.origem] || x.origem, x.descricao || x.categoria, x.veiculo_id ? placa(x.veiculo_id) : '', x.status === 'estornada' ? 'Cancelada' : x.status === 'registrada' ? 'A pagar' : x.status === 'paga' ? 'Paga' : x.status === 'recebida' ? 'Recebida' : x.status || '', brl(x.valor)]),
            total: BI.soma(lista) };
    }
    function drillViagens(titulo, lista) {
        return { titulo, cols: ['Data', 'Rota', 'Motorista', 'Cliente', 'Veículo', 'Receita', 'Custos', 'Lucro'],
            rows: lista.slice().sort((a, b) => b.data.localeCompare(a.data)).map(v => [fd(v.data), `${v.local_saida} → ${v.local_chegada}`, motorista(v.motorista_id), cliente(v.cliente_id), placa(v.veiculo_id), brl(v.calc.receita), brl(v.calc.custo), brl(v.calc.lucro)]),
            total: lista.reduce((s, v) => s + v.calc.lucro, 0), rotuloTotal: 'Lucro total' };
    }
    function drillAbast(titulo, lista) {
        return { titulo, cols: ['Data', 'Veículo', 'Fonte', 'Km', 'Litros', 'R$/L', 'km/L', 'Valor'],
            rows: lista.slice().sort((a, b) => String(b.data).localeCompare(String(a.data))).map(a => [fd(a.data), placa(a.veiculo_id), a.fonte || '', n1(a.km, 0), n1(a.litros), brl(a.valor_litro), num(a.kml) ? n1(a.kml) : '—', brl(a.valor_total)]),
            total: lista.reduce((s, a) => s + num(a.valor_total), 0) };
    }
    function abrirDrill(d) {
        fecharDrill();
        const el = document.createElement('div'); el.id = 'biDrill'; el.className = 'bi-modal';
        el.innerHTML = `<div class="bi-modal-box" role="dialog" aria-label="Detalhamento"><div class="bi-modal-h"><h3>${esc(d.titulo)}</h3>
            <div><button class="bi-btn" data-csv>📥 CSV</button> <button class="bi-btn" data-fechar>✕ Fechar</button></div></div>
            <p class="bi-sub">${d.rows.length} registro(s)${d.total !== undefined ? ` · ${esc(d.rotuloTotal || 'Total')}: <b>${brl(d.total)}</b>` : ''}</p>
            <div class="bi-scroll" style="max-height:60vh">${tabela(d.cols, d.rows.slice(0, 500).map(r => ({ c: r })))}</div>${d.rows.length > 500 ? '<p class="bi-sub">Mostrando os 500 primeiros; exporte o CSV para ver todos.</p>' : ''}</div>`;
        el.addEventListener('click', e => {
            if (e.target === el || e.target.closest('[data-fechar]')) fecharDrill();
            if (e.target.closest('[data-csv]')) baixarCSV(d);
        });
        document.body.appendChild(el);
    }
    const fecharDrill = () => document.getElementById('biDrill')?.remove();
    function baixarCSV(d) {
        const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const csv = '﻿' + [d.cols, ...d.rows].map(l => l.map(q).join(';')).join('\r\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = 'gestronix-' + d.titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }

    // ---------- contexto de cálculo ----------
    function contexto(inst) {
        const f0 = estado.filtros[fkey(inst)], dd = D();
        const fdesp = BI.fatosDespesa(dd, movDisp()), frec = BI.fatosReceita(dd);
        const datas = [...fdesp, ...frec].map(x => x.data).concat((dd.turismo_viagens || []).map(v => String(v.data || '').slice(0, 10)));
        const iv = intervalo(f0, datas);
        const f = { ini: iv.ini, fim: iv.fim, veiculo: f0.veiculo, categoria: f0.categoria };
        const meses = BI.meses(iv.iniEf, iv.fimEf).slice(-36);
        const pendentes = typeof proximasManutencoesAtuais === 'function' ? new Set(proximasManutencoesAtuais().filter(i => i.kmFaltando <= 0).map(i => i.veiculoId)).size : null;
        const r = BI.resumo(dd, f, movDisp(), BI.hoje(), pendentes);
        return { dd, f0, f, iv, meses, fdesp, frec, r, desp: r.fatosDespesa, rec: r.fatosReceita };
    }
    const noMes = (lista, m) => lista.filter(x => String(x.data).slice(0, 7) === m);
    const rotMes = m => { const [a, b] = m.split('-'); return `${b}/${a.slice(2)}`; };

    // ---------- ABAS ----------
    function abaExec(c) {
        const { r, f, desp, rec, meses, dd } = c; const a = r.anterior;
        const vg = BI.viagens(dd, f), rv = BI.resumoViagens(vg);
        const pr = (x, y) => a ? delta(x, y) : '';
        let h = secao('Financeiro');
        h += grade(
            kpi('Receita', brl(r.receita), { def: BI.KPI.receita[1], cor: 'verde', sub: pr(r.receita, a?.receita), drill: () => abrirDrill(drillFatos('Receitas do período', rec)) }) +
            kpi('Despesas', brl(r.despesas), { def: BI.KPI.despesas[1], cor: 'vermelho', sub: pr(r.despesas, a?.despesas) && delta(r.despesas, a?.despesas, true), drill: () => abrirDrill(drillFatos('Despesas do período', desp)) }) +
            kpi('Lucro operacional gerencial', brl(r.lucro), { def: BI.KPI.lucro[1], cor: r.lucro >= 0 ? 'verde' : 'vermelho', sub: pr(r.lucro, a?.lucro) }) +
            kpi('Margem de lucro', r.margem === null ? null : pct(r.margem), { def: BI.KPI.margem[1], cor: r.margem !== null && r.margem < 0 ? 'vermelho' : '' }) +
            kpi('Contas a pagar', brl(r.contasPagar), { def: BI.KPI.contasPagar[1], sub: r.vencidasQtd ? `<span class="bi-delta ruim">${r.vencidasQtd} vencida(s): ${brl(r.vencidas)}</span>` : '', drill: () => abrirDrill({ titulo: 'Contas a pagar pendentes', cols: ['Vencimento', 'Fornecedor', 'Descrição', 'Valor'], rows: (dd.contas_pagar || []).filter(x => x.status === 'pendente').sort((p, q) => String(p.data_vencimento).localeCompare(String(q.data_vencimento))).map(x => [fd(x.data_vencimento), x.fornecedor, x.descricao || '', brl(x.valor)]), total: r.contasPagar }) }) +
            kpi('Contas a receber', brl(r.contasReceber), { def: BI.KPI.contasReceber[1], drill: () => abrirDrill({ titulo: 'Contas a receber pendentes', cols: ['Vencimento', 'Cliente', 'Descrição', 'Valor'], rows: (dd.contas_receber || []).filter(x => x.status === 'pendente').map(x => [fd(x.data_vencimento), cliente(x.cliente_id), x.descricao || '', brl(x.valor)]), total: r.contasReceber }) }) +
            kpi('Saldo consolidado dos bancos', brl(r.saldoBancos), { def: BI.KPI.saldoBancos[1], drill: () => abrirDrill({ titulo: 'Saldo por banco', cols: ['Banco', 'Agência', 'Conta', 'Saldo'], rows: (dd.bancos || []).map(b => [b.nome, b.agencia || '', b.conta || '', brl(b.saldo)]), total: r.saldoBancos }) }) +
            kpi('Fluxo de caixa', brl(r.fluxoCaixa), { def: BI.KPI.fluxoCaixa[1], cor: r.fluxoCaixa >= 0 ? 'verde' : 'vermelho', sub: `Entradas ${brl(r.caixa.entradas)} · Saídas ${brl(r.caixa.saidas)}` }));
        h += secao('Frota');
        h += grade(
            kpi('Veículos cadastrados', String(r.veiculos), { def: BI.KPI.veiculos[1] }) +
            kpi('Km rodados no período', r.kmPeriodo === null ? null : n1(r.kmPeriodo, 0) + ' km', { def: BI.KPI.kmPeriodo[1] }) +
            kpi('Custo total da frota', brl(r.custoFrota), { def: BI.KPI.custoFrota[1] }) +
            kpi('Custo médio por km', r.custoKm === null ? null : brl(r.custoKm), { def: BI.KPI.custoKm[1] }) +
            kpi('Consumo médio', r.consumo === null ? null : n1(r.consumo) + ' km/L', { def: BI.KPI.consumo[1] }) +
            kpi('Manutenção vencida (veículos)', r.manutPendente === null ? null : String(r.manutPendente), { def: BI.KPI.manutPendente[1], cor: r.manutPendente ? 'amarelo' : '' }) +
            kpi('Documentos vencendo (30 dias)', String(r.docsVencendo), { def: BI.KPI.docsVencendo[1], cor: r.docsVencendo ? 'amarelo' : '', drill: () => abrirDrill({ titulo: 'Documentos vencidos ou a vencer', cols: ['Documento', 'Quem', 'Vencimento', 'Situação'], rows: BI.documentos(dd, BI.hoje()).map(x => [x.tipo, x.quem, fd(x.vencimento), x.vencido ? 'VENCIDO' : 'a vencer']) }) }));
        h += secao('Operação');
        h += grade(
            kpi('Viagens', String(rv.qtd), { def: BI.KPI.viagens[1], drill: () => abrirDrill(drillViagens('Viagens do período', vg)) }) +
            kpi('Receita de viagens', brl(rv.receita), { def: BI.KPI.receitaViagens[1] }) +
            kpi('Receita média por viagem', rv.receitaMedia === null ? null : brl(rv.receitaMedia)) +
            kpi('Custo médio por viagem', rv.custoMedio === null ? null : brl(rv.custoMedio), { def: BI.KPI.custoViagem[1] }) +
            kpi('Rentabilidade operacional', rv.margem === null ? null : pct(rv.margem), { def: BI.KPI.lucroViagens[1], cor: rv.margem !== null && rv.margem < 0 ? 'vermelho' : '', sub: rv.qtd ? `Lucro: ${brl(rv.lucro)}` : '' }));
        const es = BI.estoque(dd, f), fn = BI.funcionarios(dd);
        h += secao('Estoque e pessoas');
        h += grade(
            kpi('Valor total do estoque', brl(es.valor), { def: BI.KPI.estoqueValor[1] }) +
            kpi('Produtos abaixo do mínimo', String(es.baixo.length), { def: BI.KPI.estoqueBaixo[1], cor: es.baixo.length ? 'amarelo' : '', drill: () => abrirDrill({ titulo: 'Produtos abaixo do mínimo', cols: ['Produto', 'Quantidade', 'Mínimo'], rows: es.baixo.map(p => [p.nome, n1(p.quantidade, 0), n1(p.quantidade_minima, 0)]) }) }) +
            kpi('Funcionários ativos', String(fn.ativos.length), { def: BI.KPI.funcAtivos[1] }) +
            kpi('Custo mensal de pessoal', brl(fn.folha), { def: BI.KPI.folha[1] }));

        // gráficos
        const serieRec = BI.serieMensal(rec, meses), serieDesp = BI.serieMensal(desp, meses), rotM = meses.map(rotMes);
        const drillMes = i => abrirDrill(drillFatos(`Receitas e despesas — ${rotM[i]}`, [...noMes(rec, meses[i]), ...noMes(desp, meses[i])]));
        const porCat = BI.agrupar(desp, 'categoria');
        const custos = BI.custoPorVeiculo(dd, c.fdesp, f).sort((p, q) => q.total - p.total).slice(0, 10);
        const cons = BI.consumoPorVeiculo(dd, f);
        const grupoV = BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), 'veiculo_id');
        const grupoM = BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), 'motorista_id');
        const grupoR = BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), v => `${v.local_saida} → ${v.local_chegada}`);
        const viagensMes = meses.map(m => vg.filter(v => String(v.data).slice(0, 7) === m).length);
        h += secao('Análises');
        h += grade(
            grafico('bx1', 'Receita × despesas ao longo do tempo', 'bar', rotM, [{ label: 'Receita', data: serieRec, backgroundColor: VERDE }, { label: 'Despesas', data: serieDesp, backgroundColor: VERMELHO }], { drill: drillMes }) +
            grafico('bx2', 'Evolução do lucro', 'line', rotM, [{ label: 'Lucro', data: serieRec.map((v, i) => v - serieDesp[i]), borderColor: AZUL, backgroundColor: AZUL, tension: .25 }], { drill: drillMes }) +
            grafico('bx3', 'Evolução dos custos operacionais (veículos)', 'line', rotM, [{ label: 'Custos de veículos', data: BI.serieMensal(desp.filter(x => x.veiculo_id), meses), borderColor: VERMELHO, backgroundColor: VERMELHO, tension: .25 }], { drill: i => abrirDrill(drillFatos(`Custos de veículos — ${rotM[i]}`, noMes(desp.filter(x => x.veiculo_id), meses[i]))) }) +
            grafico('bx4', 'Despesas por categoria', 'doughnut', porCat.map(g => g.chave), [{ data: porCat.map(g => g.total) }], { drill: i => abrirDrill(drillFatos(`Despesas — ${porCat[i].chave}`, porCat[i].itens)) }) +
            grafico('bx5', 'Gastos por veículo (top 10)', 'bar', custos.map(x => placa(x.veiculo_id)), [{ label: 'Gasto', data: custos.map(x => x.total), backgroundColor: VERMELHO }], { horizontal: true, drill: i => abrirDrill(drillFatos(`Gastos — ${placa(custos[i].veiculo_id)}`, custos[i].itens)) }) +
            grafico('bx6', 'Rentabilidade por veículo (viagens)', 'bar', grupoV.map(g => placa(g.chave)), [{ label: 'Lucro das viagens', data: grupoV.map(g => g.total), backgroundColor: grupoV.map(g => g.total >= 0 ? VERDE : VERMELHO) }], { horizontal: true, drill: i => abrirDrill(drillViagens(`Viagens — ${placa(grupoV[i].chave)}`, grupoV[i].itens)) }) +
            grafico('bx7', 'Consumo médio de combustível (km/L)', 'bar', Object.keys(cons).map(placa), [{ label: 'km/L', data: Object.values(cons).map(x => +x.kml.toFixed(2)), backgroundColor: AZUL }], { money: false, drill: i => abrirDrill(drillAbast(`Abastecimentos — ${placa(Object.keys(cons)[i])}`, (dd.abastecimentos || []).filter(a => a.veiculo_id === Object.keys(cons)[i] && BI.noPeriodo(a.data, f.ini, f.fim)))) }) +
            grafico('bx8', 'Desempenho por motorista (lucro das viagens)', 'bar', grupoM.map(g => motorista(g.chave)), [{ label: 'Lucro', data: grupoM.map(g => g.total), backgroundColor: grupoM.map(g => g.total >= 0 ? VERDE : VERMELHO) }], { horizontal: true, drill: i => abrirDrill(drillViagens(`Viagens — ${motorista(grupoM[i].chave)}`, grupoM[i].itens)) }) +
            grafico('bx9', 'Desempenho por rota (lucro das viagens)', 'bar', grupoR.slice(0, 10).map(g => g.chave), [{ label: 'Lucro', data: grupoR.slice(0, 10).map(g => g.total), backgroundColor: grupoR.slice(0, 10).map(g => g.total >= 0 ? VERDE : VERMELHO) }], { horizontal: true, drill: i => abrirDrill(drillViagens(`Rota ${grupoR[i].chave}`, grupoR[i].itens)) }) +
            grafico('bx10', 'Evolução das viagens', 'line', rotM, [{ label: 'Viagens', data: viagensMes, borderColor: AZUL, backgroundColor: AZUL, tension: .25 }], { money: false, drill: i => abrirDrill(drillViagens(`Viagens — ${rotM[i]}`, vg.filter(v => String(v.data).slice(0, 7) === meses[i]))) }), 'bi-grid2');
        return h;
    }

    function abaFin(c) {
        const { r, f, desp, rec, meses, dd } = c; const a = r.anterior; const hoje = BI.hoje();
        let h = secao('Resultado e caixa');
        h += grade(
            kpi('Receita', brl(r.receita), { def: BI.KPI.receita[1], cor: 'verde', sub: a ? delta(r.receita, a.receita) : '', drill: () => abrirDrill(drillFatos('Receitas', rec)) }) +
            kpi('Despesas', brl(r.despesas), { def: BI.KPI.despesas[1], cor: 'vermelho', sub: a ? delta(r.despesas, a.despesas, true) : '', drill: () => abrirDrill(drillFatos('Despesas', desp)) }) +
            kpi('Margem operacional', r.margem === null ? null : pct(r.margem), { def: BI.KPI.margem[1] }) +
            kpi('Lucro gerencial', brl(r.lucro), { def: BI.KPI.lucro[1], cor: r.lucro >= 0 ? 'verde' : 'vermelho' }) +
            kpi('Entradas no caixa', brl(r.caixa.entradas), { def: BI.KPI.fluxoCaixa[1] }) + kpi('Saídas do caixa', brl(r.caixa.saidas)) +
            kpi('Despesas dos módulos a pagar', brl(r.despesasAPagar), { def: BI.KPI.despesasAPagar[1], cor: r.despesasAPagar ? 'amarelo' : '' }) +
            kpi('Saldo consolidado', brl(r.saldoBancos), { def: BI.KPI.saldoBancos[1] }));
        // fluxo por granularidade
        const gran = estado.gran; const chaveG = d => gran === 'diario' ? d : gran === 'anual' ? d.slice(0, 4) : gran === 'semanal' ? (() => { const t = new Date(d + 'T00:00:00Z'); const dia = (t.getUTCDay() + 6) % 7; return BI.addDias(d, -dia); })() : d.slice(0, 7);
        const mv = (dd.financeiro || []).filter(x => BI.noPeriodo(x.data, f.ini, f.fim) && (!f.categoria || x.motivo === f.categoria)); const mapa = new Map();
        mv.forEach(x => { const k = chaveG(String(x.data).slice(0, 10)); const e = mapa.get(k) || { e: 0, s: 0, itens: [] }; if (x.tipo === 'entrada') e.e += num(x.valor); else e.s += num(x.valor); e.itens.push(x); mapa.set(k, e); });
        const ks = [...mapa.keys()].sort(); const rotK = k => gran === 'mensal' ? rotMes(k) : gran === 'anual' ? k : fd(k);
        // saldo reconstituído (consolidado): saldo atual − movimentos posteriores
        let saldoSerie = [], saldoRot = [];
        if ((dd.financeiro || []).length) {
            const fimes = meses.slice(); fimes.forEach(m => { const ultimo = BI.addDias(m + '-28', 4).slice(0, 7) === m ? m + '-31' : BI.addDias(BI.addDias(m + '-01', 32).slice(0, 7) + '-01', -1); const apos = (dd.financeiro || []).filter(x => String(x.data).slice(0, 10) > ultimo).reduce((s, x) => s + (x.tipo === 'entrada' ? num(x.valor) : -num(x.valor)), 0); saldoSerie.push(r.saldoBancos - apos); saldoRot.push(rotMes(m)); });
        }
        const porResp = BI.agrupar(desp.filter(x => x.responsavel), 'responsavel');
        const pagarPeriodo = (dd.contas_pagar || []).filter(x => BI.noPeriodo(x.data_vencimento, f.ini, f.fim) && x.status !== 'cancelado').map(x => ({ valor: x.valor, chave: x.fornecedor || 'Sem fornecedor', x }));
        const porForn = BI.agrupar(pagarPeriodo, 'chave');
        const recCli = BI.agrupar((dd.contas_receber || []).filter(x => x.status === 'recebido' && BI.noPeriodo(x.data_recebimento, f.ini, f.fim)).map(x => ({ valor: x.valor, chave: cliente(x.cliente_id), x })), 'chave');
        const porCat = BI.agrupar(desp, 'categoria');
        const buck = [['Vencidas', x => x < hoje], ['Até 7 dias', x => x >= hoje && x <= BI.addDias(hoje, 7)], ['8 a 30 dias', x => x > BI.addDias(hoje, 7) && x <= BI.addDias(hoje, 30)], ['31 a 60 dias', x => x > BI.addDias(hoje, 30) && x <= BI.addDias(hoje, 60)], ['Acima de 60 dias', x => x > BI.addDias(hoje, 60)]];
        const pend = (dd.contas_pagar || []).filter(x => x.status === 'pendente');
        const linhasB = buck.map(([n, t]) => { const l = pend.filter(x => t(String(x.data_vencimento).slice(0, 10))); return { c: [n, String(l.length), brl(l.reduce((s, x) => s + num(x.valor), 0))], drill: () => abrirDrill({ titulo: `Contas a pagar — ${n}`, cols: ['Vencimento', 'Fornecedor', 'Descrição', 'Valor'], rows: l.map(x => [fd(x.data_vencimento), x.fornecedor, x.descricao || '', brl(x.valor)]), total: l.reduce((s, x) => s + num(x.valor), 0) }) }; });
        const rotM = meses.map(rotMes), sr = BI.serieMensal(rec, meses), sd = BI.serieMensal(desp, meses);
        h += secao('Fluxo de caixa', `<span class="bi-seg">${[['diario', 'Diário'], ['semanal', 'Semanal'], ['mensal', 'Mensal'], ['anual', 'Anual']].map(([k, n]) => `<button data-gran="${k}" class="${gran === k ? 'on' : ''}">${n}</button>`).join('')}</span>`);
        h += grade(
            grafico('bf1', 'Fluxo de caixa (entradas × saídas)', 'bar', ks.map(rotK), [{ label: 'Entradas', data: ks.map(k => mapa.get(k).e), backgroundColor: VERDE }, { label: 'Saídas', data: ks.map(k => mapa.get(k).s), backgroundColor: VERMELHO }], { drill: i => abrirDrill({ titulo: 'Lançamentos — ' + rotK(ks[i]), cols: ['Data', 'Tipo', 'Motivo', 'Descrição', 'Valor'], rows: mapa.get(ks[i]).itens.map(x => [fd(x.data), x.tipo === 'entrada' ? 'Entrada' : 'Saída', x.motivo, x.descricao || '', brl(x.valor)]) }) }) +
            grafico('bf2', 'Evolução do saldo bancário', 'line', saldoRot, [{ label: 'Saldo consolidado', data: saldoSerie, borderColor: AZUL, backgroundColor: AZUL, tension: .2 }], { sub: 'Reconstituído a partir do saldo atual e dos lançamentos do caixa.' }) +
            grafico('bf3', 'Receitas × despesas por mês', 'bar', rotM, [{ label: 'Receita', data: sr, backgroundColor: VERDE }, { label: 'Despesas', data: sd, backgroundColor: VERMELHO }], { drill: i => abrirDrill(drillFatos('Mês ' + rotM[i], [...noMes(rec, meses[i]), ...noMes(desp, meses[i])])) }) +
            grafico('bf4', 'Despesas por categoria', 'doughnut', porCat.map(g => g.chave), [{ data: porCat.map(g => g.total) }], { drill: i => abrirDrill(drillFatos('Despesas — ' + porCat[i].chave, porCat[i].itens)) }) +
            grafico('bf5', 'Despesas por responsável (lançamentos manuais)', 'bar', porResp.map(g => g.chave), [{ label: 'Total', data: porResp.map(g => g.total), backgroundColor: VERMELHO }], { horizontal: true, drill: i => abrirDrill(drillFatos('Responsável ' + porResp[i].chave, porResp[i].itens)) }) +
            grafico('bf6', 'Contas a pagar por fornecedor (vencimento no período)', 'bar', porForn.slice(0, 10).map(g => g.chave), [{ label: 'Total', data: porForn.slice(0, 10).map(g => g.total), backgroundColor: AMARELO }], { horizontal: true }) +
            grafico('bf7', 'Receitas recebidas por cliente', 'bar', recCli.slice(0, 10).map(g => g.chave), [{ label: 'Recebido', data: recCli.slice(0, 10).map(g => g.total), backgroundColor: VERDE }], { horizontal: true }), 'bi-grid2');
        h += secao('Compromissos financeiros (contas a pagar pendentes)');
        h += tabela(['Faixa', 'Qtd.', 'Valor'], linhasB);
        h += secao('Comparação com o período anterior');
        h += a ? tabela(['Indicador', 'Período atual', 'Período anterior', 'Variação'], [['Receita', r.receita, a.receita, false], ['Despesas', r.despesas, a.despesas, true], ['Lucro', r.lucro, a.lucro, false]].map(([n, x, y, inv]) => ({ c: [n, brl(x), brl(y), { h: delta(x, y, inv) || '—' }] }))) + `<p class="bi-sub">Período anterior: ${fd(a.ini)} a ${fd(a.fim)}</p>` : '<p class="bi-vazio">Escolha um período com datas para comparar com o anterior.</p>';
        return h;
    }

    function abaFrota(c) {
        const { r, f, dd, fdesp, desp } = c;
        const custos = BI.custoPorVeiculo(dd, fdesp, f); const an = BI.anomalias(custos.map(x => x.total));
        const linhas = custos.slice().sort((p, q) => (p.custoKm ?? Infinity) - (q.custoKm ?? Infinity)).map((x, i) => ({
            c: [String(i + 1), placa(x.veiculo_id), brl(x.combustivel), brl(x.manutencao), brl(x.pneus), brl(x.oleo), brl(x.multas), brl(x.total), x.km ? n1(x.km, 0) + ' km' : '—', x.custoKm === null ? 'indisponível' : brl(x.custoKm) + '/km', { h: an.suficiente && x.total > an.limite ? '<span class="bi-delta ruim">custo acima do padrão</span>' : '' }],
            drill: () => abrirDrill(drillFatos('Custos — ' + placa(x.veiculo_id), x.itens)) }));
        let h = secao('Indicadores da frota');
        h += grade(kpi('Veículos', String(r.veiculos), { def: BI.KPI.veiculos[1] }) + kpi('Custo total', brl(r.custoFrota), { def: BI.KPI.custoFrota[1] }) + kpi('Km rodados', r.kmPeriodo === null ? null : n1(r.kmPeriodo, 0) + ' km', { def: BI.KPI.kmPeriodo[1] }) +
            kpi('Custo por km', r.custoKm === null ? null : brl(r.custoKm), { def: BI.KPI.custoKm[1] }) + kpi('Consumo médio', r.consumo === null ? null : n1(r.consumo) + ' km/L', { def: BI.KPI.consumo[1] }) +
            kpi('Manutenção vencida', r.manutPendente === null ? null : String(r.manutPendente), { def: BI.KPI.manutPendente[1], cor: r.manutPendente ? 'amarelo' : '' }) + kpi('Documentos vencendo', String(r.docsVencendo), { def: BI.KPI.docsVencendo[1], cor: r.docsVencendo ? 'amarelo' : '' }));
        h += secao('Comparação entre veículos (ordenado do mais econômico por km)');
        h += an.suficiente ? `<p class="bi-sub">Custo anormal = acima de ${brl(an.limite)} (média ${brl(an.media)} + 2 desvios-padrão, ${custos.length} veículos).</p>` : '<p class="bi-sub">Detecção de custo anormal: dados insuficientes (precisa de 4 ou mais veículos com custo no período).</p>';
        h += tabela(['#', 'Veículo', 'Combustível', 'Manutenção', 'Pneus', 'Óleo', 'Multas', 'Total', 'Km', 'Custo/km', 'Alerta'], linhas, { vazio: 'Nenhuma despesa de veículo no período.' });
        const ord = custos.slice().sort((p, q) => q.total - p.total);
        h += secao('Gráficos');
        h += grade(
            grafico('bv1', 'Custo por veículo e categoria', 'bar', ord.map(x => placa(x.veiculo_id)), [{ label: 'Combustível', data: ord.map(x => x.combustivel), backgroundColor: PAL[0] }, { label: 'Manutenção', data: ord.map(x => x.manutencao), backgroundColor: PAL[3] }, { label: 'Pneus', data: ord.map(x => x.pneus), backgroundColor: PAL[4] }, { label: 'Óleo', data: ord.map(x => x.oleo), backgroundColor: PAL[6] }, { label: 'Multas', data: ord.map(x => x.multas), backgroundColor: PAL[2] }], { stack: true, drill: i => abrirDrill(drillFatos('Custos — ' + placa(ord[i].veiculo_id), ord[i].itens)) }) +
            grafico('bv2', 'Custo por km (veículos com km calculado)', 'bar', ord.filter(x => x.custoKm).map(x => placa(x.veiculo_id)), [{ label: 'R$/km', data: ord.filter(x => x.custoKm).map(x => +x.custoKm.toFixed(3)), backgroundColor: AZUL }]), 'bi-grid2');
        return h;
    }

    function abaAbast(c) {
        const { f, dd, meses } = c;
        const lista = (dd.abastecimentos || []).filter(a => BI.noPeriodo(a.data, f.ini, f.fim) && (!f.veiculo || a.veiculo_id === f.veiculo));
        const litros = lista.reduce((s, a) => s + num(a.litros), 0), valor = lista.reduce((s, a) => s + num(a.valor_total), 0);
        const cons = BI.consumoPorVeiculo(dd, f); const consLit = Object.values(cons).reduce((s, x) => s + x.litros, 0);
        const kmMedia = (() => { const por = {}; lista.forEach(a => (por[a.veiculo_id] = por[a.veiculo_id] || []).push(num(a.km))); const d = []; Object.values(por).forEach(ks => { ks.sort((x, y) => x - y); for (let i = 1; i < ks.length; i++) if (ks[i] > ks[i - 1]) d.push(ks[i] - ks[i - 1]); }); return d.length ? d.reduce((s, x) => s + x, 0) / d.length : null; })();
        const fora = BI.consumosForaDoPadrao(dd, f).filter(a => !f.veiculo || a.veiculo_id === f.veiculo);
        const rotM = meses.map(rotMes); const mm = m => lista.filter(a => String(a.data).slice(0, 7) === m);
        const porV = BI.agrupar(lista.map(a => ({ valor: a.litros, v: a.veiculo_id, a })), 'v');
        let h = secao('Indicadores de abastecimento');
        h += grade(kpi('Abastecimentos', String(lista.length), { drill: () => abrirDrill(drillAbast('Abastecimentos do período', lista)) }) + kpi('Litros abastecidos', n1(litros) + ' L') + kpi('Valor total', brl(valor), { def: 'Soma do valor de todos os abastecimentos (inclui bomba própria, que não gera despesa nova).' }) +
            kpi('Preço médio por litro', litros > 0 ? brl(valor / litros) : null, { def: 'Valor total ÷ litros.' }) + kpi('Consumo médio', consLit > 0 ? n1(Object.values(cons).reduce((s, x) => s + x.km, 0) / consLit) + ' km/L' : null, { def: BI.KPI.consumo[1] }) +
            kpi('Km médios entre abastecimentos', kmMedia === null ? null : n1(kmMedia, 0) + ' km', { def: 'Média da diferença de odômetro entre abastecimentos consecutivos do mesmo veículo.' }));
        h += secao('Gráficos');
        h += grade(
            grafico('ba1', 'Consumo por veículo (km/L)', 'bar', Object.keys(cons).map(placa), [{ label: 'km/L', data: Object.values(cons).map(x => +x.kml.toFixed(2)), backgroundColor: AZUL }], { money: false }) +
            grafico('ba2', 'Litros por veículo', 'bar', porV.map(g => placa(g.chave)), [{ label: 'Litros', data: porV.map(g => g.total), backgroundColor: PAL[4] }], { money: false, drill: i => abrirDrill(drillAbast('Abastecimentos — ' + placa(porV[i].chave), porV[i].itens.map(x => x.a))) }) +
            grafico('ba3', 'Histórico mensal (valor)', 'bar', rotM, [{ label: 'Valor', data: meses.map(m => mm(m).reduce((s, a) => s + num(a.valor_total), 0)), backgroundColor: VERMELHO }], { drill: i => abrirDrill(drillAbast('Abastecimentos — ' + rotM[i], mm(meses[i]))) }) +
            grafico('ba4', 'Evolução do preço médio do litro', 'line', rotM, [{ label: 'R$/L', data: meses.map(m => { const l = mm(m); const lt = l.reduce((s, a) => s + num(a.litros), 0); return lt > 0 ? +(l.reduce((s, a) => s + num(a.valor_total), 0) / lt).toFixed(3) : null; }), borderColor: AMARELO, backgroundColor: AMARELO, spanGaps: true, tension: .25 }]), 'bi-grid2');
        h += secao('Consumos fora do padrão');
        h += `<p class="bi-sub">Abastecimentos cujo km/L difere mais de 2 desvios-padrão da média do próprio veículo (precisa de 5 ou mais abastecimentos com km/L).</p>`;
        h += tabela(['Data', 'Veículo', 'km/L', 'Média do veículo', 'Litros'], fora.map(a => ({ c: [fd(a.data), placa(a.veiculo_id), n1(a.kml), n1(a.media), n1(a.litros)] })), { vazio: 'Nenhum consumo fora do padrão (ou dados insuficientes para avaliar).' });
        return h;
    }

    function abaTur(c) {
        const { f, dd, meses } = c; const vg = BI.viagens(dd, f); const rv = BI.resumoViagens(vg);
        const soma = k => vg.reduce((s, v) => s + v.calc.custos[k], 0);
        const g = (chave) => BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), chave);
        const gC = g('cliente_id'), gV = g('veiculo_id'), gR = g(v => `${v.local_saida} → ${v.local_chegada}`), gM = g('motorista_id');
        const rank = vg.slice().sort((a, b) => b.calc.lucro - a.calc.lucro);
        const rotM = meses.map(rotMes); const mm = m => vg.filter(v => String(v.data).slice(0, 7) === m);
        let h = secao('Resultado das viagens');
        h += grade(kpi('Viagens', String(rv.qtd), { drill: () => abrirDrill(drillViagens('Viagens', vg)) }) + kpi('Receita', brl(rv.receita), { cor: 'verde', def: BI.KPI.receitaViagens[1] }) + kpi('Despesas', brl(rv.custo), { cor: 'vermelho' }) +
            kpi('Lucro', brl(rv.lucro), { cor: rv.lucro >= 0 ? 'verde' : 'vermelho' }) + kpi('Margem de lucro', rv.margem === null ? null : pct(rv.margem), { def: BI.KPI.lucroViagens[1] }) +
            kpi('Combustível', brl(soma('combustivel'))) + kpi('Motorista (diárias)', brl(soma('diaria'))) + kpi('Pedágios', brl(soma('pedagio'))) + kpi('Impostos', brl(soma('imposto')), { def: 'Valor da nota × imposto (%) de cada viagem.' }) + kpi('Depreciação', brl(soma('depreciacao'))));
        h += secao('Gráficos');
        const barra = (id, t, gr, lab) => grafico(id, t, 'bar', gr.slice(0, 10).map(x => lab(x.chave)), [{ label: 'Lucro', data: gr.slice(0, 10).map(x => x.total), backgroundColor: gr.slice(0, 10).map(x => x.total >= 0 ? VERDE : VERMELHO) }], { horizontal: true, drill: i => abrirDrill(drillViagens(t + ' — ' + lab(gr[i].chave), gr[i].itens)) });
        h += grade(barra('bt1', 'Rentabilidade por cliente', gC, cliente) + barra('bt2', 'Rentabilidade por veículo', gV, placa) + barra('bt3', 'Rentabilidade por rota', gR, x => x) + barra('bt4', 'Desempenho por motorista', gM, motorista) +
            grafico('bt5', 'Receita e lucro por mês', 'bar', rotM, [{ label: 'Receita', data: meses.map(m => mm(m).reduce((s, v) => s + v.calc.receita, 0)), backgroundColor: VERDE }, { label: 'Lucro', data: meses.map(m => mm(m).reduce((s, v) => s + v.calc.lucro, 0)), backgroundColor: AZUL }], { drill: i => abrirDrill(drillViagens('Viagens — ' + rotM[i], mm(meses[i]))) }), 'bi-grid2');
        h += secao('Comparação entre rotas');
        h += tabela(['Rota', 'Viagens', 'Receita', 'Custos', 'Lucro', 'Margem'], gR.map(x => { const rc = x.itens.reduce((s, v) => s + v.calc.receita, 0), cu = x.itens.reduce((s, v) => s + v.calc.custo, 0); return { c: [x.chave, String(x.qtd), brl(rc), brl(cu), brl(rc - cu), rc > 0 ? pct((rc - cu) / rc) : '—'], drill: () => abrirDrill(drillViagens('Rota ' + x.chave, x.itens)) }; }));
        h += secao('Ranking das viagens mais lucrativas');
        h += tabela(['Data', 'Rota', 'Receita', 'Custos', 'Lucro', 'Margem'], rank.slice(0, 10).map(v => ({ c: [fd(v.data), `${v.local_saida} → ${v.local_chegada}`, brl(v.calc.receita), brl(v.calc.custo), brl(v.calc.lucro), v.calc.margem === null ? '—' : pct(v.calc.margem)] })));
        h += secao('Viagens com prejuízo');
        h += tabela(['Data', 'Rota', 'Receita', 'Custos', 'Prejuízo'], rank.filter(v => v.calc.lucro < 0).reverse().map(v => ({ c: [fd(v.data), `${v.local_saida} → ${v.local_chegada}`, brl(v.calc.receita), brl(v.calc.custo), brl(v.calc.lucro)] })), { vazio: 'Nenhuma viagem com prejuízo no período.' });
        return h;
    }

    function abaManut(c) {
        const { f, dd, meses, fdesp } = c; const cats = ['Manutenção preventiva', 'Manutenção corretiva', 'Pneus', 'Óleo'];
        const l = BI.filtrar(fdesp, { ...f, categoria: '' }).filter(x => cats.includes(x.categoria));
        const por = n => l.filter(x => x.categoria === n); const tot = n => BI.soma(por(n));
        const rotM = meses.map(rotMes); const gV = BI.agrupar(l.filter(x => x.veiculo_id), 'veiculo_id');
        const freq = gV.map(g => { const ds = g.itens.map(x => x.data).sort(); const dias = ds.length > 1 ? BI.diasEntre(ds[0], ds[ds.length - 1]) / (ds.length - 1) : null; return { v: g.chave, qtd: g.qtd, total: g.total, dias, itens: g.itens }; });
        const prox = typeof proximasManutencoesAtuais === 'function' ? proximasManutencoesAtuais() : [];
        let h = secao('Indicadores de manutenção');
        h += grade(kpi('Gasto total', brl(BI.soma(l)), { drill: () => abrirDrill(drillFatos('Manutenções', l)) }) + kpi('Preventiva', brl(tot('Manutenção preventiva'))) + kpi('Corretiva', brl(tot('Manutenção corretiva')), { cor: tot('Manutenção corretiva') > tot('Manutenção preventiva') ? 'amarelo' : '' }) + kpi('Pneus', brl(tot('Pneus'))) + kpi('Óleo', brl(tot('Óleo'))) + kpi('Veículos com manutenção vencida', c.r.manutPendente === null ? null : String(c.r.manutPendente), { def: BI.KPI.manutPendente[1] }));
        h += secao('Gráficos');
        h += grade(
            grafico('bm1', 'Gastos mensais por tipo', 'bar', rotM, cats.map((n, i) => ({ label: n, data: BI.serieMensal(por(n), meses), backgroundColor: PAL[[3, 2, 4, 6][i]] })), { stack: true, drill: i => abrirDrill(drillFatos('Manutenções — ' + rotM[i], noMes(l, meses[i]))) }) +
            grafico('bm2', 'Preventiva × corretiva', 'doughnut', ['Preventiva', 'Corretiva'], [{ data: [tot('Manutenção preventiva'), tot('Manutenção corretiva')], backgroundColor: [VERDE, VERMELHO] }]) +
            grafico('bm3', 'Custo de manutenção por veículo', 'bar', gV.map(g => placa(g.chave)), [{ label: 'Total', data: gV.map(g => g.total), backgroundColor: PAL[3] }], { horizontal: true, drill: i => abrirDrill(drillFatos('Manutenções — ' + placa(gV[i].chave), gV[i].itens)) }), 'bi-grid2');
        h += secao('Frequência e histórico por veículo');
        h += tabela(['Veículo', 'Serviços', 'Total gasto', 'Intervalo médio'], freq.map(x => ({ c: [placa(x.v), String(x.qtd), brl(x.total), x.dias === null ? 'dados insuficientes' : n1(x.dias, 0) + ' dias'], drill: () => abrirDrill(drillFatos('Manutenções — ' + placa(x.v), x.itens)) })));
        h += secao('Próximas manutenções por quilometragem');
        h += tabela(['Veículo', 'Item', 'Situação'], prox.slice(0, 20).map(p => ({ c: [p.veiculo, p.tipo, { h: p.kmFaltando <= 0 ? `<span class="bi-delta ruim">${n1(Math.abs(p.kmFaltando), 0)} km atrasado</span>` : p.kmFaltando <= 2000 ? `<span class="bi-delta amarelo">faltam ${n1(p.kmFaltando, 0)} km</span>` : `faltam ${n1(p.kmFaltando, 0)} km` }] })), { vazio: 'Nenhum item com KM da próxima troca registrado.' });
        return h;
    }

    function abaEst(c) {
        const { f, dd, iv } = c; const es = BI.estoque(dd, f);
        const dias = iv.ini ? BI.diasEntre(iv.ini, iv.fim) + 1 : null;
        const prev = es.consumo.filter(x => x.qtd > 0).map(x => {
            const saidas = (dd.estoque_movimentacoes || []).filter(m => m.produto_id === x.produto.id && m.tipo === 'saida' && BI.noPeriodo(m.data, f.ini, f.fim)).length;
            const diario = dias && saidas >= 3 ? x.qtd / dias : null; return { p: x.produto, diario, restante: diario ? num(x.produto.quantidade) / diario : null, saidas }; });
        const recentes = (dd.estoque_movimentacoes || []).slice().sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 15);
        const nomeP = id => (dd.produtos || []).find(p => p.id === id)?.nome || '—';
        let h = secao('Indicadores de estoque');
        h += grade(kpi('Valor imobilizado', brl(es.valor), { def: BI.KPI.estoqueValor[1] }) + kpi('Abaixo do mínimo', String(es.baixo.length), { def: BI.KPI.estoqueBaixo[1], cor: es.baixo.length ? 'amarelo' : '' }) +
            kpi('Consumo no período', brl(es.totalConsumo), { def: 'Σ quantidade saída × valor unitário atual.' }) + kpi('Giro de estoque', es.giro === null ? null : n1(es.giro, 2) + '×', { def: 'Consumo do período ÷ valor do estoque.' }) + kpi('Valor parado', brl(es.valorParado), { def: 'Produtos com saldo e sem nenhuma saída no período.' }));
        h += secao('Curva ABC (por valor consumido no período)');
        h += grade(grafico('be1', 'Curva ABC', 'bar', es.abc.map(x => x.produto.nome), [{ label: 'Valor consumido', data: es.abc.map(x => x.valor), backgroundColor: es.abc.map(x => x.classe === 'A' ? VERMELHO : x.classe === 'B' ? AMARELO : AZUL) }], { sub: 'Vermelho = classe A (até 80% do valor), amarelo = B (até 95%), azul = C.' }));
        h += tabela(['Classe', 'Produto', 'Qtd. consumida', 'Valor', '% acumulado'], es.abc.map(x => ({ c: [x.classe, x.produto.nome, n1(x.qtd, 0), brl(x.valor), pct(x.pctAcum)] })), { vazio: 'Sem saídas de estoque no período.' });
        h += secao('Produtos mais consumidos e parados');
        h += grade(`<div class="bi-card"><h4>Mais consumidos</h4>${tabela(['Produto', 'Qtd.', 'Valor'], es.consumo.filter(x => x.qtd > 0).slice(0, 8).map(x => ({ c: [x.produto.nome, n1(x.qtd, 0), brl(x.valor)] })))}</div>
            <div class="bi-card"><h4>Parados no período</h4>${tabela(['Produto', 'Saldo', 'Valor'], es.parados.map(x => ({ c: [x.produto.nome, n1(x.produto.quantidade, 0), brl(num(x.produto.quantidade) * num(x.produto.valor_unitario))] })), { vazio: 'Nenhum produto parado.' })}</div>`, 'bi-grid2');
        h += secao('Previsão de reposição');
        h += `<p class="bi-sub">Estimativa = saldo ÷ consumo diário do período. Só calculada com 3 ou mais saídas e um período definido.</p>`;
        h += tabela(['Produto', 'Saldo', 'Consumo diário', 'Dura (dias)'], prev.map(x => ({ c: [x.p.nome, n1(x.p.quantidade, 0), x.diario ? n1(x.diario, 2) : 'dados insuficientes', x.restante === null ? '—' : n1(x.restante, 0)] })), { vazio: 'Sem histórico suficiente.' });
        h += secao('Movimentações recentes');
        h += tabela(['Data', 'Produto', 'Tipo', 'Qtd.', 'Motivo'], recentes.map(m => ({ c: [fd(m.data), nomeP(m.produto_id), m.tipo === 'entrada' ? 'Entrada' : 'Saída', n1(m.quantidade, 0), m.motivo || ''] })));
        return h;
    }

    function abaFunc(c) {
        const { dd, f, meses } = c; const fn = BI.funcionarios(dd); const vg = BI.viagens(dd, f); const gM = BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), 'motorista_id');
        const adm = m => fn.admissoes.filter(x => String(x.data_admissao).slice(0, 7) === m).length, dem = m => fn.demissoes.filter(x => String(x.data_demissao).slice(0, 7) === m).length;
        const rotM = meses.map(rotMes);
        let h = secao('Pessoas e custos');
        h += grade(kpi('Funcionários ativos', String(fn.ativos.length), { def: BI.KPI.funcAtivos[1] }) + kpi('Custo mensal de pessoal', brl(fn.folha), { def: BI.KPI.folha[1] }) + kpi('Salário médio', fn.ativos.length ? brl(fn.folha / fn.ativos.length) : null) + kpi('Demitidos (histórico)', String(fn.demissoes.length)));
        h += secao('Gráficos');
        h += grade(grafico('bp1', 'Custo mensal por função', 'bar', fn.porFuncao.map(x => x.chave), [{ label: 'Salários', data: fn.porFuncao.map(x => x.total), backgroundColor: AZUL }]) +
            grafico('bp2', 'Admissões e desligamentos', 'bar', rotM, [{ label: 'Admissões', data: meses.map(adm), backgroundColor: VERDE }, { label: 'Desligamentos', data: meses.map(dem), backgroundColor: VERMELHO }], { money: false }) +
            grafico('bp3', 'Viagens por motorista (período)', 'bar', gM.map(g => motorista(g.chave)), [{ label: 'Viagens', data: gM.map(g => g.qtd), backgroundColor: PAL[4] }], { money: false, horizontal: true, drill: i => abrirDrill(drillViagens('Viagens — ' + motorista(gM[i].chave), gM[i].itens)) }), 'bi-grid2');
        h += secao('Distribuição por função');
        h += tabela(['Função', 'Funcionários', 'Custo mensal'], fn.porFuncao.map(x => ({ c: [x.chave, String(x.qtd), brl(x.total)] })));
        h += `<p class="bi-sub">Custos por departamento: indisponível — o cadastro não possui o campo departamento (a distribuição é feita por função).</p>`;
        return h;
    }
    const RENDER = { exec: abaExec, fin: abaFin, frota: abaFrota, abast: abaAbast, tur: abaTur, manut: abaManut, est: abaEst, func: abaFunc };

    // ---------- gráficos ----------
    function desenhar(inst) {
        inst.charts.forEach(ch => ch.destroy()); inst.charts = [];
        if (typeof Chart === 'undefined') return;
        inst.pend.forEach(s => {
            const el = document.getElementById(s.id); if (!el) return;
            const circ = s.tipo === 'doughnut';
            const ds = s.datasets.map((d, i) => ({ ...(circ ? { backgroundColor: PAL } : { backgroundColor: PAL[i % PAL.length], borderColor: PAL[i % PAL.length] }), ...d }));
            const fmt = v => s.money === false ? n1(v, v % 1 ? 2 : 0) : brl(v);
            const curto = v => { if (s.money === false) return n1(v, v % 1 ? 1 : 0); const a = Math.abs(v), sg = v < 0 ? '-' : ''; return a >= 1e6 ? `${sg}R$ ${n1(a / 1e6, 1)} mi` : a >= 1e3 ? `${sg}R$ ${n1(a / 1e3, a >= 1e4 ? 0 : 1)} mil` : `${sg}R$ ${n1(a, 0)}`; };
            const ch = new Chart(el.getContext('2d'), { type: s.tipo, data: { labels: s.labels, datasets: ds }, options: {
                responsive: true, maintainAspectRatio: false, indexAxis: s.horizontal ? 'y' : 'x',
                plugins: { legend: { display: ds.length > 1 || circ, position: 'bottom' }, tooltip: { callbacks: { label: x => `${x.dataset.label ? x.dataset.label + ': ' : x.label + ': '}${fmt(circ ? x.parsed : (s.horizontal ? x.parsed.x : x.parsed.y))}` } } },
                scales: circ ? {} : { x: { stacked: !!s.stack, ticks: s.horizontal ? { callback: v => curto(v) } : {} }, y: { stacked: !!s.stack, beginAtZero: true, ticks: s.horizontal ? {} : { callback: v => curto(v) } } },
                onClick: (e, els) => { if (s.drill && els.length) s.drill(els[0].index, els[0].datasetIndex); },
                onHover: (e, els) => { e.native.target.style.cursor = s.drill && els.length ? 'pointer' : 'default'; } } });
            inst.charts.push(ch);
        });
    }

    // ---------- tela ----------
    function opcoesVeiculo(sel) { return '<option value="">Todos os veículos</option>' + (D().veiculos || []).slice().sort((a, b) => String(a.placa).localeCompare(String(b.placa))).map(v => `<option value="${esc(v.id)}" ${v.id === sel ? 'selected' : ''}>${esc(v.placa)}</option>`).join(''); }
    function opcoesCategoria(sel) { const cats = [...new Set(BI.fatosDespesa(D(), movDisp()).map(x => x.categoria))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')); return '<option value="">Todas as categorias</option>' + cats.map(k => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(k)}</option>`).join(''); }

    function render(inst) {
        inst = inst || INST_BI; cur = inst;
        const root = document.getElementById(inst.rootId); if (!root) return;
        inst.pend = []; inst.acoes = {}; seq = 0;
        const aba = inst.aba, fk = fkey(inst), f0 = estado.filtros[fk];
        let corpo = '';
        try { const ctx = contexto(inst); corpo = RENDER[aba](ctx);
            if (ctx.iv.ini && ctx.iv.fim) corpo = `<p class="bi-sub" style="margin:0 0 8px">Período: <b>${fd(ctx.iv.ini)}</b> a <b>${fd(ctx.iv.fim)}</b>${ctx.r.anterior ? ` · comparado a ${fd(ctx.r.anterior.ini)} – ${fd(ctx.r.anterior.fim)}` : ''}</p>` + corpo; }
        catch (e) { console.error(e); corpo = `<p class="bi-vazio">Não foi possível montar este painel: ${esc(e.message)}</p>`; }
        const atual = window.ultimaAtualizacao ? new Date(window.ultimaAtualizacao).toLocaleString('pt-BR') : '—';
        const aviso = movDisp() ? '' : '<div class="bi-aviso">As despesas dos módulos estão sendo lidas diretamente de abastecimentos, pneus, óleo, manutenções e multas. Rode o script docs/sql/001_movimentacoes.sql para ativar o controle de pagamento e estorno.</div>';
        const titulo = inst.fixa ? '<h2>📊 Dashboard</h2>' : '<h2>🧠 Gestronix BI</h2>';
        root.innerHTML = `<div class="bi-head"><div>${titulo}<p class="bi-sub">Dados reais do sistema · carregados em ${esc(atual)} <button class="bi-btn" data-atualizar>↻ Atualizar</button></p></div></div>
            ${inst.fixa ? '' : `<div class="bi-tabs">${inst.abas.map(([k, n]) => `<button data-aba="${k}" class="${k === aba ? 'on' : ''}">${n}</button>`).join('')}</div>`}${aviso}
            <div class="bi-filtros">
              <div class="bi-seg">${[['mes', 'Este mês'], ['90d', '90 dias'], ['ano', 'Este ano'], ['tudo', 'Tudo']].map(([k, n]) => `<button data-preset="${k}" class="${f0.preset === k ? 'on' : ''}">${n}</button>`).join('')}</div>
              <label>De <input type="date" data-f="ini" value="${esc(f0.preset === 'custom' ? f0.ini : '')}"></label><label>Até <input type="date" data-f="fim" value="${esc(f0.preset === 'custom' ? f0.fim : '')}"></label>
              <select data-f="veiculo" aria-label="Filtrar por veículo">${opcoesVeiculo(f0.veiculo)}</select>
              ${['exec', 'fin', 'frota', 'manut'].includes(aba) ? `<select data-f="categoria" aria-label="Filtrar por categoria">${opcoesCategoria(f0.categoria)}</select>` : ''}
              <button class="bi-btn" data-limpar>Limpar filtros</button></div>
            ${f0.veiculo && ['exec', 'fin'].includes(aba) ? '<p class="bi-sub">Com filtro de veículo: receitas, caixa, contas e saldo dos bancos não são separados por veículo e aparecem completos; despesas, viagens e consumo mostram só o veículo escolhido.</p>' : ''}
            <div class="bi-corpo">${corpo}</div>`;
        desenhar(inst);
    }

    function montar(inst) {
        const root = document.getElementById(inst.rootId); if (!root || root.dataset.pronto) return; root.dataset.pronto = '1';
        const rr = () => render(inst);
        root.addEventListener('click', async e => {
            const t = e.target;
            const aba = t.closest('[data-aba]'); if (aba) { inst.aba = aba.dataset.aba; rr(); return; }
            const pre = t.closest('[data-preset]'); if (pre) { estado.filtros[fkey(inst)].preset = pre.dataset.preset; rr(); return; }
            const gr = t.closest('[data-gran]'); if (gr) { estado.gran = gr.dataset.gran; rr(); return; }
            if (t.closest('[data-limpar]')) { estado.filtros[fkey(inst)] = novoFiltro(); rr(); return; }
            if (t.closest('[data-atualizar]')) { if (typeof loadData === 'function') await loadData(); rr(); return; }
            const k = t.closest('[data-k]'); if (k && inst.acoes[k.dataset.k]) inst.acoes[k.dataset.k]();
        });
        root.addEventListener('keydown', e => { if (e.key === 'Enter') { const k = e.target.closest?.('[data-k]'); if (k && inst.acoes[k.dataset.k]) inst.acoes[k.dataset.k](); } });
        root.addEventListener('change', e => {
            const el = e.target.closest('[data-f]'); if (!el) return; const f = estado.filtros[fkey(inst)]; f[el.dataset.f] = el.value;
            if (el.dataset.f === 'ini' || el.dataset.f === 'fim') f.preset = 'custom'; rr();
        });
        if (!window.__biEsc) { window.__biEsc = true; document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharDrill(); }); }
    }

    window.abrirBI = function () { montar(INST_BI); render(INST_BI); };
    window.abrirDashBI = function () { montar(INST_DASH); render(INST_DASH); };
    window.__biRender = () => render(INST_BI);
    window.__biEstado = estado; window.__biCharts = () => [...INST_DASH.charts, ...INST_BI.charts];
})();
