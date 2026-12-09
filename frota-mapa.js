// Mapa da frota: vista de cima em pixel art (canvas), só representativa.
// Cada local vira um lote numa grade de estradas; os veículos saem do pátio (lote 0) e andam pela estrada até o lote do seu local.
// Uso: const m = mapaFrota(canvas, { locais: [{nome, tipo: "patio"|"obra"|"oficina", veiculos: [{id, nome, tipo: "caminhao"|"leve"|"maquina", ...}]}], aoSelecionar });
//      m.repetir(); m.parar();
(function () {
  const LW = 104, LH = 84, R = 16; // lote e estrada, em pixels-base (o canvas é ampliado em escala inteira)
  const CORES = ["#d9452b", "#2b6cd9", "#e0a11b", "#2f9e57", "#8a3fd1", "#e0662b", "#1aa3a3", "#c23b7a"];
  const TELHADO = { patio: "#3c5a8a", obra: "#a8572e", oficina: "#9b2c2c" };
  const CHAO = { patio: ["#c4bfb2", "#b5b0a3"], obra: ["#cfa978", "#c09865"], oficina: ["#9a9ca1", "#8c8e93"] };
  const hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const reduzir = matchMedia("(prefers-reduced-motion: reduce)");
  const MAXC = 17; // caracteres por linha da placa
  // placa: sem o código da proposta (ex.: "012-ARN-2026 - "), em até 2 linhas quebradas nas palavras
  function rotulo(nome) {
    const ps = String(nome).replace(/^\d+-[A-Z]+-\d{4}\s*-\s*/, "").split(/\s+/), ls = [""];
    ps.forEach(p => { const a = ls[ls.length - 1]; if (!a || (a + " " + p).length <= MAXC) ls[ls.length - 1] = a ? a + " " + p : p; else ls.push(p); });
    const r = ls.slice(0, 2).map(s => (s.length > MAXC ? s.slice(0, MAXC - 1) + "…" : s));
    if (ls.length > 2) r[1] = r[1].slice(0, MAXC - 1) + "…";
    return r;
  }

  function layout(n, larguraCss) {
    const S = larguraCss >= 1000 ? 3 : 2;
    const cols = Math.max(1, Math.min(n, Math.floor((larguraCss / S - R) / (LW + R))));
    const rows = Math.ceil(n / cols);
    return { S, cols, rows, W: R + cols * (LW + R), H: R + rows * (LH + R) };
  }
  const lote = (i, cols) => ({ x: R + (i % cols) * (LW + R), y: R + Math.floor(i / cols) * (LH + R), lin: Math.floor(i / cols) });
  // portão: na cerca de baixo, à direita (a placa com o nome fica à esquerda)
  const portao = l => ({ x: l.x + LW - 12, y: l.y + LH + R / 2 });
  const vaga = (l, i) => ({ x: l.x + 8 + (i % 5) * 19, y: l.y + 34 + Math.floor(i / 5 % 2) * 14 });

  // caminho em "L" pela grade: estrada horizontal do pátio -> estrada vertical mais próxima -> estrada horizontal do destino -> vaga
  function caminho(origem, destino, vg, W) {
    const a = portao(origem), b = portao(destino), pts = [a];
    if (a.y !== b.y) {
      const vxs = []; for (let x = R / 2; x <= W; x += LW + R) vxs.push(x);
      const vx = vxs.reduce((m, x) => (Math.abs(x - (a.x + b.x) / 2) < Math.abs(m - (a.x + b.x) / 2) ? x : m));
      pts.push({ x: vx, y: a.y }, { x: vx, y: b.y });
    }
    pts.push(b, { x: b.x, y: destino.y + LH - 27 }, { x: vg.x + 7, y: destino.y + LH - 27 }, { x: vg.x + 7, y: vg.y + 4 });
    return pts;
  }

  function fundo(ctx, L) {
    for (let y = 0; y < L.H; y += 8) for (let x = 0; x < L.W; x += 8) {
      ctx.fillStyle = (x / 8 + y / 8) % 2 ? "#79c268" : "#72ba61"; ctx.fillRect(x, y, 8, 8);
    }
    ctx.fillStyle = "#d8c08a"; // estradas
    for (let r = 0; r <= L.rows; r++) ctx.fillRect(0, r * (LH + R), L.W, R);
    for (let c = 0; c <= L.cols; c++) ctx.fillRect(c * (LW + R), 0, R, L.H);
    ctx.fillStyle = "#c9ad74";
    for (let r = 0; r <= L.rows; r++) for (let x = 2; x < L.W; x += 8) ctx.fillRect(x, r * (LH + R) + R / 2, 4, 1);
  }
  function arvore(ctx, x, y) {
    ctx.fillStyle = "#6b4a2b"; ctx.fillRect(x + 3, y + 7, 2, 3);
    ctx.fillStyle = "#2f7d3a"; ctx.fillRect(x, y + 2, 8, 6); ctx.fillRect(x + 2, y, 4, 9);
    ctx.fillStyle = "#4fa356"; ctx.fillRect(x + 2, y + 2, 2, 2);
  }
  function desenharLote(ctx, loc, l, t) {
    const [c1, c2] = CHAO[loc.tipo];
    for (let y = 0; y < LH; y += 4) for (let x = 0; x < LW; x += 4) { ctx.fillStyle = (hash(loc.nome + x + "," + y) % 7) ? c1 : c2; ctx.fillRect(l.x + x, l.y + y, 4, 4); }
    ctx.fillStyle = "#5a4630"; // cerca
    ctx.fillRect(l.x, l.y, LW, 1); ctx.fillRect(l.x, l.y, 1, LH); ctx.fillRect(l.x + LW - 1, l.y, 1, LH);
    ctx.fillRect(l.x, l.y + LH - 1, LW - 20, 1); ctx.fillRect(l.x + LW - 4, l.y + LH - 1, 4, 1);
    // galpão
    ctx.fillStyle = "#e9e2d0"; ctx.fillRect(l.x + 6, l.y + 10, 44, 20);
    ctx.fillStyle = TELHADO[loc.tipo]; ctx.fillRect(l.x + 4, l.y + 4, 48, 8);
    ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(l.x + 4, l.y + 11, 48, 1);
    ctx.fillStyle = "#6b5b45"; ctx.fillRect(l.x + 22, l.y + 20, 10, 10);
    ctx.fillStyle = "#9fc7e6"; ctx.fillRect(l.x + 10, l.y + 16, 6, 4); ctx.fillRect(l.x + 38, l.y + 16, 6, 4);
    if (loc.tipo === "obra") { // grua com gancho balançando e peças pré-moldadas empilhadas
      const gx = l.x + 74, gy = l.y + 4, sw = reduzir.matches ? 0 : Math.round(Math.sin(t / 600) * 2);
      ctx.fillStyle = "#f0b323"; ctx.fillRect(gx, gy, 3, 30); ctx.fillRect(gx - 14, gy, 36, 3);
      ctx.fillStyle = "#333"; ctx.fillRect(gx + 16 + sw, gy + 3, 1, 12); ctx.fillRect(gx + 15 + sw, gy + 15, 3, 2);
      ctx.fillStyle = "#9a9a96"; ctx.fillRect(l.x + 58, l.y + 30, 18, 3); ctx.fillRect(l.x + 60, l.y + 27, 18, 3);
    } else if (loc.tipo === "patio") { arvore(ctx, l.x + 80, l.y + 8); arvore(ctx, l.x + 90, l.y + 16); }
    else { ctx.fillStyle = "#f0b323"; for (let i = 0; i < 4; i++) ctx.fillRect(l.x + 60 + i * 8, l.y + 14, 4, 4); }
    // placa com o nome
    const linhas = rotulo(loc.nome);
    ctx.font = "bold 7px ui-monospace, Consolas, monospace";
    const w = Math.min(LW - 28, Math.ceil(Math.max(...linhas.map(s => ctx.measureText(s).width))) + 6), hp = linhas.length * 8 + 3;
    ctx.fillStyle = "#3b2a1a"; ctx.fillRect(l.x + 4, l.y + LH - 5 - hp, w, hp);
    ctx.fillStyle = "#fff8e6"; linhas.forEach((s, i) => ctx.fillText(s, l.x + 7, l.y + LH - 5 - hp + 8.5 + i * 8, w - 6));
    if (loc.mais) { ctx.fillStyle = "#3b2a1a"; ctx.fillText("+" + loc.mais, l.x + LW - 24, l.y + 31); }
  }
  // sprite virado para a direita; dir -1 espelha; quique de 1px enquanto anda
  function desenharVeic(ctx, v, x, y, dir, quique) {
    ctx.save(); ctx.translate(Math.round(x), Math.round(y) - quique);
    if (dir < 0) { ctx.translate(14, 0); ctx.scale(-1, 1); }
    ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(1, 8 + quique, 13, 2);
    const cor = CORES[hash(v.id) % CORES.length];
    if (v.tipo === "leve") {
      ctx.fillStyle = cor; ctx.fillRect(1, 3, 12, 5); ctx.fillRect(4, 1, 6, 3);
      ctx.fillStyle = "#bfe3ff"; ctx.fillRect(5, 2, 2, 2); ctx.fillRect(8, 2, 1, 2);
    } else if (v.tipo === "maquina") {
      ctx.fillStyle = "#f0b323"; ctx.fillRect(1, 3, 9, 5); ctx.fillRect(2, 0, 4, 3);
      ctx.fillStyle = "#555"; ctx.fillRect(10, 1, 1, 7); ctx.fillRect(11, 6, 3, 1);
    } else {
      ctx.fillStyle = cor; ctx.fillRect(0, 2, 9, 6);
      ctx.fillStyle = "#e9e9e9"; ctx.fillRect(9, 1, 5, 7);
      ctx.fillStyle = "#bfe3ff"; ctx.fillRect(11, 2, 3, 2);
    }
    ctx.fillStyle = "#222"; ctx.fillRect(2, 8, 3, 2); ctx.fillRect(9, 8, 3, 2);
    ctx.restore();
  }

  window.mapaFrota = function (canvas, { locais, aoSelecionar }) {
    const ctx = canvas.getContext("2d");
    let L, lotes, atores, t0, raf = 0, sel = null;
    function montar() {
      L = layout(locais.length, canvas.parentElement.clientWidth || 600);
      canvas.width = L.W * L.S; canvas.height = L.H * L.S;
      canvas.style.width = L.W * L.S + "px"; canvas.style.height = L.H * L.S + "px";
      lotes = locais.map((_, i) => lote(i, L.cols));
      atores = locais.flatMap((loc, li) => loc.veiculos.slice(0, 10).map((v, vi) => {
        const vg = vaga(lotes[li], vi);
        const pts = li === 0 ? [{ x: vg.x + 7, y: vg.y + 4 }] : caminho(lotes[0], lotes[li], vg, L.W);
        return { v, pts, atraso: vi * 220 + li * 120, dist: pts.slice(1).reduce((s, p, i) => s + Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), 0) };
      }));
      locais.forEach(loc => { loc.mais = Math.max(0, loc.veiculos.length - 10); });
      t0 = performance.now() - (reduzir.matches ? 1e9 : 0);
    }
    // posição na linha poligonal após andar `d` pixels
    function pos(a, d) {
      let x = a.pts[0].x, y = a.pts[0].y, dir = 1;
      for (let i = 1; i < a.pts.length && d > 0; i++) {
        const p = a.pts[i - 1], q = a.pts[i], seg = Math.abs(q.x - p.x) + Math.abs(q.y - p.y), k = Math.min(1, d / seg);
        if (q.x !== p.x) dir = q.x > p.x ? 1 : -1;
        x = p.x + (q.x - p.x) * k; y = p.y + (q.y - p.y) * k; d -= seg;
      }
      return { x: x - 7, y: y - 8, dir, andando: d < 0 };
    }
    function quadro(t) {
      raf = 0;
      if (!canvas.isConnected || canvas.offsetParent === null) return; // aba escondida: para (volta ao reabrir)
      ctx.setTransform(L.S, 0, 0, L.S, 0, 0); ctx.imageSmoothingEnabled = false;
      fundo(ctx, L);
      locais.forEach((loc, i) => desenharLote(ctx, loc, lotes[i], t));
      let movendo = false;
      const vel = 0.06; // px-base por ms
      const ps = atores.map(a => { const p = pos(a, Math.max(0, (t - t0 - a.atraso) * vel)); if (p.andando || t - t0 < a.atraso) movendo = true; return { a, p }; });
      ps.sort((m, n) => m.p.y - n.p.y).forEach(({ a, p }) => desenharVeic(ctx, a.v, p.x, p.y, p.dir, p.andando && Math.floor(t / 140) % 2 ? 1 : 0));
      const s = sel && ps.find(o => o.a.v.id === sel);
      if (s && Math.floor(t / 400) % 2) { ctx.fillStyle = "#fff"; ctx.fillRect(s.p.x + 4, s.p.y - 8, 7, 2); ctx.fillRect(s.p.x + 5, s.p.y - 6, 5, 2); ctx.fillRect(s.p.x + 6, s.p.y - 4, 3, 2); }
      canvas._pos = ps;
      if (!reduzir.matches || movendo) raf = requestAnimationFrame(quadro);
    }
    canvas.onclick = e => {
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * L.W, y = (e.clientY - r.top) / r.height * L.H;
      const alvo = (canvas._pos || []).filter(o => x >= o.p.x - 3 && x <= o.p.x + 17 && y >= o.p.y - 4 && y <= o.p.y + 12)
        .sort((m, n) => Math.hypot(m.p.x + 7 - x, m.p.y + 4 - y) - Math.hypot(n.p.x + 7 - x, n.p.y + 4 - y))[0];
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
})();
