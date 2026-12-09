// Mapa da frota em vista isométrica, como ilustração vetorial (carros chanfrados, vidros escuros, rodas com aro, sombras suaves). Só representativo.
// Mundo em unidades: tela x = (wx - wy), y = (wx + wy) / 2 - wz. Tudo é desenhado em vetor na resolução do aparelho (K = S x devicePixelRatio).
// Lotes temáticos: pátio, oficina, fábrica de pré-fabricados (RB), locação de formas e escoramento (Aquasolis), obra em campo aberto (Vale Verde), obra comum.
// Uso: const m = mapaFrota(canvas, { locais: [{nome, tipo: "patio"|"obra"|"oficina", veiculos: [{id, rotulo, placa, tipo, cor, reboque}]}], aoSelecionar });
//      m.repetir(); m.selecionar(id); m.parar();   mapaFrota.tipo(categoria, texto); mapaFrota.cor(nome, semente)
(function () {
  const LT = 112, RD = 18, PASSO = LT + RD, S = 2, PAD = 24, TOPO = 90, VAGA = 26, GAP = 34; // GAP: avenida entre a área interna e as obras externas // lote, rua, escala (px CSS por unidade), margens, vaga
  const K = S * Math.min(2, window.devicePixelRatio || 1); // pixels do canvas por unidade
  const reduzir = matchMedia("(prefers-reduced-motion: reduce)");
  const hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const mistura = (hex, alvo, f) => "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * (1 - f) + alvo * f).toString(16).padStart(2, "0")).join("");
  const normal = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[—–]/g, "-").toUpperCase();
  const proj = (x, y, z) => [x - y, (x + y) / 2 - z];

  // ---------- cores das faces (luz de cima e da esquerda) ----------
  const VIDRO = { topo: "#1c2331", esq: "#2e3a50", dir: "#222b3c", tras: "#3a4760", linha: "#141a25" };
  const FIXAS = { m: "#3a3d45", G: "#6c7078", g: "#aeb3bb", y: "#f5c23a", s: "#f4f5f7", x: "#d5d6d2", c: "#e6e8ee", farol: "#fbfcff", lanterna: "#e0343c" };
  const cachePal = new Map();
  function paleta(c) {
    if (c === "v") return VIDRO;
    if (typeof c === "object") return { tras: c.topo, linha: mistura(c.dir, 0, 0.25), ...c };
    const hex = FIXAS[c] || c;
    if (!cachePal.has(hex)) cachePal.set(hex, { topo: mistura(hex, 255, 0.3), esq: hex, dir: mistura(hex, 0, 0.2), tras: mistura(hex, 255, 0.12), linha: mistura(hex, 0, 0.35) });
    return cachePal.get(hex);
  }

  // ---------- geometria -> operações de desenho (pontos já projetados) ----------
  // caixa: [x, y, z, dx, dy, dz, cor, chanfro]; chanfro = número ou {x0, x1, y0, y1}: o topo encolhe e as faces ficam inclinadas
  function opsCaixa(ops, b) {
    const [x, y, z, dx, dy, dz, c, ch] = b, i = typeof ch === "number" ? { x0: ch, x1: ch, y0: ch, y1: ch } : ch || {}, zt = z + dz, cor = paleta(c);
    const B = [proj(x, y, z), proj(x + dx, y, z), proj(x + dx, y + dy, z), proj(x, y + dy, z)];
    const tx0 = x + (i.x0 || 0), tx1 = x + dx - (i.x1 || 0), ty0 = y + (i.y0 || 0), ty1 = y + dy - (i.y1 || 0);
    const T = [proj(tx0, ty0, zt), proj(tx1, ty0, zt), proj(tx1, ty1, zt), proj(tx0, ty1, zt)];
    // faces de trás primeiro: num sólido convexo as da frente cobrem o que não aparece
    ops.push({ poly: [B[0], B[3], T[3], T[0]], fill: cor.tras }, { poly: [B[0], B[1], T[1], T[0]], fill: cor.tras },
      { poly: [B[1], B[2], T[2], T[1]], fill: cor.dir }, { poly: [B[3], B[2], T[2], T[3]], fill: cor.esq }, { poly: T, fill: cor.topo, linha: cor.linha });
  }
  // roda: disco vertical; eixo = direção do comprimento do veículo; fora = deslocamento da face externa (0 = roda escondida)
  function opsRoda(ops, cx, cy, r, eixo, fora) {
    const anel = (k, d) => Array.from({ length: 20 }, (_, n) => { const s = n / 20 * 2 * Math.PI, a = k * Math.cos(s), z = r + k * Math.sin(s);
      return eixo === "x" ? proj(cx + a, cy + d, z) : proj(cx + d, cy + a, z); });
    ops.push({ poly: anel(r, 0), fill: "#1d2026" });
    if (!fora) return;
    ops.push({ poly: anel(r, fora), fill: "#2a2e36" }, { poly: anel(r * 0.6, fora), fill: "#cdd2da" }, { poly: anel(r * 0.42, fora), fill: "#9aa1ab" }, { poly: anel(r * 0.16, fora), fill: "#e8ebf0" });
  }
  // copa de árvore: esfera (círculo com degradê)
  const opsCopa = (ops, x, y, z, r, c1, c2) => { const [px, py] = proj(x, y, z); ops.push({ circ: [px, py, r], cores: [c1 || "#a8dc8a", c2 || "#4c9a55"] }); };
  // sombra suave de uma caixa no chão (luz vinda da esquerda: a sombra cai para a direita da tela)
  function opsSombra(ops, x, y, dx, dy, h, a) {
    const s = h * 0.4, pts = [[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy]].flatMap(([u, v]) => [proj(u, v, 0), proj(u + s, v - s, 0)]);
    ops.push({ poly: casca(pts), fill: `rgba(40,55,80,${a || 0.12})` });
  }
  function casca(p) { // envoltória convexa (cadeia monótona)
    p = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    p.forEach(q => { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); });
    [...p].reverse().forEach(q => { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); });
    return lo.slice(0, -1).concat(hi.slice(0, -1));
  }
  // desenha as operações num canvas próprio; {cv, ax, ay, w, h}: ax, ay = posição da origem do mundo dentro dele, em unidades
  function renderizar(ops) {
    let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
    const usa = (x, y, r = 0) => { mx = Math.min(mx, x - r); my = Math.min(my, y - r); Mx = Math.max(Mx, x + r); My = Math.max(My, y + r); };
    ops.forEach(o => (o.poly ? o.poly.forEach(p => usa(p[0], p[1])) : usa(o.circ[0], o.circ[1], o.circ[2])));
    const w = Mx - mx + 4, h = My - my + 4, cv = document.createElement("canvas"); cv.width = Math.ceil(w * K); cv.height = Math.ceil(h * K);
    const ctx = cv.getContext("2d"), ax = -mx + 2, ay = -my + 2;
    ctx.scale(K, K); ctx.translate(ax, ay); ctx.lineJoin = "round";
    ops.forEach(o => {
      if (o.circ) {
        const [x, y, r] = o.circ, g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, o.cores[0]); g.addColorStop(1, o.cores[1]);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = g; ctx.fill(); return;
      }
      ctx.beginPath(); o.poly.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fillStyle = o.fill; ctx.fill();
      if (!o.fill.startsWith("rgba")) { ctx.strokeStyle = o.linha || o.fill; ctx.lineWidth = o.linha ? 0.3 : 0.2; ctx.stroke(); } // fecha as frestas entre faces
    });
    return { cv, ax, ay, w, h };
  }
  const chave = b => (b.copa ? b.copa[0] + b.copa[1] + b.copa[2] * 0.3 : b[0] + b[3] / 2 + b[1] + b[4] / 2 + b[2] * 0.3);
  // grupo de objetos do cenário (caixas e copas), com sombra
  function grupo(itens) {
    const ops = [];
    itens.filter(b => !b.copa && b[2] < 0.5 && b[5] > 2).forEach(b => opsSombra(ops, b[0], b[1], b[3], b[4], b[5]));
    itens.filter(b => b.copa).forEach(b => opsSombra(ops, b.copa[0] - b.copa[3] * 0.6, b.copa[1] - b.copa[3] * 0.6, b.copa[3] * 1.2, b.copa[3] * 1.2, b.copa[2], 0.1));
    [...itens].sort((a, b) => chave(a) - chave(b)).forEach(b => (b.copa ? opsCopa(ops, ...b.copa) : opsCaixa(ops, b)));
    return renderizar(ops);
  }

  // ---------- veículos em coordenadas locais [l (frente = +l), w, z, L, W, H, cor, chanfro] ----------
  // b carroceria, v vidro, m preto, G cinza escuro, g cinza, y amarelo, s branco, x concreto, c cromado
  function carro(L, W, h, c0, c1, hc, tras, para, extra) {
    return [[0, 0, 1.3, L, W, h, "b", { x0: 0.7, x1: 1.3, y0: 0.45, y1: 0.45 }],
      [c0, 0.55, 1.3 + h, c1 - c0, W - 1.1, hc, "v", { x0: tras, x1: para, y0: 0.85, y1: 0.85 }],
      [L - 0.4, 0.7, 2.9, 0.45, 1.9, 0.9, "farol"], [L - 0.4, W - 2.6, 2.9, 0.45, 1.9, 0.9, "farol"],
      [-0.05, 0.6, 3.1, 0.4, 1.7, 0.7, "lanterna"], [-0.05, W - 2.3, 3.1, 0.4, 1.7, 0.7, "lanterna"], ...(extra || [])];
  }
  const V = {
    mini: { L: 16, W: 9, r: 1.8, rodas: [3, 12.6], c: carro(16, 9, 3.1, 2.6, 13.4, 3.4, 2.2, 3.2) },
    compacto: { L: 19, W: 9, r: 1.9, rodas: [3.5, 15], c: carro(19, 9, 3.1, 4.2, 15.6, 3.2, 2.4, 3.6) },
    hatch: { L: 20, W: 9.2, r: 1.9, rodas: [3.6, 16], c: carro(20, 9.2, 3.2, 3.4, 16.2, 3.3, 1.5, 3.8) },
    sedan: { L: 23, W: 9.5, r: 1.9, rodas: [4, 18.6], c: carro(23, 9.5, 3.1, 6, 17.8, 3.2, 3, 3.8) },
    suv: { L: 22, W: 10, r: 2.2, rodas: [4, 17.6], c: carro(22, 10, 4.2, 3.4, 18.4, 3.5, 1.4, 3.4) },
    pickup: { L: 24, W: 10, r: 2.2, rodas: [4.5, 19], c: carro(24, 10, 3.9, 12.4, 20.6, 3.4, 0.5, 3, [[1.2, 1.3, 5.15, 10.4, 7.4, 0.12, "m"]]) },
    van: { L: 22, W: 10, r: 2, rodas: [4, 17.5], c: [[0, 0, 1.3, 22, 10, 8.6, "b", { x0: 0.3, x1: 3.4, y0: 0.5, y1: 0.5 }], [17.2, 0.6, 5.8, 1.6, 8.8, 3.2, "v"],
      [1.5, 9.6, 5.6, 13.5, 0.5, 2.6, "v"], [21.6, 0.8, 2.9, 0.45, 1.9, 0.9, "farol"], [21.6, 7.3, 2.9, 0.45, 1.9, 0.9, "farol"], [-0.05, 0.6, 3.1, 0.4, 1.7, 0.8, "lanterna"], [-0.05, 7.7, 3.1, 0.4, 1.7, 0.8, "lanterna"]] },
    caminhao: { L: 30, W: 11, r: 2.4, rodas: [4, 9, 25], c: [[0, 1, 1.5, 30, 9, 2, "G"], [0, 0, 3.5, 22, 11, 12, "s", 0.2], [23, 0, 1.5, 7, 11, 9, "b", { x1: 0.8, y0: 0.3, y1: 0.3 }], [26, 0.4, 6.3, 3.4, 10.2, 3.6, "v", { x1: 1.2 }]] },
    cavalo: { L: 22, W: 11, r: 2.4, rodas: [3, 8, 18], c: [[0, 1, 1.5, 22, 9, 2, "G"], [2, 2, 3.5, 7, 7, 1, "c"], [12, 0, 1.5, 10, 11, 11, "b", { x0: 0.3, x1: 0.8, y0: 0.3, y1: 0.3 }], [17.5, 0.4, 7, 3.8, 10.2, 4, "v", { x1: 1.2 }], [11, 0.5, 1.5, 1, 1, 13, "g"]] },
    carreta: { L: 30, W: 11, r: 2.4, rodas: [3.5, 8.5, 13.5], c: [[0, 0, 3.5, 30, 11, 1.5, "G"], [2, 2, 5, 26, 7, 3, "x", 0.3]] },
    munck: { L: 30, W: 11, r: 2.4, rodas: [4, 9, 25], c: [[0, 1, 1.5, 30, 9, 2, "G"], [0, 0, 3.5, 20, 11, 1.5, "g"], [23, 0, 1.5, 7, 11, 9, "b", { x1: 0.8, y0: 0.3, y1: 0.3 }], [26, 0.4, 6.3, 3.4, 10.2, 3.6, "v", { x1: 1.2 }], [20, 4, 3.5, 2.5, 3, 8, "y"], [2, 4, 9.5, 19, 3, 2, "y"], [2, 4.5, 6, 2, 2, 3.5, "G"]] },
    guindaste: { L: 32, W: 11, r: 2.4, rodas: [4, 9, 15, 26], c: [[0, 0, 1.5, 32, 11, 3.5, "G"], [26, 0, 5, 6, 5, 5, "b"], [26.5, 0.3, 7, 4.5, 4.4, 2.6, "v"], [8, 1, 5, 12, 9, 5, "y", 0.4], [4, 1.5, 5, 4, 8, 4, "G"],
      ...Array.from({ length: 9 }, (_, i) => [14 - i * 2.6, 4, 10 + i * 2.4, 3.5, 3, 2.5, "y"])] },
    empilhadeira: { L: 18, W: 8, r: 1.8, rodas: [3, 8.5], c: [[0, 0, 1.3, 10, 8, 4, "y", 0.4], [3, 2, 5.3, 3, 4, 2, "m"], [2, 0, 5.3, 1, 1, 7, "G"], [2, 7, 5.3, 1, 1, 7, "G"], [8, 0, 5.3, 1, 1, 7, "G"], [8, 7, 5.3, 1, 1, 7, "G"],
      [2, 0, 12.3, 7, 8, 1, "G"], [10, 1, 0, 1, 6, 13, "g"], [11, 1.5, 0, 7, 1, 1, "G"], [11, 5.5, 0, 7, 1, 1, "G"]] },
    retro: { L: 30, W: 10, r: 2.6, rodas: [8, 17], c: [[4, 0, 1.5, 16, 10, 4.5, "y", 0.4], [8, 1, 6, 7, 8, 6, "v", 0.3], [20, 0, 0, 5, 10, 4, "g"], [1, 4, 6, 3, 2.5, 8, "y"], [-2, 4, 12, 5, 2.5, 2, "y"], [-3, 4, 3, 2, 2.5, 9, "y"], [-5, 3.5, 0, 4, 3.5, 3, "g"]] },
  };
  // forma composta (cavalo + carreta engatada atrás) em coordenadas locais com l >= 0
  function forma(tipo, reboque) {
    const s = V[tipo] || V.compacto;
    if (!reboque || !V[reboque]) return s;
    const r = V[reboque], d = r.L - 6;
    return { L: s.L + d, W: Math.max(s.W, r.W), r: s.r, rodas: [...r.rodas, ...s.rodas.map(l => l + d)], c: [...r.c, ...s.c.map(b => [b[0] + d, ...b.slice(1)])] };
  }
  const cacheV = new Map();
  // dir: 0 = +x, 1 = +y, 2 = -x, 3 = -y. Âncora no centro da base
  function veiculo(tipo, cor, reboque, dir) {
    const k = [tipo, cor, reboque, dir].join("|");
    if (cacheV.has(k)) return cacheV.get(k);
    const f = forma(tipo, reboque), { L, W } = f;
    const pt = (l, w) => [[l - L / 2, w - W / 2], [W / 2 - w, l - L / 2], [L / 2 - l, W / 2 - w], [w - W / 2, L / 2 - l]][dir];
    const caixa = ([l, w, z, a, b, h, c, ch]) => {
      const [x1, y1] = pt(l, w), [x2, y2] = pt(l + a, w + b), i = typeof ch === "number" ? { x0: ch, x1: ch, y0: ch, y1: ch } : ch || {};
      const ins = [i, { x0: i.y1, x1: i.y0, y0: i.x0, y1: i.x1 }, { x0: i.x1, x1: i.x0, y0: i.y1, y1: i.y0 }, { x0: i.y0, x1: i.y1, y0: i.x1, y1: i.x0 }][dir];
      return [Math.min(x1, x2), Math.min(y1, y2), z, Math.abs(x2 - x1), Math.abs(y2 - y1), h, c === "b" ? cor : c, ins];
    };
    const ops = [], eixo = dir % 2 ? "y" : "x";
    const pe = dir % 2 ? [-W / 2 - 1, -L / 2 - 0.5, W + 2, L + 1] : [-L / 2 - 0.5, -W / 2 - 1, L + 1, W + 2];
    opsSombra(ops, ...pe, 3, 0.22);
    const rodas = f.rodas.flatMap(l => [0, W].map(w => { const [x, y] = pt(l, w); return { x, y, perto: x + y > 0 }; }));
    const sinal = dir % 2 ? 1 : 1, fora = 0.7 * sinal;
    rodas.filter(r => !r.perto).forEach(r => opsRoda(ops, r.x, r.y, f.r, eixo, 0));
    f.c.map(caixa).sort((a, b) => chave(a) - chave(b)).forEach(b => opsCaixa(ops, b));
    rodas.filter(r => r.perto).forEach(r => opsRoda(ops, r.x, r.y, f.r, eixo, fora));
    const r = { ...renderizar(ops), L, W };
    cacheV.set(k, r);
    return r;
  }

  // ---------- cenário por tema, em coordenadas do lote ----------
  const tema = loc => (loc.tipo !== "obra" ? loc.tipo : /AQUASOLIS/.test(normal(loc.nome)) ? "formas" : /^RB\b/.test(normal(loc.nome)) ? "fabrica" : /VALE VERDE/.test(normal(loc.nome)) ? "campo" : "obra");
  const PISO = { patio: "#f2f3f5", fabrica: "#eceef1", formas: "#f0ece4", campo: "#ecdcbd", oficina: "#e6e8ec", obra: "#efe2c8" };
  const PAREDE = { topo: "#fdfcf9", esq: "#f6f2ea", dir: "#e2dccf" };
  function predio(x, y, dx, dy, dz, telhado) {
    const cx = [[x, y, 0, dx, dy, dz, PAREDE], [x - 1, y - 1, dz, dx + 2, dy + 2, 2.5, telhado, 0.6]];
    for (let jx = x + 4; jx + 6 <= x + dx - 3; jx += 10) cx.push([jx, y + dy, dz * 0.42, 6, 0.4, dz * 0.36, { topo: "#d8ecfa", esq: "#9cc6e6", dir: "#6f9cc4" }]);
    cx.push([x + dx, y + 4, 0, 0.4, 9, dz * 0.62, { topo: "#8a6448", esq: "#8a6448", dir: "#7a5638" }]); // porta na face +x
    return cx;
  }
  const arvore = (x, y, r = 5) => [[x - 0.8, y - 0.8, 0, 1.6, 1.6, 6, "#8a6040"], { copa: [x, y, 6 + r * 0.8, r] }];
  const vigas = (x, y, n, comp) => Array.from({ length: n }, (_, i) => [x, y + i * 0.5, i * 3, comp, 4, 3, "#d6d7d2", 0.3]);
  function objetosDoLote(loc, x, y) {
    const tm = tema(loc);
    if (tm === "patio") return [predio(x + 8, y + 8, 44, 30, 16, "#e8783c"), [[x + 64, y + 22, 0, 6, 5, 11, "#e04838", 0.3], [x + 63, y + 21, 11, 8, 7, 1.5, "#f4f4f0"]], [...arvore(x + 88, y + 12, 6), ...arvore(x + 100, y + 32, 5)]];
    if (tm === "fabrica") return [predio(x + 6, y + 6, 54, 34, 20, "#9aa6b4"),
      [[x + 68, y + 10, 0, 3, 3, 30, "#f5c23a"], [x + 100, y + 10, 0, 3, 3, 30, "#f5c23a"], [x + 68, y + 46, 0, 3, 3, 30, "#f5c23a"], [x + 100, y + 46, 0, 3, 3, 30, "#f5c23a"],
        [x + 68, y + 10, 30, 3, 39, 3, "#f5c23a"], [x + 100, y + 10, 30, 3, 39, 3, "#f5c23a"], [x + 70, y + 26, 31, 31, 5, 2, "#e0a820"]],
      vigas(x + 72, y + 16, 3, 26), [[x + 72, y + 36, 0, 26, 12, 2, "#d6d7d2"], [x + 76, y + 38, 2, 2, 8, 4, "#c6c7c2"], [x + 92, y + 38, 2, 2, 8, 4, "#c6c7c2"]]];
    if (tm === "formas") return [predio(x + 6, y + 6, 46, 32, 16, "#3c7ed0"),
      [0, 14, 28].map(d => [[x + 62 + d, y + 8, 0, 2, 2, 28, "#f08030"], [x + 70 + d, y + 8, 0, 2, 2, 28, "#f08030"], [x + 62 + d, y + 16, 0, 2, 2, 28, "#f08030"], [x + 70 + d, y + 16, 0, 2, 2, 28, "#f08030"],
        ...[7, 14, 21, 28].map(h => [x + 62 + d, y + 8, h, 10, 10, 1, "#e8a040"])]).flat(),
      Array.from({ length: 5 }, (_, i) => [x + 64, y + 34, i * 2, 22, 14, 2, i % 2 ? "#7894b8" : "#88a4c8"]),
      Array.from({ length: 4 }, (_, i) => [x + 92, y + 34 + i * 2.5, 0, 18, 1.5, 1.5, "#b8bcc4"])];
    if (tm === "campo") return [
      [[x + 6, y + 6, 0, 26, 12, 12, "#f4f4ee"], [x + 6, y + 20, 0, 26, 12, 12, "#4ca864"]],
      [...[0, 20, 40].map(d => [x + 44 + d, y + 18, 0, 4, 4, 22, "#d6d7d2"]), [x + 42, y + 17, 22, 48, 6, 4, "#d6d7d2"], ...[0, 20, 40].map(d => [x + 44 + d, y + 34, 0, 4, 4, 22, "#d6d7d2"]), [x + 42, y + 33, 22, 48, 6, 4, "#d6d7d2"]],
      [[x + 92, y + 40, 0, 18, 14, 3, "#3a3a44"], [x + 94, y + 42, 3, 14, 10, 8, "#e04838", 0.4], [x + 106, y + 44, 6, 4, 5, 4, "v"],
        ...Array.from({ length: 10 }, (_, i) => [x + 92 - i * 3, y + 45, 11 + i * 3, 3, 3, 3, "#f5c23a"])]];
    if (tm === "oficina") return [predio(x + 6, y + 6, 50, 32, 16, "#e05040"), [0, 7, 14].map(d => [x + 70 + d, y + 30, 0, 5, 5, 8, d === 7 ? "#3068d0" : "#d84838", 0.3]),
      [0, 1, 2].map(i => [x + 90, y + 14, i * 2.5, 9, 9, 2.4, "#34343c", 1])];
    return [[[x + 8, y + 20, 0, 26, 12, 12, "#3c7ed0"]], [[x + 90, y + 10, 0, 4, 4, 44, "#f5c23a"], [x + 56, y + 11, 44, 56, 2, 3, "#f5c23a"], [x + 58, y + 10, 40, 6, 4, 4, "#7c7c84"]], vigas(x + 44, y + 40, 3, 30)];
  }

  // ---------- disposição ----------
  // áreas: "interna" (RB e oficina), "grupo" (empresas do grupo na mesma cidade, com o pátio) e "externa" (obras de clientes); avenida entre elas
  const zonaDe = loc => loc.zona || (loc.tipo === "obra" ? "externa" : "interna");
  function layout(locais) {
    const n = locais.length, cols = Math.max(1, Math.ceil(Math.sqrt(n))), zonas = []; let y = 0;
    ["interna", "grupo", "externa"].forEach(nome => {
      const k = locais.filter(l => zonaDe(l) === nome).length;
      if (!k) return;
      if (zonas.length) y += GAP;
      const rows = Math.ceil(k / cols); zonas.push({ nome, y0: y, rows, n: k }); y += rows * PASSO + RD;
    });
    const X = cols * PASSO + RD, Y = y;
    return { cols, zonas, X, Y, W: X + Y + 2 * PAD, H: (X + Y) / 2 + TOPO + PAD, ox: Y + PAD, oy: TOPO };
  }
  const loteEm = (L, z, i) => ({ x: RD + (i % L.cols) * PASSO, y: L.zonas[z].y0 + RD + Math.floor(i / L.cols) * PASSO });
  function lotesDe(L, locais) { const cont = {}; return locais.map(loc => { const z = L.zonas.findIndex(q => q.nome === zonaDe(loc)); cont[z] = (cont[z] || 0) + 1; return loteEm(L, z, cont[z] - 1); }); }
  // âncora do veículo = centro no chão. Portão: rua da frente (+y) do lote, perto do canto +x; dentro, sobe pelo corredor e vira para a vaga.
  const portao = l => ({ x: l.x + LT - 8, y: l.y + LT + RD / 2 });
  const FILAS = [72, 95], VAGAS_FILA = Math.floor((LT - 20) / VAGA);
  function vagas(l, fs) { // vagas demarcadas de VAGA unidades; veículo longo ocupa mais de uma
    let f = 0, n = 0;
    return fs.map(fm => {
      const ocupa = Math.ceil((fm.L + 3) / VAGA);
      if (n + ocupa > VAGAS_FILA) { f++; n = 0; }
      if (f > 1 || ocupa > VAGAS_FILA) return null;
      const v = { x: l.x + 4 + (n + ocupa / 2) * VAGA, y: l.y + FILAS[f] }; n += ocupa; return v;
    });
  }
  function caminho(L, a0, b0, vg) {
    const a = portao(a0), b = portao(b0), pts = [a];
    if (a.y !== b.y) {
      let vx = RD / 2, melhor = Infinity;
      for (let c = 0; c <= L.cols; c++) { const x = RD / 2 + c * PASSO, d = Math.abs(x - a.x) + Math.abs(x - b.x); if (d < melhor) { melhor = d; vx = x; } }
      pts.push({ x: vx, y: a.y }, { x: vx, y: b.y });
    }
    pts.push(b, { x: b.x, y: vg.y }, vg);
    return pts;
  }
  function chao(L, locais, lotes) {
    const cv = document.createElement("canvas"); cv.width = Math.ceil(L.W * K); cv.height = Math.ceil(L.H * K);
    const ctx = cv.getContext("2d"), P = (x, y, z = 0) => [L.ox + x - y, L.oy + (x + y) / 2 - z];
    ctx.scale(K, K);
    const forma4 = (pts, cor, linha) => { ctx.beginPath(); pts.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = cor; ctx.fill(); if (linha) { ctx.strokeStyle = linha; ctx.lineWidth = 0.5; ctx.stroke(); } };
    const ret = (x, y, dx, dy, cor, linha) => forma4([P(x, y), P(x + dx, y), P(x + dx, y + dy), P(x, y + dy)], cor, linha);
    // espessura do terreno
    forma4([P(0, L.Y), P(L.X, L.Y), P(L.X, L.Y, -8), P(0, L.Y, -8)], "#b7d3a4");
    forma4([P(L.X, 0), P(L.X, L.Y), P(L.X, L.Y, -8), P(L.X, 0, -8)], "#a3c391");
    ret(0, 0, L.X, L.Y, "#d9eecb");
    L.zonas.forEach((z, zi) => {
      const alto = z.rows * PASSO + RD;
      const piso = { interna: ["#e3e8ee", "#8796a8"], grupo: ["#efeadf", "#b39a6e"] }[z.nome];
      if (piso) { // piso cercado de cada área
        ret(0, z.y0, L.X, alto, piso[0]);
        [[0, z.y0, L.X, 0.9], [0, z.y0 + alto - 0.9, L.X, 0.9], [0, z.y0, 0.9, alto], [L.X - 0.9, z.y0, 0.9, alto]].forEach(([x, y, dx, dy]) => ret(x, y, dx, dy, piso[1]));
      }
      for (let r = 0; r <= z.rows; r++) ret(0, z.y0 + r * PASSO, L.X, RD, "#d3d8df");
      for (let r = 0; r <= z.rows; r++) for (let x = 2; x < L.X - 4; x += 9) if ((x % PASSO) > RD + 2) ret(x, z.y0 + r * PASSO + RD / 2 - 0.3, 4.5, 0.6, "#ffffff");
      if (zi) { // avenida entre as áreas, com faixa dupla amarela
        const y = z.y0 - GAP;
        ret(0, y, L.X, GAP, "#c4cbd4");
        ret(0, y + GAP / 2 - 1, L.X, 0.6, "#f2c230"); ret(0, y + GAP / 2 + 0.4, L.X, 0.6, "#f2c230");
        for (let x = 2; x < L.X - 4; x += 9) { ret(x, y + GAP / 4, 4.5, 0.5, "#ffffff"); ret(x, y + GAP * 3 / 4, 4.5, 0.5, "#ffffff"); }
      }
    });
    for (let c = 0; c <= L.cols; c++) ret(c * PASSO, 0, RD, L.Y, "#d3d8df");
    for (let c = 0; c <= L.cols; c++) for (let y = 2; y < L.Y - 4; y += 9) ret(c * PASSO + RD / 2 - 0.3, y, 0.6, 4.5, "#ffffff");
    locais.forEach((loc, i) => {
      const l = lotes[i], tm = tema(loc);
      ret(l.x - 1.5, l.y - 1.5, LT + 3, LT + 3, "#e9ecf0"); // calçada
      ret(l.x, l.y, LT, LT, PISO[tm], "#c7cdd5");
      if (tm === "campo") return;
      FILAS.forEach(fy => { for (let n = 0; n <= VAGAS_FILA; n++) ret(l.x + 4 + n * VAGA - 0.35, l.y + fy - 9, 0.7, 18, "#c4cad3"); ret(l.x + 4, l.y + fy + 9, VAGAS_FILA * VAGA, 0.7, "#c4cad3"); });
    });
    return cv;
  }

  // ---------- etiquetas (px CSS) ----------
  function etiqueta(ctx, x, y, texto, { fundo = "#ffffff", cor = "#1f2933", borda = "#c9d1db", fonte = "600 11px system-ui, sans-serif", faixa } = {}) {
    ctx.font = fonte;
    const w = Math.ceil(ctx.measureText(texto).width) + 12, h = faixa ? 18 : 17, x0 = Math.round(x - w / 2), y0 = Math.round(y);
    ctx.fillStyle = "rgba(30,40,60,.18)"; ctx.beginPath(); ctx.roundRect(x0, y0 + 1.5, w, h, 4); ctx.fill();
    ctx.fillStyle = fundo; ctx.strokeStyle = borda; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 4); ctx.fill(); ctx.stroke();
    if (faixa) { ctx.save(); ctx.clip(); ctx.fillStyle = faixa; ctx.fillRect(x0, y0, w, 3.5); ctx.restore(); }
    ctx.fillStyle = cor; ctx.textBaseline = "middle"; ctx.fillText(texto, x0 + 6, y0 + h / 2 + (faixa ? 1.5 : 0.5));
    return { x0, y0, w, h };
  }

  // placa do Mercosul com o modelo em cima (ex.: "BYD Dolphin Mini" / "TCA7I61")
  function placa(ctx, x, y, modelo, num) {
    const m = String(modelo || "").slice(0, 22), fm = "600 9.5px system-ui, sans-serif", fp = "700 10px ui-monospace, Consolas, monospace";
    ctx.font = fm; const wm = m ? ctx.measureText(m).width : 0; ctx.font = fp; const wp = ctx.measureText(num).width;
    const w = Math.ceil(Math.max(wm, wp)) + 12, h = m ? 29 : 18, x0 = Math.round(x - w / 2), y0 = Math.round(y);
    ctx.fillStyle = "rgba(30,40,60,.18)"; ctx.beginPath(); ctx.roundRect(x0, y0 + 1.5, w, h, 4); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#c9d1db"; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 4); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.clip(); ctx.fillStyle = "#2a5fb8"; ctx.fillRect(x0, y0, w, 3.5); ctx.restore();
    ctx.textBaseline = "middle"; ctx.textAlign = "center";
    if (m) { ctx.font = fm; ctx.fillStyle = "#4a5563"; ctx.fillText(m, x, y0 + 10.5); }
    ctx.font = fp; ctx.fillStyle = "#1f2933"; ctx.fillText(num, x, y0 + h - 8);
    ctx.textAlign = "left";
    return { x0, y0, w, h };
  }

  window.mapaFrota = function (canvas, { locais, aoSelecionar }) {
    const ctx = canvas.getContext("2d"), caixaWrap = canvas.parentElement;
    let L, lotes, fundo, objetos, atores, t0, raf = 0, sel = null, arrastou = false;
    function montar() {
      L = layout(locais);
      canvas.width = Math.ceil(L.W * K); canvas.height = Math.ceil(L.H * K); canvas.style.width = L.W * S + "px"; canvas.style.height = L.H * S + "px";
      lotes = lotesDe(L, locais);
      fundo = chao(L, locais, lotes);
      objetos = [];
      const junta = itens => objetos.push({ r: grupo(itens), prof: Math.max(...itens.map(b => (b.copa ? b.copa[0] + b.copa[1] + b.copa[3] : b[0] + b[3] + b[1] + b[4]))) });
      locais.forEach((loc, i) => objetosDoLote(loc, lotes[i].x, lotes[i].y).forEach(junta));
      L.zonas.forEach((z, zi) => { for (let i = z.n; i < L.cols * z.rows; i++) { const l = loteEm(L, zi, i); [[24, 24, 7], [74, 34, 6], [42, 76, 6], [92, 86, 7], [20, 94, 5]].forEach(([a, b, r]) => junta(arvore(l.x + a, l.y + b, r))); } });
      atores = [];
      locais.forEach((loc, li) => {
        const fs = loc.veiculos.map(v => forma(v.tipo, v.reboque)), vs = vagas(lotes[li], fs);
        loc.mais = vs.filter(x => !x).length;
        loc.veiculos.forEach((v, vi) => {
          if (!vs[vi]) return;
          const pts = li === 0 ? [vs[vi]] : caminho(L, lotes[0], lotes[li], vs[vi]);
          atores.push({ v, pts, f: fs[vi], atraso: li === 0 ? 0 : atores.length * 200, fim: li === 0 ? 0 : 2 });
        });
      });
      t0 = performance.now() - (reduzir.matches ? 1e9 : 0);
      const p = lotes[0], [sx] = proj(p.x + LT / 2, p.y + LT / 2, 0); // começa mostrando o pátio
      caixaWrap.scrollLeft = (L.ox + sx) * S - caixaWrap.clientWidth / 2; caixaWrap.scrollTop = 0;
    }
    function pos(a, d) {
      let x = a.pts[0].x, y = a.pts[0].y, dir = a.fim;
      for (let i = 1; i < a.pts.length && d > 0; i++) {
        const p = a.pts[i - 1], q = a.pts[i], seg = Math.abs(q.x - p.x) + Math.abs(q.y - p.y), k = Math.min(1, d / seg);
        dir = q.x > p.x ? 0 : q.x < p.x ? 2 : q.y > p.y ? 1 : 3;
        x = p.x + (q.x - p.x) * k; y = p.y + (q.y - p.y) * k; d -= seg;
      }
      return { x, y, dir, andando: d < 0 };
    }
    function quadro(t) {
      raf = 0;
      if (!canvas.isConnected || canvas.offsetParent === null) return; // aba escondida: para (volta ao reabrir)
      ctx.setTransform(K, 0, 0, K, 0, 0); ctx.clearRect(0, 0, L.W, L.H); ctx.drawImage(fundo, 0, 0, L.W, L.H);
      let movendo = false;
      const ps = atores.map(a => { const dt = t - t0 - a.atraso; if (dt < 0) { movendo = true; return null; } const p = pos(a, dt * 0.07); if (p.andando) movendo = true; return { a, p }; }).filter(Boolean);
      const cena = [...objetos.map(o => ({ prof: o.prof, desenhar: () => ctx.drawImage(o.r.cv, L.ox - o.r.ax, L.oy - o.r.ay, o.r.w, o.r.h) })),
        ...ps.map(o => {
          const sp = veiculo(o.a.v.tipo, o.a.v.cor, o.a.v.reboque, o.p.dir), [sx, sy] = proj(o.p.x, o.p.y, 0), pula = o.p.andando && Math.floor(t / 140) % 2 ? 0.4 : 0;
          o.tela = { x: L.ox + sx, y: L.oy + sy, sp };
          const meio = (o.p.dir % 2 ? sp.W : sp.L) / 2;
          return { prof: o.p.x + o.p.y + meio, desenhar: () => ctx.drawImage(sp.cv, L.ox + sx - sp.ax, L.oy + sy - sp.ay - pula, sp.w, sp.h) };
        })];
      cena.sort((a, b) => a.prof - b.prof).forEach(o => o.desenhar());
      // nomes dos locais, placas e balão do escolhido (px CSS)
      ctx.setTransform(K / S, 0, 0, K / S, 0, 0);
      L.zonas.forEach(z => { const [sx, sy] = proj(0, z.y0 + 4, 0), [txt, cor] = { interna: ["RB", "#2a5fb8"], grupo: ["EMPRESAS DO GRUPO", "#9a6a1c"], externa: ["OBRAS EXTERNAS", "#2f8a4c"] }[z.nome];
        etiqueta(ctx, (L.ox + sx) * S - 70, (L.oy + sy) * S - 14, txt, { fundo: cor, cor: "#fff", borda: "transparent", fonte: "700 14px system-ui, sans-serif" }); });
      locais.forEach((loc, i) => { const l = lotes[i], [sx, sy] = proj(l.x + LT - 4, l.y + LT * 0.62, 0); etiqueta(ctx, (L.ox + sx) * S, (L.oy + sy) * S - 9, // nome no lado direito do lote, longe das vagas e do portão
 normal(loc.nome).replace(/^\d+-[A-Z]+-\d{4}\s*-\s*/, "").slice(0, 34) + (loc.mais ? "  +" + loc.mais : ""), { fundo: "#243142", cor: "#fff", borda: "#243142" }); });
      ps.forEach(o => { o.placa = placa(ctx, o.tela.x * S, (o.tela.y + 6) * S, o.a.v.modelo, o.a.v.placa || "?"); });
      const s = sel && ps.find(o => o.a.v.id === sel);
      if (s) { const r = etiqueta(ctx, s.tela.x * S, (s.tela.y - s.tela.sp.ay) * S - 30, s.a.v.rotulo || s.a.v.placa, { fonte: "600 12px system-ui, sans-serif", borda: "#2a5fb8" }); ctx.fillStyle = "#2a5fb8"; ctx.beginPath(); ctx.moveTo(r.x0 + r.w / 2 - 5, r.y0 + r.h); ctx.lineTo(r.x0 + r.w / 2 + 5, r.y0 + r.h); ctx.lineTo(r.x0 + r.w / 2, r.y0 + r.h + 6); ctx.fill(); }
      canvas._pos = ps;
      if (!reduzir.matches || movendo) raf = requestAnimationFrame(quadro);
    }
    // arrastar para mover o mapa; toque curto = escolher veículo
    let ini = null;
    caixaWrap.onpointerdown = e => { ini = { x: e.clientX, y: e.clientY, sl: caixaWrap.scrollLeft, st: caixaWrap.scrollTop }; arrastou = false; };
    caixaWrap.onpointermove = e => { if (!ini || e.pointerType === "touch") return; const dx = e.clientX - ini.x, dy = e.clientY - ini.y; if (Math.abs(dx) + Math.abs(dy) > 5) { arrastou = true; caixaWrap.scrollLeft = ini.sl - dx; caixaWrap.scrollTop = ini.st - dy; } };
    caixaWrap.onpointerup = caixaWrap.onpointerleave = () => { ini = null; };
    canvas.onclick = e => {
      if (arrastou) { arrastou = false; return; }
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) * L.W * S / r.width, y = (e.clientY - r.top) * L.H * S / r.height;
      const dentro = o => (o.placa && x >= o.placa.x0 - 2 && x <= o.placa.x0 + o.placa.w + 2 && y >= o.placa.y0 - 2 && y <= o.placa.y0 + o.placa.h + 2)
        || (x >= (o.tela.x - o.tela.sp.ax) * S && x <= (o.tela.x - o.tela.sp.ax + o.tela.sp.w) * S && y >= (o.tela.y - o.tela.sp.ay) * S && y <= (o.tela.y - o.tela.sp.ay + o.tela.sp.h) * S);
      const alvo = (canvas._pos || []).filter(dentro).sort((a, b) => Math.hypot(a.tela.x * S - x, a.tela.y * S - y) - Math.hypot(b.tela.x * S - x, b.tela.y * S - y))[0];
      sel = alvo ? alvo.a.v.id : null;
      if (aoSelecionar) aoSelecionar(alvo ? alvo.a.v : null);
      if (!raf) raf = requestAnimationFrame(quadro);
    };
    const api = {
      repetir() { cancelAnimationFrame(raf); montar(); raf = requestAnimationFrame(quadro); },
      selecionar(id) {
        sel = id; const o = (canvas._pos || []).find(p => p.a.v.id === id);
        if (o) { caixaWrap.scrollLeft = o.tela.x * S - caixaWrap.clientWidth / 2; caixaWrap.scrollTop = o.tela.y * S - caixaWrap.clientHeight / 2; }
        if (!raf) raf = requestAnimationFrame(quadro);
      },
      parar() { cancelAnimationFrame(raf); raf = 0; },
    };
    api.repetir();
    return api;
  };

  // tipo do desenho pela categoria e pelo texto (descrição, marca, modelo)
  const MODELOS = [
    ["pickup", /strada|saveiro|toro|hilux|\bs-?10\b|ranger|amarok|montana|oroch|frontier|l200|picape|pick-?up|maverick|rampage/],
    ["van", /fiorino|kangoo|master|sprinter|ducato|daily|\bvan\b|furg|kombi|doblo|partner|expert|jumpy/],
    ["suv", /t-?cross|nivus|creta|renegade|compass|tracker|kicks|duster|hr-?v|taos|tiggo|pulse|fastback|ecosport|\bsong\b|yuan|captur|\bsuv\b/],
    ["sedan", /virtus|voyage|cronos|prisma|logan|corolla|civic|versa|sentra|\bcity\b|jetta|siena|hb20s|onix plus|seda/],
    ["mini", /mini|mobi|kwid|\bup\b|dolphin|\bbyd\b/],
    ["hatch", /polo|onix|hb20|argo|yaris|\bfit\b|\b208\b|march|sandero|\bka\b|etios/],
    ["compacto", /\bgol\b|fox|\buno\b|palio|celta|corsa|clio/],
  ];
  const NOMES_COR = [["branc", "#f0f1f3"], ["prat", "#c3c8d0"], ["cinz", "#8e98a4"], ["pret", "#3a3d46"], ["vermelh", "#e0383e"], ["azul", "#4a6fe0"],
    ["verde", "#3fa45c"], ["amarel", "#f0c020"], ["laranj", "#f08030"], ["marrom", "#8a5a38"], ["bege", "#e0d0a8"], ["vinho", "#902040"], ["dourad", "#d0a840"]];
  const SORTEIO = ["#e0443e", "#5470e0", "#3fa45c", "#f08a3c", "#8c5ad8", "#2aa8b0", "#d84888", "#e8b828"];
  window.mapaFrota.tipo = (categoria, texto) => {
    const c = normal(categoria).toLowerCase(), t = normal(texto).toLowerCase();
    if (/cavalo/.test(c)) return "cavalo";
    if (/carreta/.test(c)) return "carreta";
    if (/munck/.test(c) || /munck/.test(t)) return "munck";
    if (/guindaste/.test(c)) return "guindaste";
    if (/empilhadeira/.test(c)) return "empilhadeira";
    if (/retro/.test(c)) return "retro";
    if (/caminh/.test(c)) return "caminhao";
    const m = MODELOS.find(([, re]) => re.test(t));
    return m ? m[0] : "compacto";
  };
  window.mapaFrota.cor = (nome, semente) => { const n = normal(nome).toLowerCase(), c = NOMES_COR.find(([k]) => n.includes(k)); return c ? c[1] : SORTEIO[hash(semente) % SORTEIO.length]; };
  window.mapaFrota.veiculo = veiculo; // usado só para conferir os desenhos
})();
