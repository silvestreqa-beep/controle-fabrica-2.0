// Mapa 3D da frota (Three.js + modelos CC0 da Kenney). Só representativo: cada veículo sai do pátio e estaciona no local do dia.
// Mundo em metros: X = colunas, Z = linhas; três áreas (RB, empresas do grupo, obras externas) separadas por avenidas.
// Nomes, placas e balão são HTML por cima do canvas (texto nítido e clicável).
import * as THREE from "./three.min.js";

// veículos em escala 2x (para ler bem em tela pequena); lote compacto: faixa do fundo (~15 m) para o cenário e 3 filas de vagas na frente
const ESC_V = 2, LT = 44, RD = 5, PASSO = LT + RD, GAP = 6, VAGA = 9.8, FILAS = [21, 30.5, 40]; // escala dos veículos, lote, rua, avenida entre áreas, vaga, filas (a partir do fundo do lote)
const VEL = 16, ESPERA = 0.22;                                                       // m/s; intervalo entre saídas do pátio
const reduzir = matchMedia("(prefers-reduced-motion: reduce)");
const BASE = new URL(".", import.meta.url).href;
const loader = new THREE.GLTFLoader();
const modelos = new Map(); // caminho -> Promise<gltf.scene>
const carregar = p => { if (!modelos.has(p)) modelos.set(p, loader.loadAsync(BASE + p).then(g => g.scene)); return modelos.get(p); };

// ---------- materiais simples (estilo low-poly) ----------
const mats = new Map();
const mat = (cor, extra) => { const k = cor + (extra ? JSON.stringify(extra) : ""); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.85, metalness: 0, flatShading: true, ...extra })); return mats.get(k); };
const geoBox = new THREE.BoxGeometry(1, 1, 1);
function caixa(pai, w, h, d, cor, x, y, z, ry = 0) { // y = base da caixa
  const m = new THREE.Mesh(geoBox, mat(cor)); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true; pai.add(m); return m;
}
function cilindro(pai, r, h, cor, x, y, z, eixoX) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat(cor)); m.position.set(x, y, z); if (eixoX) m.rotation.z = Math.PI / 2;
  m.castShadow = true; pai.add(m); return m;
}
const geoCopa = new THREE.IcosahedronGeometry(1, 1), geoTronco = new THREE.CylinderGeometry(0.18, 0.24, 1, 8);
function arvore(pai, x, z, r = 1.6) {
  const t = new THREE.Mesh(geoTronco, mat("#8a6040")); t.scale.y = r * 1.1; t.position.set(x, r * 0.55, z); t.castShadow = true; pai.add(t);
  const c = new THREE.Mesh(geoCopa, mat(["#7cc46a", "#5fae5c", "#8fd07a"][Math.abs(Math.round(x * 7 + z * 3)) % 3])); c.scale.setScalar(r); c.position.set(x, r * 1.1 + r * 0.75, z); c.castShadow = true; pai.add(c);
}
// modelo GLB encaixado num tamanho: maior lado horizontal = tam
async function modelo(pai, caminho, x, z, tam, ry = 0) {
  const o = (await carregar(caminho)).clone(true), b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3());
  o.scale.setScalar(tam / Math.max(s.x, s.z)); o.rotation.y = ry;
  const b2 = new THREE.Box3().setFromObject(o); o.position.set(x - (b2.min.x + b2.max.x) / 2, -b2.min.y, z - (b2.min.z + b2.max.z) / 2);
  o.traverse(n => { if (n.isMesh) { n.castShadow = n.receiveShadow = true; } });
  pai.add(o); return o;
}

// ---------- veículos ----------
// tipo do desenho -> modelo da Kenney e comprimento (m). Carreta e empilhadeira são montadas com caixas.
const MOD = { mini: ["hatchback-sports", 3.6], compacto: ["hatchback-sports", 3.9], hatch: ["hatchback-sports", 4.1], sedan: ["sedan", 4.6], suv: ["suv", 4.6], pickup: ["truck", 5.3],
  van: ["van", 5.1], caminhao: ["delivery", 7.4], munck: ["delivery-flat", 7.8], guindaste: ["delivery-flat", 8.6], cavalo: ["delivery-flat", 6.6], retro: ["tractor-shovel", 6.2] };
