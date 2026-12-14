/* Gestronix Intelligence — perguntas em português sobre os dados do sistema.
 * Funciona 100% local e gratuito: entende a pergunta por regras (assunto + período + veículo + categoria),
 * calcula com as MESMAS funções do BI e responde mostrando o período usado e a fórmula.
 * Nada é enviado para fora do navegador. Sem dado suficiente, diz "dados insuficientes" (nunca inventa).
 * Estrutura pronta para, no futuro, trocar o "entendimento" por um modelo de IA sem mexer nos cálculos. */
(function (root) {
    'use strict';
    const BI = (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./bi-core.js') : root.BI;
    const I = {}; const num = BI.num;
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const brl = n => 'R$ ' + num(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = n => (num(n) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
    const nf = (n, d = 2) => num(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const dataBR = s => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : '-'; };
    const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const MES_NOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const ultimoDia = (a, m) => BI.addDias(`${m === 12 ? a + 1 : a}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
    const mesIntervalo = (a, m) => ({ ini: `${a}-${String(m).padStart(2, '0')}-01`, fim: ultimoDia(a, m), rotulo: `${MES_NOME[m - 1]} de ${a}` });

    // ---------- período ----------
    I.periodo = (q, hoje) => {
        const a = +hoje.slice(0, 4), m = +hoje.slice(5, 7); let r;
        const ult = q.match(/ultimos?\s+(\d{1,3})\s+dias/);
        if (/\bhoje\b/.test(q)) r = { ini: hoje, fim: hoje, rotulo: 'hoje' };
        else if (/\bontem\b/.test(q)) { const o = BI.addDias(hoje, -1); r = { ini: o, fim: o, rotulo: 'ontem' }; }
        else if (ult) r = { ini: BI.addDias(hoje, -(+ult[1] - 1)), fim: hoje, rotulo: `últimos ${ult[1]} dias` };
        else if (/semana/.test(q)) r = { ini: BI.addDias(hoje, -6), fim: hoje, rotulo: 'últimos 7 dias' };
        else if (/(mes|meses) (passado|anterior)|ultimo mes/.test(q)) r = mesIntervalo(m === 1 ? a - 1 : a, m === 1 ? 12 : m - 1);
        else if (/ano (passado|anterior)/.test(q)) r = { ini: `${a - 1}-01-01`, fim: `${a - 1}-12-31`, rotulo: `${a - 1}` };
        else if (/(este|neste|esse|nesse) ano|no ano|ano atual|\bano\b/.test(q)) r = { ini: `${a}-01-01`, fim: hoje, rotulo: `${a} até hoje` };
        else if (/\b(tudo|total geral|desde o inicio|geral|historico)\b/.test(q)) r = { ini: '', fim: '', rotulo: 'todo o histórico' };
        else {
            const i = MESES.findIndex(n => new RegExp('\\b' + n + '\\b').test(q));
            if (i >= 0) { const ano = q.match(/\b(20\d\d)\b/); r = mesIntervalo(ano ? +ano[1] : (i + 1 <= m ? a : a - 1), i + 1); }
            else if (/(este|neste|esse|nesse) mes|mes atual|mes corrente/.test(q)) r = mesIntervalo(a, m);
        }
        if (r) return { ...r, padrao: false };
        return { ...mesIntervalo(a, m), rotulo: `${MES_NOME[m - 1]} de ${a} (mês atual)`, padrao: true };
    };

    const CATEGORIAS = [['Abastecimento', ['abastec', 'combustivel', 'diesel', 'gasolina']], ['Pneus', ['pneu']], ['Óleo', ['oleo']],
        ['Manutenção preventiva', ['preventiv']], ['Manutenção corretiva', ['corretiv']], ['Multas', ['multa']]];

    I.SUGESTOES = ['Quanto gastei este mês?', 'Qual o lucro do mês passado?', 'Quais documentos estão vencidos?', 'Quais manutenções estão vencidas?',
        'Qual veículo tem o maior custo este ano?', 'Qual o consumo médio da frota?', 'Quanto gastei com abastecimento em novembro?', 'Quantas contas estão vencidas?',
        'Quais produtos estão com estoque baixo?', 'Quantos funcionários ativos?', 'Como estão as viagens de turismo?', 'Quais são os alertas críticos?'];

    const resp = (intent, titulo, texto, extra) => Object.assign({ ok: true, intent, titulo, texto, tabela: null, formula: null, periodo: null }, extra || {});
    const FIN = 'Essa informação tem valores financeiros e é restrita aos perfis admin e financeiro.';

    I.responder = (pergunta, data, ctx) => {
        const hoje = ctx.hoje || BI.hoje(); const q = norm(pergunta).replace(/[?!.,;]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!q) return { ok: false, titulo: 'Pergunta vazia', texto: 'Digite uma pergunta sobre a sua operação.', sugestoes: I.SUGESTOES.slice(0, 5) };
        const has = (...w) => w.some(x => q.includes(x));
        const nomeV = ctx.nomeVeiculo || (id => id);
        const per = I.periodo(q, hoje);
        // veículo citado (placa, com ou sem hífen)
        const qSemSep = q.replace(/[^a-z0-9]/g, '');
        const veic = (data.veiculos || []).find(v => v.placa && qSemSep.includes(norm(v.placa).replace(/[^a-z0-9]/g, '')));
        const cat = (CATEGORIAS.find(([, ps]) => ps.some(p => q.includes(p))) || [])[0] || null;
        const f = { ini: per.ini, fim: per.fim, veiculo: veic ? veic.id : null, categoria: cat };
        const ctxTxt = () => [veic ? 'veículo ' + veic.placa : '', cat ? 'categoria ' + cat : ''].filter(Boolean).join(', ');
        const rotuloPer = () => per.rotulo + (ctxTxt() ? ' • ' + ctxTxt() : '') + (has('manuten') && !cat ? ' • manutenções' : '');
        const fin = !!ctx.financeiro;
        const K = k => BI.KPI[k] ? BI.KPI[k][1] : null;
        const R = () => BI.resumo(data, f, ctx.movDisp, hoje, ctx.manutPendentes);

        // 1) Alertas
        if (has('alerta', 'critic', 'urgente', 'pendencia', 'atencao', 'o que preciso resolver', 'o que fazer')) {
            const L = ctx.alertas || []; const c = { c: L.filter(a => a.nivel === 3).length, a: L.filter(a => a.nivel === 2).length, i: L.filter(a => a.nivel === 1).length };
            const mostrar = has('critic') ? L.filter(a => a.nivel === 3) : L;
            return resp('alertas', 'Alertas', L.length ? `Há ${c.c} crítico(s), ${c.a} de atenção e ${c.i} informativo(s).` : 'Nenhum alerta no momento.',
                { tabela: L.length ? { cols: ['Nível', 'Alerta', 'Motivo'], rows: mostrar.slice(0, 15).map(a => [['', 'Informativo', 'Atenção', 'Crítico'][a.nivel], a.titulo, a.motivo]) } : null, formula: 'Regras e critérios na tela Alertas (docs/ALERTAS.md).' });
        }
        // 2) Documentos
        if (has('document', 'cnh', 'tacograf', 'apolice', 'csv ') || /\bcsv\b/.test(q)) {
            let D = (ctx.documentos || []).filter(d => d.tipo !== 'Fim da experiência'); if (has('cnh')) D = D.filter(d => d.tipo === 'CNH'); if (has('tacograf')) D = D.filter(d => d.tipo === 'Tacógrafo'); if (has('apolice')) D = D.filter(d => d.tipo === 'Apólice'); if (/\bcsv\b/.test(q)) D = D.filter(d => d.tipo === 'CSV');
            if (veic) D = D.filter(d => d.quem === veic.placa);
            const venc = D.filter(d => d.dias < 0), prox = D.filter(d => d.dias >= 0 && d.dias <= 30);
            const lista = has('vencid', 'atrasad') ? venc : has('vence', 'vencer', 'proxim') ? venc.concat(prox) : D;
            return resp('documentos', 'Documentos', `${venc.length} vencido(s) e ${prox.length} vencendo em até 30 dias (de ${D.length} com validade cadastrada).`,
                { tabela: lista.length ? { cols: ['Documento', 'Titular/Veículo', 'Validade', 'Situação'], rows: lista.slice(0, 20).map(d => [d.tipo, d.quem, dataBR(d.data), d.dias < 0 ? `Vencido há ${-d.dias} dia(s)` : d.dias === 0 ? 'Vence hoje' : `Vence em ${d.dias} dia(s)`]) } : null, formula: 'Validade cadastrada comparada com a data de hoje; "vencendo" = até 30 dias.' });
        }
        // 3) Manutenções
        if (has('manuten', 'revisao', 'troca de oleo', 'troca de pneu') && has('vencid', 'proxim', 'atras', 'falta', 'quando', 'precisa', 'pendente')) {
            let M = ctx.manutencoes || []; if (veic) M = M.filter(m => m.veiculoId === veic.id);
            const venc = M.filter(m => m.kmFaltando <= 0), prox = M.filter(m => m.kmFaltando > 0 && m.kmFaltando <= 2000);
            const lista = has('vencid', 'atras') ? venc : venc.concat(prox);
            return resp('manutencoes', 'Manutenções', M.length ? `${venc.length} vencida(s) e ${prox.length} próxima(s) (faltam até 2.000 km).` : 'Dados insuficientes: nenhuma manutenção com "KM da próxima troca" cadastrada.',
                { tabela: lista.length ? { cols: ['Veículo', 'Manutenção', 'KM da troca', 'Situação'], rows: lista.slice(0, 20).map(m => [m.veiculo, m.tipo, nf(m.kmProxima, 0) + ' km', m.kmFaltando <= 0 ? `Vencida há ${nf(-m.kmFaltando, 0)} km` : `Faltam ${nf(m.kmFaltando, 0)} km`]) } : null, formula: 'Compara o KM atual do veículo com o KM da próxima troca do registro mais recente de cada tipo.' });
        }
        // 4) Estoque
        if (has('estoque', 'produto', 'peca')) {
            const e = BI.estoque(data, f); const total = (data.produtos || []).length;
            if (!total) return resp('estoque', 'Estoque', 'Dados insuficientes: nenhum produto cadastrado.');
            return resp('estoque', 'Estoque', `${e.baixo.length} produto(s) no mínimo ou abaixo, de ${total} cadastrados.` + (fin ? ` Valor em estoque: ${brl(e.valor)}.` : ''),
                { tabela: e.baixo.length ? { cols: ['Produto', 'Quantidade', 'Mínimo'], rows: e.baixo.slice(0, 20).map(p => [p.nome, nf(p.quantidade, 0), nf(p.quantidade_minima, 0)]) } : null, formula: K('estoqueBaixo') });
        }
        // 5) Funcionários
        if (has('funcionario', 'colaborador', 'folha', 'salario', 'experiencia', 'equipe', 'contratad')) {
            const fn = BI.funcionarios(data); if (!(data.funcionarios || []).length) return resp('funcionarios', 'Funcionários', 'Dados insuficientes: nenhum funcionário cadastrado.');
            const exp = fn.ativos.filter(x => x.status === 'experiencia').length;
            if (has('folha', 'salario') && !fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            return resp('funcionarios', 'Funcionários', `${fn.ativos.length} funcionário(s) ativo(s), sendo ${exp} em contrato de experiência.` + (has('folha', 'salario', 'custo') && fin ? ` Custo mensal de pessoal (salários, sem encargos): ${brl(fn.folha)}.` : ''), { formula: K('funcAtivos') });
        }
        // 6) Turismo
        if (has('viagem', 'viagens', 'turismo', 'excursao')) {
            if (!fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const v = BI.viagens(data, f), s = BI.resumoViagens(v); if (!v.length) return resp('viagens', 'Turismo', `Nenhuma viagem em ${rotuloPer()}.`, { periodo: per });
            const prej = v.filter(x => x.calc.receita > 0 && x.calc.lucro < 0);
            return resp('viagens', 'Turismo', `${s.qtd} viagem(ns): receita ${brl(s.receita)}, custo ${brl(s.custo)}, resultado ${brl(s.lucro)}` + (s.margem !== null ? ` (margem ${pct(s.margem)})` : '') + `. ${prej.length} com prejuízo.`, { periodo: per, formula: K('lucroViagens') });
        }
        // 7) Contas
        if (has('conta', 'contas', 'a pagar', 'a receber', 'boleto', 'fornecedor') && !has('conta corrente')) {
            if (!fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const r = R();
            if (has('receber')) return resp('contas', 'Contas a receber', r.contasReceber > 0 ? `Há ${brl(r.contasReceber)} a receber (pendentes).` : 'Não há contas a receber pendentes.', { formula: K('contasReceber') });
            return resp('contas', 'Contas a pagar', `Pendentes: ${brl(r.contasPagar)}. Vencidas: ${r.vencidasQtd} conta(s), somando ${brl(r.vencidas)}.`, { formula: K('contasPagar') + ' | ' + K('vencidas') });
        }
        // 8) Saldo / bancos
        if (has('saldo', 'banco', 'dinheiro em caixa', 'disponivel')) {
            if (!fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const b = data.bancos || []; if (!b.length) return resp('saldo', 'Saldo', 'Dados insuficientes: nenhum banco cadastrado.');
            return resp('saldo', 'Saldo dos bancos', `Saldo consolidado: ${brl(b.reduce((s, x) => s + num(x.saldo), 0))}.`, { tabela: { cols: ['Banco', 'Saldo'], rows: b.map(x => [x.nome, brl(x.saldo)]) }, formula: K('saldoBancos') });
        }
        // 9) Consumo
        if (has('consumo', 'km/l', 'km por litro', 'kml', 'rende', 'media de combust')) {
            const c = BI.consumoPorVeiculo(data, f); const ids = Object.keys(c);
            if (!ids.length) return resp('consumo', 'Consumo', `Dados insuficientes: sem abastecimentos com km/L em ${rotuloPer()}.`, { periodo: per });
            const alvo = veic ? ids.filter(i => i === veic.id) : ids; if (!alvo.length) return resp('consumo', 'Consumo', `Dados insuficientes para ${veic.placa} em ${per.rotulo}.`, { periodo: per });
            const km = alvo.reduce((s, i) => s + c[i].km, 0), l = alvo.reduce((s, i) => s + c[i].litros, 0);
            return resp('consumo', 'Consumo médio', `${nf(km / l)} km/L ${veic ? 'em ' + veic.placa : 'na frota'} (${rotuloPer()}).`, { periodo: per, tabela: { cols: ['Veículo', 'km/L', 'Abastecimentos'], rows: alvo.sort((a, b) => c[b].kml - c[a].kml).map(i => [nomeV(i), nf(c[i].kml), c[i].abastecimentos]) }, formula: K('consumo') });
        }
        // 10) Custo por km / km rodados
        if (has('custo por km', 'custo/km', 'por quilometro', 'km rodad', 'quilometr', 'rodou', 'rodaram')) {
            if (has('custo') && !fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const fd = BI.fatosDespesa(data, ctx.movDisp); const cv = BI.custoPorVeiculo(data, fd, f).filter(c => c.km);
            const kmTot = cv.reduce((s, c) => s + c.km, 0);
            if (!cv.length) return resp('custokm', 'Custo por km', `Dados insuficientes: preciso de 2+ abastecimentos com KM por veículo em ${rotuloPer()}.`, { periodo: per });
            if (!has('custo')) return resp('custokm', 'Km rodados', `${nf(kmTot, 0)} km rodados (${rotuloPer()}).`, { periodo: per, formula: K('kmPeriodo') });
            return resp('custokm', 'Custo por km', `${brl(cv.reduce((s, c) => s + c.total, 0) / kmTot)} por km (${rotuloPer()}).`, { periodo: per, tabela: { cols: ['Veículo', 'Custo', 'Km', 'Custo/km'], rows: cv.sort((a, b) => b.custoKm - a.custoKm).map(c => [nomeV(c.veiculo_id), brl(c.total), nf(c.km, 0), brl(c.custoKm)]) }, formula: K('custoKm') });
        }
        // 11) Lucro / resultado
        if (has('lucro', 'resultado', 'margem', 'sobrou', 'deu lucro', 'no vermelho')) {
            if (!fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const r = R();
            if (r.receita === 0 && r.despesas === 0) return resp('lucro', 'Lucro', `Dados insuficientes: não há receitas nem despesas em ${per.rotulo}.`, { periodo: per });
            const ant = r.anterior ? ` No período anterior: ${brl(r.anterior.lucro)}.` : '';
            return resp('lucro', 'Lucro operacional', `${brl(r.lucro)} (receita ${brl(r.receita)} − despesas ${brl(r.despesas)})` + (r.margem !== null ? `, margem ${pct(r.margem)}` : '') + `.${ant}`, { periodo: per, formula: K('lucro') });
        }
        // 12) Receita
        if (has('receita', 'faturamento', 'faturei', 'entrou', 'entrada', 'recebi')) {
            if (!fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const r = R(); const rec = BI.filtrar(BI.fatosReceita(data), { ...f, veiculo: null });
            if (!rec.length) return resp('receita', 'Receita', `Dados insuficientes: nenhuma entrada lançada em ${per.rotulo}.`, { periodo: per });
            const g = BI.agrupar(rec, 'categoria');
            return resp('receita', 'Receita', `${brl(r.receita)} em ${per.rotulo}.` + (r.anterior && r.anterior.receita ? ` No período anterior: ${brl(r.anterior.receita)}.` : ''), { periodo: per, tabela: { cols: ['Origem', 'Total'], rows: g.slice(0, 10).map(x => [x.chave, brl(x.total)]) }, formula: K('receita') });
        }
        // 13) Despesas / gastos / custos
        if (has('despes', 'gast', 'custo', 'custou', 'paguei', 'quanto sai', 'saiu')) {
            if (!fin) return { ok: false, titulo: 'Sem permissão', texto: FIN };
            const manutGen = has('manuten') && !cat; // "manutenção" sem dizer qual = preventiva + corretiva
            const fd = BI.filtrar(BI.fatosDespesa(data, ctx.movDisp), f).filter(x => !manutGen || /^Manutenção/.test(x.categoria)); const total = BI.soma(fd);
            if (!fd.length) return resp('despesas', 'Despesas', `Dados insuficientes: nenhuma despesa em ${rotuloPer()}.`, { periodo: per });
            const r = R(); const ant = r.anterior && r.anterior.despesas ? ` No período anterior: ${brl(r.anterior.despesas)}.` : '';
            if (has('veiculo', 'caminhao', 'onibus', 'van', 'carro') && !veic) {
                const g = BI.agrupar(fd.filter(x => x.veiculo_id), 'veiculo_id');
                if (g.length) return resp('despesas', 'Despesas por veículo', `O veículo com maior gasto em ${rotuloPer()} é ${nomeV(g[0].chave)}, com ${brl(g[0].total)}.`, { periodo: per, tabela: { cols: ['Veículo', 'Total'], rows: g.slice(0, 10).map(x => [nomeV(x.chave), brl(x.total)]) }, formula: K('despesas') });
            }
            const g = BI.agrupar(fd, 'categoria');
            return resp('despesas', 'Despesas', `${brl(total)} em ${rotuloPer()}.${ant}` + (has('maior', 'mais') && !cat ? ` A maior categoria é ${g[0].chave} (${brl(g[0].total)}).` : ''), { periodo: per, tabela: cat ? null : { cols: ['Categoria', 'Total', '%'], rows: g.slice(0, 10).map(x => [x.chave, brl(x.total), pct(x.total / total)]) }, formula: K('despesas') });
        }
        return { ok: false, titulo: 'Não entendi a pergunta', texto: 'Ainda não sei responder isso. Tente perguntar sobre despesas, lucro, receita, consumo, custo por km, documentos, manutenções, contas, estoque, funcionários, viagens ou alertas — pode citar período (mês passado, últimos 30 dias, novembro) e a placa do veículo.', sugestoes: I.SUGESTOES.slice(0, 6) };
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = I; else root.INTEL = I;
})(typeof window !== 'undefined' ? window : globalThis);
