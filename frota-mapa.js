// Mapa da frota: vista de cima em pixel art 16 bits (prédios em 3/4), só representativa. Lotes temáticos: pátio, oficina, fábrica de pré-fabricados (RB), locação de formas e escoramento (Aquasolis), obra em campo aberto (Vale Verde) e obra comum.
// Cada local vira um lote cercado numa grade de estradas; os veículos saem do pátio (lote 0) e andam até o lote do seu local.
// Tudo é desenhado em "pixels-base" num canvas fora da tela e ampliado em escala inteira (sem suavizar) no canvas visível.
// Uso: const m = mapaFrota(canvas, { locais: [{nome, tipo: "patio"|"obra"|"oficina", veiculos: [{id, rotulo, tipo, cor, reboque}]}], aoSelecionar });
//      m.repetir(); m.selecionar(id); m.parar();   mapaFrota.tipo(categoria, texto) -> tipo do desenho; mapaFrota.cor(nome, semente) -> hex
(function () {
  const LW = 128, LH = 112, R = 16; // lote e estrada
  const reduzir = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- cores ----------
  const C = { k: "#202030", madeira: "#a86830", placa: "#f8e8b0", texto: "#402810" }; // contorno e placa de madeira
  const NOMES_COR = [["branc", "#f0f0ec"], ["prat", "#c8ccd4"], ["cinz", "#909aa4"], ["pret", "#3a3c44"], ["vermelh", "#d83830"], ["azul", "#3068d0"],
    ["verde", "#38a050"], ["amarel", "#f0c020"], ["laranj", "#f08030"], ["marrom", "#8a5a38"], ["bege", "#e0d0a8"], ["vinho", "#902040"], ["dourad", "#d0a840"]];
  const SORTEIO = ["#d83830", "#3068d0", "#38a050", "#f08030", "#8a40c8", "#20a0a0", "#c83878", "#e0b020"];
  const hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const mistura = (hex, alvo, f) => "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * (1 - f) + alvo * f).toString(16).padStart(2, "0")).join("");

  // ---------- fonte 3x5 (maiúsculas, números e pontuação comum) ----------
  const FONTE = {
    A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", E: "111100110100111", F: "111100110100100",
    G: "011100101101011", H: "101101111101101", I: "111010010010111", J: "001001001101010", K: "101101110101101", L: "100100100100111",
    M: "101111111101101", N: "110101101101101", O: "010101101101010", P: "110101110100100", Q: "010101101110011", R: "110101110101101",
    S: "011100010001110", T: "111010010010010", U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101",
    Y: "101101010010010", Z: "111001010100111", 0: "111101101101111", 1: "010110010010111", 2: "110001010100111", 3: "110001010001110",
    4: "101101111001001", 5: "111100110001110", 6: "011100111101111", 7: "111001010010010", 8: "111101111101111", 9: "111101111001110",
    "-": "000000111000000", ".": "000000000000010", ",": "000000000010100", "/": "001001010100100", "(": "010100100100010", ")": "010001001001010",
    "+": "000010111010000", "&": "010101010101011", "'": "010010000000000", "·": "000000010000000",
  };
  const normal = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[—–]/g, "-").toUpperCase();
  function escrever(ctx, s, x, y, cor) {
    ctx.fillStyle = cor;
    [...normal(s)].forEach((ch, i) => { const g = FONTE[ch]; if (g) for (let p = 0; p < 15; p++) if (g[p] === "1") ctx.fillRect(x + i * 4 + p % 3, y + Math.floor(p / 3), 1, 1); });
  }
  // placa: sem o código da proposta (ex.: "012-ARN-2026 - "), até 2 linhas de `max` caracteres
  function linhas(nome, max) {
    const ps = normal(nome).replace(/^\d+-[A-Z]+-\d{4}\s*-\s*/, "").split(/\s+/), ls = [""];
    ps.forEach(p => { const a = ls[ls.length - 1]; if (!a || (a + " " + p).length <= max) ls[ls.length - 1] = a ? a + " " + p : p; else ls.push(p); });
    const r = ls.slice(0, 2).map(s => (s.length > max ? s.slice(0, max - 1) + "." : s));
    if (ls.length > 2) r[1] = r[1].slice(0, max - 1) + ".";
    return r;
  }

  // ---------- veículos: grades de pixels viradas para a direita (frente à direita); r = rodas [x, y, tamanho] ----------
  // k contorno, b/h/d carroceria (cor, claro, escuro), w/W vidro, l farol, e lanterna, g/G cinza, y/Y amarelo, s branco, c cromado, m escuro, x/X concreto, v detalhe elétrico
  const SPR = {
    compacto: { r: [[2, 6, 4], [14, 6, 4]], g: ["....kkkkkkkkk", "...kWwwkwwwwwk", "...kwwwkwwwwwwk", ".kkkkkkkkkkkkkkkkkk", "khhhhhhhhhhhhhhhhhhk", "kebbbbbbbbbbbbbbbbblk", "kbbbbbbbbbbbbbbbbbbbk", "kdddddddddddddddddddk", ".kkkkkkkkkkkkkkkkkkk"] },
    hatch: { r: [[2, 6, 4], [16, 6, 4]], g: [".......kkkkkkk", ".....kkWwwkwwwwk", "...kkwwwwwkwwwwwk", ".kkhhhhhhhhhhhhhhkkkk", "khbbbbbbbbbbbbbbbbbbbk", "kebbbbbbbbbbbbbbbbbbblk", "kbbbbbbbbbbbbbbbbbbbbbk", "kdddddddddddddddddddddk", ".kkkkkkkkkkkkkkkkkkkkk"] },
    mini: { r: [[2, 6, 4], [11, 6, 4]], g: ["....kkkkkkk", "..kkWwwkwwwkk", ".kWwwwwkwwwwwk", ".kwwwwwkwwwwwwk", "khhhhhhhhhhhhhhk", "kebbbbbbbvbbbbblk", "kbbbbbbbbvbbbbbbk", "kddddddddddddddk", ".kkkkkkkkkkkkkk"] },
    sedan: { r: [[3, 6, 4], [18, 6, 4]], g: ["........kkkkkkk", "......kkWwwkwwwk", ".....kwwwwwkwwwwk", "kkkkkhhhhhhhhhhhhkkkkk", "khhhbbbbbbbbbbbbbbbbbhk", "kebbbbbbbbbbbbbbbbbbbbblk", "kbbbbbbbbbbbbbbbbbbbbbbbk", "kdddddddddddddddddddddddk", ".kkkkkkkkkkkkkkkkkkkkkkk"] },
    suv: { r: [[2, 8, 5], [16, 8, 5]], g: ["..k.kkkkkkkkk.k", "..kkkkkkkkkkkkk", "..kWwwwkwwwwwwk", "..kwwwwkwwwwwwwk", ".kkkkkkkkkkkkkkkkkkk", "khhhhhhhhhhhhhhhhhhhhk", "kebbbbbbbbbbbbbbbbbbblk", "kbbbbbbbbbbbbbbbbbbbbbk", "kdddddddddddddddddddddk", "kGGGGGGGGGGGGGGGGGGGGGk", ".kkkkkkkkkkkkkkkkkkkkk"] },
    pickup: { r: [[3, 6, 4], [19, 6, 4]], g: ["..............kkkkkk", ".............kWwwkwwk", "............kwwwwkwwwk", "kkkkkkkkkkkkkkkkkkkkkkkkk", "kmmmmmmmmmmkkhhhhhhhhhhhhk", "khbbbbbbbbbbkbbbbbbbbbbblk", "kebbbbbbbbbbkbbbbbbbbbbbbk", "kddddddddddddddddddddddddk", ".kkkkkkkkkkkkkkkkkkkkkkkk"] },
    van: { r: [[2, 7, 4], [17, 7, 4]], g: ["kkkkkkkkkkkkkkkk", "khhhhhhhhhhhhhhkk", "kbbbbbbbbbbbbbkWwk", "kbbbbbbbbbbbbbkwwwk", "kbbbbbbbbbbbbbkkkkkkkk", "kbbbbbbbbbbbbbbbbbbbbhk", "kebbbbbbbbbbbbbbbbbbbblk", "kbbbbbbbbbbbbbbbbbbbbbbk", "kddddddddddddddddddddddk", ".kkkkkkkkkkkkkkkkkkkkkk"] },
    cavalo: { r: [[1, 8, 4], [6, 8, 4], [19, 8, 5]], g: ["...............kkkkkkkk", "..............khhhhhhhhk", "............kkkbbbbbbbbbk", "............kGkbbbkWwwwbk", "............kGkbbbkwwwwwk", "............kGkbbbkkkkkkbk", "..........kkkkkbbbbbbbbblk", "kkkkkkkkkkkGGGkbbbbbbbbbbk", "kccccccccckGGGkbbbbbbbbbbk", "kGGGGGGGGGGGGGkddddddddddk", ".kkkkkkkkkkkkkkkkkkkkkkkk"] },
    carreta: { r: [[2, 8, 4], [7, 8, 4], [12, 8, 4]], g: ["", "", "", "", ".kkkkkkkkkkkkkkkkkkkkkkkkkkkkk", ".kxxxxxxxxxxxxxxxxxxxxxxxxxxxk", ".kXXXXXXXXXXXXXXXXXXXXXXXXXXXk", "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk", "kGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGk", "kmmmmmmmmmmmmmmkkkkkkkkkkkkkkkkkk", ".kkkkkkkkkkkkkk"] },
    caminhao: { r: [[3, 8, 4], [8, 8, 4], [23, 8, 5]], g: ["kkkkkkkkkkkkkkkkkkk", "khhhhhhhhhhhhhhhhhk", "ksssssssssssssssssk..kkkkkkk", "ksssssssssssssssssk.kbbbbbbbk", "kssssssssssssssssskkkbbkWwwwk", "ksssssssssssssssssk.kbbkwwwwbk", "ksssssssssssssssssk.kbbkkkkkbk", "kcccccccccccccccccckkbbbbbbblk", "kGGGGGGGGGGGGGGGGGGGkbbbbbbbbk", "kGGGGGGGGGGGGGGGGGGGkddddddddk", ".kkkkkkkkkkkkkkkkkkkkkkkkkkkk"] },
    munck: { r: [[3, 8, 4], [8, 8, 4], [23, 8, 5]], g: ["................kkk", "................kyk", "..kkkkkkkkkkkkkkkyk.kkkkkkk", "..kyyyyyyyyyyyyyyykkbbbbbbbk", "..kYYYYYYYYYYYYYYYkkbbkWwwwk", "..kkkkkkkkkkkkkkkyk.kbbkwwwwbk", "................kyk.kbbkkkkkbk", "kkkkkkkkkkkkkkkkkykkkbbbbbbblk", "kcccccccccccccccccckbbbbbbbbbk", "kGGGGGGGGGGGGGGGGGGGkddddddddk", ".kkkkkkkkkkkkkkkkkkkkkkkkkkkk"] },
    guindaste: { r: [[2, 11, 4], [7, 11, 4], [13, 11, 4], [24, 11, 5]], g: ["kk", "kyyk", ".kyyk", "..kyyk", "...kyyk", "....kyyk", ".....kyyk.....kkkkk", "......kyyk..kkyyyyk...kkkkkk", ".......kyyyyyyyyyYk..kbbbbbbk", "........kkkkkkkYYYk..kbkWwwbk", "kkkkkkkkkkkkkkkkkkkkkkbkwwwwbk", "kGGGGGGGGGGGGGGGGGGGGGbbbbbblk", "kGGGGGGGGGGGGGGGGGGGGGddddddk", ".kkkkkkkkkkkkkkkkkkkkkkkkkkk"] },
    empilhadeira: { r: [[2, 8, 4], [9, 8, 4]], g: ["...kkkkkkkk...kk", "...k......k...kGk", "...k......k...kGk", "...k...kk.k...kGk", "...k..kmmkk...kGk", "kkkkkkkkkkkkkkkGk", "kYyyyyyyyyyyyykGk", "kYyyyyyyyyyyyykGkk", "kYyyyyyyyyyyyykGGG", "kYYYYYYYYYYYYYkkkk", ".kkkkkkkkkkkkk"] },
    retro: { r: [[7, 7, 5], [19, 8, 4]], g: ["..kk..........kkkkkk", ".kyyk.........k....k", ".kyyk.........k....k", "..kyyk........k.mm.k", "...kyyk.......kkkkkk", "....kyykkkkkkkyyyyyykkkk...kkk", "....kmykyyyyyyyyyyyyyyyykkkGGk", ".kkkkkkkyyyyyyyyyyyyyyyyk.kGGk", ".kGGk..kYYYYYYYYYYYYYYYYkkkGGk", ".kGGk..kYYYYYYYYYYYYYYYYk.kkkk", "..kk....kkkkkkkkkkkkkkkk"] },
  };
  const FIXAS = { k: "#202030", w: "#68a8e0", W: "#d0f0ff", l: "#fff090", e: "#e83828", g: "#a8a8b0", G: "#585860", y: "#f8c828", Y: "#c89010", s: "#f8f8f8", c: "#d8d8e0", m: "#383840", x: "#c8c8c0", X: "#98988c", v: "#30e0f8" };
  const medida = s => ({ w: Math.max(...s.g.map(l => l.length), ...s.r.map(([x, , t]) => x + t)), h: Math.max(s.g.length, ...s.r.map(([, y, t]) => y + t)) });
  function pintarGrade(ctx, g, pal, ox, oy) { g.forEach((l, y) => { for (let x = 0; x < l.length; x++) { const c = pal[l[x]]; if (c) { ctx.fillStyle = c; ctx.fillRect(ox + x, oy + y, 1, 1); } } }); }
  function roda(ctx, x, y, t, q) {
    const g = t === 4 ? [".tt.", q ? "tart" : "tatt", q ? "ttat" : "tart", ".tt."] : [".ttt.", q ? "tarat" : "tAaAt", "taoat", q ? "tarat" : "tAaAt", ".ttt."];
    pintarGrade(ctx, g, { t: "#282830", a: "#c8c8d0", A: "#9898a0", r: "#58586a", o: "#383840" }, x, y);
  }
  const cacheSpr = new Map();
  // canvas do veículo (com reboque engatado atrás, se houver); quadro 0/1 alterna o aro das rodas
  function sprite(tipo, cor, reboque, quadro) {
    const chave = [tipo, cor, reboque, quadro].join("|");
    if (cacheSpr.has(chave)) return cacheSpr.get(chave);
    const s = SPR[tipo] || SPR.compacto, m = medida(s), rb = reboque && SPR[reboque], mr = rb && medida(rb), enc = 8;
    const cv = document.createElement("canvas"); cv.width = (rb ? mr.w - enc : 0) + m.w; cv.height = Math.max(m.h, rb ? mr.h : 0);
    const ctx = cv.getContext("2d"), pal = { ...FIXAS, b: cor, h: mistura(cor, 255, 0.45), d: mistura(cor, 0, 0.28) };
    const oy = cv.height - m.h, ox = rb ? mr.w - enc : 0;
    pintarGrade(ctx, s.g, pal, ox, oy); s.r.forEach(([x, y, t]) => roda(ctx, ox + x, oy + y, t, quadro));
    if (rb) { const oyr = cv.height - mr.h; pintarGrade(ctx, rb.g, pal, 0, oyr); rb.r.forEach(([x, y, t]) => roda(ctx, x, oyr + y, t, quadro)); }
    cacheSpr.set(chave, cv);
    return cv;
  }

  // ---------- cenário 16 bits (vista 3/4; estático, um fundo por quadro das flores) ----------
  const E = {
    k: "#24303a", grama: "#7cc890", grama2: "#5eae78", grama3: "#a8e2b4", rua: "#e6e2d6", rua2: "#d4cfc0", meio: "#bcb6a4",
    poste: "#a0683a", posteS: "#5a3418", ripa: "#cc9058", parede: "#f4ecd8", parede2: "#d6c8a8", vidro: "#5c9cd8", vidro2: "#c8ecff",
    porta: "#8a5a34", amarelo: "#f8c828", amarelo2: "#c8961a", concreto: "#cfcfc6", concreto2: "#a8a89e", concreto3: "#ececE4",
  };
  // tema do lote: pátio, oficina, ou pela empresa/obra do nome
  const tema = loc => (loc.tipo !== "obra" ? loc.tipo : /AQUASOLIS/.test(normal(loc.nome)) ? "formas" : /^RB\b/.test(normal(loc.nome)) ? "fabrica" : /VALE VERDE/.test(normal(loc.nome)) ? "campo" : "obra");
  const CHAO16 = { patio: ["#d8d8d0", "#c4c4bb"], fabrica: ["#cfcfc6", "#b6b6ad"], formas: ["#cdc2a6", "#b0a284"], campo: ["#c8a070", "#ad8452"], oficina: ["#96969e", "#808088"], obra: ["#d4ad74", "#bb9156"] };
  const ret = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const caixa = (ctx, x, y, w, h, c, claro, escuro) => { ret(ctx, x - 1, y - 1, w + 2, h + 2, E.k); ret(ctx, x, y, w, h, c); if (claro) ret(ctx, x, y, w, 1, claro); if (escuro) ret(ctx, x, y + h - 1, w, 1, escuro); };

  function arvore(ctx, x, y) {
    pintarGrade(ctx, ["......kkkk", "....kkLLHHkk", "...kLLHHHLLMk", "..kLLHHLLLMMMk", "..kMLLLLLMMMDk", ".kMMLLLMMMMDDDk", ".kMMMMMMMMDDDDk", ".kDMMMMMMDDDDDk",
      "..kDDMMDDDDDDk", "..kkDDDDDDDDkk", "...kkkDDDDkkk", ".....ktTTtk", ".....ktTTtk", "......kkkk"],
      { k: "#1c3c2c", D: "#2c6c44", M: "#3c9454", L: "#6cc070", H: "#a8e090", T: "#8a5630", t: "#5a3418" }, x, y);
  }
  function arbusto(ctx, x, y) { pintarGrade(ctx, ["..kkkk", ".kLHLMk", "kLLMMMDk", "kMMMMDDk", ".kkkkkk"], { k: "#1c3c2c", D: "#2c6c44", M: "#3c9454", L: "#6cc070", H: "#a8e090" }, x, y); }
  function flor(ctx, x, y, cor, q) { pintarGrade(ctx, q ? [".c.", "cyc", ".c.", ".g."] : ["..c", ".cyc", "..c", ".g."], { c: cor, y: "#f8e848", g: "#2c7c44" }, x, y); }
  function grama(ctx, x0, y0, w, h) {
    ret(ctx, x0, y0, w, h, E.grama);
    for (let y = y0; y < y0 + h; y += 8) for (let x = x0; x < x0 + w; x += 8) {
      const z = hash(x + ":" + y);
      if (z % 2) { const tx = x + (z >> 3) % 5, ty = y + (z >> 6) % 5; ret(ctx, tx, ty, 1, 2, E.grama2); ret(ctx, tx + 2, ty, 1, 2, E.grama2); ret(ctx, tx + 1, ty + 1, 1, 1, E.grama2); }
      if (z % 7 === 0) ret(ctx, x + (z >> 9) % 7, y + (z >> 12) % 7, 1, 1, E.grama3);
    }
  }
  function rua(ctx, x, y, w, h) { // calçamento claro com juntas
    ret(ctx, x, y, w, h, E.rua);
    ctx.fillStyle = E.rua2;
    for (let j = y; j < y + h; j += 8) ctx.fillRect(x, j, w, 1);
    for (let j = y; j < y + h; j += 8) for (let i = x + ((j / 8) % 2) * 4; i < x + w; i += 8) ctx.fillRect(i, j, 1, 8);
  }
  function cercaMadeira(ctx, l) {
    const poste = (x, y) => { ret(ctx, x, y, 3, 8, E.posteS); ret(ctx, x, y, 2, 7, E.poste); ret(ctx, x, y, 2, 1, E.ripa); };
    const ripas = (x, y, w) => { ret(ctx, x, y + 2, w, 2, E.posteS); ret(ctx, x, y + 2, w, 1, E.ripa); ret(ctx, x, y + 5, w, 1, E.posteS); };
    ripas(l.x, l.y - 2, LW); ripas(l.x, l.y + LH - 7, LW - 20);
    for (let x = l.x; x < l.x + LW - 2; x += 8) poste(x, l.y - 2);
    for (let x = l.x; x < l.x + LW - 22; x += 8) poste(x, l.y + LH - 7);
    poste(l.x + LW - 3, l.y + LH - 7);
    for (let y = l.y + 6; y < l.y + LH - 7; y += 8) { poste(l.x, y); poste(l.x + LW - 3, y); }
  }
  function cercaObra(ctx, l) { // tela laranja de obra (campo aberto)
    for (let x = l.x; x < l.x + LW - 20; x += 12) { ret(ctx, x, l.y + LH - 8, 2, 7, E.k); ret(ctx, x, l.y + LH - 8, 1, 6, "#f8f8f8"); }
    for (let x = l.x; x < l.x + LW - 20; x += 4) ret(ctx, x, l.y + LH - 6, 2, 2, (x / 4) % 2 ? "#f08030" : "#f8f8f8");
  }
  // prédio em 3/4: telhado (telha, metálico ou shed) + fachada com janelas e porta
  function predio(ctx, x, y, w, h, telhado, estilo, porta) {
    const rh = 15, [t1, t2] = telhado;
    ret(ctx, x - 2, y - 1, w + 4, rh + 2, E.k);
    for (let j = 0; j < rh; j++) {
      let c = t1;
      if (estilo === "telha") c = j % 4 === 3 ? t2 : t1;
      else if (estilo === "shed") c = (j % 5) < 2 ? mistura(t1, 255, 0.3) : j % 5 === 4 ? t2 : t1;
      ret(ctx, x - 1, y + j, w + 2, 1, c);
    }
    if (estilo === "metal") for (let i = x; i < x + w; i += 4) ret(ctx, i, y, 1, rh, t2);
    ret(ctx, x - 1, y, w + 2, 1, mistura(t1, 255, 0.45));
    ret(ctx, x - 2, y + rh, w + 4, 1, E.k);
    caixa(ctx, x, y + rh + 1, w, h - rh - 1, E.parede, null, E.parede2);
    ret(ctx, x, y + rh + 1, w, 2, mistura(E.parede2, 0, 0.15)); // sombra do beiral
    const janela = jx => { caixa(ctx, jx, y + rh + 6, 8, 7, E.vidro); ret(ctx, jx, y + rh + 6, 3, 1, E.vidro2); ret(ctx, jx, y + rh + 7, 1, 2, E.vidro2); ret(ctx, jx + 3, y + rh + 6, 1, 7, "#f8f8f8"); };
    const pw = porta || 9, px = x + Math.floor((w - pw) / 2);
    for (let jx = x + 4; jx + 8 < px - 2; jx += 12) janela(jx);
    for (let jx = px + pw + 4; jx + 8 <= x + w - 3; jx += 12) janela(jx);
    caixa(ctx, px, y + h - 13, pw, 13, E.porta);
    if (pw > 12) for (let j = y + h - 12; j < y + h; j += 2) ret(ctx, px, j, pw, 1, "#a8a8b0"); // portão de enrolar
    else { ret(ctx, px + pw - 3, y + h - 7, 1, 1, E.amarelo); ret(ctx, px - 2, y + h, pw + 4, 2, "#b8a888"); }
  }
  const vigas = (ctx, x, y, n, comp) => { for (let i = 0; i < n; i++) caixa(ctx, x + i, y - i * 5, comp, 4, E.concreto, E.concreto3, E.concreto2); };
  function lajeTT(ctx, x, y) { caixa(ctx, x, y, 24, 3, E.concreto, E.concreto3); [5, 16].forEach(d => caixa(ctx, x + d, y + 4, 3, 6, E.concreto2)); }
  function container(ctx, x, y, cor) { caixa(ctx, x, y, 30, 16, cor, mistura(cor, 255, 0.4), mistura(cor, 0, 0.3)); for (let i = x + 3; i < x + 30; i += 4) ret(ctx, i, y + 2, 1, 12, mistura(cor, 0, 0.2)); caixa(ctx, x + 20, y + 5, 6, 6, E.vidro); }
  function torreEscora(ctx, x, y, h) { // torre de escoramento: dois montantes com travamento em X
    ret(ctx, x, y, 2, h, E.k); ret(ctx, x + 9, y, 2, h, E.k); ret(ctx, x, y, 1, h, "#f08030"); ret(ctx, x + 9, y, 1, h, "#f08030");
    for (let j = y; j + 8 <= y + h; j += 8) { ret(ctx, x, j, 11, 1, "#d06020"); for (let k = 0; k < 8; k++) { ret(ctx, x + 1 + k, j + k, 1, 1, "#e8a040"); ret(ctx, x + 9 - k, j + k, 1, 1, "#e8a040"); } }
  }
  function painelForma(ctx, x, y) { caixa(ctx, x, y, 16, 9, "#7894b8", "#a8c0dc", "#4c6888"); ret(ctx, x + 5, y, 1, 9, "#4c6888"); ret(ctx, x + 10, y, 1, 9, "#4c6888"); ret(ctx, x, y + 4, 16, 1, "#5c7898"); }
  function bomba(ctx, x, y) { caixa(ctx, x, y, 8, 15, "#d83830", "#f07060", "#a02020"); caixa(ctx, x + 1, y + 2, 6, 3, "#d0f0ff"); ret(ctx, x + 8, y + 6, 2, 1, E.k); ret(ctx, x + 9, y + 6, 1, 6, E.k); }
  function guindasteEsteira(ctx, x, y) { // guindaste de esteira com lança treliçada
    caixa(ctx, x, y + 28, 30, 6, "#3a3c44", "#5a5c64"); for (let i = x + 1; i < x + 30; i += 3) ret(ctx, i, y + 30, 1, 2, "#202024");
    caixa(ctx, x + 4, y + 18, 22, 10, "#d83830", "#f07060", "#a02020"); caixa(ctx, x + 18, y + 20, 6, 5, E.vidro);
    for (let k = 0; k < 30; k++) { ret(ctx, x + 6 - k, y + 18 - k, 2, 2, E.k); ret(ctx, x + 6 - k, y + 18 - k, 1, 1, E.amarelo); if (k % 3 === 0) ret(ctx, x + 6 - k, y + 20 - k, 1, 1, E.amarelo2); }
  }
  function decoracao(ctx, loc, l) {
    switch (tema(loc)) {
      case "patio":
        predio(ctx, l.x + 8, l.y + 6, 58, 40, ["#e07838", "#b05420"], "telha", 9);
        bomba(ctx, l.x + 80, l.y + 26); arvore(ctx, l.x + 96, l.y + 4); arbusto(ctx, l.x + 106, l.y + 34); break;
      case "fabrica": // pré-fabricados: galpão com shed, pórtico rolante e pátio de peças
        predio(ctx, l.x + 6, l.y + 6, 62, 40, ["#9aa4b0", "#6c7684"], "shed", 18);
        lajeTT(ctx, l.x + 76, l.y + 34); vigas(ctx, l.x + 96, l.y + 40, 3, 26);
        ret(ctx, l.x + 74, l.y + 4, 3, 44, E.k); ret(ctx, l.x + 122, l.y + 4, 3, 44, E.k); ret(ctx, l.x + 74, l.y + 4, 2, 43, E.amarelo); ret(ctx, l.x + 122, l.y + 4, 2, 43, E.amarelo);
        caixa(ctx, l.x + 72, l.y + 2, 54, 4, E.amarelo, "#fce890", E.amarelo2); for (let i = l.x + 74; i < l.x + 124; i += 6) ret(ctx, i, l.y + 3, 1, 2, E.amarelo2);
        caixa(ctx, l.x + 95, l.y + 6, 8, 4, "#5a5c64"); break;
      case "formas": // locação de formas metálicas e escoramento
        predio(ctx, l.x + 6, l.y + 6, 50, 40, ["#3c78c8", "#285090"], "metal", 16);
        torreEscora(ctx, l.x + 62, l.y + 6, 40); torreEscora(ctx, l.x + 76, l.y + 10, 36);
        for (let i = 0; i < 4; i++) painelForma(ctx, l.x + 92 + (i % 2) * 2, l.y + 38 - i * 6);
        for (let i = 0; i < 4; i++) { ret(ctx, l.x + 92, l.y + 8 + i * 3, 30, 2, E.k); ret(ctx, l.x + 92, l.y + 8 + i * 3, 30, 1, "#b8bcc4"); ret(ctx, l.x + 120, l.y + 8 + i * 3, 2, 1, "#d83830"); } break;
      case "campo": // obra grande em campo aberto: contêineres, guindaste de esteira e pórtico pré-moldado sendo montado
        for (let i = 0; i < 14; i++) { const z = hash(loc.nome + i), tx = l.x + 4 + z % 116, ty = l.y + 50 + (z >> 5) % 38; ret(ctx, tx, ty, 1, 2, E.grama2); ret(ctx, tx + 2, ty, 1, 2, E.grama2); ret(ctx, tx + 1, ty + 1, 1, 2, "#4a9460"); } // tufos de mato
        arbusto(ctx, l.x + 112, l.y + 50); arbusto(ctx, l.x + 4, l.y + 48);
        container(ctx, l.x + 6, l.y + 8, "#e8e8e0"); container(ctx, l.x + 6, l.y + 28, "#3c9454");
        [0, 18, 36].forEach(d => caixa(ctx, l.x + 50 + d, l.y + 14, 4, 30, E.concreto, E.concreto3, E.concreto2));
        caixa(ctx, l.x + 48, l.y + 10, 44, 4, E.concreto, E.concreto3, E.concreto2);
        guindasteEsteira(ctx, l.x + 96, l.y + 12); break;
      case "oficina":
        predio(ctx, l.x + 6, l.y + 6, 60, 40, ["#d84838", "#a83028"], "metal", 20);
        for (let i = 0; i < 3; i++) { caixa(ctx, l.x + 84 + i * 11, l.y + 30, 8, 12, i === 1 ? "#3068d0" : "#c83830"); ret(ctx, l.x + 84 + i * 11, l.y + 34, 8, 1, E.k); }
        for (let i = 0; i < 3; i++) caixa(ctx, l.x + 88, l.y + 8 + i * 5, 16, 4, "#2a2a30", "#505058"); break;
      default: // obra comum: contêiner, grua e peças
        container(ctx, l.x + 8, l.y + 26, "#3870b8");
        ret(ctx, l.x + 95, l.y + 4, 5, 44, E.k); ret(ctx, l.x + 96, l.y + 5, 3, 42, E.amarelo); for (let j = l.y + 6; j < l.y + 46; j += 4) ret(ctx, l.x + 96, j, 3, 1, E.amarelo2);
        caixa(ctx, l.x + 80, l.y + 3, 44, 3, E.amarelo, "#fce890", E.amarelo2); caixa(ctx, l.x + 80, l.y + 6, 7, 4, "#606068");
        vigas(ctx, l.x + 44, l.y + 42, 3, 30);
    }
  }
  // ganchos animados (x, y do topo, comprimento) conforme o tema
  function ganchos(loc, l) {
    return ({ fabrica: [[l.x + 99, l.y + 10, 16]], campo: [[l.x + 72, l.y + 2, 22]], obra: [[l.x + 118, l.y + 6, 18]] })[tema(loc)] || [];
  }
  function placa(ctx, loc, l) {
    const ls = linhas(loc.nome, 24), w = Math.max(...ls.map(s => s.length)) * 4 + 5, hh = ls.length * 7 + 4, x = l.x + 5, y = l.y + LH - 10 - hh;
    ret(ctx, x + 3, y + hh, 3, 6, E.k); ret(ctx, x + w - 6, y + hh, 3, 6, E.k); ret(ctx, x + 4, y + hh, 1, 5, E.posteS); ret(ctx, x + w - 5, y + hh, 1, 5, E.posteS);
    caixa(ctx, x, y, w, hh, C.madeira); ret(ctx, x + 1, y + 1, w - 2, hh - 3, C.placa);
    ls.forEach((s, i) => escrever(ctx, s, x + 3, y + 3 + i * 7, C.texto));
  }
  function lote(ctx, loc, l, i, q) {
    const tm = tema(loc), [c1, c2] = CHAO16[tm];
    ret(ctx, l.x, l.y, LW, LH, c1);
    ctx.fillStyle = c2;
    if (tm === "patio" || tm === "fabrica") { for (let x = l.x + 15; x < l.x + LW; x += 16) ctx.fillRect(x, l.y, 1, LH); for (let y = l.y + 15; y < l.y + LH; y += 16) ctx.fillRect(l.x, y, LW, 1); }
    else for (let y = l.y; y < l.y + LH; y += 3) for (let x = l.x; x < l.x + LW; x += 3) if (hash(tm + x + "," + y) % 9 === 0) ctx.fillRect(x, y, 2, 1);
    if (tm === "campo") for (let x = l.x + 10; x < l.x + LW - 24; x += 1) if (x % 7 < 3) { ret(ctx, x, l.y + 96, 1, 1, c2); ret(ctx, x, l.y + 99, 1, 1, c2); } // marcas de pneu
    decoracao(ctx, loc, l);
    const cores = ["#f86848", "#f8f8f8", "#f8a0d0"];
    if (tm !== "campo") { flor(ctx, l.x + 4, l.y + 47, cores[i % 3], q); flor(ctx, l.x + 9, l.y + 48, cores[(i + 1) % 3], !q); }
    if (tm === "campo") cercaObra(ctx, l); else cercaMadeira(ctx, l);
    placa(ctx, loc, l);
    if (loc.mais) escrever(ctx, "+" + loc.mais, l.x + LW - 30, l.y + 48, E.k);
  }
  function cenario(L, locais, lotes, q) {
    const cv = document.createElement("canvas"); cv.width = L.W; cv.height = L.H;
    const ctx = cv.getContext("2d");
    grama(ctx, 0, 0, L.W, L.H);
    for (let r = 0; r <= L.rows; r++) rua(ctx, L.M, L.M + r * (LH + R), L.W - 2 * L.M, R);
    for (let c = 0; c <= L.cols; c++) rua(ctx, L.M + c * (LW + R), L.M, R, L.H - 2 * L.M);
    ctx.fillStyle = E.meio;
    for (let r = 0; r <= L.rows; r++) { const y = L.M + r * (LH + R); ctx.fillRect(L.M, y, L.W - 2 * L.M, 1); ctx.fillRect(L.M, y + R - 1, L.W - 2 * L.M, 1); }
    for (let c = 0; c <= L.cols; c++) { const x = L.M + c * (LW + R); ctx.fillRect(x, L.M, 1, L.H - 2 * L.M); ctx.fillRect(x + R - 1, L.M, 1, L.H - 2 * L.M); }
    locais.forEach((loc, i) => lote(ctx, loc, lotes[i], i, q));
    for (let i = locais.length; i < L.cols * L.rows; i++) { const l = loteEm(L, i); arvore(ctx, l.x + 20, l.y + 20); arvore(ctx, l.x + 70, l.y + 50); arbusto(ctx, l.x + 50, l.y + 24); flor(ctx, l.x + 40, l.y + 70, "#f86848", q); flor(ctx, l.x + 96, l.y + 30, "#f8f8f8", !q); }
    if (L.M) { // mata fechada em volta
      for (let y = -6; y < L.M - 4; y += 9) for (let x = -6 + (y % 2) * 6; x < L.W; x += 12) arvore(ctx, x, y);
      for (let y = L.H - L.M - 2; y < L.H; y += 9) for (let x = -6 + (y % 2) * 6; x < L.W; x += 12) arvore(ctx, x, y);
      for (let y = L.M - 4; y < L.H - L.M; y += 10) { arvore(ctx, -6, y); arvore(ctx, 4, y + 5); arvore(ctx, L.W - 12, y); arvore(ctx, L.W - 22, y + 5); }
    }
    return cv;
  }

  // ---------- disposição ----------
  function layout(n, larguraCss) {
    const S = larguraCss >= 1400 ? 3 : 2;
    let M = 24;
    if ((larguraCss / S - 2 * M - R) / (LW + R) < 1) M = 0;
    const cols = Math.max(1, Math.min(n, Math.floor((larguraCss / S - 2 * M - R) / (LW + R)))), rows = Math.ceil(n / cols);
    return { S, M, cols, rows, W: 2 * M + R + cols * (LW + R), H: 2 * M + R + rows * (LH + R) };
  }
  const loteEm = (L, i) => ({ x: L.M + R + (i % L.cols) * (LW + R), y: L.M + R + Math.floor(i / L.cols) * (LH + R) });
  // âncora do veículo = centro da base. Portão no canto de baixo à direita; o corredor sobe pela direita até a fila e vira à esquerda.
  const portao = l => ({ x: l.x + LW - 10, y: l.y + LH + R - 3 });
  function vagas(l, dims) {
    const filas = [l.y + 64, l.y + 86]; let f = 0, x = l.x + 6;
    return dims.map(d => {
      if (x + d.width > l.x + LW - 20) { f++; x = l.x + 6; }
      if (f > 1) return null;
      const v = { x: x + d.width / 2, y: filas[f] }; x += d.width + 3; return v;
    });
  }
  function caminho(L, a0, b0, vg) {
    const a = portao(a0), b = portao(b0), pts = [a];
    if (a.y !== b.y) {
      let vx = L.M + R / 2, melhor = Infinity;
      for (let c = 0; c <= L.cols; c++) { const x = L.M + R / 2 + c * (LW + R), d = Math.abs(x - a.x) + Math.abs(x - b.x); if (d < melhor) { melhor = d; vx = x; } }
      pts.push({ x: vx, y: a.y }, { x: vx, y: b.y });
    }
    pts.push(b, { x: b.x, y: vg.y }, vg);
    return pts;
  }

  window.mapaFrota = function (canvas, { locais, aoSelecionar }) {
    const ctx = canvas.getContext("2d"), quadroCv = document.createElement("canvas"), qctx = quadroCv.getContext("2d");
    let L, lotes, fundos, atores, t0, raf = 0, sel = null;
    function montar() {
      L = layout(locais.length, canvas.parentElement.clientWidth || 600);
      quadroCv.width = L.W; quadroCv.height = L.H;
      canvas.width = L.W * L.S; canvas.height = L.H * L.S; canvas.style.width = canvas.width + "px"; canvas.style.height = canvas.height + "px";
      lotes = locais.map((_, i) => loteEm(L, i));
      atores = [];
      locais.forEach((loc, li) => {
        const dims = loc.veiculos.map(v => sprite(v.tipo, v.cor, v.reboque, 0)), vs = vagas(lotes[li], dims);
        loc.mais = vs.filter(x => !x).length;
        loc.veiculos.forEach((v, vi) => {
          if (!vs[vi]) return;
          const pts = li === 0 ? [vs[vi]] : caminho(L, lotes[0], lotes[li], vs[vi]);
          atores.push({ v, pts, w: dims[vi].width, h: dims[vi].height, atraso: li === 0 ? 0 : atores.length * 200, fim: li === 0 ? 1 : -1 });
        });
      });
      fundos = [0, 1].map(q => cenario(L, locais, lotes, q));
      t0 = performance.now() - (reduzir.matches ? 1e9 : 0);
    }
    function pos(a, d) {
      let x = a.pts[0].x, y = a.pts[0].y, dir = 1;
      for (let i = 1; i < a.pts.length && d > 0; i++) {
        const p = a.pts[i - 1], q = a.pts[i], seg = Math.abs(q.x - p.x) + Math.abs(q.y - p.y), k = Math.min(1, d / seg);
        if (q.x !== p.x) dir = q.x > p.x ? 1 : -1;
        x = p.x + (q.x - p.x) * k; y = p.y + (q.y - p.y) * k; d -= seg;
      }
      return { x, y, dir: a.pts.length === 1 ? a.fim : dir, andando: d < 0 };
    }
    function etiqueta(o) { // balão com o modelo em cima do veículo escolhido
      const s = normal(o.a.v.rotulo).slice(0, 24), w = s.length * 4 + 5, x = Math.max(1, Math.min(L.W - w - 1, Math.round(o.p.x - w / 2))), y = Math.max(1, Math.round(o.p.y - o.a.h - 14));
      qctx.fillStyle = C.k; qctx.fillRect(x - 1, y - 1, w + 2, 11); qctx.fillStyle = "#f8f8f8"; qctx.fillRect(x, y, w, 9);
      qctx.fillStyle = C.k; qctx.fillRect(Math.round(o.p.x) - 1, y + 10, 3, 1); qctx.fillRect(Math.round(o.p.x), y + 11, 1, 1);
      escrever(qctx, s, x + 3, y + 2, C.k);
    }
    function quadro(t) {
      raf = 0;
      if (!canvas.isConnected || canvas.offsetParent === null) return; // aba escondida: para (volta ao reabrir)
      const q = reduzir.matches ? 0 : Math.floor(t / 500) % 2;
      qctx.drawImage(fundos[q], 0, 0);
      locais.forEach((loc, i) => ganchos(loc, lotes[i]).forEach(([gx, gy, n]) => { // gancho dos guindastes balançando
        const hx = gx + (reduzir.matches ? 0 : Math.round(Math.sin(t / 700 + i) * 2));
        qctx.fillStyle = C.k; qctx.fillRect(hx, gy, 1, n); qctx.fillRect(hx - 1, gy + n, 3, 2);
      }));
      let movendo = false;
      const ps = atores.map(a => { const dt = t - t0 - a.atraso; if (dt < 0) { movendo = true; return null; } const p = pos(a, dt * 0.09); if (p.andando) movendo = true; return { a, p }; }).filter(Boolean);
      ps.sort((m, n) => m.p.y - n.p.y).forEach(({ a, p }) => {
        const qq = p.andando && Math.floor(t / 90) % 2, img = sprite(a.v.tipo, a.v.cor, a.v.reboque, qq ? 1 : 0), x = Math.round(p.x - a.w / 2), y = Math.round(p.y - a.h) - (qq ? 1 : 0);
        qctx.fillStyle = "rgba(32,32,48,.28)"; qctx.fillRect(x + 2, Math.round(p.y) - 1, a.w - 3, 2);
        if (p.dir < 0) { qctx.save(); qctx.translate(x + a.w, y); qctx.scale(-1, 1); qctx.drawImage(img, 0, 0); qctx.restore(); } else qctx.drawImage(img, x, y);
      });
      const s = sel && ps.find(o => o.a.v.id === sel);
      if (s) etiqueta(s);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(quadroCv, 0, 0, canvas.width, canvas.height);
      canvas._pos = ps;
      if (!reduzir.matches || movendo) raf = requestAnimationFrame(quadro);
    }
    canvas.onclick = e => {
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * L.W, y = (e.clientY - r.top) / r.height * L.H;
      const alvo = (canvas._pos || []).filter(o => x >= o.p.x - o.a.w / 2 - 2 && x <= o.p.x + o.a.w / 2 + 2 && y >= o.p.y - o.a.h - 2 && y <= o.p.y + 2)
        .sort((m, n) => Math.abs(m.p.x - x) + Math.abs(m.p.y - y) - Math.abs(n.p.x - x) - Math.abs(n.p.y - y))[0];
      sel = alvo ? alvo.a.v.id : null;
      if (aoSelecionar) aoSelecionar(alvo ? alvo.a.v : null);
      if (!raf) raf = requestAnimationFrame(quadro);
    };
    const api = {
      repetir() { cancelAnimationFrame(raf); montar(); raf = requestAnimationFrame(quadro); },
      selecionar(id) { sel = id; if (!raf) raf = requestAnimationFrame(quadro); },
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
  window.mapaFrota.sprite = sprite; // usado só para conferir os desenhos
})();