const CARRETA = 10; // comprimento da carreta engatada
const comprimentoReal = (tipo, reboque) => (tipo === "carreta" ? CARRETA : tipo === "empilhadeira" ? 3.2 : (MOD[tipo] || MOD.compacto)[1]) + (reboque ? CARRETA - 1 : 0);
const comprimento = (tipo, reboque) => comprimentoReal(tipo, reboque) * ESC_V; // no mapa

// troca a cor da pintura na paleta (colormap) só deste veículo: acha a célula da paleta mais usada pela carroceria e repinta
const celulaPintura = new Map(), texturas = new Map();
// pintura = a célula mais colorida entre as bem usadas (a mais usada costuma ser vidro/pneu, que são cinza)
function celulaMaisUsada(mesh) {
  const uv = mesh.geometry.attributes.uv, cont = new Map(), img = mesh.material.map.image;
  for (let i = 0; i < uv.count; i++) { const k = Math.floor(uv.getX(i) * 16) + "," + Math.floor(uv.getY(i) * 4); cont.set(k, (cont.get(k) || 0) + 1); }
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; const g = cv.getContext("2d"); g.drawImage(img, 0, 0);
  const sat = ([cx, cy]) => { const d = g.getImageData(Math.round((cx + 0.5) * img.width / 16), Math.round((cy + 0.5) * img.height / 4), 1, 1).data, mx = Math.max(d[0], d[1], d[2]), mn = Math.min(d[0], d[1], d[2]); return mx ? (mx - mn) / mx : 0; };
  const total = uv.count;
  return [...cont.entries()].filter(([, n]) => n >= total * 0.05).map(([k, n]) => { const c = k.split(",").map(Number); return { c, nota: sat(c) * Math.sqrt(n) }; })
    .sort((a, b) => b.nota - a.nota)[0].c;
}
function texturaComCor(orig, [cx, cy], cor) {
  const k = orig.uuid + cx + "," + cy + cor;
  if (texturas.has(k)) return texturas.get(k);
  const img = orig.image, cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d"); g.drawImage(img, 0, 0);
  const cw = img.width / 16, ch = img.height / 4, x0 = Math.round(cx * cw), y0 = Math.round(cy * ch), d = g.getImageData(x0, y0, Math.round(cw), Math.round(ch)), p = d.data;
  const lum = i => 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
  let soma = 0; for (let i = 0; i < p.length; i += 4) soma += lum(i); const media = soma / (p.length / 4) || 1;
  const alvo = new THREE.Color(cor), [r, gg, b] = [alvo.r, alvo.g, alvo.b].map(v => v * 255);
  for (let i = 0; i < p.length; i += 4) { const f = Math.min(1.35, lum(i) / media); p[i] = Math.min(255, r * f); p[i + 1] = Math.min(255, gg * f); p[i + 2] = Math.min(255, b * f); }
  g.putImageData(d, x0, y0);
  const t = new THREE.CanvasTexture(cv); ["flipY", "colorSpace", "magFilter", "minFilter", "wrapS", "wrapT"].forEach(a => (t[a] = orig[a]));
  texturas.set(k, t); return t;
}
// bandeira de defeito: mastro + pano branco com cruz vermelha; sprite (sempre de frente para a câmera)
let matBandeira = null;
function bandeira() {
  if (!matBandeira) {
    const cv = document.createElement("canvas"); cv.width = 128; cv.height = 160; const c = cv.getContext("2d");
    c.fillStyle = "#4a4e57"; c.fillRect(8, 6, 7, 154); // mastro
    c.fillStyle = "#ffffff"; c.strokeStyle = "#b91c1c"; c.lineWidth = 5; c.fillRect(15, 8, 106, 78); c.strokeRect(17.5, 10.5, 101, 73);
    c.fillStyle = "#d61f1f"; c.fillRect(57, 20, 22, 54); c.fillRect(41, 36, 54, 22); // cruz
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    matBandeira = new THREE.SpriteMaterial({ map: tx, depthTest: false });
  }
  const s = new THREE.Sprite(matBandeira); s.center.set(0.06, 0); s.scale.set(2.2, 2.75, 1); s.position.y = 1.2; s.renderOrder = 5;
  return s;
}
async function veiculo(v) {
  const g = new THREE.Group(), corpo = new THREE.Group(); g.add(corpo); // corpo: frente para +Z
  const rodas = [];
  if (v.tipo === "empilhadeira") {
    caixa(corpo, 1.4, 1.1, 2.1, "#f5c23a", 0, 0.35, -0.3); caixa(corpo, 1.2, 0.9, 0.9, "#3a3d45", 0, 1.45, -0.6);
    [-0.6, 0.6].forEach(x => caixa(corpo, 0.1, 2.2, 0.1, "#55595f", x, 1.45, -1.1));
    caixa(corpo, 0.15, 2.6, 0.15, "#6c7078", -0.45, 0.2, 0.85); caixa(corpo, 0.15, 2.6, 0.15, "#6c7078", 0.45, 0.2, 0.85);
    [-0.35, 0.35].forEach(x => caixa(corpo, 0.12, 0.08, 1.1, "#45484f", x, 0.12, 1.45));
    [[-0.7, 0.4], [0.7, 0.4], [-0.7, -0.9], [0.7, -0.9]].forEach(([x, z]) => rodas.push(cilindro(corpo, 0.33, 0.28, "#23262d", x, 0.33, z, true)));
  } else if (v.tipo !== "carreta") {
    const [nome, L] = MOD[v.tipo] || MOD.compacto, o = (await carregar("carros/" + nome + ".glb")).clone(true);
    const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()); o.scale.setScalar(L / s.z);
    const b2 = new THREE.Box3().setFromObject(o); o.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
    o.traverse(n => {
      if (!n.isMesh) return; n.castShadow = true;
      if (/^wheel/.test(n.name) || /^wheel/.test(n.parent?.name || "")) return;
      if (/body/.test(n.name) || /body/.test(n.parent?.name || "")) {
        const k = nome; if (!celulaPintura.has(k)) celulaPintura.set(k, celulaMaisUsada(n));
        n.material = n.material.clone(); n.material.map = texturaComCor(n.material.map, celulaPintura.get(k), v.cor);
      }
    });
    o.traverse(n => { if (/^wheel/.test(n.name) && !n.isMesh) rodas.push(n); else if (/^wheel/.test(n.name) && n.isMesh && !/^wheel/.test(n.parent?.name || "")) rodas.push(n); });
    corpo.add(o);
    const topo = b2.max.y - b2.min.y;
    if (v.tipo === "munck") { caixa(corpo, 0.7, 2.2, 0.7, "#f5c23a", 0.4, topo * 0.45, -0.2); caixa(corpo, 0.5, 0.5, 4.6, "#f5c23a", 0.4, topo * 0.45 + 2.0, -2.3); }
    if (v.tipo === "guindaste") { caixa(corpo, 1.6, 1.0, 2.2, "#f5c23a", 0, topo * 0.45, -1.4); const lan = caixa(corpo, 0.6, 0.6, 7.5, "#f5c23a", 0, topo * 0.45 + 2.6, -1.0); lan.rotation.x = -0.45; }
  }
  if (v.tipo === "carreta" || v.reboque) { // carreta prancha com uma viga pré-moldada
    const z0 = v.tipo === "carreta" ? CARRETA / 2 : -(comprimentoReal(v.tipo, "") / 2) + 0.6, r = new THREE.Group(); r.position.z = z0 - CARRETA / 2; corpo.add(r);
    caixa(r, 2.5, 0.35, CARRETA, "#4a4e57", 0, 1.0, 0); caixa(r, 1.4, 0.9, CARRETA - 1.5, "#d5d6d2", 0, 1.35, -0.3);
    [-3.6, -2.4, -1.2].forEach(z => [-1.05, 1.05].forEach(x => rodas.push(cilindro(r, 0.5, 0.45, "#23262d", x, 0.5, z + CARRETA / 2 - 4, true))));
    if (v.reboque) corpo.position.z = (CARRETA - 1) / 2; // centraliza o conjunto cavalo + carreta
  }
  if (v.defeito) g.add(bandeira());
  g.scale.setScalar(ESC_V);
  g.userData = { v, rodas, L: comprimento(v.tipo, v.reboque) };
  return g;
}

