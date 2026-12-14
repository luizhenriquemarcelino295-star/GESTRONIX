/* Gestronix — Folha de KM: cálculos linha por linha (puro; roda no navegador e no Node).
 * Cada linha: { data, ref (motorista/destino/obs), ini, fim } com km digitado como texto ou número.
 * Fórmulas: rodado = KM chegada − KM saída | salto = KM saída desta linha − KM chegada da linha anterior
 * (salto > 0: km rodado sem registro; salto < 0: sobreposição, possível erro de digitação). */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.KMFOLHA = factory(); })(typeof self !== 'undefined' ? self : this, function () {
    const K = {}; const arred = (n, d = 1) => Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
    // "123.456" (milhar) → 123456 | "123456,7" → 123456.7 | "1 234" → 1234 | vazio → null | texto inválido → NaN
    K.parseKm = v => {
        if (v === null || v === undefined) return null; if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
        let s = String(v).trim().replace(/\s|km$/gi, ''); if (!s) return null;
        if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
        else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
        else if (/^\d+(\.\d+)?$/.test(s)) { /* número simples */ } else return NaN;
        const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN;
    };
    K.LIMITE_LINHA = 1000; // km por linha acima do qual pedimos conferência
    // linhas → mesmas linhas com cálculo + totais
    K.calcular = (linhas, opts) => {
        opts = opts || {}; const limite = opts.limiteLinha || K.LIMITE_LINHA;
        let anterior = null, ultimaData = null; const out = []; let kmTotal = 0, saltos = 0, sobrep = 0, validas = 0, maior = null, menor = null;
        const dias = new Set(), porDia = {}, porRef = {};
        linhas.forEach((l, i) => {
            const ini = K.parseKm(l.ini), fim = K.parseKm(l.fim), r = { ...l, n: i + 1, kmIni: ini, kmFim: fim, rodado: null, salto: null, alertas: [], erros: [], estado: 'vazia' };
            const vazia = ini === null && fim === null && !String(l.data || '').trim() && !String(l.ref || '').trim();
            if (vazia) { out.push(r); return; }
            if (Number.isNaN(ini) || Number.isNaN(fim)) r.erros.push('KM inválido (use só números)');
            else if (ini === null && fim === null) r.estado = 'incompleta', r.alertas.push('Sem KM');
            else if (ini === null || fim === null) { r.estado = 'incompleta'; r.alertas.push(ini === null ? 'Falta o KM de saída' : 'Falta o KM de chegada'); }
            else if (fim < ini) r.erros.push('KM de chegada menor que o de saída');
            else {
                r.rodado = arred(fim - ini); r.estado = 'ok';
                if (r.rodado === 0) r.alertas.push('KM rodado é zero');
                if (r.rodado > limite) r.alertas.push('Mais de ' + limite + ' km numa linha: confira os números');
                if (anterior && anterior.kmFim !== null) { const s = arred(ini - anterior.kmFim); r.salto = s;
                    if (s > 0) { saltos += s; r.alertas.push('Salto de ' + s + ' km desde a linha ' + anterior.n + ' (km sem registro)'); }
                    else if (s < 0) { sobrep += -s; r.erros.push('KM de saída ' + (-s) + ' km MENOR que a chegada da linha ' + anterior.n); } }
                kmTotal += r.rodado; validas++; maior = maior === null ? r : (r.rodado > maior.rodado ? r : maior); menor = menor === null ? r : (r.rodado < menor.rodado ? r : menor);
                const d = String(l.data || '').slice(0, 10); if (d) { dias.add(d); porDia[d] = arred((porDia[d] || 0) + r.rodado); }
                const ref = String(l.ref || '').trim(); if (ref) porRef[ref] = arred((porRef[ref] || 0) + r.rodado);
                anterior = r;
            }
            const d = String(l.data || '').slice(0, 10);
            if (d && ultimaData && d < ultimaData) r.alertas.push('Data anterior à linha de cima'); if (d) ultimaData = d;
            if (r.erros.length) r.estado = 'erro';
            out.push(r);
        });
        const comKm = out.filter(r => r.estado === 'ok'); const primeiro = comKm[0], ultimo = comKm[comKm.length - 1];
        const odoDif = primeiro && ultimo ? arred(ultimo.kmFim - primeiro.kmIni) : null;
        const alertasGerais = [];
        if (opts.kmVeiculo && ultimo && ultimo.kmFim > Number(opts.kmVeiculo)) alertasGerais.push('O último KM da folha (' + ultimo.kmFim + ') é maior que o KM atual cadastrado do veículo (' + Number(opts.kmVeiculo) + '). Atualize o veículo.');
        if (opts.kmVeiculo && primeiro && primeiro.kmIni > Number(opts.kmVeiculo)) alertasGerais.push('O KM inicial da folha é maior que o KM atual cadastrado do veículo.');
        return { linhas: out, alertasGerais,
            totais: { preenchidas: out.filter(r => r.estado !== 'vazia').length, validas, comErro: out.filter(r => r.estado === 'erro').length, incompletas: out.filter(r => r.estado === 'incompleta').length,
                kmTotal: arred(kmTotal), kmSaltos: arred(saltos), kmSobreposto: arred(sobrep), kmOdometro: odoDif, diasComKm: dias.size,
                mediaPorLinha: validas ? arred(kmTotal / validas) : null, mediaPorDia: dias.size ? arred(kmTotal / dias.size) : null,
                maior: maior ? { n: maior.n, rodado: maior.rodado } : null, menor: menor ? { n: menor.n, rodado: menor.rodado } : null,
                kmInicial: primeiro ? primeiro.kmIni : null, kmFinal: ultimo ? ultimo.kmFim : null },
            porDia: Object.keys(porDia).sort().map(d => ({ data: d, km: porDia[d] })), porRef: Object.entries(porRef).map(([ref, km]) => ({ ref, km })).sort((a, b) => b.km - a.km) };
    };
    const csvCel = v => { const s = String(v == null ? '' : v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const dec = n => n === null || n === undefined ? '' : String(n).replace('.', ',');
    K.csv = (res, cab) => ['﻿' + (cab || 'Folha de KM'), ['Linha', 'Data', 'Referência', 'KM saída', 'KM chegada', 'KM rodado', 'Salto', 'Observações'].join(';')]
        .concat(res.linhas.filter(r => r.estado !== 'vazia').map(r => [r.n, r.data || '', r.ref || '', dec(r.kmIni), dec(r.kmFim), dec(r.rodado), dec(r.salto), r.erros.concat(r.alertas).join(' | ')].map(csvCel).join(';')))
        .concat(['', ['TOTAL', '', '', '', '', dec(res.totais.kmTotal), dec(res.totais.kmSaltos), ''].join(';')]).join('\r\n');
    return K;
});
