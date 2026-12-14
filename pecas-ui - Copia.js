/* Gestronix — peças usadas em manutenções (tela). Usa PECAS (pecas-core.js) e a tabela manutencao_pecas (migração 004).
 * Lançar uma peça baixa o estoque pelo próprio banco (gatilho); remover devolve. Não cria despesa. */
(function () {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const NOME = { corretivas: 'corretiva', preventivas: 'preventiva' };
    const man = (tipo, id) => (data[tipo] || []).find(x => String(x.id) === String(id));
    let atual = null; // { tipo, id }

    window.pecasDaManutencao = (tipo, id) => PECAS.daManutencao(data.manutencao_pecas || [], tipo, id);
    // texto do botão da linha da tabela
    window.btnPecas = (tipo, id) => { const n = pecasDisponiveis ? pecasDaManutencao(tipo, id).length : 0; return `<button class="btn-small" style="background:#6a1b9a;" onclick="abrirPecas('${tipo}','${esc(id)}')" title="Peças usadas nesta manutenção (baixa o estoque)">🔩 Peças${n ? ' (' + n + ')' : ''}</button>`; };

    function html() {
        const m = man(atual.tipo, atual.id); if (!m) return '<p>Manutenção não encontrada.</p><button onclick="closeModal()">Fechar</button>';
        if (!pecasDisponiveis) return `<div class="card" style="padding:16px;text-align:left;border-left:5px solid #9a6b00;"><h3>Falta preparar o banco de dados</h3><p>Para lançar peças e baixar o estoque, abra o <b>SQL Editor</b> do Supabase, cole o conteúdo de <code>docs/sql/004_pecas_manutencao.sql</code> e clique em <b>Run</b> (não altera nenhum dado existente e pode rodar mais de uma vez). Depois atualize a página.</p></div><button onclick="closeModal()" style="margin-top:12px;">Fechar</button>`;
        const lista = pecasDaManutencao(atual.tipo, atual.id), nomeProd = id => (data.produtos.find(p => String(p.id) === String(id)) || {}).nome || 'Produto removido';
        const total = lista.reduce((s, p) => s + PECAS.custo(p), 0);
        const prods = data.produtos.slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
        return `<p style="color:#666;margin-bottom:8px;">${esc(veiculoPlaca(m.veiculo_id))} • ${formatarData(m.data)} • ${esc(m.descricao || '')}</p>
            <p style="font-size:12.5px;color:#555;margin-bottom:10px;">Cada peça lançada <b>baixa o estoque</b> e registra uma saída em Estoque. Remover a peça devolve ao estoque. O custo abaixo é só detalhamento: <b>não gera outra despesa</b> (a despesa da manutenção continua sendo o valor dela).</p>
            ${lista.length ? `<table><thead><tr><th>Peça</th><th>Qtd.</th><th>Valor unit.</th><th>Custo</th><th></th></tr></thead><tbody>${lista.map(p => `<tr><td>${esc(nomeProd(p.produto_id))}</td><td>${Number(p.quantidade)}</td><td>${p.valor_unitario != null ? esc(brl(p.valor_unitario)) : '—'}</td><td>${esc(brl(PECAS.custo(p)))}</td><td><button class="btn-small" onclick="removerPeca('${esc(p.id)}')">Remover</button></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3"><b>Total de peças</b></td><td colspan="2"><b>${esc(brl(total))}</b></td></tr></tfoot></table>` : '<p style="color:#666;">Nenhuma peça lançada nesta manutenção.</p>'}
            <h4 style="margin:14px 0 6px;">Adicionar peça</h4>
            ${prods.length ? `<div class="form-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;"><div class="form-group" style="flex:2;min-width:180px;"><label>Produto do estoque</label><select id="pecaProduto">${prods.map(p => `<option value="${esc(p.id)}">${esc(p.nome)} (em estoque: ${Number(p.quantidade) || 0} ${esc(p.unidade || '')})</option>`).join('')}</select></div>
                <div class="form-group" style="flex:1;min-width:90px;"><label>Quantidade</label><input type="number" id="pecaQtd" min="0" step="0.001" value="1"></div>
                <button onclick="adicionarPeca()" style="height:40px;">+ Adicionar</button></div>` : '<p style="color:#9a6b00;">Nenhum produto cadastrado no Estoque. Cadastre a peça em <b>Estoque</b> primeiro.</p>'}
            <button onclick="closeModal()" style="margin-top:14px;background:#888;">Fechar</button>`;
    }
    function desenhar() { document.getElementById('modalBody').innerHTML = html(); }
    window.abrirPecas = (tipo, id) => { atual = { tipo, id }; const m = man(tipo, id);
        document.getElementById('modalTitle').textContent = '🔩 Peças — manutenção ' + (NOME[tipo] || ''); desenhar(); document.getElementById('modal').classList.add('active'); };
    window.adicionarPeca = () => executarUmaVez('peca-add', async () => {
        const pid = document.getElementById('pecaProduto').value, q = parseFloat(document.getElementById('pecaQtd').value), prod = data.produtos.find(p => String(p.id) === String(pid)), imp = PECAS.impacto(prod, q);
        if (!imp.ok) { avisar(imp.motivo); return; }
        if (imp.negativo && !(await confirmar(`Só há ${Number(prod.quantidade) || 0} ${prod.unidade || ''} de "${prod.nome}" em estoque. Isso vai deixar o estoque negativo (${imp.resta}). Continuar mesmo assim?`, { titulo: 'Estoque negativo' }))) return;
        const { error } = await sb.from('manutencao_pecas').insert({ empresa_id: currentEmpresa.id, manutencao_tipo: atual.tipo, manutencao_id: String(atual.id), produto_id: String(pid), quantidade: q });
        if (error) { alertErro(error); return; }
        await loadData(); desenhar();
        toast(imp.abaixoMinimo ? 'Peça lançada. Atenção: o estoque ficou abaixo do mínimo.' : 'Peça lançada e estoque atualizado.', imp.abaixoMinimo ? 'aviso' : 'ok');
    });
    window.removerPeca = id => executarUmaVez('peca-del-' + id, async () => {
        if (!(await confirmar('Remover esta peça? A quantidade volta para o estoque.', { titulo: 'Remover peça', okLabel: 'Remover', perigo: true }))) return;
        const { error } = await sb.from('manutencao_pecas').delete().eq('id', id); if (error) { alertErro(error); return; }
        await loadData(); desenhar(); toast('Peça removida e estoque devolvido.', 'info');
    });
})();
