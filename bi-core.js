/* Gestronix BI — camada analítica (cálculos puros, sem tela).
 * Funciona no navegador (window.BI) e no Node (module.exports) para ser testada.
 * Datas são textos 'AAAA-MM-DD' e comparadas como texto (sem problema de fuso).
 * Gestão gerencial: não é contabilidade fiscal oficial. */
(function (root) {
    'use strict';
    const BI = {};
    const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
    const d10 = s => String(s || '').slice(0, 10);
    const mes = s => d10(s).slice(0, 7);
    BI.num = num; BI.d10 = d10;

    // ---- Definições documentadas dos indicadores ----
    BI.KPI = {
        receita: ['Receita', 'Soma das ENTRADAS do caixa (financeiro) no período. Não inclui estornos nem transferências entre bancos.'],
        despesas: ['Despesas', 'Despesas dos módulos (abastecimento, pneus, óleo, manutenções, multas — registradas ou pagas, sem canceladas, sem bomba/galão próprios) + saídas lançadas no financeiro que não vieram dos módulos. Pagar uma despesa não a conta duas vezes.'],
        lucro: ['Lucro operacional gerencial', 'Receita − Despesas no período.'],
        margem: ['Margem', 'Lucro ÷ Receita. Indisponível se a receita for zero.'],
        contasPagar: ['Contas a pagar', 'Soma das contas a pagar com status pendente (todas as datas).'],
        vencidas: ['Contas vencidas', 'Contas a pagar pendentes com vencimento anterior a hoje.'],
        contasReceber: ['Contas a receber', 'Soma das contas a receber com status pendente.'],
        despesasAPagar: ['Despesas dos módulos a pagar', 'Despesas registradas (ainda não pagas) de abastecimento, pneus, óleo, manutenções e multas.'],
        saldoBancos: ['Saldo consolidado', 'Soma do saldo atual de todos os bancos.'],
        fluxoCaixa: ['Fluxo de caixa', 'Entradas − saídas efetivamente lançadas no caixa no período, respeitando o filtro de categoria (inclui estornos; exclui transferências entre bancos).'],
        veiculos: ['Veículos cadastrados', 'Quantidade de veículos cadastrados.'],
        kmPeriodo: ['Km rodados', 'Por veículo: maior − menor odômetro dos abastecimentos do período (precisa de 2+ abastecimentos). Soma dos veículos.'],
        custoFrota: ['Custo da frota', 'Despesas do período ligadas a veículos.'],
        custoKm: ['Custo por km', 'Custo da frota dos veículos com km calculado ÷ km rodados desses veículos.'],
        consumo: ['Consumo médio (km/L)', 'Σ(km percorridos) ÷ Σ(litros) dos abastecimentos com km/L calculado.'],
        manutPendente: ['Veículos com manutenção vencida', 'Veículos com algum item (pneu, óleo, preventiva) com KM de troca já ultrapassado.'],
        docsVencendo: ['Documentos vencendo (30 dias)', 'Documentos de veículos (CSV, tacógrafo, apólice) e CNH de motoristas vencidos ou vencendo em 30 dias.'],
        viagens: ['Viagens', 'Quantidade de viagens de turismo no período.'],
        receitaViagens: ['Receita de viagens', 'Soma de "valor da viagem" das viagens. É receita operacional prevista; a receita do caixa é outra medida.'],
        custoViagem: ['Custo médio por viagem', 'Custos das viagens (pedágio, diária, combustível, outros, imposto, depreciação) ÷ nº de viagens.'],
        lucroViagens: ['Rentabilidade das viagens', 'Σ(valor da viagem − custos da viagem) ÷ Σ(valor da viagem).'],
        estoqueValor: ['Valor do estoque', 'Σ quantidade × valor unitário dos produtos.'],
        estoqueBaixo: ['Produtos abaixo do mínimo', 'Produtos com quantidade ≤ quantidade mínima.'],
        funcAtivos: ['Funcionários ativos', 'Funcionários com status ativo ou em contrato de experiência.'],
        folha: ['Custo mensal de pessoal', 'Soma do salário cadastrado dos funcionários ativos e em experiência (sem encargos).']
    };

    // ---- Datas ----
    BI.hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const toUTC = s => { const [y, m, d] = d10(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };
    const fromUTC = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
    BI.addDias = (s, n) => fromUTC(toUTC(s) + n * 86400000);
    BI.diasEntre = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
    BI.periodoAnterior = (ini, fim) => {
        if (!ini || !fim) return null;
        const dias = BI.diasEntre(ini, fim) + 1;
        return { ini: BI.addDias(ini, -dias), fim: BI.addDias(ini, -1) };
    };
    BI.meses = (ini, fim) => {
        const out = []; if (!ini || !fim) return out;
        let [y, m] = ini.split('-').map(Number); const [yf, mf] = fim.split('-').map(Number);
        while (y < yf || (y === yf && m <= mf)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
        return out;
    };
    BI.noPeriodo = (dt, ini, fim) => { const x = d10(dt); if (!x) return false; if (ini && x < ini) return false; if (fim && x > fim) return false; return true; };

    // Converte o filtro (atalho ou datas) em período efetivo. `datas` serve para achar o início/fim quando o período é "Tudo".
    BI.intervalo = (f, datas, hoje) => {
        hoje = hoje || BI.hoje(); let ini = f.ini || '', fim = f.fim || '';
        if (f.preset === 'mes') { ini = hoje.slice(0, 8) + '01'; fim = hoje; }
        else if (f.preset === '90d') { ini = BI.addDias(hoje, -89); fim = hoje; }
        else if (f.preset === 'ano') { ini = hoje.slice(0, 4) + '-01-01'; fim = hoje; }
        else if (f.preset === 'tudo') { ini = ''; fim = ''; }
        const todas = (datas || []).filter(Boolean).sort();
        return { ini, fim, iniEf: ini || todas[0] || hoje, fimEf: fim || todas[todas.length - 1] || hoje };
    };

    // ---- Fatos (despesa e receita) ----
    const OPER = [['abastecimentos', 'Abastecimento', 'valor_total'], ['pneus', 'Pneus', 'valor'], ['oleos', 'Óleo', 'valor'],
        ['preventivas', 'Manutenção preventiva', 'valor'], ['corretivas', 'Manutenção corretiva', 'valor'], ['multas', 'Multas', 'valor']];

    BI.fatosDespesa = (data, movDisp) => {
        const out = [];
        const caixa = (data.financeiro || []).filter(f => f.tipo === 'saida' && (f.tipo_lancamento || 'normal') === 'normal');
        if (movDisp) {
            (data.movimentacoes || []).filter(m => (m.tipo || 'despesa') === 'despesa' && m.status !== 'estornada').forEach(m => out.push({
                data: d10(m.data), valor: num(m.valor), categoria: m.categoria, veiculo_id: m.veiculo_id || null, origem: m.origem_modulo,
                id: m.origem_id, descricao: m.descricao || m.categoria, status: m.status, responsavel: null }));
            caixa.filter(f => (f.origem_modulo || 'manual') !== 'movimentacoes').forEach(f => out.push({
                data: d10(f.data), valor: num(f.valor), categoria: f.motivo || 'Outro', veiculo_id: null, origem: f.origem_modulo || 'financeiro',
                id: f.id, descricao: f.descricao || f.motivo, status: 'paga', responsavel: f.responsavel || null }));
        } else {
            OPER.forEach(([tab, cat, col]) => (data[tab] || []).forEach(r => {
                if (['bomba', 'galao'].includes(r.fonte) || num(r[col]) <= 0) return;
                out.push({ data: d10(r.data), valor: num(r[col]), categoria: cat, veiculo_id: r.veiculo_id || null, origem: tab, id: r.id,
                    descricao: r.descricao || r.tipo || cat, status: 'registrada', responsavel: null });
            }));
            caixa.forEach(f => out.push({ data: d10(f.data), valor: num(f.valor), categoria: f.motivo || 'Outro', veiculo_id: null,
                origem: 'financeiro', id: f.id, descricao: f.descricao || f.motivo, status: 'paga', responsavel: f.responsavel || null }));
        }
        return out;
    };
    BI.fatosReceita = data => (data.financeiro || [])
        .filter(f => f.tipo === 'entrada' && (f.tipo_lancamento || 'normal') === 'normal')
        .map(f => ({ data: d10(f.data), valor: num(f.valor), categoria: f.motivo || 'Outro', veiculo_id: null, origem: 'financeiro',
            id: f.id, descricao: f.descricao || f.motivo, status: 'recebida', responsavel: f.responsavel || null }));

    BI.filtrar = (fatos, f) => fatos.filter(x =>
        BI.noPeriodo(x.data, f.ini, f.fim) && (!f.veiculo || x.veiculo_id === f.veiculo) && (!f.categoria || x.categoria === f.categoria));
    BI.soma = lista => lista.reduce((s, x) => s + num(x.valor), 0);
    BI.agrupar = (lista, chave) => {
        const m = new Map();
        lista.forEach(x => { const k = typeof chave === 'function' ? chave(x) : x[chave]; const e = m.get(k) || { chave: k, total: 0, qtd: 0, itens: [] }; e.total += num(x.valor); e.qtd++; e.itens.push(x); m.set(k, e); });
        return [...m.values()].sort((a, b) => b.total - a.total);
    };
    BI.serieMensal = (lista, meses) => {
        const m = Object.fromEntries(meses.map(k => [k, 0])); lista.forEach(x => { const k = mes(x.data); if (k in m) m[k] += num(x.valor); });
        return meses.map(k => m[k]);
    };
    BI.variacao = (atual, anterior) => (anterior === null || anterior === undefined || anterior === 0) ? null : (atual - anterior) / Math.abs(anterior);

    // ---- Fluxo de caixa (entradas − saídas realmente lançadas) ----
    BI.caixa = (data, f) => {
        const l = (data.financeiro || []).filter(x => BI.noPeriodo(x.data, f.ini, f.fim) && (!f.categoria || x.motivo === f.categoria));
        const ent = l.filter(x => x.tipo === 'entrada').reduce((s, x) => s + num(x.valor), 0);
        const sai = l.filter(x => x.tipo === 'saida').reduce((s, x) => s + num(x.valor), 0);
        return { entradas: ent, saidas: sai, liquido: ent - sai };
    };

    // ---- Frota ----
    BI.kmPorVeiculo = (data, f) => {
        const por = {};
        (data.abastecimentos || []).filter(a => BI.noPeriodo(a.data, f.ini, f.fim) && num(a.km) > 0).forEach(a => { (por[a.veiculo_id] = por[a.veiculo_id] || []).push(num(a.km)); });
        const out = {};
        Object.entries(por).forEach(([v, ks]) => { if (ks.length >= 2) out[v] = Math.max(...ks) - Math.min(...ks); });
        return out;
    };
    BI.consumoPorVeiculo = (data, f) => {
        const por = {};
        (data.abastecimentos || []).filter(a => BI.noPeriodo(a.data, f.ini, f.fim) && num(a.kml) > 0 && num(a.litros) > 0).forEach(a => {
            const e = por[a.veiculo_id] = por[a.veiculo_id] || { km: 0, litros: 0, n: 0 }; e.km += num(a.kml) * num(a.litros); e.litros += num(a.litros); e.n++; });
        const out = {}; Object.entries(por).forEach(([v, e]) => { out[v] = { kml: e.km / e.litros, abastecimentos: e.n, km: e.km, litros: e.litros }; });
        return out;
    };
    BI.custoPorVeiculo = (data, fatos, f) => {
        const lista = BI.filtrar(fatos, { ...f, categoria: f.categoria }).filter(x => x.veiculo_id);
        const km = BI.kmPorVeiculo(data, f);
        return BI.agrupar(lista, 'veiculo_id').map(g => {
            const por = BI.agrupar(g.itens, 'categoria'); const cat = n => (por.find(p => p.chave === n) || { total: 0 }).total;
            const k = km[g.chave] || null;
            return { veiculo_id: g.chave, total: g.total, combustivel: cat('Abastecimento'), pneus: cat('Pneus'), oleo: cat('Óleo'),
                manutencao: cat('Manutenção preventiva') + cat('Manutenção corretiva'), multas: cat('Multas'), km: k, custoKm: k ? g.total / k : null, itens: g.itens };
        });
    };
    // Anomalia: valor acima de média + 2 desvios (precisa de 4+ valores)
    BI.anomalias = (valores, k = 2) => {
        if (valores.length < 4) return { suficiente: false, limite: null };
        const m = valores.reduce((s, v) => s + v, 0) / valores.length;
        const dp = Math.sqrt(valores.reduce((s, v) => s + (v - m) ** 2, 0) / valores.length);
        return { suficiente: true, media: m, desvio: dp, limite: m + k * dp };
    };
    BI.consumosForaDoPadrao = (data, f) => {
        const por = {}; (data.abastecimentos || []).filter(a => num(a.kml) > 0).forEach(a => { (por[a.veiculo_id] = por[a.veiculo_id] || []).push(a); });
        const out = [];
        Object.entries(por).forEach(([v, l]) => {
            if (l.length < 5) return;
            const vals = l.map(a => num(a.kml)); const m = vals.reduce((s, x) => s + x, 0) / vals.length;
            const dp = Math.sqrt(vals.reduce((s, x) => s + (x - m) ** 2, 0) / vals.length); if (dp === 0) return;
            l.filter(a => BI.noPeriodo(a.data, f.ini, f.fim) && Math.abs(num(a.kml) - m) > 2 * dp).forEach(a => out.push({ ...a, media: m, desvio: dp }));
        });
        return out;
    };

    // ---- Turismo ----
    BI.viagemCalc = v => {
        const imposto = num(v.nota_fiscal_valor) * num(v.imposto_percentual) / 100;
        const custos = { pedagio: num(v.valor_pedagio), diaria: num(v.valor_diaria), combustivel: num(v.combustivel_valor), outros: num(v.outros_valor), imposto, depreciacao: num(v.depreciacao) };
        const custo = Object.values(custos).reduce((s, x) => s + x, 0); const receita = num(v.valor_viagem);
        return { receita, custo, custos, lucro: receita - custo, margem: receita > 0 ? (receita - custo) / receita : null };
    };
    BI.viagens = (data, f) => (data.turismo_viagens || [])
        .filter(v => BI.noPeriodo(v.data, f.ini, f.fim) && (!f.veiculo || v.veiculo_id === f.veiculo))
        .map(v => ({ ...v, calc: BI.viagemCalc(v) }));
    BI.resumoViagens = lista => {
        const receita = lista.reduce((s, v) => s + v.calc.receita, 0), custo = lista.reduce((s, v) => s + v.calc.custo, 0);
        return { qtd: lista.length, receita, custo, lucro: receita - custo, margem: receita > 0 ? (receita - custo) / receita : null, custoMedio: lista.length ? custo / lista.length : null,
            receitaMedia: lista.length ? receita / lista.length : null };
    };

    // ---- Estoque ----
    BI.estoque = (data, f) => {
        const prods = data.produtos || [];
        const valor = prods.reduce((s, p) => s + num(p.quantidade) * num(p.valor_unitario), 0);
        const baixo = prods.filter(p => num(p.quantidade) <= num(p.quantidade_minima));
        const saidas = {}; (data.estoque_movimentacoes || []).filter(m => m.tipo === 'saida' && BI.noPeriodo(m.data, f.ini, f.fim))
            .forEach(m => { saidas[m.produto_id] = (saidas[m.produto_id] || 0) + num(m.quantidade); });
        const consumo = prods.map(p => ({ produto: p, qtd: saidas[p.id] || 0, valor: (saidas[p.id] || 0) * num(p.valor_unitario) }));
        const totalConsumo = consumo.reduce((s, c) => s + c.valor, 0);
        // Curva ABC pelo valor consumido no período: A até 80%, B até 95%, C o resto
        let acum = 0; const abc = consumo.filter(c => c.valor > 0).sort((a, b) => b.valor - a.valor).map(c => {
            acum += c.valor; const pct = acum / totalConsumo; return { ...c, pctAcum: pct, classe: pct - c.valor / totalConsumo < 0.8 ? 'A' : pct - c.valor / totalConsumo < 0.95 ? 'B' : 'C' }; });
        const parados = consumo.filter(c => c.qtd === 0 && num(c.produto.quantidade) > 0);
        return { valor, baixo, consumo: consumo.sort((a, b) => b.valor - a.valor), abc, parados, totalConsumo,
            giro: valor > 0 && totalConsumo > 0 ? totalConsumo / valor : null,
            valorParado: parados.reduce((s, c) => s + num(c.produto.quantidade) * num(c.produto.valor_unitario), 0) };
    };

    // ---- Funcionários ----
    BI.funcionarios = data => {
        const ativos = (data.funcionarios || []).filter(f => f.status === 'ativo' || f.status === 'experiencia');
        const porFuncao = BI.agrupar(ativos.map(f => ({ valor: num(f.salario), chave: f.funcao || 'Sem função', f })), 'chave');
        return { ativos, folha: ativos.reduce((s, f) => s + num(f.salario), 0), porFuncao,
            admissoes: (data.funcionarios || []).filter(f => f.data_admissao), demissoes: (data.funcionarios || []).filter(f => f.status === 'demitido' && f.data_demissao) };
    };

    // ---- Documentos a vencer ----
    BI.documentos = (data, hoje, dias = 30) => {
        const lim = BI.addDias(hoje, dias), out = [];
        (data.veiculos || []).forEach(v => [['csv_validade', 'CSV'], ['tacografo_validade', 'Tacógrafo'], ['apolice_validade', 'Apólice']].forEach(([c, n]) => {
            const d = d10(v[c]); if (d && d <= lim) out.push({ tipo: n, quem: v.placa, vencimento: d, vencido: d < hoje }); }));
        (data.motoristas || []).forEach(m => { const d = d10(m.cnh_validade); if (d && d <= lim) out.push({ tipo: 'CNH', quem: m.nome, vencimento: d, vencido: d < hoje }); });
        return out.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    };

    // ---- Resumo geral (todos os KPIs) ----
    BI.resumo = (data, f, movDisp, hoje, manutPendentes) => {
        const fd = BI.fatosDespesa(data, movDisp), fr = BI.fatosReceita(data);
        const desp = BI.filtrar(fd, f), rec = BI.filtrar(fr, { ...f, veiculo: null });
        const r = {}; r.receita = BI.soma(rec); r.despesas = BI.soma(desp); r.lucro = r.receita - r.despesas;
        r.margem = r.receita > 0 ? r.lucro / r.receita : null;
        const ant = BI.periodoAnterior(f.ini, f.fim); r.anterior = null;
        if (ant) { const fa = { ...f, ini: ant.ini, fim: ant.fim }; const receitaA = BI.soma(BI.filtrar(fr, { ...fa, veiculo: null })), despA = BI.soma(BI.filtrar(fd, fa));
            r.anterior = { ...ant, receita: receitaA, despesas: despA, lucro: receitaA - despA }; }
        const pend = (data.contas_pagar || []).filter(c => c.status === 'pendente');
        r.contasPagar = pend.reduce((s, c) => s + num(c.valor), 0);
        r.vencidas = pend.filter(c => d10(c.data_vencimento) < hoje).reduce((s, c) => s + num(c.valor), 0);
        r.vencidasQtd = pend.filter(c => d10(c.data_vencimento) < hoje).length;
        r.contasReceber = (data.contas_receber || []).filter(c => c.status === 'pendente').reduce((s, c) => s + num(c.valor), 0);
        r.despesasAPagar = BI.soma(fd.filter(x => x.status === 'registrada' && x.origem !== 'financeiro'));
        r.saldoBancos = (data.bancos || []).reduce((s, b) => s + num(b.saldo), 0);
        r.caixa = BI.caixa(data, f); r.fluxoCaixa = r.caixa.liquido;
        r.veiculos = (data.veiculos || []).length;
        const km = BI.kmPorVeiculo(data, f); const custos = BI.custoPorVeiculo(data, fd, f);
        r.kmPeriodo = Object.values(km).reduce((s, x) => s + x, 0) || null;
        r.custoFrota = custos.reduce((s, c) => s + c.total, 0);
        const comKm = custos.filter(c => c.km); const kmC = comKm.reduce((s, c) => s + c.km, 0);
        r.custoKm = kmC > 0 ? comKm.reduce((s, c) => s + c.total, 0) / kmC : null;
        const cons = Object.values(BI.consumoPorVeiculo(data, f)); const lit = cons.reduce((s, c) => s + c.litros, 0);
        r.consumo = lit > 0 ? cons.reduce((s, c) => s + c.km, 0) / lit : null;
        r.manutPendente = manutPendentes === undefined ? null : manutPendentes;
        r.docsVencendo = BI.documentos(data, hoje).length;
        const vg = BI.resumoViagens(BI.viagens(data, f)); r.viagens = vg.qtd; r.receitaViagens = vg.receita; r.custoViagem = vg.custoMedio; r.lucroViagens = vg.lucro; r.margemViagens = vg.margem;
        const es = BI.estoque(data, f); r.estoqueValor = es.valor; r.estoqueBaixo = es.baixo.length;
        const fn = BI.funcionarios(data); r.funcAtivos = fn.ativos.length; r.folha = fn.folha;
        r.fatosDespesa = desp; r.fatosReceita = rec;
        return r;
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = BI; else root.BI = BI;
})(typeof window !== 'undefined' ? window : globalThis);
