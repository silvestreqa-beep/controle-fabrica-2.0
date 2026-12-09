// Mapa da frota em vista isométrica leve (pixel art 2:1, tudo montado com caixas 3D), só representativa.
// Mundo em unidades: 1 piso = 16 x 16; tela: x = (wx - wy), y = (wx + wy) / 2 - wz. Desenho em resolução-base, ampliado 2x sem suavizar;
// placas, nomes e balões são escritos por cima na resolução da tela para ficarem legíveis.
// Lotes temáticos: pátio, oficina, fábrica de pré-fabricados (RB), locação de formas e escoramento (Aquasolis), obra em campo aberto (Vale Verde), obra comum.
// Uso: const m = mapaFrota(canvas, { locais: [{nome, tipo: "patio"|"obra"|"oficina", veiculos: [{id, rotulo, placa, tipo, cor, reboque}]}], aoSelecionar });
//      m.repetir(); m.selecionar(id); m.parar();   mapaFrota.tipo(categoria, texto); mapaFrota.cor(nome, semente)
(function () {
  const T = 16, LT = 112, RD = 16, PASSO = LT + RD, S = 2, PAD = 24, TOPO = 70; // piso, lote, rua, escala, margens
  const reduzir = matchMedia("(prefers-reduced-motion: reduce)");
  const hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const mistura = (hex, alvo, f) => "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * (1 - f) + alvo * f).toString(16).padStart(2, "0")).join("");
  const normal = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[—–]/g, "-").toUpperCase();

  // ---------- desenho de polígonos sem antisserrilhado (bordas de pixel nítidas) ----------
  function poligono(ctx, pts, cor) {
    let y0 = Infinity, y1 = -Infinity;
    pts.forEach(p => { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    ctx.fillStyle = cor;
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + (yc - ay) / (by - ay) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.round(xs[i]), b = Math.round(xs[i + 1]); if (b > a) ctx.fillRect(a, y, b - a, 1); }
    }
  }
  function linha(ctx, x0, y0, x1, y1, cor) {
    ctx.fillStyle = cor; x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (;;) { ctx.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  const proj = (x, y, z) => [x - y, (x + y) / 2 - z];

  // ---------- caixas: [x, y, z, dx, dy, dz, cor | {topo, esq, dir}] ----------
  // luz vinda da esquerda: face +y (esquerda na tela) na cor, face +x (direita) mais escura, topo mais claro
  function caixa(ctx, ox, oy, b) {
    const [x, y, z, dx, dy, dz, c] = b, cor = typeof c === "string" ? { topo: mistura(c, 255, 0.28), esq: c, dir: mistura(c, 0, 0.2), linha: mistura(c, 0, 0.45) } : c;
    const P = (a, b2, c2) => { const [px, py] = proj(a, b2, c2); return [ox + px, oy + py]; };
    const x1 = x + dx, y1 = y + dy, zt = z + dz;
    poligono(ctx, [P(x, y1, z), P(x1, y1, z), P(x1, y1, zt), P(x, y1, zt)], cor.esq);
    poligono(ctx, [P(x1, y, z), P(x1, y1, z), P(x1, y1, zt), P(x1, y, zt)], cor.dir);
    poligono(ctx, [P(x, y, zt), P(x1, y, zt), P(x1, y1, zt), P(x, y1, zt)], cor.topo);
    if (Math.min(dx, dy) >= 3 && dz >= 2 && cor.linha) { // contorno fino nas arestas de cima e na quina da frente
      const L = cor.linha, a = P(x, y, zt), bb = P(x1, y, zt), cc = P(x1, y1, zt), d = P(x, y1, zt), f = P(x1, y1, z);
      linha(ctx, a[0], a[1], bb[0], bb[1], L); linha(ctx, bb[0], bb[1], cc[0], cc[1], L); linha(ctx, cc[0], cc[1], d[0], d[1], L); linha(ctx, d[0], d[1], a[0], a[1], L); linha(ctx, cc[0], cc[1], f[0], f[1], L);
    }
  }
  // várias caixas num canvas próprio; devolve {cv, ax, ay}: posição na tela da origem (0,0,0) dentro do canvas
  function renderizar(caixas, sombra) {
    let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
    caixas.forEach(([x, y, z, dx, dy, dz]) => [[x, y, z], [x + dx, y, z], [x, y + dy, z], [x + dx, y + dy, z]].forEach(([a, b2, c2]) => [c2, c2 + dz].forEach(zz => {
      const [px, py] = proj(a, b2, zz); mx = Math.min(mx, px); my = Math.min(my, py); Mx = Math.max(Mx, px); My = Math.max(My, py); })));
    const cv = document.createElement("canvas"); cv.width = Math.ceil(Mx - mx) + 4; cv.height = Math.ceil(My - my) + 4;
    const ctx = cv.getContext("2d"), ax = -mx + 2, ay = -my + 2;
    if (sombra) { const [x, y, dx, dy] = sombra, P = (a, b2) => { const [px, py] = proj(a, b2, 0); return [ax + px, ay + py]; }; poligono(ctx, [P(x, y), P(x + dx, y), P(x + dx, y + dy), P(x, y + dy)], "rgba(40,50,70,.18)"); }
    [...caixas].sort((a, b) => (a[6] === "roda" ? -1e4 : 0) - (b[6] === "roda" ? -1e4 : 0) || (a[0] + a[3] / 2 + a[1] + a[4] / 2 + a[2] * 0.3) - (b[0] + b[3] / 2 + b[1] + b[4] / 2 + b[2] * 0.3))
      .forEach(b => caixa(ctx, ax, ay, b[6] === "roda" ? [...b.slice(0, 6), "#3a3a44"] : b));
    return { cv, ax, ay };
  }

  // ---------- veículos: caixas em coordenadas locais [l (comprimento, frente = +l), w (largura), z, L, W, H, tipo de cor] ----------
  // b carroceria, v vidro (topo na cor da carroceria), m preto, G cinza escuro, g cinza, y amarelo, s branco, x concreto, c cromado
  const V = {
    mini: { L: 16, W: 9, rodas: [2, 11], c: [[0, 0, 1.5, 16, 9, 3.5, "b"], [3, 0.5, 5, 9, 8, 4, "v"]] },
    compacto: { L: 19, W: 9, rodas: [2, 14], c: [[0, 0, 1.5, 19, 9, 3.5, "b"], [4, 0.5, 5, 10, 8, 4, "v"]] },
    hatch: { L: 20, W: 9, rodas: [2, 15], c: [[0, 0, 1.5, 20, 9, 3.5, "b"], [5, 0.5, 5, 10, 8, 3.5, "v"]] },
    sedan: { L: 23, W: 9.5, rodas: [3, 17], c: [[0, 0, 1.5, 23, 9.5, 3.5, "b"], [7, 0.5, 5, 9, 8.5, 3.5, "v"]] },
    suv: { L: 21, W: 10, rodas: [3, 16], c: [[0, 0, 1.5, 21, 10, 5, "b"], [4, 0.5, 6.5, 13, 9, 4, "v"], [5, 1, 10.5, 11, 1, 0.8, "G"], [5, 8, 10.5, 11, 1, 0.8, "G"]] },
    pickup: { L: 23, W: 10, rodas: [3, 17], c: [[12, 0, 1.5, 11, 10, 4, "b"], [12, 0.5, 5.5, 6, 9, 4, "v"], [0, 0, 1.5, 12, 10, 4.5, "b"], [1, 1, 5.8, 10, 8, 0.4, "m"]] },
    van: { L: 21, W: 10, rodas: [3, 15], c: [[0, 0, 1.5, 21, 10, 9, "b"], [17, 0.4, 6, 4.2, 9.2, 3.5, "v"]] },
    caminhao: { L: 30, W: 11, rodas: [3, 8, 24], c: [[0, 1, 1.5, 30, 9, 2, "G"], [0, 0, 3.5, 22, 11, 12, "s"], [23, 0, 1.5, 7, 11, 9, "b"], [25, 0.4, 6.5, 5, 10.2, 3.5, "v"]] },
    cavalo: { L: 22, W: 11, rodas: [2, 7, 17], c: [[0, 1, 1.5, 22, 9, 2, "G"], [2, 2, 3.5, 7, 7, 1, "c"], [12, 0, 1.5, 10, 11, 11, "b"], [17, 0.4, 7, 5, 10.2, 4, "v"], [11, 0, 1.5, 1, 1, 13, "g"]] },
    carreta: { L: 30, W: 11, rodas: [3, 8, 13], c: [[0, 0, 3.5, 30, 11, 1.5, "G"], [2, 2, 5, 26, 7, 3, "x"]] },
    munck: { L: 30, W: 11, rodas: [3, 8, 24], c: [[0, 1, 1.5, 30, 9, 2, "G"], [0, 0, 3.5, 20, 11, 1.5, "g"], [23, 0, 1.5, 7, 11, 9, "b"], [25, 0.4, 6.5, 5, 10.2, 3.5, "v"], [20, 4, 3.5, 2.5, 3, 8, "y"], [2, 4, 9.5, 19, 3, 2, "y"], [2, 4.5, 6, 2, 2, 3.5, "G"]] },
    guindaste: { L: 32, W: 11, rodas: [3, 8, 14, 25], c: [[0, 0, 1.5, 32, 11, 3.5, "G"], [26, 0, 5, 6, 5, 5, "b"], [8, 1, 5, 12, 9, 5, "y"], [4, 1.5, 5, 4, 8, 4, "G"],
      ...Array.from({ length: 9 }, (_, i) => [14 - i * 2.6, 4, 10 + i * 2.4, 3.5, 3, 2.5, "y"])] },
    empilhadeira: { L: 18, W: 8, rodas: [1.5, 7], c: [[0, 0, 1.5, 10, 8, 4, "y"], [3, 2, 5.5, 3, 4, 2, "m"], [2, 0, 5.5, 1, 1, 7, "G"], [2, 7, 5.5, 1, 1, 7, "G"], [8, 0, 5.5, 1, 1, 7, "G"], [8, 7, 5.5, 1, 1, 7, "G"],
      [2, 0, 12.5, 7, 8, 1, "G"], [10, 1, 0, 1, 6, 13, "g"], [11, 1.5, 0, 7, 1, 1, "G"], [11, 5.5, 0, 7, 1, 1, "G"]] },
    retro: { L: 30, W: 10, rodas: [8, 17], c: [[4, 0, 1.5, 16, 10, 4.5, "y"], [8, 1, 6, 7, 8, 6, "v"], [20, 0, 0, 5, 10, 4, "g"], [1, 4, 6, 3, 2.5, 8, "y"], [-2, 4, 12, 5, 2.5, 2, "y"], [-3, 4, 3, 2, 2.5, 9, "y"], [-5, 3.5, 0, 4, 3.5, 3, "g"]] },
  };
  const FIXAS = { m: "#3a3a44", G: "#6c7078", g: "#a8acb4", y: "#f8c838", s: "#f4f4f0", x: "#d0d0c8", c: "#e4e4ec" };
  // forma composta (cavalo + carreta engatada atrás) em coordenadas locais com l >= 0
  function forma(tipo, reboque) {
    const s = V[tipo] || V.compacto;
    if (!reboque || !V[reboque]) return s;
    const r = V[reboque], d = r.L - 6;
    return { L: s.L + d, W: Math.max(s.W, r.W), rodas: [...r.rodas, ...s.rodas.map(l => l + d)], c: [...r.c, ...s.c.map(b => [b[0] + d, ...b.slice(1)])] };
  }
  const cacheV = new Map();
  // dir: 0 = +x, 1 = +y, 2 = -x, 3 = -y. Devolve {cv, ax, ay} com a âncora no centro da base
  function veiculo(tipo, cor, reboque, dir) {
    const chave = [tipo, cor, reboque, dir].join("|");
    if (cacheV.has(chave)) return cacheV.get(chave);
    const f = forma(tipo, reboque), { L, W } = f;
    const cores = k => (k === "b" ? cor : k === "v" ? { topo: mistura(cor, 255, 0.28), esq: "#9cd0f4", dir: "#6aa8d8", linha: mistura(cor, 0, 0.45) } : FIXAS[k] || cor);
    const lw = ([l, w, z, a, b, h, k]) => { // local -> mundo, centrado na âncora
      if (dir === 0) return [l - L / 2, w - W / 2, z, a, b, h, k];
      if (dir === 2) return [L / 2 - l - a, W / 2 - w - b, z, a, b, h, k];
      if (dir === 1) return [W / 2 - w - b, l - L / 2, z, b, a, h, k];
      return [w - W / 2, L / 2 - l - a, z, b, a, h, k];
    };
    const cx = [...f.rodas.map(l => lw([l, -0.6, 0, 4, W + 1.2, 3.2, "roda"])), ...f.c.map(b => { const m = lw(b); m[6] = cores(b[6]); return m; })];
    const sh = dir % 2 === 0 ? [-L / 2 - 1, -W / 2 - 1, L + 2, W + 2] : [-W / 2 - 1, -L / 2 - 1, W + 2, L + 2];
    const r = { ...renderizar(cx, sh), L, W };
    cacheV.set(chave, r);
    return r;
  }

  // ---------- cenário: objetos (caixas) por tema, em coordenadas do lote ----------
  const tema = loc => (loc.tipo !== "obra" ? loc.tipo : /AQUASOLIS/.test(normal(loc.nome)) ? "formas" : /^RB\b/.test(normal(loc.nome)) ? "fabrica" : /VALE VERDE/.test(normal(loc.nome)) ? "campo" : "obra");
  const PISO = { patio: ["#e2e2dc", "#d8d8d1"], fabrica: ["#dadad3", "#cfcfc7"], formas: ["#dcd4bf", "#d2c9b2"], campo: ["#d8b688", "#cfab7b"], oficina: ["#b4b4bc", "#a9a9b2"], obra: ["#dfc293", "#d6b786"] };
  const PAREDE = { topo: "#fbf8f0", esq: "#f4eee0", dir: "#dcd3bf", linha: "#a89c84" };
  // prédio: paredes + telhado plano com platibanda colorida + janelas e porta na face da frente (+y)
  function predio(x, y, dx, dy, dz, telhado) {
    const cx = [[x, y, 0, dx, dy, dz, PAREDE], [x - 1, y - 1, dz, dx + 2, dy + 2, 3, telhado]];
    for (let jx = x + 4; jx + 6 <= x + dx - 3; jx += 10) cx.push([jx, y + dy, dz * 0.45, 6, 0.6, dz * 0.35, { topo: "#c8ecff", esq: "#8cc4ec", dir: "#5c94c8" }]);
    cx.push([x + dx - 4, y + 4, 0, 0.6, 9, dz * 0.62, { topo: "#7a5234", esq: "#7a5234", dir: "#8a5a34" }]); // porta na face +x
    return cx;
  }
  const arvore = (x, y) => [[x + 3, y + 3, 0, 3, 3, 7, "#9a6a40"], [x, y, 6, 9, 9, 6, "#62b866"], [x + 1.5, y + 1.5, 12, 6, 6, 4, "#7cc87a"], [x + 3, y + 3, 16, 3, 3, 2.5, "#9ad890"]];
  const vigas = (x, y, n, comp) => Array.from({ length: n }, (_, i) => [x, y + i * 0.5, i * 3, comp, 4, 3, "#d4d4cc"]);
  function objetosDoLote(loc, x, y) {
    const tm = tema(loc);
    if (tm === "patio") return [predio(x + 8, y + 8, 44, 30, 16, "#e8783c"), [[x + 64, y + 22, 0, 6, 5, 11, "#e04838"], [x + 63, y + 21, 11, 8, 7, 1.5, "#f4f4f0"]], arvore(x + 86, y + 8), arvore(x + 96, y + 30)];
    if (tm === "fabrica") return [predio(x + 6, y + 6, 54, 34, 20, "#9aa6b4"),
      [[x + 68, y + 10, 0, 3, 3, 30, "#f8c838"], [x + 100, y + 10, 0, 3, 3, 30, "#f8c838"], [x + 68, y + 46, 0, 3, 3, 30, "#f8c838"], [x + 100, y + 46, 0, 3, 3, 30, "#f8c838"],
        [x + 68, y + 10, 30, 3, 39, 3, "#f8c838"], [x + 100, y + 10, 30, 3, 39, 3, "#f8c838"], [x + 70, y + 26, 31, 31, 5, 2, "#e0a820"]],
      vigas(x + 72, y + 16, 3, 26), [[x + 72, y + 36, 0, 26, 12, 2, "#d4d4cc"], [x + 76, y + 38, 2, 2, 8, 4, "#c4c4bc"], [x + 92, y + 38, 2, 2, 8, 4, "#c4c4bc"]]];
    if (tm === "formas") return [predio(x + 6, y + 6, 46, 32, 16, "#3c7ed0"),
      [0, 14, 28].map(d => [[x + 62 + d, y + 8, 0, 2, 2, 28, "#f08030"], [x + 70 + d, y + 8, 0, 2, 2, 28, "#f08030"], [x + 62 + d, y + 16, 0, 2, 2, 28, "#f08030"], [x + 70 + d, y + 16, 0, 2, 2, 28, "#f08030"],
        ...[7, 14, 21, 28].map(h => [x + 62 + d, y + 8, h, 10, 10, 1, "#e8a040"])]).flat(),
      Array.from({ length: 5 }, (_, i) => [x + 64, y + 34, i * 2, 22, 14, 2, i % 2 ? "#7894b8" : "#88a4c8"]),
      Array.from({ length: 4 }, (_, i) => [x + 92, y + 34 + i * 2.5, 0, 18, 1.5, 1.5, "#b8bcc4"])];
    if (tm === "campo") return [
      [[x + 6, y + 6, 0, 26, 12, 12, "#f4f4ee"], [x + 6, y + 20, 0, 26, 12, 12, "#4ca864"]],
      [...[0, 20, 40].map(d => [x + 44 + d, y + 18, 0, 4, 4, 22, "#d4d4cc"]), [x + 42, y + 17, 22, 48, 6, 4, "#d4d4cc"], ...[0, 20, 40].map(d => [x + 44 + d, y + 34, 0, 4, 4, 22, "#d4d4cc"]), [x + 42, y + 33, 22, 48, 6, 4, "#d4d4cc"]],
      [[x + 92, y + 40, 0, 18, 14, 3, "#3a3a44"], [x + 94, y + 42, 3, 14, 10, 8, "#e04838"], [x + 106, y + 44, 6, 4, 5, 4, "#9cd0f4"],
        ...Array.from({ length: 10 }, (_, i) => [x + 92 - i * 3, y + 45, 11 + i * 3, 3, 3, 3, "#f8c838"])]];
    if (tm === "oficina") return [predio(x + 6, y + 6, 50, 32, 16, "#e05040"), [0, 7, 14].map(d => [x + 70 + d, y + 30, 0, 5, 5, 8, d === 7 ? "#3068d0" : "#d84838"]),
      [0, 1, 2].map(i => [x + 90, y + 14, i * 2.5, 9, 9, 2.4, "#34343c"])];
    return [[[x + 8, y + 20, 0, 26, 12, 12, "#3c7ed0"]], [[x + 90, y + 10, 0, 4, 4, 44, "#f8c838"], [x + 56, y + 11, 44, 56, 2, 3, "#f8c838"], [x + 58, y + 10, 40, 6, 4, 4, "#7c7c84"]], vigas(x + 44, y + 40, 3, 30)];
  }

  // ---------- disposição ----------
  function layout(n) {
    const cols = Math.max(1, Math.ceil(Math.sqrt(n))), rows = Math.ceil(n / cols), X = cols * PASSO + RD, Y = rows * PASSO + RD;
    return { cols, rows, X, Y, W: X + Y + 2 * PAD, H: (X + Y) / 2 + TOPO + PAD, ox: Y + PAD, oy: TOPO };
  }
  const loteEm = (L, i) => ({ x: RD + (i % L.cols) * PASSO, y: RD + Math.floor(i / L.cols) * PASSO });
  // âncora do veículo = centro no chão. Portão: rua da frente (+y) do lote, perto do canto +x; dentro, sobe pelo corredor e vira para a vaga.
  const portao = l => ({ x: l.x + LT - 8, y: l.y + LT + RD / 2 });
  function vagas(l, fs) {
    const filas = [l.y + 72, l.y + 94]; let f = 0, x = l.x + 6;
    return fs.map(fm => {
      if (x + fm.L > l.x + LT - 16) { f++; x = l.x + 6; }
      if (f > 1) return null;
      const v = { x: x + fm.L / 2, y: filas[f] }; x += fm.L + 4; return v;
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
    const cv = document.createElement("canvas"); cv.width = L.W; cv.height = L.H;
    const ctx = cv.getContext("2d"), P = (x, y) => [L.ox + x - y, L.oy + (x + y) / 2];
    const temaEm = (x, y) => { for (let i = 0; i < locais.length; i++) { const l = lotes[i]; if (x >= l.x && x < l.x + LT && y >= l.y && y < l.y + LT) return tema(locais[i]); } return null; };
    const ehRua = (x, y) => (x % PASSO) < RD || (y % PASSO) < RD;
    for (let y = 0; y < L.Y; y += T) for (let x = 0; x < L.X; x += T) {
      const tm = temaEm(x, y), par = ((x + y) / T) % 2;
      const cor = tm ? PISO[tm][par] : ehRua(x, y) ? (par ? "#e8e6e0" : "#e0ded7") : (par ? "#b4dca4" : "#a8d498");
      poligono(ctx, [P(x, y), P(x + T, y), P(x + T, y + T), P(x, y + T)], cor);
    }
    // borda do terreno (espessura do "bloco" de chão)
    poligono(ctx, [P(0, L.Y), P(L.X, L.Y), [P(L.X, L.Y)[0], P(L.X, L.Y)[1] + 6], [P(0, L.Y)[0], P(0, L.Y)[1] + 6]], "#8cbc7c");
    poligono(ctx, [P(L.X, 0), P(L.X, L.Y), [P(L.X, L.Y)[0], P(L.X, L.Y)[1] + 6], [P(L.X, 0)[0], P(L.X, 0)[1] + 6]], "#78a86a");
    return cv;
  }

  // ---------- etiquetas na resolução da tela ----------
  function etiqueta(ctx, x, y, texto, { fundo = "#ffffff", cor = "#1f2933", borda = "#1f2933", fonte = "bold 11px system-ui, sans-serif", faixa } = {}) {
    ctx.font = fonte;
    const w = Math.ceil(ctx.measureText(texto).width) + 10, h = faixa ? 17 : 16, x0 = Math.round(x - w / 2), y0 = Math.round(y);
    ctx.fillStyle = borda; ctx.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
    ctx.fillStyle = fundo; ctx.fillRect(x0, y0, w, h);
    if (faixa) { ctx.fillStyle = faixa; ctx.fillRect(x0, y0, w, 3); }
    ctx.fillStyle = cor; ctx.textBaseline = "middle"; ctx.fillText(texto, x0 + 5, y0 + h / 2 + (faixa ? 1.5 : 0.5));
    return { x0, y0, w, h };
  }

  window.mapaFrota = function (canvas, { locais, aoSelecionar }) {
    const ctx = canvas.getContext("2d"), base = document.createElement("canvas"), bctx = base.getContext("2d"), caixaWrap = canvas.parentElement;
    let L, lotes, fundo, objetos, atores, t0, raf = 0, sel = null, arrastou = false;
    function montar() {
      L = layout(locais.length);
      base.width = L.W; base.height = L.H;
      canvas.width = L.W * S; canvas.height = L.H * S; canvas.style.width = canvas.width + "px"; canvas.style.height = canvas.height + "px";
      lotes = locais.map((_, i) => loteEm(L, i));
      fundo = chao(L, locais, lotes);
      objetos = [];
      locais.forEach((loc, i) => objetosDoLote(loc, lotes[i].x, lotes[i].y).forEach(cx => {
        const r = renderizar(cx), fr = Math.max(...cx.map(b => b[0] + b[3] + b[1] + b[4]));
        objetos.push({ r, fundo: fr, x: 0, y: 0 });
      }));
      for (let i = locais.length; i < L.cols * L.rows; i++) { const l = loteEm(L, i); [[20, 20], [70, 30], [40, 70], [90, 80]].forEach(([a, b2]) => { const cx = arvore(l.x + a, l.y + b2); objetos.push({ r: renderizar(cx), fundo: l.x + a + l.y + b2 + 18, x: 0, y: 0 }); }); }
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
      bctx.clearRect(0, 0, L.W, L.H); bctx.drawImage(fundo, 0, 0);
      let movendo = false;
      const ps = atores.map(a => { const dt = t - t0 - a.atraso; if (dt < 0) { movendo = true; return null; } const p = pos(a, dt * 0.07); if (p.andando) movendo = true; return { a, p }; }).filter(Boolean);
      const cena = [...objetos.map(o => ({ prof: o.fundo, desenhar: () => bctx.drawImage(o.r.cv, Math.round(L.ox - o.r.ax), Math.round(L.oy - o.r.ay)) })),
        ...ps.map(o => {
          const sp = veiculo(o.a.v.tipo, o.a.v.cor, o.a.v.reboque, o.p.dir), [sx, sy] = proj(o.p.x, o.p.y, 0), pula = o.p.andando && Math.floor(t / 120) % 2 ? 1 : 0;
          o.tela = { x: L.ox + sx, y: L.oy + sy, sp, pula };
          const meio = (o.p.dir % 2 ? sp.W : sp.L) / 2;
          return { prof: o.p.x + o.p.y + meio, desenhar: () => bctx.drawImage(sp.cv, Math.round(L.ox + sx - sp.ax), Math.round(L.oy + sy - sp.ay) - pula) };
        })];
      cena.sort((a, b) => a.prof - b.prof).forEach(o => o.desenhar());
      ctx.imageSmoothingEnabled = false; ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
      // nomes dos locais, placas e balão do escolhido (na resolução da tela)
      locais.forEach((loc, i) => { const l = lotes[i], [sx, sy] = proj(l.x + LT, l.y + LT, 0); etiqueta(ctx, (L.ox + sx) * S, (L.oy + sy) * S + 4, normal(loc.nome).replace(/^\d+-[A-Z]+-\d{4}\s*-\s*/, "").slice(0, 34) + (loc.mais ? "  +" + loc.mais : ""), { fundo: "#1f2933", cor: "#fff", borda: "#1f2933" }); });
      ps.forEach(o => { o.placa = etiqueta(ctx, o.tela.x * S, (o.tela.y + 5) * S, o.a.v.placa || "?", { faixa: "#2a5fb8", fonte: "bold 10px ui-monospace, Consolas, monospace" }); });
      const s = sel && ps.find(o => o.a.v.id === sel);
      if (s) { const r = etiqueta(ctx, s.tela.x * S, (s.tela.y - s.tela.sp.ay) * S - 30, s.a.v.rotulo || s.a.v.placa, { fonte: "bold 12px system-ui, sans-serif" }); ctx.fillStyle = "#1f2933"; ctx.fillRect(r.x0 + r.w / 2 - 3, r.y0 + r.h + 1, 7, 2); ctx.fillRect(r.x0 + r.w / 2 - 1, r.y0 + r.h + 3, 3, 3); }
      canvas._pos = ps;
      if (!reduzir.matches || movendo) raf = requestAnimationFrame(quadro);
    }
    // arrastar para mover o mapa (como numa sala); toque curto = escolher veículo
    let ini = null;
    caixaWrap.onpointerdown = e => { ini = { x: e.clientX, y: e.clientY, sl: caixaWrap.scrollLeft, st: caixaWrap.scrollTop }; arrastou = false; };
    caixaWrap.onpointermove = e => { if (!ini || e.pointerType === "touch") return; const dx = e.clientX - ini.x, dy = e.clientY - ini.y; if (Math.abs(dx) + Math.abs(dy) > 5) { arrastou = true; caixaWrap.scrollLeft = ini.sl - dx; caixaWrap.scrollTop = ini.st - dy; } };
    caixaWrap.onpointerup = caixaWrap.onpointerleave = () => { ini = null; };
    canvas.onclick = e => {
      if (arrastou) { arrastou = false; return; }
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) * canvas.width / r.width, y = (e.clientY - r.top) * canvas.height / r.height;
      const dentro = (o) => (o.placa && x >= o.placa.x0 - 2 && x <= o.placa.x0 + o.placa.w + 2 && y >= o.placa.y0 - 2 && y <= o.placa.y0 + o.placa.h + 2)
        || (x >= (o.tela.x - o.tela.sp.ax) * S && x <= (o.tela.x - o.tela.sp.ax + o.tela.sp.cv.width) * S && y >= (o.tela.y - o.tela.sp.ay) * S && y <= (o.tela.y - o.tela.sp.ay + o.tela.sp.cv.height) * S);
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
  const NOMES_COR = [["branc", "#f0f0ec"], ["prat", "#c8ccd4"], ["cinz", "#909aa4"], ["pret", "#3a3c44"], ["vermelh", "#d83830"], ["azul", "#3068d0"],
    ["verde", "#38a050"], ["amarel", "#f0c020"], ["laranj", "#f08030"], ["marrom", "#8a5a38"], ["bege", "#e0d0a8"], ["vinho", "#902040"], ["dourad", "#d0a840"]];
  const SORTEIO = ["#e0503c", "#3c78d8", "#44b060", "#f08a3c", "#9050d0", "#28aaa8", "#d84888", "#e8b828"];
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
