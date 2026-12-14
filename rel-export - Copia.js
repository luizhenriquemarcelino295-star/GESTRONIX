/* Gestronix — Central de Relatórios: PDF profissional, Excel formatado, CSV e tela.
 * As bibliotecas (jsPDF, autoTable, ExcelJS) só são baixadas na primeira vez que alguém exporta. */
(function () {
    'use strict';
    const COR = { azul: [0, 102, 204], escuro: [13, 42, 74], verde: [46, 125, 50], vermelho: [198, 40, 40], amarelo: [214, 140, 0], cinza: [96, 125, 139], claro: [245, 247, 250], borda: [222, 228, 234], zebra: [248, 250, 252] };
    const TOM = { verde: COR.verde, vermelho: COR.vermelho, amarelo: COR.amarelo, azul: COR.azul };
    const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Fonte padrão do PDF cobre acentos do português; símbolos fora disso são removidos/trocados.
    const limpar = s => String(s ?? '').replace(/ /g, ' ').replace(/[→➜➔]/g, '>').replace(/[^\x09\x0A\x20-\xFF]/g, '');
    const fmtT = (t, v) => REL.fmt(t, v);
    const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const nomeArquivo = (rel, ext) => `Gestronix_${slug(rel.titulo)}_${hojeISO()}.${ext}`;

    // ---------- carregamento sob demanda ----------
    const carregados = {};
    function carregar(url, pronto) {
        if (pronto()) return Promise.resolve();
        if (carregados[url]) return carregados[url];
        return (carregados[url] = new Promise((ok, erro) => { const s = document.createElement('script'); s.src = url; s.onload = () => (pronto() ? ok() : erro(new Error('Biblioteca não inicializou'))); s.onerror = () => { delete carregados[url]; erro(new Error('Não foi possível baixar a biblioteca de exportação. Verifique a internet e tente de novo.')); }; document.head.appendChild(s); }));
    }
    const LIBS = { jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js', exceljs: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js' };
    async function libPdf() { await carregar(LIBS.jspdf, () => window.jspdf && window.jspdf.jsPDF); await carregar(LIBS.autotable, () => { const d = window.jspdf && new window.jspdf.jsPDF(); return d && typeof d.autoTable === 'function'; }); }

    // ---------- gráficos como imagem ----------
    const PALETA = ['#0066cc', '#2e7d32', '#c62828', '#f9a825', '#00838f', '#6a1b9a', '#ef6c00', '#455a64', '#ad1457', '#558b2f'];
    const curto = (v, dinheiro) => { if (!dinheiro) return num(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }); const a = Math.abs(v), s = v < 0 ? '-' : ''; return a >= 1e6 ? `${s}R$ ${(a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : a >= 1e3 ? `${s}R$ ${(a / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: a >= 1e4 ? 0 : 1 })} mil` : `${s}R$ ${num(a).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`; };
    function imagemGrafico(g, largura, altura) {
        if (typeof Chart === 'undefined') return null;
        const cv = document.createElement('canvas'); cv.width = largura; cv.height = altura;
        const circ = g.tipo === 'doughnut', dinheiro = g.money !== false;
        const ds = g.datasets.map((d, i) => { const cor = d.color || PALETA[i % PALETA.length]; return circ ? { data: d.data, backgroundColor: d.colors || PALETA, borderWidth: 1, borderColor: '#fff' } : { label: d.label, data: d.data, backgroundColor: d.colors || cor, borderColor: d.color || cor, borderWidth: g.tipo === 'line' ? 2.5 : 0, pointRadius: g.tipo === 'line' ? 3 : 0, tension: .25, spanGaps: true, borderRadius: 2 }; });
        // só o eixo numérico recebe o formato curto em R$; o eixo de categorias mantém os nomes
        const eixo = numerico => (numerico ? { font: { size: 9 }, callback: v => curto(v, dinheiro) } : { font: { size: 9 }, maxRotation: 45 });
        const _corPadrao = Chart.defaults.color, _gradePadrao = Chart.defaults.borderColor; Chart.defaults.color = '#37474f'; Chart.defaults.borderColor = 'rgba(0,0,0,.1)'; // PDF/Excel sempre claros, mesmo com a tela no modo escuro
        const ch = new Chart(cv, { type: g.tipo, data: { labels: g.labels.map(limpar), datasets: ds }, options: { animation: false, responsive: false, devicePixelRatio: 3, indexAxis: g.horizontal ? 'y' : 'x', layout: { padding: 4 },
            plugins: { legend: { display: ds.length > 1 || circ, position: circ ? 'right' : 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } },
            scales: circ ? {} : { x: { stacked: !!g.stack, grid: { display: false }, ticks: eixo(g.horizontal) }, y: { stacked: !!g.stack, beginAtZero: true, grid: { color: '#e6ebf0' }, ticks: eixo(!g.horizontal) } } } });
        const url = cv.toDataURL('image/png'); ch.destroy(); Chart.defaults.color = _corPadrao; Chart.defaults.borderColor = _gradePadrao; return url;
    }
    const temDados = g => g.datasets.some(d => d.data.some(v => num(v) !== 0));

    // ---------- PDF ----------
    async function gerarPDF(rel, meta) {
        await libPdf();
        const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
        const W = 210, H = 297, M = 14, CW = W - 2 * M, TOPO = 24, RODAPE = 286;
        const txt = (s, x, y, o) => doc.text(limpar(s), x, y, o);
        doc.setProperties({ title: limpar(rel.titulo) + ' - Gestronix', author: 'Gestronix', subject: 'Relatório gerencial', creator: 'Gestronix' });

        // capa / cabeçalho da primeira página
        doc.setFillColor(...COR.escuro); doc.rect(0, 0, W, 46, 'F'); doc.setFillColor(...COR.azul); doc.rect(0, 46, W, 1.4, 'F');
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); txt('GESTRONIX', M, 15);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(190, 210, 235); txt('Gestão que conecta. Resultados que movem.', M, 20);
        doc.setFontSize(9); doc.setTextColor(255, 255, 255); txt(meta.empresa || '', W - M, 14, { align: 'right' }); doc.setTextColor(190, 210, 235); doc.setFontSize(8); txt('Relatório gerencial', W - M, 19, { align: 'right' });
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
        const linhasTit = doc.splitTextToSize(limpar(rel.titulo), CW); doc.text(linhasTit, M, 33);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(190, 210, 235); txt(limpar(rel.descricao), M, 33 + linhasTit.length * 6.2 + 1);
        let y = 54;
        // bloco de filtros e geração
        doc.setFillColor(...COR.claro); doc.setDrawColor(...COR.borda); doc.roundedRect(M, y, CW, 17, 1.5, 1.5, 'FD');
        const colw = CW / 3; rel.filtros.forEach(([k, v], i) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...COR.cinza); txt(k.toUpperCase(), M + 4 + i * colw, y + 5.5); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...COR.escuro); doc.text(doc.splitTextToSize(limpar(v), colw - 6)[0], M + 4 + i * colw, y + 10.5); });
        doc.setFontSize(7); doc.setTextColor(...COR.cinza); txt(`Gerado em ${meta.geradoEm}${meta.usuario ? ' por ' + meta.usuario : ''}`, M + 4, y + 15.2);
        y += 23;
        const garantir = h => { if (y + h > RODAPE - 4) { doc.addPage(); y = TOPO; } };
        const titulo = (t) => { garantir(14); doc.setFillColor(...COR.azul); doc.rect(M, y, 1.6, 5, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...COR.escuro); txt(t, M + 4, y + 4.2); y += 8.5; };

        // indicadores
        if (rel.kpis.length) {
            titulo('Indicadores'); const n = 4, gap = 3, cw = (CW - gap * (n - 1)) / n, ch = 20;
            rel.kpis.forEach((k, i) => { const c = i % n; if (c === 0) garantir(ch + gap); const x = M + c * (cw + gap), tom = TOM[k.tone] || COR.azul;
                doc.setFillColor(...COR.claro); doc.setDrawColor(...COR.borda); doc.roundedRect(x, y, cw, ch, 1.5, 1.5, 'FD'); doc.setFillColor(...tom); doc.rect(x, y + 1, 1.3, ch - 2, 'F');
                doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...COR.cinza); doc.text(doc.splitTextToSize(limpar(k.l), cw - 6).slice(0, 2), x + 4, y + 4.6);
                const v = k.v === null || k.v === undefined ? 'Indisponível' : fmtT(k.t, k.v); const nd = k.v === null || k.v === undefined;
                doc.setFont('helvetica', 'bold'); doc.setFontSize(nd ? 9 : limpar(v).length > 15 ? 10.5 : 13); if (nd) doc.setTextColor(...COR.cinza); else doc.setTextColor(...(k.tone === 'verde' || k.tone === 'vermelho' ? tom : COR.escuro)); txt(v, x + 4, y + 13.2);
                if (k.sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...COR.cinza); txt(k.sub, x + 4, y + 17.6); }
                if (c === n - 1 || i === rel.kpis.length - 1) y += ch + gap; });
            y += 3;
        }
        // gráficos
        const graf = rel.graficos.filter(temDados);
        if (graf.length) {
            titulo('Gráficos'); let i = 0;
            while (i < graf.length) {
                const g = graf[i], prox = graf[i + 1]; const par = !g.full && prox && !prox.full;
                const alt = 62; garantir(alt + 9);
                if (par) { [g, prox].forEach((gg, j) => { const x = M + j * (CW / 2 + 2), w = CW / 2 - 2; doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...COR.escuro); txt(gg.titulo, x, y + 3); const img = imagemGrafico(gg, 480, 300); if (img) doc.addImage(img, 'PNG', x, y + 5, w, alt - 6, undefined, 'FAST'); doc.setDrawColor(...COR.borda); doc.rect(x, y + 5, w, alt - 6); }); i += 2; }
                else { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...COR.escuro); txt(g.titulo, M, y + 3); const img = imagemGrafico(g, 960, 300); if (img) doc.addImage(img, 'PNG', M, y + 5, CW, alt - 6, undefined, 'FAST'); doc.setDrawColor(...COR.borda); doc.rect(M, y + 5, CW, alt - 6); i += 1; }
                y += alt + 3;
            }
            y += 2;
        }
        // tabelas
        rel.secoes.forEach(s => {
            garantir(26); titulo(s.titulo);
            if (s.nota) { doc.setFont('helvetica', 'italic'); doc.setFontSize(7.5); doc.setTextColor(...COR.cinza); const ls = doc.splitTextToSize(limpar(s.nota), CW); doc.text(ls, M, y); y += ls.length * 3.4 + 1.5; }
            if (!s.rows.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...COR.cinza); txt('Nenhum registro no período.', M, y + 3); y += 9; return; }
            const tot = REL.totais(s), n = s.cols.length, fs = n >= 9 ? 6.8 : n >= 7 ? 7.4 : 8;
            const corpo = s.rows.map(r => r.map((c, i) => limpar(fmtT(s.cols[i].t, c))));
            doc.autoTable({ startY: y, margin: { top: TOPO, bottom: 18, left: M, right: M }, head: [s.cols.map(c => limpar(c.h))], body: corpo, foot: tot ? [tot.map((c, i) => limpar(i === 0 ? 'Total' : c === null ? '' : fmtT(s.cols[i].t, c)))] : undefined, showFoot: 'lastPage',
                theme: 'grid', styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: 1.7, bottom: 1.7, left: 1.8, right: 1.8 }, textColor: COR.escuro, lineColor: COR.borda, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
                headStyles: { fillColor: COR.escuro, textColor: 255, fontStyle: 'bold', halign: 'left' }, footStyles: { fillColor: [226, 234, 244], textColor: COR.escuro, fontStyle: 'bold' }, alternateRowStyles: { fillColor: COR.zebra },
                columnStyles: Object.fromEntries(s.cols.map((c, i) => [i, { halign: REL.alinhaDireita(c.t) ? 'right' : 'left' }])),
                didParseCell: d => { if (d.section === 'head') { d.cell.styles.halign = REL.alinhaDireita(s.cols[d.column.index].t) ? 'right' : 'left'; }
                    if (d.section === 'foot') d.cell.styles.halign = REL.alinhaDireita(s.cols[d.column.index].t) ? 'right' : 'left';
                    if (d.section === 'body') { const t = String(d.cell.raw || ''); if (/^-R\$|^-\d/.test(t) || /VENCID|ABAIXO|Cr[ií]tico|atrasado|PREJU/i.test(t)) { d.cell.styles.textColor = COR.vermelho; if (!/^-/.test(t)) d.cell.styles.fontStyle = 'bold'; } else if (/Aten[cç][aã]o|A vencer|Vence em/.test(t)) d.cell.styles.textColor = COR.amarelo;
                        if (s.destaque && s.destaque.includes(d.row.index)) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [226, 234, 244]; } } } });
            y = doc.lastAutoTable.finalY + 7;
        });
        // observações
        if (rel.obs.length) {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); const ls = rel.obs.map(o => doc.splitTextToSize(limpar(o), CW - 12)); const h = 11 + ls.reduce((s, l) => s + l.length * 4 + 1.6, 0);
            garantir(h + 4); doc.setFillColor(238, 245, 255); doc.setDrawColor(...COR.azul); doc.roundedRect(M, y, CW, h, 1.5, 1.5, 'FD'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...COR.escuro); txt('Análises e observações', M + 4, y + 6);
            let yy = y + 11.5; doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); ls.forEach(l => { doc.setFillColor(...COR.azul); doc.circle(M + 5, yy - 1, 0.7, 'F'); doc.setTextColor(...COR.escuro); doc.text(l, M + 8, yy); yy += l.length * 4 + 1.6; }); y += h + 4;
        }
        // cabeçalho e rodapé em todas as páginas
        const total = doc.getNumberOfPages();
        for (let p = 1; p <= total; p++) { doc.setPage(p);
            if (p > 1) { doc.setFillColor(...COR.escuro); doc.rect(0, 0, W, 13, 'F'); doc.setFillColor(...COR.azul); doc.rect(0, 13, W, 0.8, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(255, 255, 255); txt('GESTRONIX', M, 8.4); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(190, 210, 235); txt(rel.titulo, W - M, 8.4, { align: 'right' }); }
            doc.setDrawColor(...COR.borda); doc.setLineWidth(0.3); doc.line(M, 289, W - M, 289); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...COR.cinza);
            txt('Gestronix - Relatório gerencial. Documento de gestão: não substitui a contabilidade fiscal oficial.', M, 293); txt(`Gerado em ${meta.geradoEm}`, W - M - 24, 293, { align: 'right' }); doc.setFont('helvetica', 'bold'); txt(`Página ${p} de ${total}`, W - M, 293, { align: 'right' }); }
        return doc;
    }

    // ---------- Excel ----------
    const NUMFMT = { brl: '"R$" #,##0.00;[Red]-"R$" #,##0.00', int: '#,##0', num1: '#,##0.0', num2: '#,##0.00', pct: '0.0%', date: 'dd/mm/yyyy', km: '#,##0" km"', litros: '#,##0.0" L"', kml: '0.00" km/L"', brlkm: '"R$" #,##0.000' };
    const paraData = s => { const [a, b, c] = String(s).slice(0, 10).split('-').map(Number); return a ? new Date(Date.UTC(a, b - 1, c)) : null; };
    async function gerarExcel(rel, meta) {
        await carregar(LIBS.exceljs, () => window.ExcelJS);
        const wb = new window.ExcelJS.Workbook(); wb.creator = 'Gestronix'; wb.created = new Date(); wb.title = rel.titulo;
        const AZUL = 'FF0D2A4A', CLARO = 'FFE2EAF4'; const usados = new Set();
        const nomeAba = n => { let b = limpar(n).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 28) || 'Dados', k = b, i = 2; while (usados.has(k.toLowerCase())) k = b.slice(0, 26) + ' ' + i++; usados.add(k.toLowerCase()); return k; };
        const r = wb.addWorksheet(nomeAba('Resumo'), { views: [{ showGridLines: false }] }); r.columns = [{ width: 34 }, { width: 24 }, { width: 50 }];
        r.mergeCells('A1:C1'); r.getCell('A1').value = 'GESTRONIX'; r.getCell('A1').font = { bold: true, size: 18, color: { argb: 'FFFFFFFF' } }; r.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }; r.getRow(1).height = 28;
        r.mergeCells('A2:C2'); r.getCell('A2').value = rel.titulo; r.getCell('A2').font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }; r.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }; r.getRow(2).height = 22;
        let linha = 4; [['Empresa', meta.empresa || ''], ...rel.filtros, ['Gerado em', meta.geradoEm + (meta.usuario ? ' por ' + meta.usuario : '')]].forEach(([k, v]) => { r.getCell(linha, 1).value = k; r.getCell(linha, 1).font = { bold: true }; r.getCell(linha, 2).value = v; r.mergeCells(linha, 2, linha, 3); linha++; });
        linha++; r.getCell(linha, 1).value = 'Indicador'; r.getCell(linha, 2).value = 'Valor'; [1, 2].forEach(c => { const x = r.getCell(linha, c); x.font = { bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }; }); linha++;
        rel.kpis.forEach(k => { r.getCell(linha, 1).value = k.l; const c = r.getCell(linha, 2); if (k.v === null || k.v === undefined) c.value = 'Indisponível'; else { c.value = num(k.v); if (NUMFMT[k.t]) c.numFmt = NUMFMT[k.t]; } c.alignment = { horizontal: 'right' }; linha++; });
        if (rel.obs.length) { linha++; r.getCell(linha, 1).value = 'Análises e observações'; r.getCell(linha, 1).font = { bold: true }; linha++; rel.obs.forEach(o => { r.mergeCells(linha, 1, linha, 3); r.getCell(linha, 1).value = limpar(o); r.getCell(linha, 1).alignment = { wrapText: true, vertical: 'top' }; r.getRow(linha).height = Math.max(15, Math.ceil(o.length / 95) * 15); linha++; }); }
        const notas = rel.secoes.filter(s => s.nota); if (notas.length) { linha++; r.getCell(linha, 1).value = 'Notas metodológicas'; r.getCell(linha, 1).font = { bold: true }; linha++; notas.forEach(s => { r.mergeCells(linha, 1, linha, 3); r.getCell(linha, 1).value = `${s.titulo}: ${limpar(s.nota)}`; r.getCell(linha, 1).alignment = { wrapText: true, vertical: 'top' }; r.getRow(linha).height = Math.max(15, Math.ceil(s.nota.length / 90) * 15); linha++; }); }
        rel.secoes.forEach(s => {
            const ws = wb.addWorksheet(nomeAba(s.titulo), { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { orientation: s.cols.length > 6 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
            const h = ws.addRow(s.cols.map(c => c.h)); h.height = 20; h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } }; c.alignment = { vertical: 'middle', horizontal: 'left' }; });
            s.cols.forEach((c, i) => { if (REL.alinhaDireita(c.t)) h.getCell(i + 1).alignment = { vertical: 'middle', horizontal: 'right' }; });
            s.rows.forEach(rw => { const row = ws.addRow(rw.map((v, i) => { const t = s.cols[i].t; if (v === null || v === undefined || v === '') return null; if (t === 'date') return paraData(v); if (t === 'text') return limpar(v); return num(v); })); row.eachCell({ includeEmpty: true }, (c, i) => { const t = s.cols[i - 1] && s.cols[i - 1].t; if (NUMFMT[t]) c.numFmt = NUMFMT[t]; if (t === 'date') c.alignment = { horizontal: 'left' }; }); });
            const tot = REL.totais(s); if (tot) { const fim = s.rows.length + 1; const row = ws.addRow(tot.map((v, i) => { if (i === 0) return 'Total'; if (v === null) return null; const L = ws.getColumn(i + 1).letter; return { formula: `SUBTOTAL(109,${L}2:${L}${fim})`, result: v }; })); row.eachCell({ includeEmpty: true }, (c, i) => { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CLARO } }; const t = s.cols[i - 1] && s.cols[i - 1].t; if (NUMFMT[t]) c.numFmt = NUMFMT[t]; }); }
            if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: s.rows.length + 1, column: s.cols.length } };
            s.cols.forEach((c, i) => { const maior = Math.max(String(c.h).length, ...s.rows.slice(0, 300).map(rw => String(fmtT(c.t, rw[i])).length)); ws.getColumn(i + 1).width = Math.min(48, Math.max(11, maior + 3)); });
        });
        return wb.xlsx.writeBuffer();
    }

    // ---------- CSV ----------
    function gerarCSV(rel, meta) {
        const q = v => { const s = String(v ?? ''); return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        const dec = v => String(Math.round(num(v) * 100) / 100).replace('.', ','); const linhas = [];
        linhas.push(['Gestronix - ' + rel.titulo]); linhas.push(['Empresa', meta.empresa || '']); rel.filtros.forEach(f => linhas.push(f)); linhas.push(['Gerado em', meta.geradoEm]); linhas.push([]);
        linhas.push(['INDICADORES']); rel.kpis.forEach(k => linhas.push([k.l, k.v === null || k.v === undefined ? 'Indisponível' : (['brl', 'num1', 'num2', 'brlkm'].includes(k.t) ? dec(k.v) : k.t === 'pct' ? dec(num(k.v) * 100) + '%' : fmtT(k.t, k.v))])); linhas.push([]);
        rel.secoes.forEach(s => { linhas.push([s.titulo.toUpperCase()]); if (s.nota) linhas.push([s.nota]); linhas.push(s.cols.map(c => c.h));
            const cel = (c, v) => (v === null || v === undefined || v === '') ? '' : c.t === 'date' ? fmtT('date', v) : c.t === 'text' ? v : c.t === 'pct' ? dec(num(v) * 100) + '%' : ['int', 'brl', 'num1', 'num2', 'brlkm', 'km', 'litros', 'kml'].includes(c.t) ? dec(v) : v;
            s.rows.forEach(r => linhas.push(r.map((v, i) => cel(s.cols[i], v)))); const t = REL.totais(s); if (t) linhas.push(t.map((v, i) => i === 0 ? 'Total' : v === null ? '' : dec(v))); linhas.push([]); });
        if (rel.obs.length) { linhas.push(['ANÁLISES E OBSERVAÇÕES']); rel.obs.forEach(o => linhas.push([o])); }
        return '﻿' + linhas.map(l => l.map(q).join(';')).join('\r\n');
    }

    // ---------- download ----------
    function baixar(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

    // ---------- tela ----------
    const estado = { preset: '90d', ini: '', fim: '', veiculo: '', categoria: '' };
    const D = () => (typeof data !== 'undefined' ? data : {});
    const papel = () => (typeof currentUserRole !== 'undefined' ? currentUserRole : 'operacional');
    function opts() { const prox = typeof proximasManutencoesAtuais === 'function' ? proximasManutencoesAtuais() : []; return { movDisp: typeof movimentacoesDisponiveis !== 'undefined' && movimentacoesDisponiveis, proximasManutencoes: prox, manutPendentes: typeof proximasManutencoesAtuais === 'function' ? new Set(prox.filter(i => i.kmFaltando <= 0).map(i => i.veiculoId)).size : null }; }
    function metaAtual() { return { empresa: typeof currentEmpresa !== 'undefined' && currentEmpresa ? currentEmpresa.nome : '', usuario: typeof currentUser !== 'undefined' && currentUser ? (currentUser.email || '') : '', geradoEm: agora() }; }
    const permitido = d => !d.perfis || d.perfis.includes(papel());
    let ocupado = false;

    async function acao(id, tipo, btn) {
        if (ocupado) return; ocupado = true; const rot = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Gerando...'; } document.querySelectorAll('#centralRoot .rel-btn').forEach(b => b.disabled = true);
        try {
            const def = REL.porId(id); if (!permitido(def)) throw new Error('Seu perfil não tem acesso a este relatório.');
            const rel = REL.gerar(id, D(), { ...estado }, opts()), meta = metaAtual();
            if (tipo === 'pdf' || tipo === 'ver') { const doc = await gerarPDF(rel, meta); if (tipo === 'pdf') doc.save(nomeArquivo(rel, 'pdf')); else previa(doc, rel); }
            else if (tipo === 'xlsx') baixar(new Blob([await gerarExcel(rel, meta)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nomeArquivo(rel, 'xlsx'));
            else if (tipo === 'csv') baixar(new Blob([gerarCSV(rel, meta)], { type: 'text/csv;charset=utf-8' }), nomeArquivo(rel, 'csv'));
        } catch (e) { console.error(e); alert('Não foi possível gerar o relatório: ' + e.message); }
        finally { ocupado = false; document.querySelectorAll('#centralRoot .rel-btn').forEach(b => b.disabled = false); if (btn && rot) btn.textContent = rot; }
    }
    function previa(doc, rel) {
        document.getElementById('relPrevia')?.remove(); const url = URL.createObjectURL(doc.output('blob'));
        const el = document.createElement('div'); el.id = 'relPrevia'; el.className = 'bi-modal';
        el.innerHTML = `<div class="bi-modal-box" style="width:min(1000px,100%);height:92vh;display:flex;flex-direction:column"><div class="bi-modal-h"><h3>${esc(rel.titulo)}</h3><div><button class="bi-btn" data-baixar>📄 Baixar PDF</button> <button class="bi-btn" data-imprimir>🖨 Imprimir</button> <button class="bi-btn" data-fechar>✕ Fechar</button></div></div><iframe src="${url}" style="flex:1;border:1px solid #cfd8dc;border-radius:6px;margin-top:10px;width:100%" title="Pré-visualização do relatório"></iframe></div>`;
        const fechar = () => { el.remove(); URL.revokeObjectURL(url); };
        el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-fechar]')) fechar(); if (e.target.closest('[data-baixar]')) doc.save(nomeArquivo(rel, 'pdf')); if (e.target.closest('[data-imprimir]')) { try { const f = el.querySelector('iframe'); f.contentWindow.focus(); f.contentWindow.print(); } catch (x) { window.open(url, '_blank'); } } });
        document.body.appendChild(el);
    }
    function render() {
        const root = document.getElementById('centralRoot'); if (!root) return; const dd = D();
        const veic = (dd.veiculos || []).slice().sort((a, b) => String(a.placa).localeCompare(String(b.placa)));
        const cats = [...new Set(BI.fatosDespesa(dd, typeof movimentacoesDisponiveis !== 'undefined' && movimentacoesDisponiveis).map(x => x.categoria))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
        const lista = REL.LISTA.filter(permitido); const grupos = [...new Set(lista.map(x => x.grupo))];
        root.innerHTML = `<div class="bi-head"><h2>📑 Central de Relatórios</h2><p class="bi-sub">Relatórios profissionais em PDF, Excel e CSV, feitos com os dados reais do sistema. Os filtros abaixo valem para todos os relatórios.</p></div>
            <div class="bi-filtros"><div class="bi-seg">${[['mes', 'Este mês'], ['90d', '90 dias'], ['ano', 'Este ano'], ['tudo', 'Tudo']].map(([k, n]) => `<button data-preset="${k}" class="${estado.preset === k ? 'on' : ''}">${n}</button>`).join('')}</div>
              <label>De <input type="date" data-f="ini" value="${esc(estado.preset === 'custom' ? estado.ini : '')}"></label><label>Até <input type="date" data-f="fim" value="${esc(estado.preset === 'custom' ? estado.fim : '')}"></label>
              <select data-f="veiculo" aria-label="Filtrar por veículo"><option value="">Todos os veículos</option>${veic.map(v => `<option value="${esc(v.id)}" ${v.id === estado.veiculo ? 'selected' : ''}>${esc(v.placa)}</option>`).join('')}</select>
              <select data-f="categoria" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>${cats.map(c => `<option value="${esc(c)}" ${c === estado.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
            ${grupos.map(g => `<h3 class="bi-sec">${esc(g)}</h3><div class="bi-grid bi-grid2 rel-grade">${lista.filter(x => x.grupo === g).map(d => `<div class="bi-card"><h4>${esc(d.titulo)}</h4><p class="bi-sub" style="min-height:34px">${esc(d.descricao)}</p>
                <div class="rel-acoes"><button class="rel-btn bi-btn" data-r="${d.id}" data-a="ver">👁 Visualizar</button><button class="rel-btn bi-btn" data-r="${d.id}" data-a="pdf">📄 PDF</button><button class="rel-btn bi-btn" data-r="${d.id}" data-a="xlsx">📊 Excel</button><button class="rel-btn bi-btn" data-r="${d.id}" data-a="csv">📋 CSV</button></div></div>`).join('')}</div>`).join('')}`;
    }
    function montar() {
        const root = document.getElementById('centralRoot'); if (!root || root.dataset.pronto) return; root.dataset.pronto = '1';
        root.addEventListener('click', e => { const p = e.target.closest('[data-preset]'); if (p) { estado.preset = p.dataset.preset; render(); return; } const b = e.target.closest('[data-r]'); if (b) acao(b.dataset.r, b.dataset.a, b); });
        root.addEventListener('change', e => { const el = e.target.closest('[data-f]'); if (!el) return; estado[el.dataset.f] = el.value; if (el.dataset.f === 'ini' || el.dataset.f === 'fim') estado.preset = 'custom'; render(); });
    }
    window.abrirCentralRelatorios = function () { montar(); render(); };
    window.__relGerarPDF = gerarPDF; window.__relGerarExcel = gerarExcel; window.__relGerarCSV = gerarCSV; window.__relMeta = metaAtual;
})();
