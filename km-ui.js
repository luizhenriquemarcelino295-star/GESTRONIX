/* Gestronix — Folha de KM (tela): foto da folha ao lado de uma tabela de digitação rápida; os cálculos vêm de km-core.js.
 * Não grava nada no banco: é uma ferramenta de conferência. O rascunho fica salvo neste navegador; a foto NÃO é salva nem enviada (fica só na tela). */
(function () {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const CHAVE = () => 'gestronix_kmfolha_' + ((typeof currentEmpresa !== 'undefined' && currentEmpresa && currentEmpresa.id) || 'x');
    const brn = n => n === null || n === undefined ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    let st = { veiculo: '', titulo: '', linhas: [] }, foto = { url: null, zoom: 1, giro: 0 };
    const nova = () => ({ data: '', ref: '', ini: '', fim: '' });
    function carregar() { try { const j = JSON.parse(localStorage.getItem(CHAVE()) || 'null'); if (j && Array.isArray(j.linhas)) st = j; } catch (e) { } if (!st.linhas.length) st.linhas = Array.from({ length: 15 }, nova); }
    const salvar = () => { try { localStorage.setItem(CHAVE(), JSON.stringify(st)); } catch (e) { } };
    const veic = () => (data.veiculos || []).find(v => String(v.id) === String(st.veiculo));
    const calc = () => KMFOLHA.calcular(st.linhas, { kmVeiculo: veic() ? Number(veic().km_atual) || 0 : 0 });

    function linhaHtml(r, i) {
        const cls = r.estado === 'erro' ? 'km-erro' : r.estado === 'incompleta' ? 'km-inc' : r.alertas.length ? 'km-aviso' : '';
        return `<tr class="${cls}" data-i="${i}"><td class="km-n">${i + 1}</td>
            <td><input type="date" value="${esc(st.linhas[i].data)}" data-c="data" aria-label="Data da linha ${i + 1}"></td>
            <td><input type="text" value="${esc(st.linhas[i].ref)}" data-c="ref" placeholder="motorista / destino" aria-label="Referência da linha ${i + 1}"></td>
            <td><input type="text" inputmode="decimal" value="${esc(st.linhas[i].ini)}" data-c="ini" placeholder="KM saída" aria-label="KM de saída da linha ${i + 1}"></td>
            <td><input type="text" inputmode="decimal" value="${esc(st.linhas[i].fim)}" data-c="fim" placeholder="KM chegada" aria-label="KM de chegada da linha ${i + 1}"></td>
            <td class="km-rod">${r.rodado === null ? '' : esc(brn(r.rodado))}</td>
            <td class="km-obs">${esc(r.erros.concat(r.alertas).join(' • '))}</td>
            <td><button class="btn-small" style="background:#888;" onclick="kmRemoverLinha(${i})" title="Remover linha" aria-label="Remover linha ${i + 1}">✕</button></td></tr>`;
    }
    function resumoHtml(res) {
        const t = res.totais, c = (rot, v, cor, sub) => `<div class="card" style="border-left:4px solid ${cor};"><h3>${rot}</h3><div class="number" style="font-size:22px;">${v}</div>${sub ? `<small style="color:#777;">${sub}</small>` : ''}</div>`;
        return `<div class="dashboard-cards">${c('KM total rodado', esc(brn(t.kmTotal)) + ' km', '#0066cc', t.validas + ' linha(s) válida(s)')}${c('Dias com KM', t.diasComKm, '#2e7d32', t.mediaPorDia !== null ? 'média ' + esc(brn(t.mediaPorDia)) + ' km/dia' : 'sem dados')}${c('Média por linha', t.mediaPorLinha !== null ? esc(brn(t.mediaPorLinha)) + ' km' : '—', '#546e7a', t.maior ? 'maior ' + esc(brn(t.maior.rodado)) + ' (linha ' + t.maior.n + ') • menor ' + esc(brn(t.menor.rodado)) + ' (linha ' + t.menor.n + ')' : '')}${c('Pelo odômetro', t.kmOdometro !== null ? esc(brn(t.kmOdometro)) + ' km' : '—', '#6a1b9a', t.kmOdometro !== null ? esc(brn(t.kmInicial)) + ' → ' + esc(brn(t.kmFinal)) : 'último − primeiro KM')}${c('KM sem registro (saltos)', esc(brn(t.kmSaltos)), t.kmSaltos ? '#e0a100' : '#2e7d32', 'entre uma linha e a seguinte')}${c('Linhas com problema', t.comErro + t.incompletas, t.comErro + t.incompletas ? '#c62828' : '#2e7d32', t.comErro + ' erro(s) • ' + t.incompletas + ' incompleta(s)')}</div>
            ${res.alertasGerais.map(a => `<p style="background:#fff3cd;padding:8px 12px;border-radius:6px;margin:6px 0;">⚠️ ${esc(a)}</p>`).join('')}
            <p style="font-size:12.5px;color:#555;margin:6px 0;"><b>Conferência:</b> KM total (${esc(brn(t.kmTotal))}) + saltos (${esc(brn(t.kmSaltos))}) − sobreposições (${esc(brn(t.kmSobreposto))}) = ${esc(brn(t.kmTotal + t.kmSaltos - t.kmSobreposto))} km${t.kmOdometro !== null ? (Math.abs(t.kmTotal + t.kmSaltos - t.kmSobreposto - t.kmOdometro) < 0.05 ? ' — bate com o odômetro ✓' : ' — NÃO bate com o odômetro (' + esc(brn(t.kmOdometro)) + '): há linhas com erro/incompletas entre as válidas') : ''}.</p>
            ${res.porRef.length ? `<details><summary style="cursor:pointer;">Total por motorista/destino (${res.porRef.length})</summary><table><thead><tr><th>Referência</th><th>KM</th></tr></thead><tbody>${res.porRef.map(x => `<tr><td>${esc(x.ref)}</td><td>${esc(brn(x.km))}</td></tr>`).join('')}</tbody></table></details>` : ''}
            ${res.porDia.length ? `<details><summary style="cursor:pointer;">Total por dia (${res.porDia.length})</summary><table><thead><tr><th>Data</th><th>KM</th></tr></thead><tbody>${res.porDia.map(x => `<tr><td>${esc(formatarData(x.data))}</td><td>${esc(brn(x.km))}</td></tr>`).join('')}</tbody></table></details>` : ''}`;
    }
    function fotoHtml() {
        return `<div class="km-foto"><div class="km-foto-barra"><label class="km-btn">📷 Tirar/escolher foto<input type="file" id="kmFotoArq" accept="image/*" capture="environment" style="display:none"></label>
            <button class="btn-small" onclick="kmFoto('+')" aria-label="Aumentar">＋</button><button class="btn-small" onclick="kmFoto('-')" aria-label="Diminuir">－</button><button class="btn-small" onclick="kmFoto('r')" aria-label="Girar">⟳</button><button class="btn-small" onclick="kmFoto('0')">Ajustar</button></div>
            <div class="km-foto-area" id="kmFotoArea">${foto.url ? `<img id="kmImg" src="${foto.url}" alt="Foto da folha de controle de KM" style="transform:rotate(${foto.giro}deg) scale(${foto.zoom});">` : '<p style="color:#888;padding:20px;text-align:center;">A foto fica só na tela, para você conferir enquanto digita. Ela não é salva nem enviada.</p>'}</div></div>`;
    }
    function render() {
        const root = document.getElementById('kmfolhaRoot'); if (!root) return; carregar();
        const vs = (data.veiculos || []).slice().sort((a, b) => String(a.placa).localeCompare(String(b.placa)));
        root.innerHTML = `<p style="color:#555;margin-bottom:10px;">Tire uma foto da folha de controle, digite o KM de saída e de chegada de cada linha e o sistema calcula o resto: KM rodado por linha, totais, médias, saltos entre linhas e conferência com o odômetro. <b>Nada é gravado no banco</b>; o rascunho fica neste navegador.</p>
            <div class="filters"><div class="filter-group"><label>Veículo (opcional, para conferir o KM atual)</label><select id="kmVeiculo" onchange="kmCampo('veiculo', this.value)"><option value="">—</option>${vs.map(v => `<option value="${esc(v.id)}" ${String(v.id) === String(st.veiculo) ? 'selected' : ''}>${esc(v.placa)}${v.km_atual ? ' (' + Number(v.km_atual).toLocaleString('pt-BR') + ' km)' : ''}</option>`).join('')}</select></div>
                <div class="filter-group"><label>Título da folha (opcional)</label><input type="text" id="kmTitulo" value="${esc(st.titulo)}" placeholder="ex.: Dezembro/2026 - Van 1" oninput="kmCampo('titulo', this.value)"></div>
                <div class="filter-group"><label>&nbsp;</label><div class="km-acoes"><button onclick="kmMais(10)">+ 10 linhas</button> <button onclick="kmExportar()">📥 CSV</button> <button onclick="kmImprimir()">🖨️ Imprimir</button> <button class="btn-small" style="background:#c62828;height:36px;" onclick="kmLimpar()">Limpar folha</button></div></div></div>
            <div class="km-layout">${fotoHtml()}<div class="km-tabela"><div style="overflow-x:auto;"><table id="kmTabela"><thead><tr><th>#</th><th>Data</th><th>Motorista / destino</th><th>KM saída</th><th>KM chegada</th><th>Rodado</th><th>Conferência</th><th></th></tr></thead><tbody id="kmCorpo"></tbody></table></div></div></div>
            <div id="kmResumo" style="margin-top:14px;"></div>`;
        ligarFoto();
        document.getElementById('kmCorpo').addEventListener('input', aoDigitar); document.getElementById('kmCorpo').addEventListener('keydown', aoTeclar); atualizar(true);
    }
    function ligarFoto() { document.getElementById('kmFotoArq').onchange = e => { const f = e.target.files[0]; if (!f) return; if (foto.url) URL.revokeObjectURL(foto.url); foto = { url: URL.createObjectURL(f), zoom: 1, giro: 0 }; document.querySelector('.km-foto').outerHTML = fotoHtml(); ligarFoto(); }; }
    function atualizar(tudo) { const res = calc(); const cp = document.getElementById('kmCorpo'); if (!cp) return;
        if (tudo) cp.innerHTML = res.linhas.map((r, i) => linhaHtml(r, i)).join('');
        else res.linhas.forEach((r, i) => { const tr = cp.querySelector(`tr[data-i="${i}"]`); if (!tr) return; tr.className = r.estado === 'erro' ? 'km-erro' : r.estado === 'incompleta' ? 'km-inc' : r.alertas.length ? 'km-aviso' : ''; tr.querySelector('.km-rod').textContent = r.rodado === null ? '' : brn(r.rodado); tr.querySelector('.km-obs').textContent = r.erros.concat(r.alertas).join(' • '); });
        document.getElementById('kmResumo').innerHTML = resumoHtml(res); }
    function aoDigitar(e) { const i = Number(e.target.closest('tr').dataset.i), c = e.target.dataset.c; st.linhas[i][c] = e.target.value; salvar(); atualizar(false); }
    function aoTeclar(e) { if (e.key !== 'Enter') return; e.preventDefault(); const tr = e.target.closest('tr'), i = Number(tr.dataset.i), c = e.target.dataset.c;
        if (c === 'fim') { // ao confirmar a chegada, a próxima linha já recebe esse KM como saída (se estiver vazia)
            const prox = st.linhas[i + 1]; if (prox && !String(prox.ini).trim() && String(e.target.value).trim()) { prox.ini = e.target.value; salvar(); atualizar(true); }
            const alvo = document.querySelector(`#kmCorpo tr[data-i="${i + 1}"] input[data-c="ref"]`) || document.querySelector(`#kmCorpo tr[data-i="${i + 1}"] input`); if (alvo) alvo.focus(); else { st.linhas.push(nova()); salvar(); atualizar(true); const n = document.querySelector(`#kmCorpo tr[data-i="${i + 1}"] input`); if (n) n.focus(); } }
        else { const ordem = ['data', 'ref', 'ini', 'fim']; const prox = tr.querySelector(`input[data-c="${ordem[ordem.indexOf(c) + 1]}"]`); if (prox) prox.focus(); } }
    window.renderKmFolha = render;
    window.kmCampo = (c, v) => { st[c] = v; salvar(); if (c === 'veiculo') atualizar(false); };
    window.kmMais = n => { for (let k = 0; k < n; k++) st.linhas.push(nova()); salvar(); atualizar(true); };
    window.kmRemoverLinha = i => { st.linhas.splice(i, 1); if (!st.linhas.length) st.linhas.push(nova()); salvar(); atualizar(true); };
    window.kmLimpar = async () => { if (!(await confirmar('Apagar todas as linhas digitadas desta folha? Isso não afeta nenhum outro dado do sistema.', { titulo: 'Limpar folha', okLabel: 'Limpar', perigo: true }))) return; st.linhas = Array.from({ length: 15 }, nova); salvar(); atualizar(true); };
    window.kmFoto = a => { if (a === '+') foto.zoom = Math.min(4, foto.zoom + 0.25); else if (a === '-') foto.zoom = Math.max(0.5, foto.zoom - 0.25); else if (a === 'r') foto.giro = (foto.giro + 90) % 360; else { foto.zoom = 1; foto.giro = 0; } const i = document.getElementById('kmImg'); if (i) i.style.transform = `rotate(${foto.giro}deg) scale(${foto.zoom})`; };
    const baixar = (nome, texto, tipo) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); };
    window.kmExportar = () => { const res = calc(); if (!res.totais.preenchidas) { avisar('A folha está vazia.'); return; } baixar('folha-km.csv', KMFOLHA.csv(res, st.titulo || 'Folha de KM'), 'text/csv;charset=utf-8'); };
    window.kmImprimir = () => { const res = calc(); if (!res.totais.preenchidas) { avisar('A folha está vazia.'); return; } const v = veic(); const w = window.open('', '_blank'); if (!w) { avisar('Libere pop-ups para imprimir.'); return; }
        const t = res.totais; w.document.write(`<html><head><meta charset="utf-8"><title>Folha de KM</title><style>body{font-family:Arial;padding:20px;font-size:12px}h2{margin:0 0 4px}table{border-collapse:collapse;width:100%;margin-top:10px}td,th{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}.r{text-align:right}.e{background:#fde8e8}.a{background:#fff6d6}</style></head><body><h2>${esc(st.titulo || 'Folha de KM')}</h2><div>${v ? 'Veículo: ' + esc(v.placa) + ' • ' : ''}Gerado em ${esc(formatarData(hojeISO()))} (conferência gerencial)</div>
            <table><thead><tr><th>#</th><th>Data</th><th>Referência</th><th class="r">KM saída</th><th class="r">KM chegada</th><th class="r">Rodado</th><th>Conferência</th></tr></thead><tbody>${res.linhas.filter(r => r.estado !== 'vazia').map(r => `<tr class="${r.estado === 'erro' ? 'e' : r.alertas.length ? 'a' : ''}"><td>${r.n}</td><td>${esc(r.data ? formatarData(r.data) : '')}</td><td>${esc(r.ref)}</td><td class="r">${esc(brn(r.kmIni))}</td><td class="r">${esc(brn(r.kmFim))}</td><td class="r">${esc(brn(r.rodado))}</td><td>${esc(r.erros.concat(r.alertas).join(' • '))}</td></tr>`).join('')}</tbody></table>
            <p><b>Total: ${esc(brn(t.kmTotal))} km</b> • ${t.diasComKm} dia(s) • média ${esc(brn(t.mediaPorDia))} km/dia • saltos ${esc(brn(t.kmSaltos))} km • odômetro ${esc(brn(t.kmOdometro))} km</p></body></html>`); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); };
})();