// ---------- cenário ----------
const tema = loc => { const n = String(loc.nome || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return loc.tipo !== "obra" ? loc.tipo : /AQUASOLIS/.test(n) ? "formas" : /^RB\b/.test(n) ? "fabrica" : /VALE VERDE/.test(n) ? "campo" : "obra"; };
const PISO = { patio: "#f1f2f4", fabrica: "#e9ecef", formas: "#efeae0", campo: "#e6d3ad", oficina: "#e2e5ea", obra: "#ecdcbc" };
const vigas = (p, x, z, n, comp) => { for (let i = 0; i < n; i++) caixa(p, comp, 0.7, 0.9, "#d5d6d2", x, i * 0.7, z + i * 0.05); };
async function decorar(p, loc, x, z) { // x, z: canto do fundo do lote
  const tm = tema(loc), espera = [];
  if (tm === "patio") { espera.push(modelo(p, "industria/building-h.glb", x + 9, z + 7, 12)); caixa(p, 1.2, 1.8, 0.9, "#e04838", x + 19, 0, z + 8); arvore(p, x + 27, z + 4); arvore(p, x + 30, z + 10, 1.3); }
  if (tm === "fabrica") { // galpão com shed, pórtico rolante e pátio de peças pré-moldadas
    espera.push(modelo(p, "industria/building-k.glb", x + 9, z + 7.5, 15));
    [[x + 19, z + 2], [x + 31, z + 2], [x + 19, z + 13], [x + 31, z + 13]].forEach(([a, b]) => caixa(p, 0.6, 7, 0.6, "#f5c23a", a, 0, b));
    caixa(p, 0.6, 0.7, 11.6, "#f5c23a", x + 19, 7, z + 7.5); caixa(p, 0.6, 0.7, 11.6, "#f5c23a", x + 31, 7, z + 7.5); caixa(p, 12.6, 0.6, 1.2, "#e0a820", x + 25, 7.4, z + 8);
    vigas(p, x + 25, z + 5, 3, 9); caixa(p, 8, 0.4, 3, "#d5d6d2", x + 25, 0, z + 11); }
  if (tm === "formas") { // locação de formas metálicas e escoramento
    espera.push(modelo(p, "industria/building-p.glb", x + 8, z + 7, 12));
    for (let t = 0; t < 3; t++) { const tx = x + 18 + t * 4.2, tz = z + 4;
      [[0, 0], [2, 0], [0, 2], [2, 2]].forEach(([a, b]) => caixa(p, 0.18, 6, 0.18, "#f08030", tx + a, 0, tz + b));
      [1.5, 3, 4.5, 6].forEach(h => caixa(p, 2.2, 0.12, 2.2, "#e8a040", tx + 1, h, tz + 1)); }
    for (let i = 0; i < 6; i++) caixa(p, 5, 0.3, 3, i % 2 ? "#6f8fb8" : "#86a3c8", x + 21, i * 0.3, z + 11.5);
    for (let i = 0; i < 4; i++) cilindro(p, 0.12, 5, "#b8bcc4", x + 28.5, 0.15 + i * 0.25, z + 11.5 + (i % 2) * 0.3, true); }
  if (tm === "campo") { // obra grande em campo aberto: contêineres, pórtico pré-moldado em montagem e guindaste de esteira
    espera.push(modelo(p, "industria/shipping-container-a.glb", x + 5, z + 4, 6), modelo(p, "industria/shipping-container-b.glb", x + 5, z + 8.5, 6));
    [0, 6, 12].forEach(d => { caixa(p, 0.8, 5.5, 0.8, "#d5d6d2", x + 12 + d, 0, z + 3); caixa(p, 0.8, 5.5, 0.8, "#d5d6d2", x + 12 + d, 0, z + 10); });
    caixa(p, 13, 0.8, 1, "#d5d6d2", x + 18, 5.5, z + 3);
    caixa(p, 4, 1, 5, "#3a3d45", x + 29, 0, z + 9); caixa(p, 3, 2.2, 3.4, "#e04838", x + 29, 1, z + 9);
    const lan = caixa(p, 0.5, 0.5, 15, "#f5c23a", x + 29, 6, z + 4); lan.rotation.x = 0.75;
    for (let i = 0; i < 5; i++) espera.push(modelo(p, "ruas/construction-cone.glb", x + 36 + (i % 2) * 2, z + 2 + i * 2.6, 0.9)); }
  if (tm === "oficina") { espera.push(modelo(p, "industria/building-c.glb", x + 9, z + 7, 13)); [0, 1.2, 2.4].forEach((d, i) => cilindro(p, 0.45, 1.2, i === 1 ? "#3068d0" : "#d84838", x + 22 + d, 0.6, z + 12)); }
  if (tm === "obra") { espera.push(modelo(p, "industria/shipping-container-a.glb", x + 6, z + 6, 6));
    caixa(p, 0.8, 14, 0.8, "#f5c23a", x + 24, 0, z + 6); caixa(p, 14, 0.6, 0.6, "#f5c23a", x + 21, 14, z + 6); caixa(p, 1.4, 1.2, 1.4, "#6c7078", x + 15, 13, z + 6);
    vigas(p, x + 13, z + 11, 3, 9); }
  await Promise.all(espera);
}

// ---------- disposição ----------
const zonaDe = loc => loc.zona || (loc.tipo === "obra" ? "externa" : "interna");
function layout(locais) {
  const cols = Math.max(1, Math.ceil(Math.sqrt(locais.length))), zonas = []; let z = 0;
  ["interna", "grupo", "externa"].forEach(nome => {
    const k = locais.filter(l => zonaDe(l) === nome).length; if (!k) return;
    if (zonas.length) z += GAP;
    const rows = Math.ceil(k / cols); zonas.push({ nome, z0: z, rows, n: k }); z += rows * PASSO + RD;
  });
  return { cols, zonas, X: cols * PASSO + RD, Z: z };
}
const loteEm = (L, zi, i) => ({ x: RD + (i % L.cols) * PASSO, z: L.zonas[zi].z0 + RD + Math.floor(i / L.cols) * PASSO });
const VAGAS_FILA = Math.floor((LT - 4) / VAGA);
function vagas(l, comps) { // estacionamento em fila: veículo longo ocupa mais de uma vaga
  let f = 0, n = 0;
  return comps.map(c => {
    const ocupa = Math.ceil(c / VAGA);
    if (n + ocupa > VAGAS_FILA) { f++; n = 0; }
    if (f >= FILAS.length || ocupa > VAGAS_FILA) return null;
    const v = { x: l.x + 1.5 + (n + ocupa / 2) * VAGA, z: l.z + FILAS[f] }; n += ocupa; return v;
  });
}
const portao = l => ({ x: l.x + LT - 2.5, z: l.z + LT + RD / 2 });
function caminho(L, a0, b0, vg) {
  const a = portao(a0), b = portao(b0), pts = [{ x: a.x, z: a0.z + FILAS[0] }, a];
  if (a.z !== b.z) {
    let vx = RD / 2, melhor = Infinity;
    for (let c = 0; c <= L.cols; c++) { const x = RD / 2 + c * PASSO, d = Math.abs(x - a.x) + Math.abs(x - b.x); if (d < melhor) { melhor = d; vx = x; } }
    pts.push({ x: vx, z: a.z }, { x: vx, z: b.z });
  }
  pts.push(b, { x: b.x, z: vg.z }, vg);
  return pts;
}
function chao(cena, L, lotes, locais) {
  const plano = (w, d, cor, x, z, y = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(cor, { flatShading: false })); m.rotation.x = -Math.PI / 2; m.position.set(x + w / 2, y, z + d / 2); m.receiveShadow = true; cena.add(m); return m; };
  plano(L.X + 60, L.Z + 60, "#cfe6bf", -30, -30, -0.02).receiveShadow = false; // grama em volta (sem sombra: evita listras)
  const base = new THREE.Mesh(geoBox, mat("#a9c896")); base.scale.set(L.X + 60, 3, L.Z + 60); base.position.set(L.X / 2, -1.56, L.Z / 2); cena.add(base);
  L.zonas.forEach((z, zi) => {
    const alto = z.rows * PASSO + RD, cor = { interna: "#e1e6ec", grupo: "#ece6d8" }[z.nome];
    if (cor) { plano(L.X, alto, cor, 0, z.z0, 0.01); [[0, z.z0, L.X, 0.25], [0, z.z0 + alto - 0.25, L.X, 0.25], [0, z.z0, 0.25, alto], [L.X - 0.25, z.z0, 0.25, alto]].forEach(([x, zz, w, d]) => caixa(cena, w, 0.9, d, z.nome === "interna" ? "#8796a8" : "#b39a6e", x + w / 2, 0, zz + d / 2)); }
    for (let r = 0; r <= z.rows; r++) { plano(L.X, RD, "#c9cfd8", 0, z.z0 + r * PASSO, 0.02); for (let x = 1; x < L.X - 2; x += 4) plano(2, 0.18, "#ffffff", x, z.z0 + r * PASSO + RD / 2 - 0.09, 0.03); }
    if (zi) { const zz = z.z0 - GAP; plano(L.X, GAP, "#b4bbc6", 0, zz, 0.02); plano(L.X, 0.15, "#f2c230", 0, zz + GAP / 2 - 0.25, 0.03); plano(L.X, 0.15, "#f2c230", 0, zz + GAP / 2 + 0.1, 0.03); }
  });
  for (let c = 0; c <= L.cols; c++) { plano(RD, L.Z, "#c9cfd8", c * PASSO, 0, 0.025); for (let z = 1; z < L.Z - 2; z += 4) plano(0.18, 2, "#ffffff", c * PASSO + RD / 2 - 0.09, z, 0.035); }
  locais.forEach((loc, i) => {
    const l = lotes[i], tm = tema(loc), lote = new THREE.Mesh(geoBox, mat(PISO[tm])); lote.scale.set(LT, 0.3, LT); lote.position.set(l.x + LT / 2, 0.15, l.z + LT / 2); lote.receiveShadow = true; cena.add(lote);
    if (tm === "campo") return;
    FILAS.forEach(f => { for (let n = 0; n <= VAGAS_FILA; n++) plano(0.2, 5.5, "#ffffff", l.x + 1.5 + n * VAGA - 0.1, l.z + f - 2.75, 0.31); });
  });
}

