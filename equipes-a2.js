// EQUIPES › IMAGEM: folha A2 deitada (594 × 420 mm) para imprimir, desenhada em milímetros num canvas.
// A situação do dia e a bandeira de atenção ficam de fora de propósito: são dados pessoais, e a folha vai para a parede.
const EA = { L: 594, A: 420, MARGEM: 10, TOPO: 37, VAO: 5, CAB: 1.22, CARTAO: 19, COLUNA: 91.5 }; // CAB: altura do título da equipe, em cartões; CARTAO e COLUNA: medidas em que a letra sai no tamanho normal
const EA_TC = { CLT: ["CLT", "#1e40af", "#dbeafe"], DIARIA: ["DIÁRIA", "#92400e", "#fef3c7"], TERCERIZADO: ["TERCEIRIZADO", "#5b21b6", "#ede9fe"] };
const eaTc = tc => EA_TC[tc] || [tc, "#374151", "#e5e7eb"];

// Distribui as equipes em colunas de altura parecida e escolhe a quantidade de colunas que deixa a letra maior
// shortcut: uma equipe não é dividida entre colunas; se alguma passar de umas 35 pessoas a letra fica pequena, e aí vale dividir
function eaColunas(equipes) {
  const alt = e => e.pessoas.length + EA.CAB, ordem = (a, b) => (a.nome === "") - (b.nome === "") || a.nome.localeCompare(b.nome, "pt-BR");
  const montar = n => {
    const cols = Array.from({ length: n }, () => ({ h: 0, equipes: [] }));
    [...equipes].sort((a, b) => b.pessoas.length - a.pessoas.length || ordem(a, b)).forEach(e => { const c = cols.reduce((m, x) => (x.h < m.h ? x : m)); c.equipes.push(e); c.h += alt(e); });
    const cheias = cols.filter(c => c.equipes.length).map(c => ({ ...c, equipes: [...c.equipes].sort(ordem) })).sort((a, b) => ordem(a.equipes[0], b.equipes[0]));
    const u = Math.min(EA.CARTAO * 1.1, (EA.A - EA.MARGEM - EA.TOPO) / Math.max(...cheias.map(c => c.h))), larg = (EA.L - 2 * EA.MARGEM - EA.VAO * (n - 1)) / n;
    return { colunas: cheias.map(c => c.equipes), u, larg, k: Math.min(u / EA.CARTAO, larg / EA.COLUNA, 1.1) };
  };
  return [3, 4, 5, 6, 7, 8, 9, 10].map(montar).reduce((m, x) => (x.k > m.k + 1e-9 ? x : m));
}
// quebra em até `max` linhas; o que não couber termina em reticências
function eaLinhas(g, texto, larg, max) {
  const cabe = t => g.measureText(t).width <= larg, corta = t => { while (t && !cabe(t + "…")) t = t.slice(0, -1); return t.trimEnd() + "…"; };
  const linhas = []; let resto = String(texto || "").trim().split(/\s+/);
  while (resto.length && linhas.length < max) {
    let n = 1; while (n < resto.length && cabe(resto.slice(0, n + 1).join(" "))) n++;
    const ultima = linhas.length === max - 1, t = (ultima ? resto : resto.slice(0, n)).join(" ");
    linhas.push(cabe(t) ? t : corta(t)); resto = ultima ? [] : resto.slice(n);
  }
  return linhas;
}
function eaDesenhar(dpi, equipes, logo, data) {
  const pxmm = dpi / 25.4, cv = Object.assign(document.createElement("canvas"), { width: Math.round(EA.L * pxmm), height: Math.round(EA.A * pxmm) }), g = cv.getContext("2d");
  g.scale(pxmm, pxmm); g.textBaseline = "middle";
  const ret = (x, y, w, a, cor, raio = 0, borda = "") => { g.beginPath(); raio && g.roundRect ? g.roundRect(x, y, w, a, raio) : g.rect(x, y, w, a); g.fillStyle = cor; g.fill(); if (borda) { g.strokeStyle = borda; g.lineWidth = .3; g.stroke(); } };
  const fonte = (mm, peso = 400) => { g.font = `${peso} ${mm}px "Segoe UI", Roboto, Arial, sans-serif`; };
  const txt = (t, x, y, cor, lado = "left") => { g.fillStyle = cor; g.textAlign = lado; g.fillText(t, x, y); };
  const azul = "#1f4e8c", M = EA.MARGEM, pessoas = equipes.flatMap(e => e.pessoas), nEq = equipes.filter(e => e.nome).length;
  ret(0, 0, EA.L, EA.A, "#fff");
  if (logo) g.drawImage(logo, M, M, 17, 17);
  fonte(14, 700); txt("Equipes", M + (logo ? 23 : 0), M + 9, azul);
  fonte(6, 700); txt(`${pessoas.length} pessoas ativas · ${nEq} equipes`, EA.L - M, M + 5, "#1f2933", "right");
  const porTc = Object.entries(pessoas.reduce((m, p) => ({ ...m, [p.tc]: (m[p.tc] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([tc, n]) => (eaTc(tc)[0] || "SEM TC") + ": " + n);
  fonte(5); txt([...porTc, "Situação em " + data].join(" · "), EA.L - M, M + 13, "#1f2933", "right");
  ret(M, M + 20.8, EA.L - 2 * M, 1.2, azul);
  const { colunas, u, larg, k } = eaColunas(equipes);
  colunas.forEach((col, i) => {
    const x = M + i * (larg + EA.VAO); let y = EA.TOPO;
    col.forEach(e => {
      const alt = u * (e.pessoas.length + EA.CAB - .2), cab = u * .82;
      ret(x, y, larg, alt, "#eef2f7", 2.5, "#c3cfdd"); ret(x, y, larg, cab, azul, 2.5); ret(x, y + cab / 2, larg, cab / 2, azul);
      fonte(6.4 * k, 700); const n = String(e.pessoas.length), nl = g.measureText(n).width; txt(n, x + larg - 4, y + cab / 2, "#fff", "right");
      fonte(7.4 * k, 700); txt(eaLinhas(g, e.nome || "Sem equipe", larg - 12 - nl, 1)[0], x + 4, y + cab / 2, "#fff");
      e.pessoas.forEach((p, j) => eaCartao(p, x + 2, y + u * (.94 + j), larg - 4, u * .93));
      y += alt + u * .2;
    });
  });
  function eaCartao(p, x, y, w, a) {
    ret(x, y, w, a, "#fff", 1.5, "#cbd5e1"); ret(x, y, 1.4, a, azul, .7);
    const dentro = w - 7.4, [rotulo, cor, fundo] = eaTc(p.tc), ln = 4.75 * k, lf = 3.55 * k;
    fonte(3 * k, 700); const selo = rotulo ? g.measureText(rotulo).width + 3 * k : 0;
    fonte(4.45 * k, 700); const nome = eaLinhas(g, p.nome, dentro, 2);
    fonte(3.25 * k); const func = eaLinhas(g, p.funcao, dentro - selo - 1.5, 2), altF = Math.max(lf * func.length, rotulo ? lf : 0);
    const y0 = y + (a - ln * nome.length - altF - .7 * k) / 2, yF = y0 + ln * nome.length + .7 * k;
    fonte(4.45 * k, 700); nome.forEach((t, i) => txt(t, x + 4.4, y0 + ln * (i + .5), "#1f2933"));
    fonte(3.25 * k); func.forEach((t, i) => txt(t, x + 4.4, yF + lf * (i + .5), "#475569"));
    if (!rotulo) return;
    ret(x + w - 3 - selo, yF + altF / 2 - 2.1 * k, selo, 4.2 * k, fundo, 2 * k); fonte(3 * k, 700); txt(rotulo, x + w - 3 - selo / 2, yF + altF / 2 + .1 * k, cor, "center");
  }
  return cv;
}
// grava a resolução no PNG (bloco pHYs logo após o cabeçalho), para a impressora reconhecer o tamanho A2
async function eaComDpi(blob, dpi) {
  const b = new Uint8Array(await blob.arrayBuffer()), bloco = new Uint8Array(21), v = new DataView(bloco.buffer), porMetro = Math.round(dpi / .0254);
  v.setUint32(0, 9); bloco.set([112, 72, 89, 115], 4); v.setUint32(8, porMetro); v.setUint32(12, porMetro); bloco[16] = 1; let c = -1; for (const x of bloco.subarray(4, 17)) { c ^= x; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); }
  v.setUint32(17, ~c >>> 0);
  return new Blob([b.subarray(0, 33), bloco, b.subarray(33)], { type: "image/png" });
}
async function eaGerar(equipes, logo, data) {
  for (const dpi of [300, 200]) { // celular pode não aguentar 300 dpi: o canvas volta em branco ou nulo
    const cv = eaDesenhar(dpi, equipes, logo, data), ok = cv.getContext("2d").getImageData(cv.width - 9, cv.height - 9, 1, 1).data[3] === 255;
    const blob = ok && await new Promise(r => cv.toBlob(r, "image/png"));
    cv.width = cv.height = 0; // devolve a memória já
    if (blob) return eaComDpi(blob, dpi);
  }
  throw new Error("Este aparelho não conseguiu gerar a folha A2. Tente pelo computador.");
}
