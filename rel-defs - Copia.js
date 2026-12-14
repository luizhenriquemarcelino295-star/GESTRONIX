/* Gestronix — definições dos relatórios (só dados; sem tela e sem PDF).
 * Cada relatório devolve { kpis, graficos, secoes, obs } a partir dos dados reais e dos filtros.
 * Valores ficam crus (números/datas); a formatação é feita na hora de gerar PDF, Excel ou CSV.
 * Relatório gerencial: não é contabilidade fiscal oficial. */
(function (root) {
    'use strict';
    const BI = (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./bi-core.js') : root.BI;
    const REL = {}; const num = BI.num;

    // ---------- formatação ----------
    const nf = (n, d) => num(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const mesRot = m => { const [a, b] = String(m).split('-'); return `${MESES[Number(b) - 1]}/${a}`; };
    const dataBR = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
    REL.fmt = (t, v) => {
        if (v === null || v === undefined || v === '') return t === 'text' ? '' : '—';
        switch (t) {
            case 'brl': return (num(v) < 0 ? '-R$ ' : 'R$ ') + nf(Math.abs(num(v)), 2);
            case 'num1': return nf(v, 1); case 'num2': return nf(v, 2);
            case 'int': return nf(v, 0); case 'km': return nf(v, 0) + ' km';
            case 'litros': return nf(v, 1) + ' L'; case 'kml': return nf(v, 2) + ' km/L';
            case 'pct': return nf(num(v) * 100, 1) + '%'; case 'brlkm': return 'R$ ' + nf(v, 3) + '/km';
            case 'date': return dataBR(v); default: return String(v);
        }
    };
    REL.alinhaDireita = t => !['text', 'date'].includes(t);

    // ---------- contexto ----------
    REL.contexto = (data, filtros, opts = {}) => {
        const hoje = opts.hoje || BI.hoje(), movDisp = !!opts.movDisp;
        const fd = BI.fatosDespesa(data, movDisp), fr = BI.fatosReceita(data);
        const datas = [...fd, ...fr].map(x => x.data).concat((data.turismo_viagens || []).map(v => String(v.data || '').slice(0, 10)));
        const iv = BI.intervalo(filtros, datas, hoje);
        const f = { ini: iv.ini, fim: iv.fim, veiculo: filtros.veiculo || '', categoria: filtros.categoria || '' };
        const meses = BI.meses(iv.iniEf, iv.fimEf).slice(-36);
        const r = BI.resumo(data, f, movDisp, hoje, opts.manutPendentes === undefined ? null : opts.manutPendentes);
        const find = (tab, id) => (data[tab] || []).find(x => x.id === id);
        return { dd: data, f, iv, meses, fd, fr, r, hoje, movDisp, desp: r.fatosDespesa, rec: r.fatosReceita, filtros,
            proximas: opts.proximasManutencoes || [],
            placa: id => find('veiculos', id)?.placa || '—', motorista: id => find('motoristas', id)?.nome || 'Sem motorista',
            cliente: id => find('clientes', id)?.nome || 'Sem cliente', produto: id => find('produtos', id)?.nome || '—' };
    };
    REL.descricaoFiltros = (C, nomes = {}) => {
        const p = C.iv.ini && C.iv.fim ? `${dataBR(C.iv.ini)} a ${dataBR(C.iv.fim)}` : `Todo o histórico (${dataBR(C.iv.iniEf)} a ${dataBR(C.iv.fimEf)})`;
        const out = [['Período', p]];
        out.push(['Veículo', C.f.veiculo ? C.placa(C.f.veiculo) : 'Todos']);
        out.push(['Categoria', C.f.categoria || 'Todas']);
        return out;
    };

    // ---------- helpers de montagem ----------
    const soma = (l, k) => l.reduce((s, x) => s + num(typeof k === 'function' ? k(x) : x[k]), 0);
    const pct = (a, b) => (b > 0 ? a / b : null);
    const col = (h, t = 'text', total = false) => ({ h, t, total });
    const kpi = (l, v, t, tone = 'azul', sub = '') => ({ l, v, t, tone, sub });
    const tonePosNeg = v => (v >= 0 ? 'verde' : 'vermelho');
    const varSub = (a, b, inverter) => { const v = BI.variacao(a, b); if (v === null) return ''; return `${v >= 0 ? '+' : '-'}${nf(Math.abs(v) * 100, 1)}% vs. período anterior`; };
    const topObs = (grupos, total, nome, fmtT = 'brl') => grupos.length && total > 0 ? `Maior parcela de ${nome}: "${grupos[0].chave}" com ${REL.fmt(fmtT, grupos[0].total)} (${nf(grupos[0].total / total * 100, 1)}% do total).` : null;
    const tabelaCat = (grupos, total) => grupos.map(g => [g.chave, g.qtd, g.total, pct(g.total, total)]);
    const colsCat = [col('Categoria'), col('Qtd.', 'int', true), col('Valor', 'brl', true), col('% do total', 'pct')];
    const porMes = (lista, meses, fn) => meses.map(m => lista.filter(x => String(x.data).slice(0, 7) === m));
    const nomeStatus = s => ({ registrada: 'A pagar', paga: 'Paga', recebida: 'Recebida' }[s] || s || '');

    // ---------- relatórios ----------
    const R = [];
    const def = (id, grupo, titulo, descricao, perfis, gerar) => R.push({ id, grupo, titulo, descricao, perfis, gerar });
    const FIN = ['admin', 'financeiro'];

    def('demonstrativo', 'Financeiro', 'Demonstrativo gerencial de receitas e despesas', 'Receitas, despesas e resultado por mês e por categoria, com comparação ao período anterior.', FIN, C => {
        const { r, desp, rec, meses } = C, a = r.anterior;
        const sr = BI.serieMensal(rec, meses), sd = BI.serieMensal(desp, meses);
        const secoes = [
            { titulo: 'Resultado por mês', cols: [col('Mês'), col('Receitas', 'brl', true), col('Despesas', 'brl', true), col('Resultado', 'brl', true)], rows: meses.map((m, i) => [mesRot(m), sr[i], sd[i], sr[i] - sd[i]]) },
            { titulo: 'Receitas por categoria', cols: colsCat, rows: tabelaCat(BI.agrupar(rec, 'categoria'), r.receita) },
            { titulo: 'Despesas por categoria', cols: colsCat, rows: tabelaCat(BI.agrupar(desp, 'categoria'), r.despesas) }];
        if (a) secoes.push({ titulo: 'Comparação com o período anterior', nota: `Período anterior: ${dataBR(a.ini)} a ${dataBR(a.fim)}.`, cols: [col('Indicador'), col('Atual', 'brl'), col('Anterior', 'brl'), col('Variação', 'pct')], rows: [['Receita', r.receita, a.receita, BI.variacao(r.receita, a.receita)], ['Despesas', r.despesas, a.despesas, BI.variacao(r.despesas, a.despesas)], ['Lucro', r.lucro, a.lucro, BI.variacao(r.lucro, a.lucro)]] });
        const obs = [r.lucro >= 0 ? `No período, as receitas superaram as despesas em ${REL.fmt('brl', r.lucro)}.` : `No período, as despesas superaram as receitas em ${REL.fmt('brl', -r.lucro)}.`,
            topObs(BI.agrupar(desp, 'categoria'), r.despesas, 'despesa'), topObs(BI.agrupar(rec, 'categoria'), r.receita, 'receita'),
            a && BI.variacao(r.despesas, a.despesas) !== null ? `As despesas ${r.despesas >= a.despesas ? 'subiram' : 'caíram'} ${nf(Math.abs(BI.variacao(r.despesas, a.despesas)) * 100, 1)}% em relação ao período anterior.` : null].filter(Boolean);
        return { kpis: [kpi('Receita', r.receita, 'brl', 'verde', a ? varSub(r.receita, a.receita) : ''), kpi('Despesas', r.despesas, 'brl', 'vermelho', a ? varSub(r.despesas, a.despesas) : ''), kpi('Lucro gerencial', r.lucro, 'brl', tonePosNeg(r.lucro)), kpi('Margem', r.margem, 'pct', r.margem !== null && r.margem < 0 ? 'vermelho' : 'azul')],
            graficos: [{ tipo: 'bar', titulo: 'Receitas × despesas por mês', labels: meses.map(mesRot), datasets: [{ label: 'Receitas', data: sr, color: '#2e7d32' }, { label: 'Despesas', data: sd, color: '#c62828' }] },
                { tipo: 'doughnut', titulo: 'Despesas por categoria', ...(() => { const g = BI.agrupar(desp, 'categoria'); return { labels: g.map(x => x.chave), datasets: [{ data: g.map(x => x.total) }] }; })() }], secoes, obs };
    });

    def('fluxo', 'Financeiro', 'Fluxo de caixa', 'Entradas e saídas efetivamente lançadas no caixa, por mês e em detalhe, com saldo dos bancos.', FIN, C => {
        const { dd, f, meses } = C; const cx = BI.caixa(dd, f);
        const mov = (dd.financeiro || []).filter(x => BI.noPeriodo(x.data, f.ini, f.fim) && (!f.categoria || x.motivo === f.categoria)).sort((p, q) => String(p.data).localeCompare(String(q.data)));
        const ent = meses.map(m => soma(mov.filter(x => x.tipo === 'entrada' && String(x.data).slice(0, 7) === m), 'valor')), sai = meses.map(m => soma(mov.filter(x => x.tipo === 'saida' && String(x.data).slice(0, 7) === m), 'valor'));
        let acum = 0; const acumulado = meses.map((m, i) => (acum += ent[i] - sai[i]));
        const banco = id => (dd.bancos || []).find(b => b.id === id)?.nome || '—';
        return { kpis: [kpi('Entradas', cx.entradas, 'brl', 'verde'), kpi('Saídas', cx.saidas, 'brl', 'vermelho'), kpi('Fluxo líquido', cx.liquido, 'brl', tonePosNeg(cx.liquido)), kpi('Saldo atual dos bancos', C.r.saldoBancos, 'brl')],
            graficos: [{ tipo: 'bar', titulo: 'Entradas × saídas por mês', labels: meses.map(mesRot), datasets: [{ label: 'Entradas', data: ent, color: '#2e7d32' }, { label: 'Saídas', data: sai, color: '#c62828' }] },
                { tipo: 'line', titulo: 'Fluxo líquido acumulado no período', labels: meses.map(mesRot), datasets: [{ label: 'Acumulado', data: acumulado, color: '#0066cc' }] }],
            secoes: [{ titulo: 'Fluxo por mês', cols: [col('Mês'), col('Entradas', 'brl', true), col('Saídas', 'brl', true), col('Líquido', 'brl', true), col('Acumulado', 'brl')], rows: meses.map((m, i) => [mesRot(m), ent[i], sai[i], ent[i] - sai[i], acumulado[i]]) },
                { titulo: 'Saldo atual por banco', cols: [col('Banco'), col('Agência'), col('Conta'), col('Saldo', 'brl', true)], rows: (dd.bancos || []).map(b => [b.nome, b.agencia || '', b.conta || '', num(b.saldo)]) },
                { titulo: 'Lançamentos do período', nota: 'Estornos aparecem como entrada de estorno. Transferências entre bancos não entram (não são receita nem despesa).', cols: [col('Data', 'date'), col('Tipo'), col('Motivo'), col('Banco'), col('Descrição'), col('Valor', 'brl')], rows: mov.map(x => [x.data, x.tipo === 'entrada' ? 'Entrada' : 'Saída', x.motivo || '', banco(x.banco_id), x.descricao || '', (x.tipo === 'entrada' ? 1 : -1) * num(x.valor)]) }],
            obs: [cx.liquido >= 0 ? `O caixa teve geração líquida de ${REL.fmt('brl', cx.liquido)} no período.` : `O caixa teve consumo líquido de ${REL.fmt('brl', -cx.liquido)} no período.`, `${mov.length} lançamento(s) no período.`] };
    });

    def('dre', 'Financeiro', 'DRE gerencial', 'Demonstração gerencial do resultado: receitas, despesas por categoria, resultado e margem.', FIN, C => {
        const { r, desp, rec } = C, a = r.anterior; const fa = a ? { ...C.f, ini: a.ini, fim: a.fim } : null;
        const recA = fa ? BI.filtrar(BI.fatosReceita(C.dd), { ...fa, veiculo: null }) : [], despA = fa ? BI.filtrar(C.fd, fa) : [];
        const gRec = BI.agrupar(rec, 'categoria'), gDesp = BI.agrupar(desp, 'categoria');
        const valA = (lista, cat) => soma(lista.filter(x => x.categoria === cat), 'valor');
        const linha = (nome, v, ant, nivel = 0) => [(nivel ? '    ' : '') + nome, v, pct(v, r.receita), a ? ant : null, a ? BI.variacao(v, ant) : null];
        const rows = [linha('(+) RECEITAS', r.receita, a?.receita), ...gRec.map(g => linha(g.chave, g.total, valA(recA, g.chave), 1)),
            linha('(-) DESPESAS', r.despesas, a?.despesas), ...gDesp.map(g => linha(g.chave, g.total, valA(despA, g.chave), 1)),
            linha('(=) RESULTADO OPERACIONAL GERENCIAL', r.lucro, a?.lucro)];
        return { kpis: [kpi('Receitas', r.receita, 'brl', 'verde'), kpi('Despesas', r.despesas, 'brl', 'vermelho'), kpi('Resultado', r.lucro, 'brl', tonePosNeg(r.lucro)), kpi('Margem', r.margem, 'pct', r.margem !== null && r.margem < 0 ? 'vermelho' : 'azul')],
            graficos: [{ tipo: 'bar', titulo: 'Composição do resultado', labels: ['Receitas', 'Despesas', 'Resultado'], datasets: [{ label: 'R$', data: [r.receita, r.despesas, r.lucro], color: '#0066cc' }], full: true }],
            secoes: [{ titulo: 'Demonstração do resultado', nota: 'Base de caixa e despesas registradas dos módulos. Documento de gestão: não substitui a contabilidade fiscal oficial.', cols: [col('Descrição'), col('Valor', 'brl'), col('% da receita', 'pct'), col('Período anterior', 'brl'), col('Variação', 'pct')], rows, destaque: [0, 1 + gRec.length, 2 + gRec.length + gDesp.length] }],
            obs: [`Margem gerencial no período: ${r.margem === null ? 'indisponível (sem receitas)' : nf(r.margem * 100, 1) + '%'}.`, topObs(gDesp, r.despesas, 'despesa')].filter(Boolean) };
    });

    def('contas', 'Financeiro', 'Contas a pagar e a receber', 'Compromissos pendentes, vencidas, pagas e recebidas, com faixas de vencimento.', FIN, C => {
        const { dd, f, hoje } = C; const pend = (dd.contas_pagar || []).filter(x => x.status === 'pendente'), rec = (dd.contas_receber || []).filter(x => x.status === 'pendente');
        const pagas = (dd.contas_pagar || []).filter(x => x.status === 'pago' && BI.noPeriodo(x.data_pagamento, f.ini, f.fim)), recebidas = (dd.contas_receber || []).filter(x => x.status === 'recebido' && BI.noPeriodo(x.data_recebimento, f.ini, f.fim));
        const sit = x => String(x.data_vencimento).slice(0, 10) < hoje ? 'VENCIDA' : 'A vencer';
        const ord = (l) => l.slice().sort((p, q) => String(p.data_vencimento).localeCompare(String(q.data_vencimento)));
        const buck = [['Vencidas', x => x < hoje], ['Até 7 dias', x => x >= hoje && x <= BI.addDias(hoje, 7)], ['8 a 30 dias', x => x > BI.addDias(hoje, 7) && x <= BI.addDias(hoje, 30)], ['31 a 60 dias', x => x > BI.addDias(hoje, 30) && x <= BI.addDias(hoje, 60)], ['Acima de 60 dias', x => x > BI.addDias(hoje, 60)]];
        const totP = soma(pend, 'valor'), totR = soma(rec, 'valor'), venc = pend.filter(x => sit(x) === 'VENCIDA');
        const cliente = id => C.cliente(id);
        return { kpis: [kpi('A pagar (pendente)', totP, 'brl', 'vermelho'), kpi('Vencidas', soma(venc, 'valor'), 'brl', venc.length ? 'vermelho' : 'azul', `${venc.length} conta(s)`), kpi('A receber (pendente)', totR, 'brl', 'verde'), kpi('Previsto: receber − pagar', totR - totP, 'brl', tonePosNeg(totR - totP))],
            graficos: [{ tipo: 'bar', titulo: 'Contas a pagar por faixa de vencimento', labels: buck.map(b => b[0]), datasets: [{ label: 'A pagar', data: buck.map(([n, t]) => soma(pend.filter(x => t(String(x.data_vencimento).slice(0, 10))), 'valor')), color: '#c62828' }], full: true }],
            secoes: [{ titulo: 'Contas a pagar por faixa', cols: [col('Faixa'), col('Qtd.', 'int', true), col('Valor', 'brl', true)], rows: buck.map(([n, t]) => { const l = pend.filter(x => t(String(x.data_vencimento).slice(0, 10))); return [n, l.length, soma(l, 'valor')]; }) },
                { titulo: 'Contas a pagar pendentes', cols: [col('Vencimento', 'date'), col('Fornecedor'), col('Descrição'), col('Situação'), col('Valor', 'brl', true)], rows: ord(pend).map(x => [x.data_vencimento, x.fornecedor || '', x.descricao || '', sit(x), num(x.valor)]) },
                { titulo: 'Contas a receber pendentes', cols: [col('Vencimento', 'date'), col('Cliente'), col('Descrição'), col('Situação'), col('Valor', 'brl', true)], rows: ord(rec).map(x => [x.data_vencimento, cliente(x.cliente_id), x.descricao || '', sit(x), num(x.valor)]) },
                { titulo: 'Contas pagas no período', cols: [col('Pagamento', 'date'), col('Fornecedor'), col('Descrição'), col('Valor', 'brl', true)], rows: pagas.map(x => [x.data_pagamento, x.fornecedor || '', x.descricao || '', num(x.valor)]) },
                { titulo: 'Contas recebidas no período', cols: [col('Recebimento', 'date'), col('Cliente'), col('Descrição'), col('Valor', 'brl', true)], rows: recebidas.map(x => [x.data_recebimento, cliente(x.cliente_id), x.descricao || '', num(x.valor)]) }],
            obs: [venc.length ? `Há ${venc.length} conta(s) a pagar vencida(s), somando ${REL.fmt('brl', soma(venc, 'valor'))}.` : 'Não há contas a pagar vencidas.', `Saldo atual dos bancos: ${REL.fmt('brl', C.r.saldoBancos)}.`] };
    });

    def('despesas_categoria', 'Financeiro', 'Despesas por categoria', 'Total, quantidade, ticket médio e participação de cada categoria, com as maiores despesas.', FIN, C => {
        const { r, desp, meses } = C; const g = BI.agrupar(desp, 'categoria'); const maiores = desp.slice().sort((a, b) => b.valor - a.valor).slice(0, 25);
        return { kpis: [kpi('Despesas', r.despesas, 'brl', 'vermelho'), kpi('Categorias', g.length, 'int'), kpi('Lançamentos', desp.length, 'int'), kpi('Ticket médio', desp.length ? r.despesas / desp.length : null, 'brl')],
            graficos: [{ tipo: 'doughnut', titulo: 'Participação por categoria', labels: g.map(x => x.chave), datasets: [{ data: g.map(x => x.total) }] }, { tipo: 'bar', horizontal: true, titulo: 'Maiores categorias', labels: g.slice(0, 8).map(x => x.chave), datasets: [{ label: 'Valor', data: g.slice(0, 8).map(x => x.total), color: '#c62828' }] }],
            secoes: [{ titulo: 'Despesas por categoria', cols: [col('Categoria'), col('Qtd.', 'int', true), col('Valor', 'brl', true), col('Ticket médio', 'brl'), col('% do total', 'pct')], rows: g.map(x => [x.chave, x.qtd, x.total, x.total / x.qtd, pct(x.total, r.despesas)]) },
                { titulo: 'Maiores despesas do período', cols: [col('Data', 'date'), col('Categoria'), col('Descrição'), col('Veículo'), col('Valor', 'brl')], rows: maiores.map(x => [x.data, x.categoria, x.descricao || '', x.veiculo_id ? C.placa(x.veiculo_id) : '', x.valor]) }],
            obs: [topObs(g, r.despesas, 'despesa'), g.length > 1 ? `As 3 maiores categorias somam ${nf(pct(soma(g.slice(0, 3), 'total'), r.despesas) * 100, 1)}% das despesas.` : null].filter(Boolean) };
    });

    def('despesas_veiculo', 'Frota', 'Despesas por veículo', 'Custo total de cada veículo separado em combustível, manutenção, pneus, óleo e multas.', null, C => {
        const { dd, f, r } = C; const cv = BI.custoPorVeiculo(dd, C.fd, f).sort((a, b) => b.total - a.total); const an = BI.anomalias(cv.map(x => x.total)); const tot = soma(cv, 'total');
        return { kpis: [kpi('Custo da frota', tot, 'brl', 'vermelho'), kpi('Veículos com custo', cv.length, 'int'), kpi('Custo médio por veículo', cv.length ? tot / cv.length : null, 'brl'), kpi('Maior custo', cv[0] ? cv[0].total : null, 'brl', 'amarelo', cv[0] ? C.placa(cv[0].veiculo_id) : '')],
            graficos: [{ tipo: 'bar', stack: true, titulo: 'Custo por veículo e categoria', labels: cv.map(x => C.placa(x.veiculo_id)), full: true, datasets: [{ label: 'Combustível', data: cv.map(x => x.combustivel), color: '#0066cc' }, { label: 'Manutenção', data: cv.map(x => x.manutencao), color: '#f9a825' }, { label: 'Pneus', data: cv.map(x => x.pneus), color: '#00838f' }, { label: 'Óleo', data: cv.map(x => x.oleo), color: '#ef6c00' }, { label: 'Multas', data: cv.map(x => x.multas), color: '#c62828' }] }],
            secoes: [{ titulo: 'Custo por veículo', cols: [col('Veículo'), col('Combustível', 'brl', true), col('Manutenção', 'brl', true), col('Pneus', 'brl', true), col('Óleo', 'brl', true), col('Multas', 'brl', true), col('Total', 'brl', true), col('% da frota', 'pct')], rows: cv.map(x => [C.placa(x.veiculo_id), x.combustivel, x.manutencao, x.pneus, x.oleo, x.multas, x.total, pct(x.total, tot)]) }],
            obs: [cv[0] ? `Veículo de maior custo: ${C.placa(cv[0].veiculo_id)} (${REL.fmt('brl', cv[0].total)}, ${nf(pct(cv[0].total, tot) * 100, 1)}% da frota).` : null,
                an.suficiente ? `Limite de custo anormal: ${REL.fmt('brl', an.limite)} (média + 2 desvios). ${cv.filter(x => x.total > an.limite).length ? 'Acima do limite: ' + cv.filter(x => x.total > an.limite).map(x => C.placa(x.veiculo_id)).join(', ') + '.' : 'Nenhum veículo acima do limite.'}` : 'Detecção de custo anormal: dados insuficientes (precisa de 4 ou mais veículos com custo).'].filter(Boolean) };
    });

    def('custo_km', 'Frota', 'Custo por quilômetro', 'Custo por km de cada veículo, com km rodados e consumo no período.', null, C => {
        const { dd, f, r } = C; const cv = BI.custoPorVeiculo(dd, C.fd, f), cons = BI.consumoPorVeiculo(dd, f);
        const rows = cv.slice().sort((a, b) => (a.custoKm ?? Infinity) - (b.custoKm ?? Infinity)).map(x => [C.placa(x.veiculo_id), x.km, x.total, x.custoKm, cons[x.veiculo_id] ? cons[x.veiculo_id].litros : null, cons[x.veiculo_id] ? cons[x.veiculo_id].kml : null]);
        const comKm = cv.filter(x => x.custoKm);
        return { kpis: [kpi('Custo médio por km', r.custoKm, 'brlkm'), kpi('Km rodados', r.kmPeriodo, 'km'), kpi('Custo da frota', r.custoFrota, 'brl', 'vermelho'), kpi('Consumo médio', r.consumo, 'kml')],
            graficos: [{ tipo: 'bar', titulo: 'Custo por km por veículo (R$/km)', labels: comKm.map(x => C.placa(x.veiculo_id)), datasets: [{ label: 'R$/km', data: comKm.map(x => +x.custoKm.toFixed(3)), color: '#0066cc' }], money: false, full: true }],
            secoes: [{ titulo: 'Custo por km (ordenado do mais econômico)', nota: 'Km rodados = maior − menor odômetro dos abastecimentos do período (precisa de 2 ou mais abastecimentos). Veículos sem km calculado ficam como indisponível.', cols: [col('Veículo'), col('Km rodados', 'km'), col('Custo total', 'brl'), col('Custo/km', 'brlkm'), col('Litros', 'litros'), col('Consumo', 'kml')], rows }],
            obs: [comKm.length ? `Mais econômico: ${C.placa(comKm.slice().sort((a, b) => a.custoKm - b.custoKm)[0].veiculo_id)} (${REL.fmt('brlkm', Math.min(...comKm.map(x => x.custoKm)))}).` : 'Dados insuficientes para calcular custo por km (faltam abastecimentos com km no período).', cv.length - comKm.length ? `${cv.length - comKm.length} veículo(s) sem km calculado no período.` : null].filter(Boolean) };
    });

    def('frota', 'Frota', 'Desempenho da frota', 'Visão consolidada por veículo: custos, viagens, consumo, documentos e manutenções.', null, C => {
        const { dd, f, r } = C; const cv = BI.custoPorVeiculo(dd, C.fd, f), cons = BI.consumoPorVeiculo(dd, f), vg = BI.viagens(dd, f);
        const ids = [...new Set([...(dd.veiculos || []).map(v => v.id)])].filter(id => !f.veiculo || id === f.veiculo);
        const rows = ids.map(id => { const c = cv.find(x => x.veiculo_id === id), v = vg.filter(x => x.veiculo_id === id), rs = BI.resumoViagens(v); return [C.placa(id), c ? c.total : 0, c ? c.km : null, c ? c.custoKm : null, cons[id] ? cons[id].kml : null, rs.qtd, rs.receita, rs.lucro]; });
        const docs = BI.documentos(dd, C.hoje);
        return { kpis: [kpi('Veículos', r.veiculos, 'int'), kpi('Custo da frota', r.custoFrota, 'brl', 'vermelho'), kpi('Km rodados', r.kmPeriodo, 'km'), kpi('Custo por km', r.custoKm, 'brlkm'), kpi('Consumo médio', r.consumo, 'kml'), kpi('Manutenção vencida', r.manutPendente, 'int', r.manutPendente ? 'amarelo' : 'azul'), kpi('Documentos a vencer (30 d)', docs.length, 'int', docs.length ? 'amarelo' : 'azul'), kpi('Viagens', r.viagens, 'int')],
            graficos: [{ tipo: 'bar', horizontal: true, titulo: 'Custo por veículo', labels: rows.map(x => x[0]), datasets: [{ label: 'Custo', data: rows.map(x => x[1]), color: '#c62828' }] }, { tipo: 'bar', horizontal: true, titulo: 'Lucro das viagens por veículo', labels: rows.map(x => x[0]), datasets: [{ label: 'Lucro', data: rows.map(x => x[7]), color: '#2e7d32' }] }],
            secoes: [{ titulo: 'Desempenho por veículo', cols: [col('Veículo'), col('Custo', 'brl', true), col('Km', 'km'), col('Custo/km', 'brlkm'), col('Consumo', 'kml'), col('Viagens', 'int', true), col('Receita viagens', 'brl', true), col('Lucro viagens', 'brl', true)], rows },
                { titulo: 'Documentos vencidos ou a vencer (30 dias)', cols: [col('Documento'), col('Quem'), col('Vencimento', 'date'), col('Situação')], rows: docs.map(d => [d.tipo, d.quem, d.vencimento, d.vencido ? 'VENCIDO' : 'A vencer']) },
                { titulo: 'Próximas manutenções por quilometragem', cols: [col('Veículo'), col('Item'), col('Situação')], rows: C.proximas.slice(0, 30).map(p => [p.veiculo, p.tipo, p.kmFaltando <= 0 ? `${nf(Math.abs(p.kmFaltando), 0)} km atrasado` : `faltam ${nf(p.kmFaltando, 0)} km`]) }],
            obs: [docs.filter(d => d.vencido).length ? `${docs.filter(d => d.vencido).length} documento(s) já vencido(s).` : 'Nenhum documento vencido.', r.manutPendente ? `${r.manutPendente} veículo(s) com manutenção acima do KM previsto.` : null].filter(Boolean) };
    });

    def('combustivel', 'Frota', 'Consumo de combustível', 'Litros, valor, preço médio e consumo por veículo e por mês, com consumos fora do padrão.', null, C => {
        const { dd, f, meses } = C; const l = (dd.abastecimentos || []).filter(a => BI.noPeriodo(a.data, f.ini, f.fim) && (!f.veiculo || a.veiculo_id === f.veiculo));
        const lit = soma(l, 'litros'), val = soma(l, 'valor_total'); const cons = BI.consumoPorVeiculo(dd, f); const fora = BI.consumosForaDoPadrao(dd, f).filter(a => !f.veiculo || a.veiculo_id === f.veiculo);
        const g = BI.agrupar(l.map(a => ({ ...a, valor: a.litros })), 'veiculo_id'); const mm = m => l.filter(a => String(a.data).slice(0, 7) === m);
        const consLit = Object.values(cons).reduce((s, x) => s + x.litros, 0), consKm = Object.values(cons).reduce((s, x) => s + x.km, 0);
        return { kpis: [kpi('Litros', lit, 'litros'), kpi('Valor total', val, 'brl', 'vermelho'), kpi('Preço médio por litro', lit > 0 ? val / lit : null, 'brl'), kpi('Consumo médio', consLit > 0 ? consKm / consLit : null, 'kml')],
            graficos: [{ tipo: 'bar', titulo: 'Consumo por veículo (km/L)', labels: Object.keys(cons).map(C.placa), datasets: [{ label: 'km/L', data: Object.values(cons).map(x => +x.kml.toFixed(2)), color: '#0066cc' }], money: false }, { tipo: 'line', titulo: 'Preço médio do litro por mês', labels: meses.map(mesRot), datasets: [{ label: 'R$/L', data: meses.map(m => { const x = mm(m), t = soma(x, 'litros'); return t > 0 ? +(soma(x, 'valor_total') / t).toFixed(3) : null; }), color: '#f9a825' }], money: false }],
            secoes: [{ titulo: 'Por veículo', cols: [col('Veículo'), col('Abastecimentos', 'int', true), col('Litros', 'litros', true), col('Valor', 'brl', true), col('Preço/L', 'brl'), col('Consumo', 'kml')], rows: g.map(x => { const v = soma(x.itens.map(i => ({ v: i.valor_total })), 'v'); return [C.placa(x.chave), x.qtd, x.total, v, x.total > 0 ? v / x.total : null, cons[x.chave] ? cons[x.chave].kml : null]; }) },
                { titulo: 'Por mês', cols: [col('Mês'), col('Abastecimentos', 'int', true), col('Litros', 'litros', true), col('Valor', 'brl', true), col('Preço/L', 'brl')], rows: meses.map(m => { const x = mm(m); const t = soma(x, 'litros'); return [mesRot(m), x.length, t, soma(x, 'valor_total'), t > 0 ? soma(x, 'valor_total') / t : null]; }) },
                { titulo: 'Consumos fora do padrão', nota: 'km/L a mais de 2 desvios-padrão da média do veículo (precisa de 5 ou mais abastecimentos com km/L).', cols: [col('Data', 'date'), col('Veículo'), col('km/L', 'num2'), col('Média do veículo', 'num2'), col('Litros', 'litros')], rows: fora.map(a => [a.data, C.placa(a.veiculo_id), a.kml, a.media, a.litros]) }],
            obs: [`${l.length} abastecimento(s) no período${l.filter(a => a.fonte === 'bomba').length ? `, sendo ${l.filter(a => a.fonte === 'bomba').length} da bomba própria` : ''}.`, fora.length ? `${fora.length} abastecimento(s) com consumo fora do padrão.` : 'Nenhum consumo fora do padrão identificado (ou dados insuficientes).'] };
    });

    def('abastecimentos', 'Frota', 'Histórico de abastecimentos', 'Lista completa dos abastecimentos do período com km, litros, preço e consumo.', null, C => {
        const { dd, f } = C; const l = (dd.abastecimentos || []).filter(a => BI.noPeriodo(a.data, f.ini, f.fim) && (!f.veiculo || a.veiculo_id === f.veiculo)).sort((a, b) => String(b.data).localeCompare(String(a.data)));
        return { kpis: [kpi('Abastecimentos', l.length, 'int'), kpi('Litros', soma(l, 'litros'), 'litros'), kpi('Valor total', soma(l, 'valor_total'), 'brl', 'vermelho'), kpi('Preço médio por litro', soma(l, 'litros') > 0 ? soma(l, 'valor_total') / soma(l, 'litros') : null, 'brl')],
            graficos: [], secoes: [{ titulo: 'Abastecimentos', cols: [col('Data', 'date'), col('Veículo'), col('Fonte'), col('Km', 'km'), col('Litros', 'litros', true), col('R$/L', 'brl'), col('km/L', 'num2'), col('Valor', 'brl', true)], rows: l.map(a => [a.data, C.placa(a.veiculo_id), a.fonte === 'bomba' ? 'Bomba' : 'Posto', a.km, a.litros, a.valor_litro, num(a.kml) ? a.kml : null, num(a.valor_total)]) }],
            obs: [`Abastecimentos da bomba própria não geram despesa nova (o custo está na carga da bomba).`] };
    });

    def('manutencoes', 'Frota', 'Manutenções', 'Preventivas, corretivas, pneus e óleo: custo por tipo e veículo, frequência e próximas trocas.', null, C => {
        const { f, meses } = C; const cats = ['Manutenção preventiva', 'Manutenção corretiva', 'Pneus', 'Óleo']; const l = BI.filtrar(C.fd, { ...f, categoria: '' }).filter(x => cats.includes(x.categoria));
        const tot = n => soma(l.filter(x => x.categoria === n), 'valor'); const gV = BI.agrupar(l.filter(x => x.veiculo_id), 'veiculo_id');
        return { kpis: [kpi('Gasto total', soma(l, 'valor'), 'brl', 'vermelho'), kpi('Preventiva', tot(cats[0]), 'brl'), kpi('Corretiva', tot(cats[1]), 'brl', tot(cats[1]) > tot(cats[0]) ? 'amarelo' : 'azul'), kpi('Pneus + óleo', tot(cats[2]) + tot(cats[3]), 'brl')],
            graficos: [{ tipo: 'bar', stack: true, titulo: 'Gastos mensais por tipo', labels: meses.map(mesRot), datasets: cats.map((n, i) => ({ label: n, data: BI.serieMensal(l.filter(x => x.categoria === n), meses), color: ['#f9a825', '#c62828', '#00838f', '#ef6c00'][i] })) }, { tipo: 'doughnut', titulo: 'Preventiva × corretiva', labels: ['Preventiva', 'Corretiva'], datasets: [{ data: [tot(cats[0]), tot(cats[1])], colors: ['#2e7d32', '#c62828'] }] }],
            secoes: [{ titulo: 'Custo por veículo', cols: [col('Veículo'), col('Serviços', 'int', true), col('Total', 'brl', true)], rows: gV.map(g => [C.placa(g.chave), g.qtd, g.total]) },
                { titulo: 'Serviços do período', cols: [col('Data', 'date'), col('Veículo'), col('Tipo'), col('Descrição'), col('Status'), col('Valor', 'brl', true)], rows: l.slice().sort((a, b) => b.data.localeCompare(a.data)).map(x => [x.data, x.veiculo_id ? C.placa(x.veiculo_id) : '', x.categoria, x.descricao || '', nomeStatus(x.status), x.valor]) },
                { titulo: 'Próximas manutenções por quilometragem', cols: [col('Veículo'), col('Item'), col('Situação')], rows: C.proximas.slice(0, 30).map(p => [p.veiculo, p.tipo, p.kmFaltando <= 0 ? `${nf(Math.abs(p.kmFaltando), 0)} km atrasado` : `faltam ${nf(p.kmFaltando, 0)} km`]) }],
            obs: [tot(cats[1]) + tot(cats[0]) > 0 ? `Corretivas representam ${nf(tot(cats[1]) / (tot(cats[0]) + tot(cats[1])) * 100, 1)}% do gasto com manutenção (preventiva + corretiva).` : null, gV[0] ? `Maior custo de manutenção: ${C.placa(gV[0].chave)} (${REL.fmt('brl', gV[0].total)}).` : null].filter(Boolean) };
    });

    const viagensGrupo = (C, chave, nomeFn) => { const vg = BI.viagens(C.dd, C.f); return { vg, g: BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), chave).map(x => { const rs = BI.resumoViagens(x.itens); return { nome: nomeFn(x.chave), ...rs, itens: x.itens }; }) }; };

    def('rent_viagem', 'Operação', 'Rentabilidade por viagem', 'Receita, custos, lucro e margem de cada viagem; ranking e viagens com prejuízo.', FIN, C => {
        const vg = BI.viagens(C.dd, C.f).sort((a, b) => b.calc.lucro - a.calc.lucro), rs = BI.resumoViagens(vg); const rota = v => `${v.local_saida} > ${v.local_chegada}`;
        const linha = v => [v.data, rota(v), C.cliente(v.cliente_id), C.motorista(v.motorista_id), C.placa(v.veiculo_id), v.calc.receita, v.calc.custo, v.calc.lucro, v.calc.margem];
        const cols = [col('Data', 'date'), col('Rota'), col('Cliente'), col('Motorista'), col('Veículo'), col('Receita', 'brl', true), col('Custos', 'brl', true), col('Lucro', 'brl', true), col('Margem', 'pct')];
        return { kpis: [kpi('Viagens', rs.qtd, 'int'), kpi('Receita', rs.receita, 'brl', 'verde'), kpi('Custos', rs.custo, 'brl', 'vermelho'), kpi('Lucro', rs.lucro, 'brl', tonePosNeg(rs.lucro)), kpi('Margem', rs.margem, 'pct'), kpi('Prejuízos', vg.filter(v => v.calc.lucro < 0).length, 'int', vg.some(v => v.calc.lucro < 0) ? 'vermelho' : 'azul')],
            graficos: [{ tipo: 'bar', horizontal: true, titulo: 'Lucro das 10 viagens mais lucrativas', labels: vg.slice(0, 10).map(v => `${dataBR(v.data)} ${rota(v)}`), datasets: [{ label: 'Lucro', data: vg.slice(0, 10).map(v => v.calc.lucro), color: '#2e7d32' }], full: true }],
            secoes: [{ titulo: 'Todas as viagens (da mais para a menos lucrativa)', nota: 'Lucro = valor da viagem − (pedágio + diária + combustível + outros + imposto + depreciação).', cols, rows: vg.map(linha) }, { titulo: 'Viagens com prejuízo', cols, rows: vg.filter(v => v.calc.lucro < 0).reverse().map(linha) }],
            obs: [vg[0] ? `Viagem mais lucrativa: ${rota(vg[0])} em ${dataBR(vg[0].data)} (${REL.fmt('brl', vg[0].calc.lucro)}).` : 'Sem viagens no período.', vg.filter(v => v.calc.lucro < 0).length ? `${vg.filter(v => v.calc.lucro < 0).length} viagem(ns) com prejuízo, somando ${REL.fmt('brl', soma(vg.filter(v => v.calc.lucro < 0), v => v.calc.lucro))}.` : null].filter(Boolean) };
    });

    def('rent_rota', 'Operação', 'Rentabilidade por rota', 'Receita, custo, lucro e margem agrupados por rota (saída > chegada).', FIN, C => {
        const { g } = viagensGrupo(C, v => `${v.local_saida} > ${v.local_chegada}`, x => x); g.sort((a, b) => b.lucro - a.lucro);
        return { kpis: [kpi('Rotas', g.length, 'int'), kpi('Receita', soma(g, 'receita'), 'brl', 'verde'), kpi('Lucro', soma(g, 'lucro'), 'brl', tonePosNeg(soma(g, 'lucro'))), kpi('Rotas com prejuízo', g.filter(x => x.lucro < 0).length, 'int', g.some(x => x.lucro < 0) ? 'vermelho' : 'azul')],
            graficos: [{ tipo: 'bar', horizontal: true, titulo: 'Lucro por rota', labels: g.slice(0, 12).map(x => x.nome), datasets: [{ label: 'Lucro', data: g.slice(0, 12).map(x => x.lucro), color: '#2e7d32' }], full: true }],
            secoes: [{ titulo: 'Rentabilidade por rota', cols: [col('Rota'), col('Viagens', 'int', true), col('Receita', 'brl', true), col('Custos', 'brl', true), col('Lucro', 'brl', true), col('Margem', 'pct'), col('Lucro médio/viagem', 'brl')], rows: g.map(x => [x.nome, x.qtd, x.receita, x.custo, x.lucro, x.margem, x.qtd ? x.lucro / x.qtd : null]) }],
            obs: [g[0] ? `Rota mais lucrativa: ${g[0].nome} (${REL.fmt('brl', g[0].lucro)}).` : 'Sem viagens no período.', g.filter(x => x.lucro < 0).length ? `Rotas com prejuízo: ${g.filter(x => x.lucro < 0).map(x => x.nome).join('; ')}.` : null].filter(Boolean) };
    });

    def('motoristas', 'Operação', 'Desempenho dos motoristas', 'Viagens, receita, custos e lucro por motorista, com validade da CNH.', FIN, C => {
        const { g } = viagensGrupo(C, 'motorista_id', C.motorista); g.sort((a, b) => b.lucro - a.lucro);
        const cnh = (C.dd.motoristas || []).slice().sort((a, b) => String(a.cnh_validade).localeCompare(String(b.cnh_validade)));
        return { kpis: [kpi('Motoristas com viagens', g.length, 'int'), kpi('Viagens', soma(g, 'qtd'), 'int'), kpi('Receita', soma(g, 'receita'), 'brl', 'verde'), kpi('Lucro', soma(g, 'lucro'), 'brl', tonePosNeg(soma(g, 'lucro')))],
            graficos: [{ tipo: 'bar', horizontal: true, titulo: 'Lucro por motorista', labels: g.map(x => x.nome), datasets: [{ label: 'Lucro', data: g.map(x => x.lucro), color: '#2e7d32' }] }, { tipo: 'bar', horizontal: true, titulo: 'Viagens por motorista', labels: g.map(x => x.nome), datasets: [{ label: 'Viagens', data: g.map(x => x.qtd), color: '#0066cc' }], money: false }],
            secoes: [{ titulo: 'Desempenho por motorista', cols: [col('Motorista'), col('Viagens', 'int', true), col('Receita', 'brl', true), col('Custos', 'brl', true), col('Lucro', 'brl', true), col('Margem', 'pct')], rows: g.map(x => [x.nome, x.qtd, x.receita, x.custo, x.lucro, x.margem]) },
                { titulo: 'Validade da CNH', cols: [col('Motorista'), col('Validade', 'date'), col('Situação')], rows: cnh.map(m => [m.nome, m.cnh_validade, !m.cnh_validade ? 'Sem data' : String(m.cnh_validade).slice(0, 10) < C.hoje ? 'VENCIDA' : String(m.cnh_validade).slice(0, 10) <= BI.addDias(C.hoje, 30) ? 'Vence em 30 dias' : 'Em dia']) }],
            obs: [g[0] ? `Motorista com maior lucro nas viagens: ${g[0].nome} (${REL.fmt('brl', g[0].lucro)}).` : 'Sem viagens no período.'] };
    });

    def('pecas', 'Estoque', 'Peças usadas nas manutenções', 'Peças e quantidades usadas por veículo e por produto, com custo estimado (já incluído no valor das manutenções; não é despesa extra).', null, C => {
        const { dd, f } = C; const nomeP = id => { const p = (dd.produtos || []).find(x => String(x.id) === String(id)); return p ? p.nome : 'Produto removido'; };
        const dataM = x => { const m = (dd[x.manutencao_tipo] || []).find(y => String(y.id) === String(x.manutencao_id)); return m ? String(m.data).slice(0, 10) : String(x.criado_em || '').slice(0, 10); };
        const L = (dd.manutencao_pecas || []).map(x => ({ ...x, data: dataM(x) })).filter(x => BI.noPeriodo(x.data, f.ini, f.fim) && (!f.veiculo || String(x.veiculo_id) === String(f.veiculo))).sort((a, b) => String(b.data).localeCompare(String(a.data)));
        const custo = x => Math.round(num(x.quantidade) * num(x.valor_unitario) * 100) / 100;
        const grp = (chave, nome) => { const m = {}; L.forEach(x => { const k = chave(x); const g = m[k] = m[k] || { nome: nome(x), qtd: 0, custo: 0, usos: 0 }; g.qtd += num(x.quantidade); g.custo += custo(x); g.usos++; }); return Object.values(m).sort((a, b) => b.custo - a.custo || String(a.nome).localeCompare(String(b.nome), 'pt-BR')); };
        const porV = grp(x => x.veiculo_id, x => C.placa(x.veiculo_id)), porP = grp(x => x.produto_id, x => nomeP(x.produto_id)), total = L.reduce((s, x) => s + custo(x), 0);
        return { kpis: [kpi('Peças lançadas', L.length, 'int'), kpi('Custo estimado das peças', total, 'brl', 'azul', 'já incluído nas manutenções'), kpi('Veículos com peças', porV.length, 'int'), kpi('Sem valor registrado', L.filter(x => !num(x.valor_unitario)).length, 'int', L.some(x => !num(x.valor_unitario)) ? 'amarelo' : 'azul')],
            graficos: porV.length ? [{ tipo: 'bar', horizontal: true, titulo: 'Custo de peças por veículo', labels: porV.slice(0, 10).map(x => x.nome), datasets: [{ label: 'Custo', data: porV.slice(0, 10).map(x => x.custo), color: '#6a1b9a' }] }] : [],
            secoes: [{ titulo: 'Por veículo', cols: [col('Veículo'), col('Lançamentos', 'int', true), col('Custo estimado', 'brl', true)], rows: porV.map(x => [x.nome, x.usos, x.custo]) },
                { titulo: 'Por produto', cols: [col('Produto'), col('Lançamentos', 'int', true), col('Quantidade', 'num2', true), col('Custo estimado', 'brl', true)], rows: porP.map(x => [x.nome, x.usos, x.qtd, x.custo]) },
                { titulo: 'Lançamentos', cols: [col('Data'), col('Veículo'), col('Manutenção'), col('Peça'), col('Qtd.', 'num2'), col('Valor unit.', 'brl'), col('Custo', 'brl')], rows: L.map(x => [x.data, C.placa(x.veiculo_id), x.manutencao_tipo === 'corretivas' ? 'Corretiva' : 'Preventiva', nomeP(x.produto_id), num(x.quantidade), num(x.valor_unitario), custo(x)]) }],
            obs: ['O custo das peças usa o valor unitário do produto no momento do lançamento e já está contido no valor da manutenção: não some com as despesas de manutenção.', L.some(x => !num(x.valor_unitario)) ? 'Há peças sem valor unitário cadastrado; o custo estimado está subestimado.' : null, !L.length ? 'Nenhuma peça lançada no período (ou a migração 004 ainda não foi aplicada).' : null].filter(Boolean) };
    });

    def('estoque', 'Estoque', 'Controle de estoque', 'Saldo, valor imobilizado, produtos abaixo do mínimo, consumo e movimentações do período.', null, C => {
        const { dd, f } = C; const es = BI.estoque(dd, f); const prods = (dd.produtos || []).slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
        const mov = (dd.estoque_movimentacoes || []).filter(m => BI.noPeriodo(m.data, f.ini, f.fim)).sort((a, b) => String(b.data).localeCompare(String(a.data)));
        return { kpis: [kpi('Valor do estoque', es.valor, 'brl'), kpi('Produtos', prods.length, 'int'), kpi('Abaixo do mínimo', es.baixo.length, 'int', es.baixo.length ? 'amarelo' : 'azul'), kpi('Consumo no período', es.totalConsumo, 'brl'), kpi('Giro de estoque', es.giro, 'num2')],
            graficos: [{ tipo: 'bar', horizontal: true, titulo: 'Produtos de maior valor em estoque', labels: prods.slice().sort((a, b) => num(b.quantidade) * num(b.valor_unitario) - num(a.quantidade) * num(a.valor_unitario)).slice(0, 10).map(p => p.nome), datasets: [{ label: 'Valor', data: prods.slice().sort((a, b) => num(b.quantidade) * num(b.valor_unitario) - num(a.quantidade) * num(a.valor_unitario)).slice(0, 10).map(p => num(p.quantidade) * num(p.valor_unitario)), color: '#0066cc' }], full: true }],
            secoes: [{ titulo: 'Posição atual do estoque', cols: [col('Produto'), col('Categoria'), col('Un.'), col('Quantidade', 'num1'), col('Mínimo', 'num1'), col('Valor unit.', 'brl'), col('Valor total', 'brl', true), col('Situação')], rows: prods.map(p => [p.nome, p.categoria || '', p.unidade || '', num(p.quantidade), num(p.quantidade_minima), num(p.valor_unitario), num(p.quantidade) * num(p.valor_unitario), num(p.quantidade) <= num(p.quantidade_minima) ? 'ABAIXO DO MÍNIMO' : 'OK']) },
                { titulo: 'Produtos parados no período', cols: [col('Produto'), col('Saldo', 'num1'), col('Valor parado', 'brl', true)], rows: es.parados.map(x => [x.produto.nome, num(x.produto.quantidade), num(x.produto.quantidade) * num(x.produto.valor_unitario)]) },
                { titulo: 'Movimentações do período', cols: [col('Data', 'date'), col('Produto'), col('Tipo'), col('Quantidade', 'num1'), col('Motivo')], rows: mov.map(m => [m.data, C.produto(m.produto_id), m.tipo === 'entrada' ? 'Entrada' : 'Saída', num(m.quantidade), m.motivo || '']) }],
            obs: [es.baixo.length ? `Abaixo do mínimo: ${es.baixo.map(p => p.nome).join(', ')}.` : 'Nenhum produto abaixo do estoque mínimo.', es.parados.length ? `${es.parados.length} produto(s) sem saída no período, com ${REL.fmt('brl', es.valorParado)} parados.` : null].filter(Boolean) };
    });

    def('curva_abc', 'Estoque', 'Curva ABC', 'Classificação dos produtos por valor consumido: A (até 80%), B (até 95%) e C (restante).', null, C => {
        const es = BI.estoque(C.dd, C.f); const cl = c => es.abc.filter(x => x.classe === c);
        return { kpis: [kpi('Consumo no período', es.totalConsumo, 'brl'), kpi('Classe A', cl('A').length, 'int', 'vermelho'), kpi('Classe B', cl('B').length, 'int', 'amarelo'), kpi('Classe C', cl('C').length, 'int')],
            graficos: [{ tipo: 'bar', titulo: 'Valor consumido por produto', labels: es.abc.map(x => x.produto.nome), datasets: [{ label: 'Valor', data: es.abc.map(x => x.valor), colors: es.abc.map(x => x.classe === 'A' ? '#c62828' : x.classe === 'B' ? '#f9a825' : '#0066cc') }], full: true }],
            secoes: [{ titulo: 'Classificação ABC', cols: [col('Classe'), col('Produto'), col('Qtd. consumida', 'num1'), col('Valor consumido', 'brl', true), col('% acumulado', 'pct')], rows: es.abc.map(x => [x.classe, x.produto.nome, x.qtd, x.valor, x.pctAcum]) }],
            obs: [es.abc.length ? `${cl('A').length} produto(s) classe A concentram até 80% do valor consumido.` : 'Sem saídas de estoque no período: curva ABC indisponível.'] };
    });

    def('multas', 'Frota', 'Multas', 'Multas do período por veículo e por mês, com a lista completa.', null, C => {
        const { dd, f, meses } = C; const l = (dd.multas || []).filter(m => BI.noPeriodo(m.data, f.ini, f.fim) && (!f.veiculo || m.veiculo_id === f.veiculo)).sort((a, b) => String(b.data).localeCompare(String(a.data)));
        const g = BI.agrupar(l, 'veiculo_id');
        return { kpis: [kpi('Multas', l.length, 'int', l.length ? 'amarelo' : 'azul'), kpi('Valor total', soma(l, 'valor'), 'brl', 'vermelho'), kpi('Valor médio', l.length ? soma(l, 'valor') / l.length : null, 'brl'), kpi('Veículos multados', g.length, 'int')],
            graficos: [{ tipo: 'bar', titulo: 'Valor de multas por mês', labels: meses.map(mesRot), datasets: [{ label: 'Valor', data: meses.map(m => soma(l.filter(x => String(x.data).slice(0, 7) === m), 'valor')), color: '#c62828' }] }, { tipo: 'bar', horizontal: true, titulo: 'Multas por veículo', labels: g.map(x => C.placa(x.chave)), datasets: [{ label: 'Valor', data: g.map(x => x.total), color: '#ef6c00' }] }],
            secoes: [{ titulo: 'Por veículo', cols: [col('Veículo'), col('Qtd.', 'int', true), col('Valor', 'brl', true)], rows: g.map(x => [C.placa(x.chave), x.qtd, x.total]) }, { titulo: 'Multas do período', cols: [col('Data', 'date'), col('Veículo'), col('Descrição'), col('Valor', 'brl', true)], rows: l.map(m => [m.data, C.placa(m.veiculo_id), m.descricao || '', num(m.valor)]) }],
            obs: [l.length ? `${l.length} multa(s) no período, somando ${REL.fmt('brl', soma(l, 'valor'))}.` : 'Nenhuma multa no período.', g[0] ? `Veículo com mais gastos em multas: ${C.placa(g[0].chave)} (${REL.fmt('brl', g[0].total)}).` : null].filter(Boolean) };
    });

    def('funcionarios', 'Pessoas', 'Funcionários e custos com pessoal', 'Quadro de funcionários ativos, custo mensal por função, admissões e desligamentos.', FIN, C => {
        const fn = BI.funcionarios(C.dd); const todos = C.dd.funcionarios || [];
        const meses = C.meses; const adm = m => fn.admissoes.filter(x => String(x.data_admissao).slice(0, 7) === m).length, dem = m => fn.demissoes.filter(x => String(x.data_demissao).slice(0, 7) === m).length;
        return { kpis: [kpi('Funcionários ativos', fn.ativos.length, 'int'), kpi('Custo mensal de pessoal', fn.folha, 'brl', 'vermelho'), kpi('Salário médio', fn.ativos.length ? fn.folha / fn.ativos.length : null, 'brl'), kpi('Desligados (histórico)', fn.demissoes.length, 'int')],
            graficos: [{ tipo: 'bar', titulo: 'Custo mensal por função', labels: fn.porFuncao.map(x => x.chave), datasets: [{ label: 'Salários', data: fn.porFuncao.map(x => x.total), color: '#0066cc' }] }, { tipo: 'bar', titulo: 'Admissões e desligamentos por mês', labels: meses.map(mesRot), datasets: [{ label: 'Admissões', data: meses.map(adm), color: '#2e7d32' }, { label: 'Desligamentos', data: meses.map(dem), color: '#c62828' }], money: false }],
            secoes: [{ titulo: 'Custo por função', nota: 'Salário cadastrado, sem encargos. O cadastro não tem departamento, por isso o agrupamento é por função.', cols: [col('Função'), col('Funcionários', 'int', true), col('Custo mensal', 'brl', true), col('% do total', 'pct')], rows: fn.porFuncao.map(x => [x.chave, x.qtd, x.total, pct(x.total, fn.folha)]) },
                { titulo: 'Funcionários ativos', cols: [col('Nome'), col('Função'), col('Admissão', 'date'), col('Salário', 'brl', true)], rows: fn.ativos.slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')).map(x => [x.nome, x.funcao || '', x.data_admissao, num(x.salario)]) },
                { titulo: 'Desligamentos', cols: [col('Nome'), col('Função'), col('Admissão', 'date'), col('Desligamento', 'date')], rows: todos.filter(x => x.status === 'demitido').map(x => [x.nome, x.funcao || '', x.data_admissao, x.data_demissao]) }],
            obs: [`${fn.ativos.length} funcionário(s) ativo(s), com custo mensal de ${REL.fmt('brl', fn.folha)} em salários (sem encargos).`] };
    });

    def('comparativo', 'Financeiro', 'Comparativo mensal e anual', 'Receitas, despesas e resultado mês a mês e ano a ano, com variações.', FIN, C => {
        const { rec, desp, meses } = C; const sr = BI.serieMensal(rec, meses), sd = BI.serieMensal(desp, meses);
        const anos = [...new Set(meses.map(m => m.slice(0, 4)))]; const anual = anos.map(a => { const r = soma(rec.filter(x => String(x.data).startsWith(a)), 'valor'), d = soma(desp.filter(x => String(x.data).startsWith(a)), 'valor'); return { a, r, d }; });
        return { kpis: [kpi('Receita', C.r.receita, 'brl', 'verde'), kpi('Despesas', C.r.despesas, 'brl', 'vermelho'), kpi('Resultado', C.r.lucro, 'brl', tonePosNeg(C.r.lucro)), kpi('Meses analisados', meses.length, 'int')],
            graficos: [{ tipo: 'line', titulo: 'Receitas e despesas mês a mês', labels: meses.map(mesRot), datasets: [{ label: 'Receitas', data: sr, color: '#2e7d32' }, { label: 'Despesas', data: sd, color: '#c62828' }] }, { tipo: 'bar', titulo: 'Resultado mensal', labels: meses.map(mesRot), datasets: [{ label: 'Resultado', data: sr.map((v, i) => v - sd[i]), color: '#0066cc' }] }],
            secoes: [{ titulo: 'Comparativo mensal', cols: [col('Mês'), col('Receitas', 'brl', true), col('Var. receita', 'pct'), col('Despesas', 'brl', true), col('Var. despesas', 'pct'), col('Resultado', 'brl', true)], rows: meses.map((m, i) => [mesRot(m), sr[i], i ? BI.variacao(sr[i], sr[i - 1]) : null, sd[i], i ? BI.variacao(sd[i], sd[i - 1]) : null, sr[i] - sd[i]]) },
                { titulo: 'Comparativo anual', cols: [col('Ano'), col('Receitas', 'brl', true), col('Var. receita', 'pct'), col('Despesas', 'brl', true), col('Var. despesas', 'pct'), col('Resultado', 'brl', true)], rows: anual.map((x, i) => [x.a, x.r, i ? BI.variacao(x.r, anual[i - 1].r) : null, x.d, i ? BI.variacao(x.d, anual[i - 1].d) : null, x.r - x.d]) }],
            obs: [meses.length < 2 ? 'Período curto: escolha "Este ano" ou "Tudo" para comparar vários meses.' : null, anos.length > 1 ? null : 'Comparativo anual disponível apenas com dados de mais de um ano no período.'].filter(Boolean) };
    });

    def('executivo', 'Consolidado', 'Relatório executivo consolidado', 'Resumo de toda a operação: finanças, frota, viagens, estoque, pessoas e pontos de atenção.', FIN, C => {
        const { r, dd, f, desp, rec, meses } = C; const a = r.anterior; const vg = BI.viagens(dd, f), rv = BI.resumoViagens(vg); const es = BI.estoque(dd, f), fn = BI.funcionarios(dd);
        const sr = BI.serieMensal(rec, meses), sd = BI.serieMensal(desp, meses); const gCat = BI.agrupar(desp, 'categoria');
        const cv = BI.custoPorVeiculo(dd, C.fd, f).sort((x, y) => y.total - x.total).slice(0, 5); const rotas = BI.agrupar(vg.map(v => ({ ...v, valor: v.calc.lucro })), v => `${v.local_saida} > ${v.local_chegada}`).slice(0, 5);
        const docs = BI.documentos(dd, C.hoje); const atencao = [];
        if (r.vencidasQtd) atencao.push(['Crítico', 'Contas a pagar vencidas', `${r.vencidasQtd} conta(s), ${REL.fmt('brl', r.vencidas)}`]);
        if (docs.filter(d => d.vencido).length) atencao.push(['Crítico', 'Documentos vencidos', `${docs.filter(d => d.vencido).length} documento(s)`]);
        if (r.manutPendente) atencao.push(['Atenção', 'Manutenção acima do KM previsto', `${r.manutPendente} veículo(s)`]);
        if (docs.filter(d => !d.vencido).length) atencao.push(['Atenção', 'Documentos vencendo em 30 dias', `${docs.filter(d => !d.vencido).length} documento(s)`]);
        if (es.baixo.length) atencao.push(['Atenção', 'Produtos abaixo do estoque mínimo', es.baixo.map(p => p.nome).join(', ')]);
        if (vg.some(v => v.calc.lucro < 0)) atencao.push(['Atenção', 'Viagens com prejuízo', `${vg.filter(v => v.calc.lucro < 0).length} viagem(ns)`]);
        if (a && BI.variacao(r.despesas, a.despesas) > 0.2) atencao.push(['Atenção', 'Despesas cresceram mais de 20% sobre o período anterior', `+${nf(BI.variacao(r.despesas, a.despesas) * 100, 1)}%`]);
        return { kpis: [kpi('Receita', r.receita, 'brl', 'verde', a ? varSub(r.receita, a.receita) : ''), kpi('Despesas', r.despesas, 'brl', 'vermelho', a ? varSub(r.despesas, a.despesas) : ''), kpi('Lucro gerencial', r.lucro, 'brl', tonePosNeg(r.lucro)), kpi('Margem', r.margem, 'pct'), kpi('Saldo dos bancos', r.saldoBancos, 'brl'), kpi('A pagar', r.contasPagar, 'brl', r.vencidasQtd ? 'vermelho' : 'azul'), kpi('A receber', r.contasReceber, 'brl'), kpi('Fluxo de caixa', r.fluxoCaixa, 'brl', tonePosNeg(r.fluxoCaixa)),
            kpi('Veículos', r.veiculos, 'int'), kpi('Custo por km', r.custoKm, 'brlkm'), kpi('Consumo médio', r.consumo, 'kml'), kpi('Viagens', rv.qtd, 'int'), kpi('Lucro das viagens', rv.lucro, 'brl', tonePosNeg(rv.lucro)), kpi('Valor do estoque', es.valor, 'brl'), kpi('Funcionários ativos', fn.ativos.length, 'int'), kpi('Custo de pessoal/mês', fn.folha, 'brl')],
            graficos: [{ tipo: 'bar', titulo: 'Receitas × despesas por mês', labels: meses.map(mesRot), datasets: [{ label: 'Receitas', data: sr, color: '#2e7d32' }, { label: 'Despesas', data: sd, color: '#c62828' }] }, { tipo: 'doughnut', titulo: 'Despesas por categoria', labels: gCat.map(x => x.chave), datasets: [{ data: gCat.map(x => x.total) }] }],
            secoes: [{ titulo: 'Pontos de atenção', nota: 'Critérios simples e transparentes; a central de alertas detalha os motivos.', cols: [col('Nível'), col('Assunto'), col('Detalhe')], rows: atencao },
                { titulo: 'Despesas por categoria', cols: colsCat, rows: tabelaCat(gCat, r.despesas) },
                { titulo: 'Veículos de maior custo (top 5)', cols: [col('Veículo'), col('Total', 'brl', true), col('Custo/km', 'brlkm')], rows: cv.map(x => [C.placa(x.veiculo_id), x.total, x.custoKm]) },
                { titulo: 'Rotas por lucro (top 5)', cols: [col('Rota'), col('Viagens', 'int', true), col('Lucro', 'brl', true)], rows: rotas.map(x => [x.chave, x.qtd, x.total]) }],
            obs: [r.lucro >= 0 ? `Resultado gerencial positivo de ${REL.fmt('brl', r.lucro)} no período.` : `Resultado gerencial negativo de ${REL.fmt('brl', -r.lucro)} no período.`, topObs(gCat, r.despesas, 'despesa'), rv.qtd ? `${rv.qtd} viagem(ns) com margem de ${rv.margem === null ? 'indisponível' : nf(rv.margem * 100, 1) + '%'}.` : null, atencao.length ? `${atencao.length} ponto(s) de atenção listado(s).` : 'Nenhum ponto de atenção pelos critérios usados.'].filter(Boolean) };
    });

    REL.LISTA = R;
    REL.porId = id => R.find(x => x.id === id);
    REL.gerar = (id, data, filtros, opts) => { const d = REL.porId(id); const C = REL.contexto(data, filtros, opts); const out = d.gerar(C); out.secoes = out.secoes.map(s => ({ ...s })); return { id, titulo: d.titulo, descricao: d.descricao, grupo: d.grupo, filtros: REL.descricaoFiltros(C), contexto: C, ...out }; };
    // Totais de cada seção (colunas marcadas com total) — usados por PDF, Excel e CSV
    REL.totais = s => s.cols.some(c => c.total) && s.rows.length ? s.cols.map((c, i) => (i === 0 ? 'Total' : c.total ? s.rows.reduce((t, r) => t + num(r[i]), 0) : null)) : null;

    if (typeof module !== 'undefined' && module.exports) module.exports = REL; else root.REL = REL;
})(typeof window !== 'undefined' ? window : globalThis);
