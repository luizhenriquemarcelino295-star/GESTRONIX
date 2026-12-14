/* Gestronix — extrato bancário (leitura de OFX/CSV, destinatário, saldo, motivos e resumos).
 * Funções puras, sem tela e sem banco de dados; funcionam no navegador (window.EXTRATO) e no Node (testes).
 * Gestão gerencial: não é contabilidade fiscal oficial. O arquivo é lido no próprio navegador. */
(function (root) {
    'use strict';
    const BI = (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./bi-core.js') : root.BI;
    const E = {};
    const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const up = s => norm(s).toUpperCase();
    const arred = n => Math.round(n * 100) / 100;

    // ---------- números e datas ----------
    E.parseNumero = s => {
        let t = String(s == null ? '' : s).trim(); if (!t) return NaN;
        let neg = false;
        if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
        if (/-\s*$/.test(t)) { neg = true; t = t.replace(/-\s*$/, ''); }
        if (/\s*D$/i.test(t) && /\d/.test(t)) { neg = true; t = t.replace(/\s*D$/i, ''); } else if (/\s*C$/i.test(t) && /\d/.test(t)) t = t.replace(/\s*C$/i, '');
        t = t.replace(/R\$/gi, '').replace(/\s+/g, '');
        if (t[0] === '-') { neg = true; t = t.slice(1); } else if (t[0] === '+') t = t.slice(1);
        if (!/^[\d.,]+$/.test(t)) return NaN;
        const p = t.lastIndexOf('.'), v = t.lastIndexOf(',');
        if (p >= 0 && v >= 0) t = p > v ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
        else if (v >= 0) t = t.replace(/\./g, '').replace(',', '.');
        else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
        const n = Number(t); if (!isFinite(n)) return NaN;
        return neg ? -n : n;
    };
    const dataValida = (a, m, d) => { const x = new Date(Date.UTC(a, m - 1, d)); return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };
    E.parseData = s => {
        const t = String(s == null ? '' : s).trim(); let m;
        if ((m = t.match(/^(\d{4})(\d{2})(\d{2})/))) return dataValida(+m[1], +m[2], +m[3]) ? `${m[1]}-${m[2]}-${m[3]}` : '';
        if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return dataValida(+m[1], +m[2], +m[3]) ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
        if ((m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})/))) { let a = +m[3]; if (a < 100) a += 2000; return dataValida(a, +m[2], +m[1]) ? `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; }
        return '';
    };

    // ---------- OFX ----------
    E.lerOFX = texto => {
        const t = String(texto || '');
        const tag = (s, n) => { const m = s.match(new RegExp('<' + n + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
        const blocos = t.split(/<STMTTRN>/i).slice(1).map(b => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]);
        if (!blocos.length) throw new Error('Não encontrei lançamentos neste arquivo OFX.');
        const itens = [], avisos = [];
        blocos.forEach((b, i) => {
            const data = E.parseData(tag(b, 'DTPOSTED')), valor = E.parseNumero(tag(b, 'TRNAMT'));
            if (!data || !isFinite(valor)) { avisos.push(`Lançamento ${i + 1} ignorado (data ou valor inválido).`); return; }
            const nome = tag(b, 'NAME'), memo = tag(b, 'MEMO');
            const desc = [nome, memo].filter((x, j, a) => x && a.indexOf(x) === j).join(' - ') || tag(b, 'TRNTYPE') || 'Sem descrição';
            itens.push({ data, valor, descricao: desc, fitid: tag(b, 'FITID'), saldo: null });
        });
        const lb = t.split(/<LEDGERBAL>/i)[1] || '';
        const bal = lb ? E.parseNumero(tag(lb, 'BALAMT')) : NaN;
        const conta = [tag(t, 'BANKID'), tag(t, 'ACCTID')].filter(Boolean).join('/');
        return { formato: 'OFX', conta, itens, avisos, saldoFinal: isFinite(bal) ? bal : null, saldoFinalData: lb ? E.parseData(tag(lb, 'DTASOF')) : '', saldoInicial: null,
            ini: E.parseData(tag(t, 'DTSTART')), fim: E.parseData(tag(t, 'DTEND')) };
    };

    // ---------- CSV ----------
    const parseCSVLinhas = (texto, sep) => {
        const linhas = []; let cur = [], campo = '', asp = false;
        for (let i = 0; i < texto.length; i++) {
            const c = texto[i];
            if (asp) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else asp = false; } else campo += c; }
            else if (c === '"') asp = true;
            else if (c === sep) { cur.push(campo); campo = ''; }
            else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; cur.push(campo); campo = ''; if (cur.some(x => x.trim() !== '')) linhas.push(cur); cur = []; }
            else campo += c;
        }
        cur.push(campo); if (cur.some(x => x.trim() !== '')) linhas.push(cur);
        return linhas;
    };
    const detectarSep = texto => {
        const amostra = texto.split(/\r?\n/).filter(l => l.trim()).slice(0, 12).join('\n');
        const cont = { ';': 0, ',': 0, '\t': 0 }; Object.keys(cont).forEach(s => { cont[s] = (amostra.match(new RegExp(s === '\t' ? '\t' : '\\' + s, 'g')) || []).length; });
        return Object.entries(cont).sort((a, b) => b[1] - a[1])[0][0];
    };
    const RE = { data: /^(data|date|dt)\b|data (do )?(lancamento|movimento|transacao|operacao)|^dt\.?\s/, valor: /^(valor|amount|montante|quantia)/, cred: /credito|entrada|\bcr\b/, deb: /debito|saida|\bdb\b/, saldo: /saldo|balance/,
        desc: /descri|histor|memo|lancamento|detalh|estabelec|title|titulo|favorecido|beneficiario|nome/, id: /identificador|fitid|^id$|autentic/ };
    E.lerCSV = texto => {
        const t = String(texto || '').replace(/^\uFEFF/, ''); const sep = detectarSep(t); const linhas = parseCSVLinhas(t, sep);
        let h = -1, col = null;
        for (let i = 0; i < Math.min(linhas.length, 25); i++) {
            const nomes = linhas[i].map(norm); const c = { data: nomes.findIndex(n => RE.data.test(n)), valor: nomes.findIndex(n => RE.valor.test(n) && !RE.saldo.test(n)),
                cred: nomes.findIndex(n => RE.cred.test(n) && !RE.saldo.test(n)), deb: nomes.findIndex(n => RE.deb.test(n) && !RE.saldo.test(n)), saldo: nomes.findIndex(n => RE.saldo.test(n)),
                id: nomes.findIndex(n => RE.id.test(n)), desc: nomes.map((n, j) => (RE.desc.test(n) && !RE.saldo.test(n) && !RE.id.test(n) && !RE.data.test(n)) ? j : -1).filter(j => j >= 0) };
            if (c.data >= 0 && (c.valor >= 0 || (c.cred >= 0 && c.deb >= 0))) { h = i; col = c; break; }
        }
        if (h < 0) throw new Error('Não consegui identificar as colunas (preciso de Data e Valor, ou Crédito e Débito). Se puder, baixe o extrato em OFX.');
        const itens = [], avisos = []; let diaAtual = '', saldoInicial = null, saldoFinal = null;
        for (let i = h + 1; i < linhas.length; i++) {
            const l = linhas[i]; const cel = j => (j >= 0 && j < l.length ? String(l[j]).trim() : '');
            const dtTxt = cel(col.data); let data = E.parseData(dtTxt);
            const desc = col.desc.map(cel).filter((x, k, a) => x && a.indexOf(x) === k).join(' - ');
            let valor = NaN;
            if (col.valor >= 0) valor = E.parseNumero(cel(col.valor));
            else { const cr = E.parseNumero(cel(col.cred)), db = E.parseNumero(cel(col.deb)); valor = (isFinite(cr) ? Math.abs(cr) : 0) - (isFinite(db) ? Math.abs(db) : 0); if (!isFinite(cr) && !isFinite(db)) valor = NaN; }
            const saldo = col.saldo >= 0 ? E.parseNumero(cel(col.saldo)) : NaN;
            const d = norm(desc);
            if (/^saldo (anterior|inicial)/.test(d)) { saldoInicial = isFinite(saldo) ? saldo : (isFinite(valor) ? valor : saldoInicial); continue; }
            if (/^(saldo (final|atual|do dia|disponivel)|total)/.test(d) || /^saldo\b/.test(d)) { if (/^saldo (final|atual)/.test(d)) saldoFinal = isFinite(saldo) ? saldo : (isFinite(valor) ? valor : saldoFinal); continue; }
            if (!isFinite(valor) || valor === 0) { if (dtTxt && !data && l.join('').trim()) avisos.push(`Linha ${i + 1} ignorada.`); continue; }
            if (data) diaAtual = data; else if (diaAtual && !dtTxt) data = diaAtual; // bancos que só escrevem a data na 1ª linha do dia
            if (!data) { avisos.push(`Linha ${i + 1} ignorada (data inválida: "${dtTxt}").`); continue; }
            itens.push({ data, valor, descricao: desc || 'Sem descrição', fitid: col.id >= 0 ? cel(col.id) : '', saldo: isFinite(saldo) ? saldo : null });
        }
        if (!itens.length) throw new Error('Não encontrei lançamentos neste CSV.');
        const datas = itens.map(x => x.data).sort();
        return { formato: 'CSV', conta: '', itens, avisos, saldoInicial, saldoFinal, saldoFinalData: '', ini: datas[0], fim: datas[datas.length - 1] };
    };

    E.lerArquivo = (texto, nome) => (/<OFX>|<STMTTRN>/i.test(texto) || /\.ofx$/i.test(nome || '')) ? E.lerOFX(texto) : E.lerCSV(texto);
    // Decodifica bytes de um arquivo: UTF-8 e, se não for válido, Windows-1252 (comum em arquivos de banco)
    E.decodificar = buf => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); } };

    // ---------- destinatário / origem ----------
    const PREFIXOS = /^(PIX|PAGAMENTO|PGTO|PAGTO|TRANSFERENCIA|TRANSF|TED|DOC|ENVIADO|ENVIADA|RECEBIDO|RECEBIDA|ENVIO|RECEBIMENTO|COMPRA|NO DEBITO|DEBITO|CREDITO|CARTAO|BOLETO|DEB|CRED|QRS|QR CODE|DE|PARA|PELO|PELA|AUT|AUTOMATICO|EFETUADO|EFETUADA|REMETENTE|DESTINATARIO|FAVORECIDO|CONTA)\b[\s:\-]*/;
    E.contraparte = descricao => {
        const segs = String(descricao || '').split(/\s+[-|–]\s+|\s{2,}/).map(s => up(s).replace(/[•*]+/g, ' ').replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ').replace(/\b\d{2}:\d{2}(:\d{2})?\b/g, ' ').trim());
        for (let seg of segs) {
            let ant; do { ant = seg; seg = seg.replace(PREFIXOS, '').trim(); } while (seg !== ant);
            seg = seg.replace(/\b(AG|AGENCIA|CONTA|CC|CPF|CNPJ|BANCO)\b.*$/, '').replace(/[\d.\/\-]{6,}/g, ' ').replace(/\s+/g, ' ').trim();
            const letras = (seg.match(/[A-Z]/g) || []).length;
            if (letras >= 3) return seg.slice(0, 60);
        }
        return up(descricao).replace(/\s+/g, ' ').slice(0, 60) || 'NÃO IDENTIFICADO';
    };
    E.chaveRegra = s => up(s).replace(/\s+/g, ' ').slice(0, 60); // chave usada para lembrar "destinatário → motivo"
    E.bonito = s => String(s).toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E)\b/g, x => x.toLowerCase());

    // ---------- motivos ----------
    E.MOTIVOS_PADRAO = [['Manutenção', 'saida'], ['Combustível', 'saida'], ['Administração', 'saida'], ['Pagamento de funcionários', 'saida'], ['Impostos e taxas', 'saida'],
        ['Seguro', 'saida'], ['Pedágio', 'saida'], ['Tarifas bancárias', 'saida'], ['Recebimento de clientes', 'entrada'], ['Transferência entre contas', 'ambos'], ['Outros', 'ambos']]
        .map(([nome, tipo]) => ({ nome, tipo }));
    const PALAVRAS = [['Pagamento de funcionários', /\b(SALARIO|FOLHA|13O|FERIAS|RESCISAO|ADIANT\w* SAL\w*|VALE TRANSP\w*|VALE ALIM\w*|FGTS|PRO.?LABORE)\b/],
        ['Impostos e taxas', /\b(DAS|DARF|GPS|INSS|ICMS|ISS|IPTU|IPVA|SIMPLES NACIONAL|RECEITA FEDERAL|PREFEITURA|DETRAN|LICENCIAMENTO)\b/],
        ['Combustível', /\b(POSTO|COMBUSTIVEL|IPIRANGA|SHELL|PETROBRAS|RAIZEN|DIESEL)\b/],
        ['Manutenção', /\b(OFICINA|MECANIC\w*|PNEU\w*|AUTO ?PECAS|PECAS|BORRACHARIA|RETIFICA|FUNILARIA|MANUTENCAO|LUBRIFIC\w*)\b/],
        ['Seguro', /\b(SEGURO\w*|SEGURADORA|APOLICE)\b/], ['Pedágio', /\b(PEDAGIO|SEM PARAR|CONECTCAR|VELOE|AUTOPISTA|ARTERIS|ECORODOVIAS)\b/],
        ['Tarifas bancárias', /\b(TARIFA|IOF|ANUIDADE|CESTA DE SERVICOS|MANUT\w* DE CONTA)\b/], ['Transferência entre contas', /\b(MESMA TITULARIDADE|ENTRE CONTAS)\b/]];
    // regras: [{padrao, motivo}] aprendidas com o usuário. Devolve {motivo, origem} ou null.
    E.sugerirMotivo = (lanc, regras, motivos) => {
        const existe = nome => !motivos || motivos.some(m => norm(m.nome) === norm(nome));
        const chave = up(E.contraparte(lanc.descricao)), base = up(lanc.descricao);
        const r = (regras || []).find(x => x.padrao === chave) || (regras || []).find(x => x.padrao.length >= 4 && (chave.includes(x.padrao) || base.includes(x.padrao)));
        if (r && existe(r.motivo)) return { motivo: r.motivo, origem: 'regra' };
        for (const [nome, re] of PALAVRAS) if (re.test(base) && existe(nome) && !(lanc.tipo === 'entrada' && nome !== 'Transferência entre contas')) return { motivo: nome, origem: 'sugestao' };
        return null;
    };

    // ---------- montar lançamentos ----------
    const hash = s => { // cyrb53: curto, estável e sem dependências
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
    };
    E.montarLancamentos = (parsed, opts) => {
        opts = opts || {}; const conta = String(opts.conta || parsed.conta || 'sem-conta');
        const itens = parsed.itens.map((x, i) => ({ ...x, _ord: i })).sort((a, b) => a.data.localeCompare(b.data) || a._ord - b._ord);
        // FITID só vale como chave se for único dentro do arquivo
        const cont = {}; itens.forEach(x => { if (x.fitid) cont[x.fitid] = (cont[x.fitid] || 0) + 1; });
        const fitidOk = itens.every(x => x.fitid) && Object.values(cont).every(n => n === 1);
        const vistos = {};
        const total = arred(itens.reduce((s, x) => s + x.valor, 0));
        let saldoIni = parsed.saldoInicial; if (saldoIni === null && parsed.saldoFinal !== null && parsed.saldoFinal !== undefined) saldoIni = arred(parsed.saldoFinal - total);
        let acum = saldoIni;
        const out = itens.map(x => {
            const centavos = Math.round(x.valor * 100); const base = fitidOk ? `${conta}|F|${x.fitid}` : `${conta}|${x.data}|${centavos}|${up(x.descricao)}`;
            const n = vistos[base] = (vistos[base] || 0) + 1; const chave = fitidOk ? base : `${base}|#${n}`;
            if (acum !== null && acum !== undefined) acum = arred(acum + x.valor);
            const saldoApos = x.saldo !== null && x.saldo !== undefined ? x.saldo : (acum !== null && acum !== undefined ? acum : null);
            const l = { data: x.data, descricao: x.descricao, valor: Math.abs(x.valor), tipo: x.valor < 0 ? 'saida' : 'entrada', contraparte: E.bonito(E.contraparte(x.descricao)), hash: hash(chave), saldo_apos: saldoApos, motivo: null, motivo_origem: null };
            const s = E.sugerirMotivo(l, opts.regras, opts.motivos); if (s) { l.motivo = s.motivo; l.motivo_origem = s.origem; }
            return l;
        });
        return { lancamentos: out, saldoInicial: saldoIni, saldoFinal: parsed.saldoFinal !== null && parsed.saldoFinal !== undefined ? parsed.saldoFinal : (acum !== null && acum !== undefined ? acum : null),
            entradas: arred(out.filter(l => l.tipo === 'entrada').reduce((s, l) => s + l.valor, 0)), saidas: arred(out.filter(l => l.tipo === 'saida').reduce((s, l) => s + l.valor, 0)),
            ini: out.length ? out[0].data : '', fim: out.length ? out[out.length - 1].data : '' };
    };

    // ---------- filtros e resumos ----------
    E.filtrar = (lancs, f) => { f = f || {}; const b = norm(f.busca || '');
        return lancs.filter(l => (!f.ini || l.data >= f.ini) && (!f.fim || l.data <= f.fim) && (!f.banco || String(l.banco_id) === String(f.banco)) && (!f.tipo || l.tipo === f.tipo)
            && (!f.motivo || (f.motivo === '__sem__' ? !l.motivo : l.motivo === f.motivo)) && (!b || norm(l.descricao + ' ' + l.contraparte + ' ' + (l.motivo || '')).includes(b))); };
    E.resumo = (lancs, f) => {
        const L = E.filtrar(lancs, f), ent = L.filter(l => l.tipo === 'entrada'), sai = L.filter(l => l.tipo === 'saida');
        const soma = a => arred(a.reduce((s, l) => s + Number(l.valor), 0)); const totS = soma(sai), totE = soma(ent);
        const grupo = (a, fn, tot) => BI.agrupar(a, fn).map(g => ({ chave: g.chave, total: arred(g.total), qtd: g.qtd, pct: tot > 0 ? g.total / tot : null }));
        const sem = L.filter(l => !l.motivo);
        return { qtd: L.length, entradas: totE, saidas: totS, liquido: arred(totE - totS),
            porMotivoSaida: grupo(sai, l => l.motivo || 'Sem motivo', totS), porMotivoEntrada: grupo(ent, l => l.motivo || 'Sem motivo', totE),
            porDestinatario: grupo(sai, l => l.contraparte, totS), porOrigem: grupo(ent, l => l.contraparte, totE),
            maioresSaidas: sai.slice().sort((a, b) => b.valor - a.valor).slice(0, 10), semMotivo: { qtd: sem.length, qtdSaidas: sem.filter(l => l.tipo === 'saida').length, totalSaidas: soma(sem.filter(l => l.tipo === 'saida')) }, lista: L };
    };

    // ---------- conciliação com o Financeiro ----------
    // Liga linhas do extrato a lançamentos JÁ existentes no Financeiro (nunca cria lançamento).
    const diasEntre = (a, b) => { const p = s => String(s).slice(0, 10).split('-').map(Number); return Math.round((Date.UTC(...p(a).map((x, i) => i === 1 ? x - 1 : x)) - Date.UTC(...p(b).map((x, i) => i === 1 ? x - 1 : x))) / 86400000); };
    const cent = v => Math.round(Number(v) * 100);
    const palavras = s => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 4));
    // tolerância de dias entre a data do extrato e a do Financeiro (o banco compensa depois)
    E.sugerirConciliacao = (lancs, fin, opts) => {
        const tol = (opts && opts.tolerancia != null) ? opts.tolerancia : 5;
        const usados = new Set(lancs.filter(l => l.financeiro_id).map(l => String(l.financeiro_id)));
        const livres = fin.filter(f => !usados.has(String(f.id)) && (f.tipo_lancamento || 'normal') === 'normal' && (f.tipo === 'entrada' || f.tipo === 'saida'));
        const pend = lancs.filter(l => !l.financeiro_id);
        const pares = [];
        pend.forEach(l => livres.forEach(f => {
            if (f.tipo !== l.tipo || cent(f.valor) !== cent(l.valor)) return;
            if (l.banco_id && f.banco_id && String(l.banco_id) !== String(f.banco_id)) return;
            const d = Math.abs(diasEntre(l.data, f.data)); if (d > tol) return;
            const banco = l.banco_id && f.banco_id ? 10 : 0, a = palavras(l.contraparte + ' ' + l.descricao), b = palavras(f.descricao + ' ' + f.motivo);
            let comum = 0; a.forEach(w => { if (b.has(w)) comum++; });
            pares.push({ lancId: l.id, finId: f.id, dias: d, score: 100 - d * 10 + banco + Math.min(comum * 10, 30), nome: comum > 0 });
        }));
        const nPorL = {}, nPorF = {}; pares.forEach(p => { nPorL[p.lancId] = (nPorL[p.lancId] || 0) + 1; nPorF[p.finId] = (nPorF[p.finId] || 0) + 1; });
        pares.sort((x, y) => y.score - x.score || x.dias - y.dias);
        const uL = new Set(), uF = new Set(), out = [];
        pares.forEach(p => { if (uL.has(String(p.lancId)) || uF.has(String(p.finId))) return; uL.add(String(p.lancId)); uF.add(String(p.finId));
            out.push({ lancId: p.lancId, finId: p.finId, dias: p.dias, score: p.score, confianca: (nPorL[p.lancId] === 1 && nPorF[p.finId] === 1 && p.dias <= 3) || (p.nome && p.dias <= 1) ? 'alta' : 'media' }); });
        return out;
    };
    // Candidatos manuais para uma linha do extrato (mesmo tipo e valor, até `janela` dias; ainda não ligados)
    E.candidatosManuais = (l, lancs, fin, janela) => {
        const usados = new Set(lancs.filter(x => x.financeiro_id).map(x => String(x.financeiro_id))); janela = janela || 30;
        return fin.filter(f => !usados.has(String(f.id)) && (f.tipo_lancamento || 'normal') === 'normal' && f.tipo === l.tipo && cent(f.valor) === cent(l.valor) && Math.abs(diasEntre(l.data, f.data)) <= janela)
            .sort((a, b) => Math.abs(diasEntre(l.data, a.data)) - Math.abs(diasEntre(l.data, b.data)));
    };
    // Situação da conciliação no período filtrado
    E.resumoConciliacao = (lancs, fin, f) => {
        const L = E.filtrar(lancs, { ini: f && f.ini, fim: f && f.fim, banco: f && f.banco }), conc = L.filter(l => l.financeiro_id), pend = L.filter(l => !l.financeiro_id);
        const soma = a => arred(a.reduce((s, l) => s + Number(l.valor), 0));
        const ini = f && f.ini || (L.length ? L.map(l => l.data).sort()[0] : ''), fim = f && f.fim || (L.length ? L.map(l => l.data).sort().pop() : '');
        const ligados = new Set(lancs.filter(l => l.financeiro_id).map(l => String(l.financeiro_id)));
        const finSem = !L.length ? [] : fin.filter(x => (x.tipo === 'entrada' || x.tipo === 'saida') && (x.tipo_lancamento || 'normal') === 'normal' && !ligados.has(String(x.id)) && String(x.data).slice(0, 10) >= ini && String(x.data).slice(0, 10) <= fim && (!(f && f.banco) || String(x.banco_id) === String(f.banco)));
        return { total: L.length, conciliados: conc.length, pendentes: pend.length, valorConciliado: soma(conc), valorPendente: soma(pend), pct: L.length ? conc.length / L.length : null, pendentesLista: pend, financeiroSemExtrato: finSem };
    };
    E.csv = lancs => { const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
        const n = v => String(Math.round(Number(v) * 100) / 100).replace('.', ',');
        return '\uFEFF' + ['Data;Descrição;Para/De quem;Tipo;Valor;Motivo;Saldo após'].concat(lancs.map(l => [l.data.split('-').reverse().join('/'), q(l.descricao), q(l.contraparte), l.tipo === 'entrada' ? 'Entrada' : 'Saída',
            n(l.tipo === 'entrada' ? l.valor : -l.valor), q(l.motivo || ''), l.saldo_apos == null ? '' : n(l.saldo_apos)].join(';'))).join('\r\n'); };

    if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.EXTRATO = E;
})(typeof window !== 'undefined' ? window : globalThis);
