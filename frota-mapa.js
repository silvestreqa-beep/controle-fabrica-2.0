// Mapa da frota: vista de cima em pixel art (estilo dos portáteis coloridos antigos), só representativa.
// Cada local vira um lote cercado numa grade de estradas; os veículos saem do pátio (lote 0) e andam até o lote do seu local.
// Tudo é desenhado em "pixels-base" num canvas fora da tela e ampliado em escala inteira (sem suavizar) no canvas visível.
// Uso: const m = mapaFrota(canvas, { locais: [{nome, tipo: "patio"|"obra"|"oficina", veiculos: [{id, rotulo, tipo, cor, reboque}]}], aoSelecionar });
//      m.repetir(); m.selecionar(id); m.parar();   mapaFrota.tipo(categoria, texto) -> tipo do desenho; mapaFrota.cor(nome, semente) -> hex
(function () {
  const LW = 128, LH = 112, R = 16; // lote e estrada
  const reduzir = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- cores ----------
  const C = {
    k: "#202030", grama: "#8cd068", tufo: "#5ca848", estrada: "#f0d8a0", pedra: "#d8b878", borda: "#c09858",
    cerca: "#f8f8f8", cercaS: "#a8a8b8", parede: "#f8f0d0", paredeS: "#d8c8a0", vidro: "#68a8e0", brilho: "#d0f0ff",
    madeira: "#a86830", madeiraS: "#784818", placa: "#f8e8b0", texto: "#402810", amarelo: "#f8c828", amareloS: "#c89818",
  };
  const CHAO = { patio: ["#d0d0c8", "#b8b8b0"], obra: ["#d8b070", "#c09050"], oficina: ["#90909a", "#78787f"] };
  const TELHADO = { patio: ["#4878c8", "#3058a0"], obra: ["#3870b8", "#285890"], oficina: ["#d84838", "#a83028"] };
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

  // ---------- cenário (estático; um fundo por quadro das flores) ----------
  function arvore(ctx, x, y) {
    pintarGrade(ctx, [".....kkkkkk", "...kkLLLLMMkk", "..kLLLLMMMMMMk", ".kLLLMMMMMMMDDk", ".kLLMMMMMMMMDDk", "kLLMMMMMMMMMMDDk", "kLMMMMMMMMMMMDDk", "kMMMMMMMMMMMDDDk", "kMMMMMMMMMMDDDDk",
      ".kMMMMMMMMDDDDk", ".kDMMMMMDDDDDDk", "..kDDDDDDDDDDk", "...kkDDDDDDkk", ".....kTTtTk", ".....kTTtTk", "....kkTTtTkk", "....kkkkkkkk"],
      { k: "#183018", L: "#90d860", M: "#58a840", D: "#306830", T: "#905828", t: "#603818" }, x, y);
  }
  function flor(ctx, x, y, cor, q) {
    pintarGrade(ctx, q ? [".c.", "cyc", ".c.", ".g."] : ["..c", ".cyc", "..c", ".g."], { c: cor, y: "#f8e848", g: "#38883a" }, x, y);
  }
  function grama(ctx, x0, y0, w, h) {
    ctx.fillStyle = C.grama; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = C.tufo;
    for (let y = y0; y < y0 + h; y += 8) for (let x = x0; x < x0 + w; x += 8) {
      const z = hash(x + ":" + y); if (z % 3) continue;
      const tx = x + (z >> 3) % 5, ty = y + (z >> 6) % 5; ctx.fillRect(tx, ty, 1, 1); ctx.fillRect(tx + 2, ty, 1, 1); ctx.fillRect(tx + 1, ty + 1, 1, 1);
    }
  }
  function estrada(ctx, x, y, w, h) {
    ctx.fillStyle = C.estrada; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.pedra;
    for (let j = y; j < y + h; j += 4) for (let i = x; i < x + w; i += 4) if (hash(i + "/" + j) % 9 === 0) ctx.fillRect(i + 1, j + 1, 1, 1);
  }
  function cerca(ctx, l) {
    const poste = (x, y) => { ctx.fillStyle = C.k; ctx.fillRect(x, y, 3, 6); ctx.fillStyle = C.cerca; ctx.fillRect(x + 1, y, 1, 5); };
    ctx.fillStyle = C.cercaS; ctx.fillRect(l.x, l.y + 2, LW, 1); ctx.fillRect(l.x, l.y + LH - 4, LW - 20, 1);
    for (let x = l.x; x < l.x + LW - 2; x += 5) poste(x, l.y);
    for (let x = l.x; x < l.x + LW - 22; x += 5) poste(x, l.y + LH - 6);
    poste(l.x + LW - 3, l.y + LH - 6);
    for (let y = l.y + 5; y < l.y + LH - 6; y += 5) { poste(l.x, y); poste(l.x + LW - 3, y); }
  }
  function galpao(ctx, x, y, w, h, tipo) {
    const [t1, t2] = TELHADO[tipo];
    ctx.fillStyle = C.k; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    for (let j = 0; j < 12; j++) { ctx.fillStyle = j % 3 === 2 ? t2 : t1; ctx.fillRect(x, y + j, w, 1); }
    ctx.fillStyle = mistura(t1, 255, 0.35); ctx.fillRect(x, y, w, 1);
    ctx.fillStyle = C.k; ctx.fillRect(x, y + 12, w, 1);
    ctx.fillStyle = C.parede; ctx.fillRect(x, y + 13, w, h - 13);
    ctx.fillStyle = C.paredeS; ctx.fillRect(x, y + h - 3, w, 3);
    const janela = jx => { ctx.fillStyle = C.k; ctx.fillRect(jx, y + 17, 8, 7); ctx.fillStyle = C.vidro; ctx.fillRect(jx + 1, y + 18, 6, 5); ctx.fillStyle = C.brilho; ctx.fillRect(jx + 1, y + 18, 2, 1); ctx.fillRect(jx + 1, y + 19, 1, 1); };
    janela(x + 4); janela(x + w - 12);
    const pw = tipo === "obra" ? 8 : 18, px = x + Math.floor((w - pw) / 2);
    ctx.fillStyle = C.k; ctx.fillRect(px - 1, y + h - 16, pw + 2, 16);
    for (let j = 0; j < 15; j++) { ctx.fillStyle = tipo === "oficina" ? (j % 2 ? "#a0a0a8" : "#c0c0c8") : j % 4 === 3 ? "#5a4a38" : "#7a6248"; ctx.fillRect(px, y + h - 15 + j, pw, 1); }
  }
  function decoracao(ctx, loc, l) {
    const x = l.x + 82, y = l.y + 8;
    if (loc.tipo === "obra") {
      ctx.fillStyle = C.k; ctx.fillRect(x + 13, y - 2, 5, 36); ctx.fillRect(x - 1, y - 3, 40, 5); // grua
      ctx.fillStyle = C.amarelo; ctx.fillRect(x + 14, y - 1, 3, 34); ctx.fillRect(x, y - 2, 38, 3);
      ctx.fillStyle = C.amareloS; for (let j = 0; j < 34; j += 4) ctx.fillRect(x + 14, y + j, 3, 1); for (let i = 0; i < 38; i += 4) ctx.fillRect(x + i, y, 1, 1);
      ctx.fillStyle = "#606060"; ctx.fillRect(x, y + 1, 6, 4); // contrapeso
      for (let i = 0; i < 3; i++) { const py = l.y + 36 - i * 4, pxx = l.x + 74 + i; ctx.fillStyle = C.k; ctx.fillRect(pxx - 1, py - 1, 26, 5); ctx.fillStyle = "#c8c8c0"; ctx.fillRect(pxx, py, 24, 3); ctx.fillStyle = "#e8e8e0"; ctx.fillRect(pxx, py, 24, 1); } // vigas pré-moldadas
      [[l.x + 104, l.y + 40], [l.x + 112, l.y + 40]].forEach(([cx, cy]) => { ctx.fillStyle = C.k; ctx.fillRect(cx, cy, 5, 6); ctx.fillStyle = "#f08030"; ctx.fillRect(cx + 1, cy, 3, 5); ctx.fillStyle = "#f8f8f8"; ctx.fillRect(cx + 1, cy + 2, 3, 1); });
    } else if (loc.tipo === "patio") {
      arvore(ctx, l.x + 92, l.y + 6); arvore(ctx, l.x + 108, l.y + 14);
      const bx = l.x + 78, by = l.y + 24; // bomba de combustível
      ctx.fillStyle = C.k; ctx.fillRect(bx - 1, by - 1, 9, 17); ctx.fillStyle = "#d83830"; ctx.fillRect(bx, by, 7, 15); ctx.fillStyle = C.brilho; ctx.fillRect(bx + 1, by + 2, 5, 3); ctx.fillStyle = "#202030"; ctx.fillRect(bx + 7, by + 6, 2, 1); ctx.fillRect(bx + 8, by + 6, 1, 6);
    } else { // oficina: tambores de óleo e pilha de pneus
      for (let i = 0; i < 3; i++) { const bx = l.x + 84 + i * 10, by = l.y + 26; ctx.fillStyle = C.k; ctx.fillRect(bx - 1, by - 1, 9, 13); ctx.fillStyle = i === 1 ? "#3068d0" : "#c83830"; ctx.fillRect(bx, by, 7, 11); ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.fillRect(bx + 1, by, 1, 11); ctx.fillStyle = C.k; ctx.fillRect(bx, by + 3, 7, 1); ctx.fillRect(bx, by + 7, 7, 1); }
      for (let i = 0; i < 3; i++) { ctx.fillStyle = "#202024"; ctx.fillRect(l.x + 88, l.y + 10 + i * 4, 14, 4); ctx.fillStyle = "#505058"; ctx.fillRect(l.x + 91, l.y + 11 + i * 4, 8, 2); }
    }
  }
  function placa(ctx, loc, l) {
    const ls = linhas(loc.nome, 24), w = Math.max(...ls.map(s => s.length)) * 4 + 5, hh = ls.length * 7 + 4, x = l.x + 5, y = l.y + LH - 9 - hh;
    ctx.fillStyle = C.k; ctx.fillRect(x + 3, y + hh, 3, 6); ctx.fillRect(x + w - 6, y + hh, 3, 6);
    ctx.fillStyle = C.madeiraS; ctx.fillRect(x + 4, y + hh, 1, 5); ctx.fillRect(x + w - 5, y + hh, 1, 5);
    ctx.fillStyle = C.k; ctx.fillRect(x - 1, y - 1, w + 2, hh + 2);
    ctx.fillStyle = C.madeira; ctx.fillRect(x, y, w, hh);
    ctx.fillStyle = C.placa; ctx.fillRect(x + 1, y + 1, w - 2, hh - 3);
    ls.forEach((s, i) => escrever(ctx, s, x + 3, y + 3 + i * 7, C.texto));
  }
  function lote(ctx, loc, l, i, q) {
    const [c1, c2] = CHAO[loc.tipo];
    ctx.fillStyle = c1; ctx.fillRect(l.x, l.y, LW, LH);
    ctx.fillStyle = c2;
    if (loc.tipo === "patio") { for (let x = l.x + 15; x < l.x + LW; x += 16) ctx.fillRect(x, l.y, 1, LH); for (let y = l.y + 15; y < l.y + LH; y += 16) ctx.fillRect(l.x, y, LW, 1); }
    else for (let y = l.y; y < l.y + LH; y += 3) for (let x = l.x; x < l.x + LW; x += 3) if (hash(loc.tipo + x + "," + y) % 11 === 0) ctx.fillRect(x, y, 2, 1);
    galpao(ctx, l.x + 8, l.y + 8, loc.tipo === "obra" ? 44 : 60, 36, loc.tipo);
    decoracao(ctx, loc, l);
    const cores = ["#f85858", "#f8f8f8", "#f8a0d0"];
    flor(ctx, l.x + 4, l.y + 46, cores[i % 3], q); flor(ctx, l.x + 70, l.y + 44, cores[(i + 1) % 3], !q);
    cerca(ctx, l);
    placa(ctx, loc, l);
    if (loc.mais) escrever(ctx, "+" + loc.mais, l.x + LW - 30, l.y + 47, C.k);
  }
  function cenario(L, locais, lotes, q) {
    const cv = document.createElement("canvas"); cv.width = L.W; cv.height = L.H;
    const ctx = cv.getContext("2d");
    grama(ctx, 0, 0, L.W, L.H);
    for (let r = 0; r <= L.rows; r++) estrada(ctx, L.M, L.M + r * (LH + R), L.W - 2 * L.M, R);
    for (let c = 0; c <= L.cols; c++) estrada(ctx, L.M + c * (LW + R), L.M, R, L.H - 2 * L.M);
    ctx.fillStyle = C.borda;
    for (let r = 0; r <= L.rows; r++) { const y = L.M + r * (LH + R); ctx.fillRect(L.M, y, L.W - 2 * L.M, 1); ctx.fillRect(L.M, y + R - 1, L.W - 2 * L.M, 1); }
    locais.forEach((loc, i) => lote(ctx, loc, lotes[i], i, q));
    if (L.M) { // mata em volta
      for (let x = -4; x < L.W; x += 14) { arvore(ctx, x, -6); arvore(ctx, x + 7, L.H - 14); }
      for (let y = 8; y < L.H - 14; y += 14) { arvore(ctx, -6, y); arvore(ctx, L.W - 12, y); }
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
      locais.forEach((loc, i) => { // gancho da grua balançando
        if (loc.tipo !== "obra") return;
        const l = lotes[i], hx = l.x + 112 + (reduzir.matches ? 0 : Math.round(Math.sin(t / 700) * 2)), hy = l.y + 9;
        qctx.fillStyle = C.k; qctx.fillRect(hx, hy, 1, 14); qctx.fillRect(hx - 1, hy + 14, 3, 2);
      });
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
