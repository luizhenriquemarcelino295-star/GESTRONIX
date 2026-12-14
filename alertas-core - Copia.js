/* Gestronix — alertas inteligentes (regras puras, sem tela).
 * Cada alerta traz: nível (Informativo / Atenção / Crítico), o MOTIVO (por que apareceu, com os números),
 * a REGRA que o gerou e o que fazer. Só usa dados reais; sem dado suficiente a regra simplesmente não dispara.
 * Funciona no navegador (window.ALERTAS) e no Node (testes). */
(function (root) {
    'use strict';
    const BI = (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./bi-core.js') : root.BI;
    const A = {}; const num = BI.num;
    A.NIVEIS = { 1: 'Informativo', 2: 'Atenção', 3: 'Crítico' };

    // Critérios padrão (o usuário pode mudar na tela; cada regra pode ser desligada)
    A.PADRAO = {
        diasDocumento: 30,      // documento "a vencer" quando faltam até N dias
        diasExperiencia: 15,    // aviso do fim do contrato de experiência
        kmManutencao: 2000,     // manutenção "próxima" quando faltam até N km
        diasContaPagar: 7,      // conta a pagar "vencendo" em até N dias
        diasConsumo: 30,        // janela para procurar consumo fora do padrão
        diasViagem: 90,         // janela para procurar viagens com prejuízo
        desligadas: {}          // { idDaRegra: true }
    };
    A.REGRAS = {
        doc_vencido: 'Documento vencido', doc_vencendo: 'Documento a vencer', experiencia: 'Fim do contrato de experiência',
        manut_vencida: 'Manutenção vencida', manut_proxima: 'Manutenção próxima', pagar_vencida: 'Conta a pagar vencida',
        pagar_vencendo: 'Conta a pagar vencendo', receber_vencida: 'Conta a receber vencida', saldo_negativo: 'Saldo de banco negativo',
        estoque_baixo: 'Estoque abaixo do mínimo', bomba_baixa: 'Combustível da bomba baixo', galao_baixo: 'Óleo do galão baixo',
        consumo_fora: 'Consumo fora do padrão', viagem_prejuizo: 'Viagem com prejuízo'
    };
    // Regras que mostram dinheiro: só admin e financeiro enxergam
    A.FINANCEIRAS = ['pagar_vencida', 'pagar_vencendo', 'receber_vencida', 'saldo_negativo', 'viagem_prejuizo'];

    const d10 = s => String(s || '').slice(0, 10);
    const dias = (alvo, hoje) => { const a = d10(alvo).split('-').map(Number), h = d10(hoje).split('-').map(Number); if (a.length < 3 || !a[0] || !h[0]) return null; return Math.round((Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(h[0], h[1] - 1, h[2])) / 86400000); };
    const brl = n => 'R$ ' + num(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const km = n => num(n).toLocaleString('pt-BR') + ' km';
    const plural = (n, s, p) => n + ' ' + (Math.abs(n) === 1 ? s : p);
    const prazo = d => d < 0 ? 'venceu há ' + plural(-d, 'dia', 'dias') : d === 0 ? 'vence hoje' : 'vence em ' + plural(d, 'dia', 'dias');

    /* ctx: { hoje, documentos:[{tipo,quem,data,dias}], manutencoes:[{tipo,veiculo,kmFaltando,kmProxima}],
     *        bomba:{atual,minimo}, galao:{atual,minimo}, nomeVeiculo(id) } */
    A.gerar = (data, cfgIn, ctx) => {
        const cfg = Object.assign({}, A.PADRAO, cfgIn || {}); cfg.desligadas = (cfgIn && cfgIn.desligadas) || {};
        const hoje = ctx.hoje || BI.hoje(); const out = [];
        const add = (regra, nivel, titulo, motivo, acao, pagina, valor) => { if (!cfg.desligadas[regra]) out.push({ id: regra + '|' + titulo, regra, nivel, titulo, motivo, acao, pagina, valor: valor ?? null, financeiro: A.FINANCEIRAS.includes(regra) }); };

        // Documentos e fim de experiência (vêm prontos da Central de Documentos)
        (ctx.documentos || []).forEach(d => {
            const dd = dias(d.data, hoje); if (dd === null) return;
            if (d.tipo === 'Fim da experiência') {
                if (dd < 0) add('experiencia', 3, `Experiência de ${d.quem} terminou`, `O contrato de experiência terminou há ${plural(-dd, 'dia', 'dias')} (${d.data}).`, 'Definir a efetivação ou o desligamento.', 'funcionarios');
                else if (dd <= cfg.diasExperiencia) add('experiencia', 1, `Experiência de ${d.quem} termina em breve`, `O contrato de experiência termina em ${plural(dd, 'dia', 'dias')} (${d.data}).`, 'Avaliar o funcionário e decidir antes do prazo.', 'funcionarios');
            } else if (dd < 0) add('doc_vencido', 3, `${d.tipo} de ${d.quem} ${['CNH', 'Apólice'].includes(d.tipo) ? 'vencida' : 'vencido'}`, `${d.tipo} ${prazo(dd)} (${d.data}).`, 'Renovar o documento.', 'documentos');
            else if (dd <= cfg.diasDocumento) add('doc_vencendo', 2, `${d.tipo} de ${d.quem} a vencer`, `${d.tipo} ${prazo(dd)} (${d.data}); o critério avisa com até ${cfg.diasDocumento} dias.`, 'Providenciar a renovação.', 'documentos');
        });

        // Manutenções por KM
        (ctx.manutencoes || []).forEach(m => {
            if (m.kmFaltando <= 0) add('manut_vencida', 3, `${m.tipo} de ${m.veiculo} vencida`, `Passou ${km(-m.kmFaltando)} do KM previsto da troca (${km(m.kmProxima)}).`, 'Agendar a manutenção.', 'manutencoes');
            else if (m.kmFaltando <= cfg.kmManutencao) add('manut_proxima', 2, `${m.tipo} de ${m.veiculo} próxima`, `Faltam ${km(m.kmFaltando)} para a troca (${km(m.kmProxima)}); o critério avisa com até ${km(cfg.kmManutencao)}.`, 'Programar a manutenção.', 'manutencoes');
        });

        // Contas
        (data.contas_pagar || []).filter(c => c.status === 'pendente').forEach(c => {
            const dd = dias(c.data_vencimento, hoje); if (dd === null) return; const nome = c.fornecedor || c.descricao || 'conta';
            if (dd < 0) add('pagar_vencida', 3, `Conta de ${nome} vencida`, `${brl(c.valor)} ${prazo(dd)} (${d10(c.data_vencimento)}).`, 'Pagar ou renegociar.', 'financeiro', num(c.valor));
            else if (dd <= cfg.diasContaPagar) add('pagar_vencendo', 2, `Conta de ${nome} vencendo`, `${brl(c.valor)} ${prazo(dd)} (${d10(c.data_vencimento)}).`, 'Programar o pagamento.', 'financeiro', num(c.valor));
        });
        (data.contas_receber || []).filter(c => c.status === 'pendente').forEach(c => {
            const dd = dias(c.data_vencimento, hoje); if (dd === null || dd >= 0) return;
            const cli = (data.clientes || []).find(x => x.id === c.cliente_id); const nome = cli ? cli.nome : (c.descricao || 'cliente');
            add('receber_vencida', 2, `Recebimento de ${nome} atrasado`, `${brl(c.valor)} ${prazo(dd)} (${d10(c.data_vencimento)}) e ainda não foi recebido.`, 'Cobrar o cliente.', 'financeiro', num(c.valor));
        });
        (data.bancos || []).filter(b => num(b.saldo) < 0).forEach(b => add('saldo_negativo', 3, `Saldo negativo em ${b.nome}`, `O saldo cadastrado é ${brl(b.saldo)}.`, 'Cobrir o saldo ou conferir os lançamentos.', 'bancos', num(b.saldo)));

        // Estoque, bomba, galão
        (data.produtos || []).filter(p => num(p.quantidade_minima) > 0 && num(p.quantidade) <= num(p.quantidade_minima)).forEach(p => {
            const zero = num(p.quantidade) <= 0;
            add('estoque_baixo', zero ? 3 : 2, `${p.nome}: ${zero ? 'estoque zerado' : 'estoque baixo'}`, `Restam ${num(p.quantidade)} e o mínimo definido é ${num(p.quantidade_minima)}.`, 'Repor o item.', 'estoque');
        });
        if (ctx.bomba && num(ctx.bomba.minimo) > 0 && ctx.bomba.atual < ctx.bomba.minimo)
            add('bomba_baixa', 2, 'Combustível da bomba baixo', `Nível estimado: ${Math.round(ctx.bomba.atual)} L; o alerta está configurado para abaixo de ${num(ctx.bomba.minimo)} L.`, 'Programar nova carga.', 'manutencoes');
        if (ctx.galao && num(ctx.galao.minimo) > 0 && ctx.galao.atual < ctx.galao.minimo)
            add('galao_baixo', 2, 'Óleo do galão baixo', `Nível estimado: ${Math.round(ctx.galao.atual)} L; o alerta está configurado para abaixo de ${num(ctx.galao.minimo)} L.`, 'Programar nova compra.', 'manutencoes');

        // Consumo fora do padrão (a média e o desvio de cada veículo vêm do próprio histórico; exige 5+ registros)
        const nome = ctx.nomeVeiculo || (id => id);
        BI.consumosForaDoPadrao(data, { ini: BI.addDias(hoje, -(cfg.diasConsumo - 1)), fim: hoje }).forEach(a => {
            const baixo = num(a.kml) < a.media;
            add('consumo_fora', baixo ? 2 : 1, `${nome(a.veiculo_id)}: consumo ${baixo ? 'abaixo' : 'acima'} do padrão`,
                `Em ${d10(a.data)} fez ${num(a.kml).toFixed(2)} km/l; a média do veículo é ${a.media.toFixed(2)} km/l (desvio ${a.desvio.toFixed(2)}). ${baixo ? 'Pode indicar problema mecânico, desperdício ou lançamento errado.' : 'Pode ser lançamento errado (KM ou litros).'}`,
                'Conferir o abastecimento.', 'controle');
        });

        // Viagens com prejuízo
        BI.viagens(data, { ini: BI.addDias(hoje, -(cfg.diasViagem - 1)), fim: hoje }).filter(v => v.calc.receita > 0 && v.calc.lucro < 0).forEach(v =>
            add('viagem_prejuizo', 2, `Viagem ${v.local_saida || ''} → ${v.local_chegada || ''} com prejuízo`, `Em ${d10(v.data)}: receita ${brl(v.calc.receita)}, custo ${brl(v.calc.custo)}, resultado ${brl(v.calc.lucro)}.`, 'Revisar o preço ou os custos desta viagem.', 'turismo', v.calc.lucro));

        out.sort((a, b) => b.nivel - a.nivel || a.titulo.localeCompare(b.titulo, 'pt-BR'));
        return out;
    };
    A.contar = lista => ({ critico: lista.filter(a => a.nivel === 3).length, atencao: lista.filter(a => a.nivel === 2).length, info: lista.filter(a => a.nivel === 1).length, total: lista.length });

    if (typeof module !== 'undefined' && module.exports) module.exports = A; else root.ALERTAS = A;
})(typeof window !== 'undefined' ? window : globalThis);
