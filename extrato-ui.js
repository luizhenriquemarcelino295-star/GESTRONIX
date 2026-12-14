/* Gestronix — tela "Extrato Bancário" (importar OFX/CSV, classificar por motivo, analisar gastos).
 * Só admin e financeiro. Usa extrato-core.js (leitura/cálculos) e as tabelas da migração 002.
 * Não altera `financeiro` nem o saldo dos bancos: é uma camada de conferência e análise.
 * A aba Conciliação só LIGA linhas do extrato a lançamentos que já existem no Financeiro (migração 003); nunca cria lançamento. */
(function () {
    'use strict';
    const X = () => window.EXTRATO;
    const esc = v => escHtml(v);
    const st = { carregado: false, indisponivel: false, motivos: [], importacoes: [], lancs: [], regras: [], previa: null, aba: 'importar',
        f: { ini: '', fim: '', banco: '', tipo: '', motivo: '', busca: '' } };
    const dataBR = s => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '-');
    const emp = () => String(currentEmpresa.id);

    async function buscarTudo(tabela, ordem) { // o Supabase devolve no máximo 1000 linhas por vez
        let todos = [], de = 0;
        for (;;) {
            let q = sb.from(tabela).select('*'); if (ordem) q = q.order(ordem, { ascending: true });
            const { data: d, error } = await q.range(de, de + 999);
            if (error) throw error; todos = todos.concat(d || []); if (!d || d.length < 1000) break; de += 1000;
        }
        return todos;
    }
    async function carregar(forcar) {
        if (st.carregado && !forcar) return;
        try {
            const [motivos, importacoes, lancs, regras] = await Promise.all([buscarTudo('extrato_motivos', 'nome'), buscarTudo('extrato_importacoes', 'criado_em'), buscarTudo('extrato_lancamentos', 'data'), buscarTudo('extrato_regras', 'padrao')]);
            Object.assign(st, { motivos, importacoes, lancs: lancs.map(l => ({ ...l, valor: Number(l.valor), saldo_apos: l.saldo_apos == null ? null : Number(l.saldo_apos) })), regras, carregado: true, indisponivel: false });
            if (!st.motivos.length) { // primeira vez: cria os motivos padrão (a pessoa pode apagar ou criar outros)
                const { error } = await sb.from('extrato_motivos').insert(X().MOTIVOS_PADRAO.map(m => ({ empresa_id: emp(), nome: m.nome, tipo: m.tipo })));
                if (!error) st.motivos = await buscarTudo('extrato_motivos', 'nome');
            }
        } catch (e) {
            console.error(e); st.indisponivel = true; st.carregado = false;
        }
    }

    const motivosPara = tipo => st.motivos.filter(m => m.tipo === 'ambos' || m.tipo === tipo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const opcoesMotivo = (tipo, atual) => '<option value="">— sem motivo —</option>' + motivosPara(tipo).map(m => `<option value="${esc(m.nome)}" ${m.nome === atual ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')
        + (atual && !motivosPara(tipo).some(m => m.nome === atual) ? `<option value="${esc(atual)}" selected>${esc(atual)}</option>` : '') + '<option value="__novo__">➕ Novo motivo…</option>';
    const valorHtml = (tipo, v) => `<span style="color:${tipo === 'entrada' ? '#2e7d32' : '#c62828'};font-weight:600;white-space:nowrap;">${tipo === 'entrada' ? '+' : '−'} ${esc(brl(v))}</span>`;
    const card = (t, v, cor) => `<div class="card" style="border-left:4px solid ${cor};"><h3>${t}</h3><div class="number" style="color:${cor};font-size:22px;">${v}</div></div>`;

    // ---------- tela ----------
    window.renderExtrato = async function () {
        const raiz = document.getElementById('extratoRoot'); if (!raiz) return;
        if (!podeVerBI()) { raiz.innerHTML = '<p style="padding:20px;">Esta área é restrita a admin e financeiro.</p>'; return; }
        if (!st.carregado) { raiz.innerHTML = '<p style="padding:20px;color:#666;">Carregando…</p>'; await carregar(); }
        if (st.indisponivel) {
            raiz.innerHTML = `<div class="card" style="padding:20px;text-align:left;border-left:5px solid #9a6b00;"><h3>Falta preparar o banco de dados</h3>
                <p>O extrato bancário usa tabelas novas. No Supabase, abra <b>SQL Editor</b>, cole o conteúdo do arquivo <code>docs/sql/002_extrato_bancario.sql</code> e clique em <b>Run</b> (pode rodar mais de uma vez; não altera nada existente). Depois atualize esta página.</p></div>`;
            return;
        }
        const abas = [['importar', '📥 Importar'], ['lancamentos', '📋 Lançamentos'], ['conciliacao', '🔗 Conciliação'], ['analises', '📊 Análises'], ['config', '⚙️ Motivos e importações']];
        raiz.innerHTML = `<div class="tabs">${abas.map(([k, t]) => `<button class="tab ${st.aba === k ? 'active' : ''}" onclick="extratoAba('${k}')">${t}</button>`).join('')}</div><div id="extratoCorpo"></div>`;
        ({ importar: desenharImportar, lancamentos: desenharLancamentos, conciliacao: desenharConciliacao, analises: desenharAnalises, config: desenharConfig })[st.aba]();
    };
    window.extratoAba = k => { st.aba = k; renderExtrato(); };

    // ---------- importar ----------
    function desenharImportar() {
        const c = document.getElementById('extratoCorpo');
        c.innerHTML = `<div class="card" style="text-align:left;padding:18px;">
            <h3 style="margin-top:0;">Importar extrato do banco</h3>
            <p style="color:#555;font-size:14px;">Baixe o extrato no internet banking (de preferência em <b>OFX</b>; <b>CSV</b> também funciona) e envie aqui. O arquivo é lido no seu navegador. Nada é lançado no Financeiro nem muda o saldo dos bancos: aqui você confere, classifica e analisa.</p>
            <div class="filters"><div class="filter-group"><label>Conta/banco (opcional)</label><select id="extBanco"><option value="">Não vincular</option>${(data.bancos || []).map(b => `<option value="${esc(b.id)}">${esc(b.nome)}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Arquivo (.ofx, .csv)</label><input type="file" id="extArquivo" accept=".ofx,.csv,.txt"></div>
            <div class="filter-group"><label>&nbsp;</label><button onclick="extratoLerArquivo()">Ler arquivo</button></div></div></div>
            <div id="extPrevia"></div>`;
        if (st.previa) desenharPrevia();
    }
    window.extratoLerArquivo = async function () {
        const inp = document.getElementById('extArquivo'); const f = inp && inp.files[0]; if (!f) { avisar('Escolha o arquivo do extrato.'); return; }
        if (f.size > 8 * 1024 * 1024) { avisar('Arquivo muito grande (máximo 8 MB).'); return; }
        try {
            const texto = X().decodificar(await f.arrayBuffer()); const parsed = X().lerArquivo(texto, f.name);
            const banco = document.getElementById('extBanco').value;
            const conta = parsed.conta || (banco ? 'banco:' + banco : 'conta-unica'); // a conta do próprio arquivo manda: assim reimportar nunca duplica
            const r = X().montarLancamentos(parsed, { conta, regras: st.regras, motivos: st.motivos });
            const existentes = new Set(st.lancs.map(l => l.hash));
            r.lancamentos.forEach(l => { l.duplicado = existentes.has(l.hash); l.banco_id = banco || null; });
            st.previa = { arquivo: f.name, formato: parsed.formato, conta: parsed.conta, banco, r, avisos: parsed.avisos };
            desenharPrevia();
        } catch (e) { console.error(e); st.previa = null; document.getElementById('extPrevia').innerHTML = ''; toast(e.message || 'Não consegui ler este arquivo.', 'erro', 9000); }
    };
    function desenharPrevia() {
        const p = st.previa, box = document.getElementById('extPrevia'); if (!box) return; const L = p.r.lancamentos; const novos = L.filter(l => !l.duplicado);
        const ent = novos.filter(l => l.tipo === 'entrada').reduce((s, l) => s + l.valor, 0), sai = novos.filter(l => l.tipo === 'saida').reduce((s, l) => s + l.valor, 0);
        const semMotivo = novos.filter(l => !l.motivo).length;
        box.innerHTML = `
            <div class="dashboard-cards" style="margin-top:14px;">
                ${card('Lançamentos no arquivo', L.length, '#0066cc')}${card('Já importados', L.length - novos.length, '#888')}${card('Novos', novos.length, '#2e7d32')}
                ${card('Entradas (novos)', esc(brl(ent)), '#2e7d32')}${card('Saídas (novos)', esc(brl(sai)), '#c62828')}
                ${card('Saldo inicial', p.r.saldoInicial == null ? 'não informado' : esc(brl(p.r.saldoInicial)), '#555')}${card('Saldo final', p.r.saldoFinal == null ? 'não informado' : esc(brl(p.r.saldoFinal)), '#555')}
            </div>
            <p style="font-size:13px;color:#555;">Arquivo <b>${esc(p.arquivo)}</b> (${esc(p.formato)}) • período ${dataBR(p.r.ini)} a ${dataBR(p.r.fim)}. ${p.r.saldoInicial != null ? `Conferência: ${esc(brl(p.r.saldoInicial))} + ${esc(brl(p.r.entradas))} − ${esc(brl(p.r.saidas))} = <b>${esc(brl(p.r.saldoInicial + p.r.entradas - p.r.saidas))}</b>.` : 'Este arquivo não traz saldo; o saldo corrente não será calculado.'}
            ${p.avisos.length ? `<br>⚠️ ${p.avisos.length} linha(s) ignorada(s) por dado inválido.` : ''}</p>
            <div style="overflow-x:auto;"><table><thead><tr><th>Data</th><th>Descrição</th><th>Para/De quem</th><th>Valor</th><th>Saldo após</th><th>Motivo</th><th></th></tr></thead><tbody>
            ${L.map((l, i) => `<tr style="${l.duplicado ? 'opacity:.5;' : ''}"><td>${dataBR(l.data)}</td><td style="max-width:280px;">${esc(l.descricao)}</td><td>${esc(l.contraparte)}</td><td>${valorHtml(l.tipo, l.valor)}</td>
                <td>${l.saldo_apos == null ? '-' : esc(brl(l.saldo_apos))}</td>
                <td>${l.duplicado ? esc(l.motivo || '-') : `<select onchange="extratoPreviaMotivo(${i}, this)">${opcoesMotivo(l.tipo, l.motivo)}</select>${l.motivo_origem && l.motivo_origem !== 'manual' ? `<small style="color:#888;display:block;">${l.motivo_origem === 'regra' ? 'aprendido' : 'sugerido'}</small>` : ''}`}</td>
                <td>${l.duplicado ? '<small>já importado</small>' : '<small style="color:#2e7d32;">novo</small>'}</td></tr>`).join('')}
            </tbody></table></div>
            <div style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
                <button onclick="extratoSalvarPrevia()" ${novos.length ? '' : 'disabled'}>Salvar ${novos.length} lançamento(s) novo(s)</button>
                <button class="btn-small" style="background:#888;" onclick="extratoCancelarPrevia()">Cancelar</button>
                ${semMotivo ? `<small style="color:#9a6b00;">${semMotivo} sem motivo — você pode classificar agora ou depois.</small>` : ''}</div>`;
    }
    window.extratoCancelarPrevia = () => { st.previa = null; desenharImportar(); };
    window.extratoPreviaMotivo = async function (i, sel) {
        const l = st.previa.r.lancamentos[i]; let v = sel.value;
        if (v === '__novo__') { v = await criarMotivo(l.tipo); if (!v) { desenharPrevia(); return; } }
        l.motivo = v || null; l.motivo_origem = v ? 'manual' : null;
        // aplica o mesmo motivo aos demais da prévia com o mesmo destinatário que ainda não foram escolhidos por você
        if (v) st.previa.r.lancamentos.forEach(o => { if (o !== l && !o.duplicado && o.contraparte === l.contraparte && o.tipo === l.tipo && o.motivo_origem !== 'manual') { o.motivo = v; o.motivo_origem = 'regra'; } });
        desenharPrevia();
    };
    async function criarMotivo(tipo) {
        const nome = (await perguntar('Nome do novo motivo (ex.: Lavagem, Treinamento):', '', 'Novo motivo') || '').trim(); if (!nome) return null;
        if (st.motivos.some(m => m.nome.toLowerCase() === nome.toLowerCase())) return st.motivos.find(m => m.nome.toLowerCase() === nome.toLowerCase()).nome;
        const { data: d, error } = await sb.from('extrato_motivos').insert({ empresa_id: emp(), nome: nome.slice(0, 60), tipo: tipo || 'ambos' }).select().single();
        if (error) { alertErro(error); return null; } st.motivos.push(d); return d.nome;
    }
    window.extratoSalvarPrevia = () => executarUmaVez('extrato-salvar', async () => {
        const p = st.previa; if (!p) return; const novos = p.r.lancamentos.filter(l => !l.duplicado); if (!novos.length) return;
        const { data: imp, error: e1 } = await sb.from('extrato_importacoes').insert({ empresa_id: emp(), banco_id: p.banco || null, arquivo: p.arquivo, formato: p.formato, conta: p.conta || null,
            periodo_ini: p.r.ini || null, periodo_fim: p.r.fim || null, saldo_inicial: p.r.saldoInicial, saldo_final: p.r.saldoFinal, qtd: novos.length }).select().single();
        if (e1) { alertErro(e1); return; }
        const linhas = novos.map(l => ({ empresa_id: emp(), importacao_id: imp.id, banco_id: l.banco_id, data: l.data, descricao: l.descricao.slice(0, 500), contraparte: l.contraparte, tipo: l.tipo, valor: l.valor,
            saldo_apos: l.saldo_apos, motivo: l.motivo, motivo_origem: l.motivo ? l.motivo_origem : null, hash: l.hash }));
        for (let i = 0; i < linhas.length; i += 200) { // ignoreDuplicates: se alguém importou o mesmo lançamento ao mesmo tempo, ele é pulado
            const { error } = await sb.from('extrato_lancamentos').upsert(linhas.slice(i, i + 200), { onConflict: 'empresa_id,hash', ignoreDuplicates: true });
            if (error) { await sb.from('extrato_importacoes').delete().eq('id', imp.id); alertErro(error); return; }
        }
        // o sistema aprende: destinatário → motivo escolhido por você
        const aprender = {}; novos.filter(l => l.motivo && l.motivo_origem === 'manual').forEach(l => { aprender[window.EXTRATO.chaveRegra(l.contraparte)] = l.motivo; });
        const regras = Object.entries(aprender).filter(([k]) => k.length >= 4).map(([padrao, motivo]) => ({ empresa_id: emp(), padrao, motivo }));
        if (regras.length) await sb.from('extrato_regras').upsert(regras, { onConflict: 'empresa_id,padrao' });
        st.previa = null; st.carregado = false; await carregar(); st.aba = 'lancamentos'; toast(`${novos.length} lançamento(s) importado(s).`, 'ok'); renderExtrato();
    });

    // ---------- lançamentos ----------
    function filtros(comTipoMotivo) {
        const f = st.f, o = (v, t, s) => `<option value="${esc(v)}" ${s === v ? 'selected' : ''}>${esc(t)}</option>`;
        return `<div class="filters">
            <div class="filter-group"><label>De</label><input type="date" value="${esc(f.ini)}" onchange="extratoFiltro('ini', this.value)"></div>
            <div class="filter-group"><label>Até</label><input type="date" value="${esc(f.fim)}" onchange="extratoFiltro('fim', this.value)"></div>
            <div class="filter-group"><label>Banco</label><select onchange="extratoFiltro('banco', this.value)">${o('', 'Todos', f.banco)}${(data.bancos || []).map(b => o(b.id, b.nome, f.banco)).join('')}</select></div>
            ${comTipoMotivo ? `<div class="filter-group"><label>Tipo</label><select onchange="extratoFiltro('tipo', this.value)">${o('', 'Todos', f.tipo)}${o('entrada', 'Entradas', f.tipo)}${o('saida', 'Saídas', f.tipo)}</select></div>
            <div class="filter-group"><label>Motivo</label><select onchange="extratoFiltro('motivo', this.value)">${o('', 'Todos', f.motivo)}${o('__sem__', 'Sem motivo', f.motivo)}${st.motivos.map(m => o(m.nome, m.nome, f.motivo)).join('')}</select></div>
            <div class="filter-group"><label>Buscar</label><input type="text" id="extBusca" placeholder="Nome ou descrição" value="${esc(f.busca)}" oninput="extratoFiltro('busca', this.value, true)"></div>` : ''}
            <div class="filter-group"><label>&nbsp;</label><button class="btn-small" style="background:#888;" onclick="extratoLimparFiltros()">Limpar</button></div></div>`;
    }
    window.extratoFiltro = (k, v, soTabela) => { st.f[k] = v; if (soTabela && st.aba === 'lancamentos') desenharTabela(); else renderExtrato(); };
    window.extratoLimparFiltros = () => { st.f = { ini: '', fim: '', banco: '', tipo: '', motivo: '', busca: '' }; renderExtrato(); };
    function desenharLancamentos() {
        document.getElementById('extratoCorpo').innerHTML = `${filtros(true)}<div id="extTabela"></div>`; desenharTabela();
    }
    function desenharTabela() {
        const box = document.getElementById('extTabela'); if (!box) return; const r = X().resumo(st.lancs, st.f); const L = r.lista.slice().sort((a, b) => b.data.localeCompare(a.data) || 0);
        if (!st.lancs.length) { box.innerHTML = '<p style="padding:16px;color:#666;">Nenhum extrato importado ainda. Use a aba <b>Importar</b>.</p>'; return; }
        box.innerHTML = `
            <div class="dashboard-cards">${card('Lançamentos', r.qtd, '#0066cc')}${card('Entradas', esc(brl(r.entradas)), '#2e7d32')}${card('Saídas', esc(brl(r.saidas)), '#c62828')}${card('Resultado', esc(brl(r.liquido)), r.liquido >= 0 ? '#2e7d32' : '#c62828')}</div>
            <p style="margin:6px 0;"><button class="btn-small" onclick="extratoExportar()">⬇️ Exportar CSV</button> ${r.semMotivo.qtd ? `<small style="color:#9a6b00;margin-left:8px;">${r.semMotivo.qtd} sem motivo</small>` : ''}</p>
            <div style="overflow-x:auto;"><table><thead><tr><th>Data</th><th>Descrição</th><th>Para/De quem</th><th>Valor</th><th>Saldo após</th><th>Motivo</th><th>Financeiro</th></tr></thead><tbody>
            ${L.length ? L.slice(0, 500).map(l => `<tr><td>${dataBR(l.data)}</td><td style="max-width:280px;">${esc(l.descricao)}</td><td>${esc(l.contraparte)}</td><td>${valorHtml(l.tipo, l.valor)}</td><td>${l.saldo_apos == null ? '-' : esc(brl(l.saldo_apos))}</td>
                <td><select onchange="extratoMudarMotivo('${esc(l.id)}', this)">${opcoesMotivo(l.tipo, l.motivo)}</select></td><td>${l.financeiro_id ? '<small style="color:#2e7d32;">✓ conciliado</small>' : '<small style="color:#999;">—</small>'}</td></tr>`).join('') : '<tr><td colspan="7" style="text-align:center;color:#666;">Nenhum lançamento com esses filtros.</td></tr>'}
            </tbody></table></div>${L.length > 500 ? `<small>Mostrando 500 de ${L.length}. Use os filtros para refinar.</small>` : ''}`;
    }
    window.extratoMudarMotivo = async function (id, sel) {
        const l = st.lancs.find(x => String(x.id) === String(id)); if (!l) return; let v = sel.value;
        if (v === '__novo__') { v = await criarMotivo(l.tipo); if (!v) { desenharTabela(); return; } }
        const novo = v || null;
        const { error } = await sb.from('extrato_lancamentos').update({ motivo: novo, motivo_origem: novo ? 'manual' : null }).eq('id', l.id);
        if (error) { alertErro(error); desenharTabela(); return; }
        l.motivo = novo; l.motivo_origem = novo ? 'manual' : null;
        if (novo) { // aprende e oferece aplicar aos outros do mesmo destinatário
            const padrao = X().chaveRegra(l.contraparte);
            if (padrao.length >= 4) await sb.from('extrato_regras').upsert({ empresa_id: emp(), padrao, motivo: novo }, { onConflict: 'empresa_id,padrao' });
            const outros = st.lancs.filter(o => o !== l && o.contraparte === l.contraparte && o.tipo === l.tipo && o.motivo_origem !== 'manual' && o.motivo !== novo);
            if (outros.length && await confirmar(`Aplicar "${novo}" também aos outros ${outros.length} lançamento(s) de "${l.contraparte}" que você ainda não classificou?`, { titulo: 'Aplicar a todos?', okLabel: 'Aplicar' })) {
                const { error: e2 } = await sb.from('extrato_lancamentos').update({ motivo: novo, motivo_origem: 'regra' }).in('id', outros.map(o => o.id));
                if (e2) alertErro(e2); else outros.forEach(o => { o.motivo = novo; o.motivo_origem = 'regra'; });
            }
            st.regras = await buscarTudo('extrato_regras', 'padrao');
        }
        desenharTabela();
    };
    window.extratoExportar = function () {
        const blob = new Blob([X().csv(X().resumo(st.lancs, st.f).lista)], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'Gestronix_extrato_' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };


    // ---------- conciliação ----------
    let conciliacaoPronta = true; // vira false se a migração 003 não foi aplicada
    const finDe = id => (data.financeiro || []).find(f => String(f.id) === String(id));
    const finTxt = f => f ? `${dataBR(f.data)} • ${esc(f.descricao || f.motivo || 'Lançamento')} • ${valorHtml(f.tipo, Number(f.valor))}` : '<small style="color:#c62828;">lançamento do Financeiro não encontrado (foi excluído?)</small>';
    function desenharConciliacao() {
        const c = document.getElementById('extratoCorpo');
        if (!st.lancs.length) { c.innerHTML = '<p style="padding:16px;color:#666;">Nenhum extrato importado ainda. Use a aba <b>Importar</b>.</p>'; return; }
        if (st.lancs.length && !('financeiro_id' in st.lancs[0])) { conciliacaoPronta = false;
            c.innerHTML = `<div class="card" style="padding:20px;text-align:left;border-left:5px solid #9a6b00;"><h3>Falta preparar o banco de dados</h3><p>A conciliação usa duas colunas novas. No Supabase, abra <b>SQL Editor</b>, cole o conteúdo de <code>docs/sql/003_conciliacao_extrato.sql</code> e clique em <b>Run</b> (não altera nenhum dado existente e pode rodar mais de uma vez). Depois atualize esta página.</p></div>`; return; }
        const fin = data.financeiro || [], f = st.f, r = X().resumoConciliacao(st.lancs, fin, f), sug = X().sugerirConciliacao(r.pendentesLista, fin, { tolerancia: st.tol || 5 });
        const sugPorL = {}; sug.forEach(x => { sugPorL[String(x.lancId)] = x; });
        const altas = sug.filter(x => x.confianca === 'alta'), semSug = r.pendentesLista.filter(l => !sugPorL[String(l.id)]);
        const conc = X().filtrar(st.lancs, { ini: f.ini, fim: f.fim, banco: f.banco }).filter(l => l.financeiro_id);
        const lin = l => `<td>${dataBR(l.data)}</td><td style="max-width:240px;">${esc(l.descricao)}</td><td>${esc(l.contraparte)}</td><td>${valorHtml(l.tipo, l.valor)}</td>`;
        c.innerHTML = `${filtros(false)}
            <p style="color:#555;font-size:13px;margin:6px 0;">Conciliar = ligar uma linha do extrato a um lançamento que <b>já existe</b> no Financeiro, para confirmar que o dinheiro realmente passou pelo banco. Nada é criado nem muda de saldo.</p>
            <div class="dashboard-cards">${card('Linhas do extrato', r.total, '#0066cc')}${card('Conciliadas', r.conciliados + (r.pct != null ? ' (' + Math.round(r.pct * 100) + '%)' : ''), '#2e7d32')}${card('Pendentes', r.pendentes, r.pendentes ? '#e0a100' : '#2e7d32')}${card('Valor pendente', esc(brl(r.valorPendente)), '#c62828')}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>✨ Sugestões (mesmo valor e tipo, datas próximas)</h3>
                <div class="filters"><div class="filter-group"><label>Diferença máxima de dias</label><select onchange="extratoTolerancia(this.value)">${[2, 5, 10, 15].map(d => `<option value="${d}" ${(st.tol || 5) === d ? 'selected' : ''}>${d} dias</option>`).join('')}</select></div>
                <div class="filter-group"><label>&nbsp;</label><button onclick="extratoConciliarAltas()" ${altas.length ? '' : 'disabled'}>Conciliar as ${altas.length} de confiança alta</button></div></div>
                ${sug.length ? `<div style="overflow-x:auto;"><table><thead><tr><th>Data</th><th>Extrato</th><th>Para/De quem</th><th>Valor</th><th>Lançamento no Financeiro</th><th>Confiança</th><th></th></tr></thead><tbody>
                ${sug.map(x => { const l = st.lancs.find(y => String(y.id) === String(x.lancId)), fn = finDe(x.finId); return `<tr>${lin(l)}<td>${finTxt(fn)}<br><small style="color:#888;">${x.dias === 0 ? 'mesma data' : x.dias + ' dia(s) de diferença'}</small></td><td>${x.confianca === 'alta' ? '<span style="color:#2e7d32;font-weight:600;">alta</span>' : '<span style="color:#9a6b00;">média</span>'}</td><td style="white-space:nowrap;"><button class="btn-small" onclick="extratoConciliar('${esc(l.id)}','${esc(x.finId)}')">Conciliar</button></td></tr>`; }).join('')}</tbody></table></div>` : '<p style="color:#666;">Nenhuma sugestão automática agora.</p>'}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>🔎 Sem correspondência no Financeiro (${semSug.length})</h3><p style="color:#555;font-size:13px;margin-top:0;">Podem ser lançamentos que ainda não foram registrados no Financeiro (tarifas, juros, PIX avulsos) ou ter data/valor diferentes. Você pode escolher o lançamento manualmente.</p>
                ${semSug.length ? `<div style="overflow-x:auto;"><table><thead><tr><th>Data</th><th>Descrição</th><th>Para/De quem</th><th>Valor</th><th>Ligar a…</th></tr></thead><tbody>${semSug.slice(0, 200).map(l => { const cand = X().candidatosManuais(l, st.lancs, fin, 30);
                    return `<tr>${lin(l)}<td>${cand.length ? `<select onchange="if(this.value)extratoConciliar('${esc(l.id)}', this.value)"><option value="">— escolher (${cand.length}) —</option>${cand.map(fx => `<option value="${esc(fx.id)}">${esc(dataBR(fx.data) + ' • ' + (fx.descricao || fx.motivo || 'Lançamento'))}</option>`).join('')}</select>` : '<small style="color:#999;">nenhum lançamento de mesmo valor/tipo em 30 dias</small>'}</td></tr>`; }).join('')}</tbody></table></div>${semSug.length > 200 ? `<small>Mostrando 200 de ${semSug.length}. Use os filtros de período.</small>` : ''}` : '<p style="color:#2e7d32;">Tudo conciliado ou com sugestão. ✓</p>'}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>📒 No Financeiro, mas não aparece no extrato (${r.financeiroSemExtrato.length})</h3><p style="color:#555;font-size:13px;margin-top:0;">Lançamentos do período do extrato que não foram ligados a nenhuma linha. Pode ser pagamento em dinheiro, cheque ainda não compensado ou lançamento errado.</p>
                ${r.financeiroSemExtrato.length ? `<table><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>${r.financeiroSemExtrato.slice(0, 200).map(x => `<tr><td>${dataBR(x.data)}</td><td>${esc(x.descricao || x.motivo || '')}</td><td>${valorHtml(x.tipo, Number(x.valor))}</td></tr>`).join('')}</tbody></table>` : '<p style="color:#666;">Nenhum.</p>'}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>✅ Conciliadas (${conc.length})</h3>
                ${conc.length ? `<div style="overflow-x:auto;"><table><thead><tr><th>Data</th><th>Descrição</th><th>Para/De quem</th><th>Valor</th><th>Lançamento no Financeiro</th><th></th></tr></thead><tbody>${conc.slice(-200).reverse().map(l => `<tr>${lin(l)}<td>${finTxt(finDe(l.financeiro_id))}</td><td><button class="btn-small" style="background:#888;" onclick="extratoDesconciliar('${esc(l.id)}')">Desfazer</button></td></tr>`).join('')}</tbody></table></div>` : '<p style="color:#666;">Nenhuma ainda.</p>'}</div>`;
    }
    window.extratoTolerancia = v => { st.tol = Number(v) || 5; desenharConciliacao(); };
    async function gravarVinculo(ids, finIds) { // ids de extrato -> ids do financeiro (uma a uma: a trava do banco valida cada par)
        let ok = 0, falhas = [];
        for (let i = 0; i < ids.length; i++) {
            const l = st.lancs.find(x => String(x.id) === String(ids[i])); if (!l || l.financeiro_id) continue;
            const agora = new Date().toISOString();
            const { error } = await sb.from('extrato_lancamentos').update({ financeiro_id: String(finIds[i]), conciliado_em: agora }).eq('id', l.id).is('financeiro_id', null);
            if (error) falhas.push(error.message || String(error)); else { l.financeiro_id = String(finIds[i]); l.conciliado_em = agora; ok++; }
        }
        return { ok, falhas };
    }
    window.extratoConciliar = (id, finId) => executarUmaVez('extrato-conc-' + id, async () => {
        const r = await gravarVinculo([id], [finId]);
        if (r.falhas.length) toast('Não consegui conciliar: ' + r.falhas[0], 'erro', 8000); else if (r.ok) toast('Conciliado.', 'ok');
        desenharConciliacao();
    });
    window.extratoConciliarAltas = () => executarUmaVez('extrato-conc-altas', async () => {
        const r = X().resumoConciliacao(st.lancs, data.financeiro || [], st.f), altas = X().sugerirConciliacao(r.pendentesLista, data.financeiro || [], { tolerancia: st.tol || 5 }).filter(x => x.confianca === 'alta');
        if (!altas.length) return;
        if (!(await confirmar(`Conciliar ${altas.length} linha(s) de confiança alta (mesmo valor, tipo e data muito próxima, sem outra opção)? Dá para desfazer uma a uma depois.`, { titulo: 'Conciliar sugestões', okLabel: 'Conciliar' }))) return;
        const g = await gravarVinculo(altas.map(x => x.lancId), altas.map(x => x.finId));
        toast(`${g.ok} conciliada(s)` + (g.falhas.length ? `, ${g.falhas.length} com erro` : '.'), g.falhas.length ? 'aviso' : 'ok'); desenharConciliacao();
    });
    window.extratoDesconciliar = async id => {
        const l = st.lancs.find(x => String(x.id) === String(id)); if (!l) return;
        const { error } = await sb.from('extrato_lancamentos').update({ financeiro_id: null, conciliado_em: null }).eq('id', l.id);
        if (error) { alertErro(error); return; } l.financeiro_id = null; l.conciliado_em = null; toast('Conciliação desfeita. O Financeiro não foi alterado.', 'info'); desenharConciliacao();
    };

    // ---------- análises ----------
    function barras(grupos, cor, limite) {
        if (!grupos.length) return '<p style="color:#666;">Sem dados no período.</p>'; const max = Math.max(...grupos.map(g => g.total));
        return grupos.slice(0, limite || 10).map(g => `<div style="margin:7px 0;"><div style="display:flex;justify-content:space-between;gap:8px;font-size:14px;"><span>${esc(g.chave)} <small style="color:#888;">(${g.qtd})</small></span><span><b>${esc(brl(g.total))}</b>${g.pct != null ? ` <small style="color:#666;">${(g.pct * 100).toFixed(1).replace('.', ',')}%</small>` : ''}</span></div>
            <div style="background:#eef1f5;border-radius:4px;height:9px;"><div style="background:${cor};width:${max ? Math.max(2, g.total / max * 100) : 0}%;height:9px;border-radius:4px;"></div></div></div>`).join('');
    }
    function desenharAnalises() {
        const r = X().resumo(st.lancs, { ...st.f, tipo: '', motivo: '', busca: '' });
        const c = document.getElementById('extratoCorpo');
        if (!st.lancs.length) { c.innerHTML = '<p style="padding:16px;color:#666;">Nenhum extrato importado ainda. Use a aba <b>Importar</b>.</p>'; return; }
        c.innerHTML = `${filtros(false)}
            <div class="dashboard-cards">${card('Entradas', esc(brl(r.entradas)), '#2e7d32')}${card('Saídas', esc(brl(r.saidas)), '#c62828')}${card('Resultado do período', esc(brl(r.liquido)), r.liquido >= 0 ? '#2e7d32' : '#c62828')}${card('Lançamentos', r.qtd, '#0066cc')}</div>
            ${r.semMotivo.qtd ? `<div class="card" style="margin-top:10px;text-align:left;border-left:4px solid #e0a100;">⚠️ <b>${r.semMotivo.qtd}</b> lançamento(s) sem motivo (saídas sem motivo: ${esc(brl(r.semMotivo.totalSaidas))}). As análises por motivo ficam mais fiéis quando tudo está classificado. <a href="#" onclick="st_semMotivo(); return false;">Classificar agora</a></div>` : ''}
            <div class="top-gastos" style="margin-top:14px;"><h3>💸 Para onde foi o dinheiro (saídas por motivo)</h3>${barras(r.porMotivoSaida, '#c62828', 12)}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>👤 Maiores destinatários (para quem mais pagamos)</h3>${barras(r.porDestinatario, '#e0562e', 10)}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>🧾 10 maiores gastos individuais</h3>${r.maioresSaidas.length ? `<table><thead><tr><th>Data</th><th>Para quem</th><th>Descrição</th><th>Motivo</th><th>Valor</th></tr></thead><tbody>${r.maioresSaidas.map(l => `<tr><td>${dataBR(l.data)}</td><td>${esc(l.contraparte)}</td><td>${esc(l.descricao)}</td><td>${esc(l.motivo || '—')}</td><td>${valorHtml('saida', l.valor)}</td></tr>`).join('')}</tbody></table>` : '<p style="color:#666;">Sem saídas no período.</p>'}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>💰 Entradas por motivo</h3>${barras(r.porMotivoEntrada, '#2e7d32', 8)}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>🏢 Quem mais nos pagou</h3>${barras(r.porOrigem, '#2e7d32', 10)}</div>`;
    }
    window.st_semMotivo = () => { st.f.motivo = '__sem__'; st.aba = 'lancamentos'; renderExtrato(); };

    // ---------- motivos, regras e importações ----------
    function desenharConfig() {
        const c = document.getElementById('extratoCorpo');
        c.innerHTML = `
            <div class="top-gastos"><h3>Motivos</h3><p style="color:#555;font-size:13px;margin-top:0;">Crie os motivos que fazem sentido para a sua empresa. Apagar um motivo não altera lançamentos já classificados.</p>
                <div class="filters"><div class="filter-group"><label>Novo motivo</label><input type="text" id="novoMotivoNome" maxlength="60" placeholder="Ex.: Lavagem, Treinamento"></div>
                <div class="filter-group"><label>Vale para</label><select id="novoMotivoTipo"><option value="ambos">Entradas e saídas</option><option value="saida">Só saídas</option><option value="entrada">Só entradas</option></select></div>
                <div class="filter-group"><label>&nbsp;</label><button onclick="extratoAddMotivo()">Adicionar</button></div></div>
                <table><thead><tr><th>Motivo</th><th>Vale para</th><th>Em uso</th><th></th></tr></thead><tbody>
                ${st.motivos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(m => `<tr><td>${esc(m.nome)}</td><td>${{ ambos: 'Entradas e saídas', saida: 'Só saídas', entrada: 'Só entradas' }[m.tipo]}</td><td>${st.lancs.filter(l => l.motivo === m.nome).length}</td><td><button class="btn-small" onclick="extratoDelMotivo('${esc(m.id)}')">Apagar</button></td></tr>`).join('')}</tbody></table></div>
            <div class="top-gastos" style="margin-top:14px;"><h3>O que o sistema aprendeu</h3><p style="color:#555;font-size:13px;margin-top:0;">Quando você classifica um lançamento, o destinatário vira uma regra e os próximos extratos já vêm classificados.</p>
                ${st.regras.length ? `<table><thead><tr><th>Destinatário</th><th>Motivo</th><th></th></tr></thead><tbody>${st.regras.map(r => `<tr><td>${esc(r.padrao)}</td><td>${esc(r.motivo)}</td><td><button class="btn-small" onclick="extratoDelRegra('${esc(r.id)}')">Esquecer</button></td></tr>`).join('')}</tbody></table>` : '<p style="color:#666;">Nenhuma regra ainda.</p>'}</div>
            <div class="top-gastos" style="margin-top:14px;"><h3>Extratos importados</h3>
                ${st.importacoes.length ? `<table><thead><tr><th>Importado em</th><th>Arquivo</th><th>Período</th><th>Lançamentos</th><th>Saldo inicial → final</th><th></th></tr></thead><tbody>${st.importacoes.slice().reverse().map(i => `<tr><td>${dataBR(i.criado_em)}</td><td>${esc(i.arquivo)}</td><td>${dataBR(i.periodo_ini)} a ${dataBR(i.periodo_fim)}</td><td>${i.qtd}</td><td>${i.saldo_inicial == null ? '-' : esc(brl(i.saldo_inicial))} → ${i.saldo_final == null ? '-' : esc(brl(i.saldo_final))}</td><td><button class="btn-small" onclick="extratoDelImportacao('${esc(i.id)}')">Remover</button></td></tr>`).join('')}</tbody></table>` : '<p style="color:#666;">Nenhum extrato importado.</p>'}</div>`;
    }
    window.extratoAddMotivo = () => executarUmaVez('extrato-motivo', async () => {
        const nome = document.getElementById('novoMotivoNome').value.trim(); if (!nome) { avisar('Digite o nome do motivo.'); return; }
        if (st.motivos.some(m => m.nome.toLowerCase() === nome.toLowerCase())) { avisar('Esse motivo já existe.'); return; }
        const { data: d, error } = await sb.from('extrato_motivos').insert({ empresa_id: emp(), nome, tipo: document.getElementById('novoMotivoTipo').value }).select().single();
        if (error) { alertErro(error); return; } st.motivos.push(d); desenharConfig();
    });
    window.extratoDelMotivo = async id => {
        const m = st.motivos.find(x => String(x.id) === String(id)); if (!m) return;
        if (!(await confirmar(`Apagar o motivo "${m.nome}"? Os lançamentos já classificados continuam com esse nome.`, { perigo: true, okLabel: 'Apagar' }))) return;
        const { error } = await sb.from('extrato_motivos').delete().eq('id', m.id); if (error) { alertErro(error); return; } st.motivos = st.motivos.filter(x => x !== m); desenharConfig();
    };
    window.extratoDelRegra = async id => { const { error } = await sb.from('extrato_regras').delete().eq('id', id); if (error) { alertErro(error); return; } st.regras = st.regras.filter(r => String(r.id) !== String(id)); desenharConfig(); };
    window.extratoDelImportacao = async id => {
        const i = st.importacoes.find(x => String(x.id) === String(id)); if (!i) return;
        if (!(await confirmar(`Remover o extrato "${i.arquivo}" e os ${i.qtd} lançamentos dele? Dá para importar o arquivo de novo depois. O Financeiro e os saldos dos bancos não são afetados.`, { perigo: true, okLabel: 'Remover' }))) return;
        const { error } = await sb.from('extrato_importacoes').delete().eq('id', i.id); if (error) { alertErro(error); return; }
        st.carregado = false; await carregar(); desenharConfig();
    };
    window.__extratoEstado = st;
})();
