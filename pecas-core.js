/* Gestronix — peças usadas em manutenções (cálculos puros; roda no navegador e no Node).
 * Peça = linha em `manutencao_pecas` (migração 004). Custo = quantidade × valor unitário registrado no momento.
 * O custo da peça é só detalhamento: a despesa da manutenção continua sendo o valor da própria manutenção (não soma de novo). */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PECAS = factory(); })(typeof self !== 'undefined' ? self : this, function () {
    const P = {}; const arred = n => Math.round(n * 100) / 100, num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
    P.custo = p => arred(num(p.quantidade) * num(p.valor_unitario));
    P.daManutencao = (pecas, tipo, id) => (pecas || []).filter(p => p.manutencao_tipo === tipo && String(p.manutencao_id) === String(id));
    // Ao lançar: o estoque fica negativo? abaixo do mínimo?
    P.impacto = (produto, qtd) => { if (!produto) return { ok: false, motivo: 'Produto não encontrado' }; const q = num(qtd); if (!(q > 0)) return { ok: false, motivo: 'Informe uma quantidade maior que zero' };
        const resta = Math.round((num(produto.quantidade) - q) * 1000) / 1000, min = num(produto.quantidade_minima);
        return { ok: true, resta, negativo: resta < 0, abaixoMinimo: resta >= 0 && min > 0 && resta < min }; };
    // Consolidado por veículo (histórico de peças) — opcionalmente filtrado por período (yyyy-mm-dd)
    P.porVeiculo = (pecas, produtos, veiculoId, ini, fim, manutencoes) => {
        const nome = id => { const p = (produtos || []).find(x => String(x.id) === String(id)); return p ? p.nome : 'Produto removido'; };
        const un = id => { const p = (produtos || []).find(x => String(x.id) === String(id)); return p ? p.unidade || '' : ''; };
        const dataDe = x => { const m = ((manutencoes || {})[x.manutencao_tipo] || []).find(y => String(y.id) === String(x.manutencao_id)); return m ? String(m.data).slice(0, 10) : String(x.criado_em || '').slice(0, 10); };
        const L = (pecas || []).filter(x => String(x.veiculo_id) === String(veiculoId)).map(x => ({ ...x, data: dataDe(x) })).filter(x => (!ini || x.data >= ini) && (!fim || x.data <= fim));
        const por = {}; L.forEach(x => { const k = String(x.produto_id); const g = por[k] = por[k] || { produto_id: x.produto_id, nome: nome(x.produto_id), unidade: un(x.produto_id), quantidade: 0, custo: 0, usos: 0 }; g.quantidade = Math.round((g.quantidade + num(x.quantidade)) * 1000) / 1000; g.custo = arred(g.custo + P.custo(x)); g.usos++; });
        const itens = Object.values(por).sort((a, b) => b.custo - a.custo || a.nome.localeCompare(b.nome, 'pt-BR'));
        return { lancamentos: L, itens, custoTotal: arred(itens.reduce((s, g) => s + g.custo, 0)), semValor: L.filter(x => !num(x.valor_unitario)).length };
    };
    return P;
});