export async function criar(canvas, { locais, aoSelecionar }) {
  const wrap = canvas.parentElement, camada = document.createElement("div"); camada.className = "lgm3-camada"; wrap.append(camada);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const cena = new THREE.Scene(); cena.background = new THREE.Color("#eef3f8");
  const L = layout(locais), lotes = (() => { const cont = {}; return locais.map(loc => { const zi = L.zonas.findIndex(q => q.nome === zonaDe(loc)); cont[zi] = (cont[zi] || 0) + 1; return loteEm(L, zi, cont[zi] - 1); }); })();
  // luz: céu claro + sol com sombra suave
  cena.add(new THREE.HemisphereLight("#ffffff", "#b9c4d4", 1.9));
  const sol = new THREE.DirectionalLight("#fff6e8", 2.4), cx = L.X / 2, cz = L.Z / 2, raio = Math.hypot(L.X, L.Z) / 2 + 10;
  sol.position.set(cx - 40, 70, cz + 30); sol.target.position.set(cx, 0, cz); sol.castShadow = true;
  Object.assign(sol.shadow.camera, { left: -raio, right: raio, top: raio, bottom: -raio, near: 1, far: 220 }); sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0005; sol.shadow.normalBias = 0.04;
  cena.add(sol, sol.target);
  chao(cena, L, lotes, locais);
  await Promise.all(locais.map((loc, i) => decorar(cena, loc, lotes[i].x, lotes[i].z)));
  L.zonas.forEach((z, zi) => { for (let i = z.n; i < L.cols * z.rows; i++) { const l = loteEm(L, zi, i); [[6, 6], [18, 9], [10, 20], [26, 24], [28, 8]].forEach(([a, b]) => arvore(cena, l.x + a, l.z + b, 1.5 + ((a + b) % 3) * 0.3)); } });

  // câmera isométrica (ortográfica) com arrastar, pinça e giro com dois dedos
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000), alvo = new THREE.Vector3(lotes[0].x + LT / 2, 0, lotes[0].z + LT / 2);
  cam.position.copy(alvo).add(new THREE.Vector3(80, 70, 80)); cam.zoom = 1;
  const ctl = new THREE.MapControls(cam, canvas); ctl.target.copy(alvo); ctl.enableDamping = true; ctl.minZoom = 0.35; ctl.maxZoom = 4; ctl.zoomToCursor = true;
  ctl.update(); const polar = ctl.getPolarAngle(); ctl.minPolarAngle = ctl.maxPolarAngle = polar;
  let sujo = true; ctl.addEventListener("change", () => { sujo = true; const t = ctl.target; t.x = Math.max(0, Math.min(L.X, t.x)); t.z = Math.max(0, Math.min(L.Z, t.z)); });
  function medir() {
    const w = wrap.clientWidth, h = wrap.clientHeight, vis = w < 700 ? Math.max(40, 50 * h / w) : 64; // celular: um lote inteiro (~50 m) na largura; PC: mais lotes à vista
    renderer.setSize(w, h, false);
    Object.assign(cam, { left: -vis * w / h / 2, right: vis * w / h / 2, top: vis / 2, bottom: -vis / 2 }); cam.updateProjectionMatrix(); sujo = true;
  }
  const obs = new ResizeObserver(medir); obs.observe(wrap); medir();

  // rótulos HTML
  const rot = (cls, html, pos, clique) => { const d = document.createElement(clique ? "button" : "div"); d.className = cls; d.innerHTML = html; if (clique) { d.type = "button"; d.onclick = clique; } camada.append(d); return { d, pos }; };
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const rotulos = [];
  L.zonas.forEach(z => { const [t, c] = { interna: ["RB", "#2a5fb8"], grupo: ["Empresas do grupo", "#9a6a1c"], externa: ["Obras externas", "#2f8a4c"] }[z.nome];
    rotulos.push(rot("lgm3-zona", esc(t), new THREE.Vector3(1, 1, z.z0 + 2))); rotulos.at(-1).d.style.background = c; });
  locais.forEach((loc, i) => rotulos.push(rot("lgm3-lote", esc(String(loc.nome).replace(/^\d+-[A-Z]+-\d{4}\s*-\s*/, "")), new THREE.Vector3(lotes[i].x + LT / 2, 0.4, lotes[i].z + LT - 1))));

  // veículos: saem do pátio (lote 0) e vão até a vaga do local do dia
  const atores = [], anel = new THREE.Mesh(new THREE.RingGeometry(5, 5.8, 48), new THREE.MeshBasicMaterial({ color: "#2a5fb8", transparent: true, opacity: 0.85 }));
  anel.rotation.x = -Math.PI / 2; anel.visible = false; cena.add(anel);
  let sel = null;
  const selecionar = (id, avisar) => {
    sel = id; const a = atores.find(x => x.v.id === id); anel.visible = !!a; sujo = true;
    atores.forEach(x => x.placa.d.classList.toggle("sel", x === a));
    if (avisar && aoSelecionar) aoSelecionar(a ? a.v : null);
    return a;
  };
  for (let li = 0; li < locais.length; li++) {
    const loc = locais[li], comps = loc.veiculos.map(v => comprimento(v.tipo, v.reboque)), vs = vagas(lotes[li], comps);
    loc.mais = vs.filter(x => !x).length;
    if (loc.mais) rotulos.find(r => r.pos.x === lotes[li].x + LT / 2 && r.pos.z === lotes[li].z + LT - 1).d.innerHTML += " <small>+" + loc.mais + "</small>";
    for (let vi = 0; vi < loc.veiculos.length; vi++) {
      if (!vs[vi]) continue;
      const v = loc.veiculos[vi], g = await veiculo(v); cena.add(g);
      const pts = li === 0 ? [vs[vi], vs[vi]] : caminho(L, lotes[0], lotes[li], vs[vi]);
      const a = { v, g, pts, atraso: li === 0 ? 0 : atores.filter(x => x.pts.length > 2).length * ESPERA, ang: li === 0 ? Math.PI / 2 : 0 };
      a.placa = rot("lgm3-placa" + (v.defeito ? " def" : ""), (v.defeito ? "<i aria-hidden=\"true\">✚ defeito</i>" : "") + (v.modelo ? "<small>" + esc(v.modelo) + "</small>" : "") + "<b>" + esc(v.placa || "?") + "</b>", new THREE.Vector3(), () => selecionar(v.id, true));
      a.placa.d.setAttribute("aria-label", (v.rotulo || v.placa || "") + (v.defeito ? ", com defeito" : "") + ": ver detalhes");
      atores.push(a);
    }
  }
  const balao = rot("lgm3-balao", "", new THREE.Vector3()); balao.d.hidden = true;

  // clique no próprio veículo (raio)
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2(); let baixo = null;
  canvas.addEventListener("pointerdown", e => { baixo = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", e => {
    if (!baixo || Math.hypot(e.clientX - baixo[0], e.clientY - baixo[1]) > 6) return;
    const r = canvas.getBoundingClientRect(); m2.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(m2, cam);
    const hit = ray.intersectObjects(atores.map(a => a.g), true)[0];
    let a = null; if (hit) { let o = hit.object; while (o && !atores.find(x => x.g === o)) o = o.parent; a = atores.find(x => x.g === o); }
    selecionar(a ? a.v.id : null, true);
  });

  let t0 = performance.now() / 1000 - (reduzir.matches ? 1e6 : 0), parado = false;
  const v3 = new THREE.Vector3();
  function pos(a, d) {
    let x = a.pts[0].x, z = a.pts[0].z, dx = 0, dz = 1, andando = false;
    for (let i = 1; i < a.pts.length; i++) {
      const p = a.pts[i - 1], q = a.pts[i], seg = Math.hypot(q.x - p.x, q.z - p.z); if (!seg) continue;
      dx = (q.x - p.x) / seg; dz = (q.z - p.z) / seg;
      if (d <= seg) { x = p.x + dx * d; z = p.z + dz * d; andando = true; break; }
      x = q.x; z = q.z; d -= seg;
    }
    return { x, z, ang: Math.atan2(dx, dz), andando };
  }
  function quadro() {
    if (parado) return;
    if (!canvas.isConnected || canvas.offsetParent === null) { renderer.setAnimationLoop(null); return; }
    if (Math.abs(canvas.width - canvas.clientWidth * renderer.getPixelRatio()) > 2) medir(); // garante a resolução certa (ex.: aba aberta depois)
    ctl.update();
    const t = performance.now() / 1000 - t0; let movendo = false;
    atores.forEach(a => {
      const d = Math.max(0, t - a.atraso) * VEL, p = a.pts.length > 2 ? pos(a, d) : { x: a.pts[0].x, z: a.pts[0].z, ang: a.ang, andando: false };
      if (t < a.atraso) { movendo = true; a.g.visible = false; } else a.g.visible = true;
      if (p.andando) movendo = true;
      const ant = a.g.position.clone(); a.g.position.set(p.x, 0.3, p.z);
      let alvoAng = p.andando ? p.ang : a.pts.length > 2 ? Math.PI / 2 : a.ang, dif = ((alvoAng - a.g.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      a.g.rotation.y += p.andando ? dif * 0.25 : dif;
      const anda = ant.distanceTo(a.g.position); a.g.userData.rodas.forEach(r => (r.rotation.x += anda / (0.4 * ESC_V)));
    });
    if (movendo) sujo = true;
    if (!sujo) return;
    sujo = false;
    const s = sel && atores.find(a => a.v.id === sel);
    if (s) anel.position.set(s.g.position.x, 0.34, s.g.position.z);
    renderer.render(cena, cam);
    // rótulos acompanham a câmera
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const por = (r, dy = 0) => { v3.copy(r.pos).project(cam); const fora = Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1; r.d.style.display = fora ? "none" : ""; r.d.style.transform = `translate(${((v3.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v3.y) / 2 * h + dy).toFixed(1)}px) translate(-50%, 0)`; };
    rotulos.forEach(r => por(r));
    atores.forEach(a => { a.placa.d.style.visibility = a.g.visible ? "" : "hidden"; a.placa.pos.set(a.g.position.x, 0, a.g.position.z); por(a.placa, 12); });
    balao.d.hidden = !s;
    if (s) { balao.d.textContent = s.v.rotulo || s.v.placa; balao.pos.set(s.g.position.x, 4.5 * ESC_V, s.g.position.z); por(balao, -44); }
  }
  renderer.setAnimationLoop(quadro);
  return {
    repetir() { t0 = performance.now() / 1000 - (reduzir.matches ? 1e6 : 0); sujo = true; renderer.setAnimationLoop(quadro); },
    selecionar(id) { const a = selecionar(id, false); if (a) { ctl.target.set(a.g.position.x, 0, a.g.position.z); cam.position.copy(ctl.target).add(new THREE.Vector3(80, 70, 80)); ctl.update(); } sujo = true; renderer.setAnimationLoop(quadro); },
    parar() { renderer.setAnimationLoop(null); },
    destruir() { parado = true; renderer.setAnimationLoop(null); obs.disconnect(); ctl.dispose(); camada.remove(); cena.traverse(o => { if (o.geometry && o.geometry !== geoBox && o.geometry !== geoCopa && o.geometry !== geoTronco) o.geometry.dispose(); }); renderer.dispose(); },
  };
}
