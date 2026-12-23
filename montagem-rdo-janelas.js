// MONTAGEM · RDO: peças da tela (ícones, botões, campos, linhas) e as janelas de preencher (fichas).
// Carrega antes do script principal: aqui no topo só entra o que não depende de $, h, eu…
const RDO_IC = {
  sol: '<circle cx="12" cy="12" r="4.5" fill="#fbbf24" stroke="#b45309"/><path stroke="#b45309" d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/>',
  nuvem: '<path fill="#d5dbe6" stroke="#475569" d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z"/>',
  chuva: '<path fill="#d5dbe6" stroke="#475569" d="M7 14a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 6.5 3.8 3.8 0 0 1 17.5 14z"/><path stroke="#1d4ed8" d="M9 17.5 8 20M15 17.5 14 20"/>',
  chuvona: '<path fill="#94a3b8" stroke="#1e293b" d="M7 13a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 5.5 3.8 3.8 0 0 1 17.5 13z"/><path stroke="#1d4ed8" d="m7 16-1.5 5M12 16l-1.5 5M17 16l-1.5 5"/>',
  gente: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.5-6 6-6s6 2.4 6 6M16 5.2a3 3 0 0 1 0 5.6M18 14.5c2 .8 3 2.7 3 5.5"/>',
  peca: '<path d="M4 7l4-3h12v4l-4 3H4zM4 7h12l4-3M16 7v4M6 11v9M14 11v9M18 9.5V18"/>',
  guindaste: '<path d="M3 20h12M5 20v-5h8v5M8 15V9L19 3M8 9l2 6M19 3v8M17 11h4v3h-4zM8 9 6 7"/>',
  dois: '<circle cx="6.5" cy="9" r="2.6"/><path d="M2 20c0-3 1.8-5 4.5-5s4.5 2 4.5 5M13 20h8M14 20v-4h5v4M16 16v-5l5-4M21 7v5"/>',
  pare: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path d="M9.5 9v6M14.5 9v6"/>', vai: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/>',
  martelo: '<path d="m13 7 4 4M3.5 20.5 14 9M11 5l3-2 7 7-3 3z"/>',
  amanha: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4M9 15.5h6M13 13l2.5 2.5L13 18"/>',
  foto: '<path d="M4 7h3l2-3h6l2 3h3a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 7z"/><circle cx="12" cy="13" r="4"/>',
  galeria: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.7"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4"/>',
  obra: '<path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6M9 11h.01M15 11h.01"/>',
  ok: '<path d="m4.5 12.5 5 5 10-11"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', mais: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>',
  dir: '<path d="m9 5 7 7-7 7"/>', esq: '<path d="m15 5-7 7 7 7"/>', pontos: '<path stroke-width="3.5" d="M12 5h.01M12 12h.01M12 19h.01"/>',
  repete: '<path d="M4 11a8 8 0 0 1 14-4.5L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.5L4 15M4 20v-5h5"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', relogiomais: '<path d="M20.5 9A9 9 0 1 0 12 21M12 7v5l2.5 1.5M18 14v7M14.5 17.5h7"/>',
  caminhao: '<path d="M2 6h11v10H2zM13 9h4.5L22 13v3h-9z"/><circle cx="6.5" cy="17.5" r="2" fill="#fff"/><circle cx="17.5" cy="17.5" r="2" fill="#fff"/>',
  montar: '<path d="M12 2v5M9 7h6v4H9zM5 22V13h14v9M9 13v9M15 13v9"/>', massa: '<path d="M3 13h18l-2 7H5zM8 13c0-4 2-5 4-9 2 4 4 5 4 9"/>',
  rolo: '<rect x="4" y="3" width="14" height="6" rx="1.5"/><path d="M18 6h3v5h-9v3M10.5 14h3v7h-3z"/>', alerta: '<path d="M12 3 2.5 20h19zM12 9.5v5M12 17.3h.01"/>',
  reforco: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path stroke-width="3" d="M7 12h.01M12 12h.01M17 12h.01"/>',
  volta: '<path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3"/>', portao: '<path d="M4 21V5M20 21V5M4 8h16M4 16h16M9 8v8M15 8v8"/>', cone: '<path d="M4 20h16M7 20l4-15h2l4 15M9 13h6M8 16.5h8"/>',
  escudo: '<path d="M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>', regua: '<path d="M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2"/>',
  quebrou: '<path d="M14.5 6.5a4 4 0 0 0 5 5L11 20a2.5 2.5 0 0 1-3.5-3.5zM14.5 6.5 17 3M4 4l4 4M4 8V4h4"/>', gerador: '<rect x="3" y="7" width="18" height="11" rx="2"/><path d="M6 18v3M18 18v3M12.5 9 10 13h4l-2.5 4"/>',
  plataforma: '<path d="M4 3h16v5H4zM6 8l12 8M18 8 6 16M4 16h16v3H4z"/><circle cx="7" cy="21" r="1"/><circle cx="17" cy="21" r="1"/>', caneta: '<path d="M4 20l1-4L16 5l3 3L8 19zM13 8l3 3M12 20h8"/>',
  lixo: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>', disquete: '<path d="M4 4h13l3 3v13H4zM8 4v5h7V4M8 20v-6h8v6"/>', olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  imprimir: '<path d="M7 9V3h10v6M7 17H3V9h18v8h-4M7 14h10v7H7z"/>', semrede: '<path d="M3 3l18 18M5 12a10 10 0 0 1 4-2.4M19 12a10 10 0 0 0-5-2.7M8.5 15.5a5 5 0 0 1 6 0M12 19h.01"/>',
};
const rdoIco = n => { const s = document.createElement("span"); s.innerHTML = `<svg class="rdo-i" viewBox="0 0 24 24" aria-hidden="true">${RDO_IC[n] || RDO_IC.peca}</svg>`; return s.firstChild; }; // só desenho fixo, nunca dado
// h() que aceita listas e ignora o que não existe
const rdoH = (tag, props, ...filhos) => h(tag, props, ...filhos.flat(5).filter(f => f != null && f !== false && f !== ""));
const rdoBt = (cls, txt, onclick, ic, props) => rdoH("button", { type: "button", className: cls, onclick, ...props }, ic && rdoIco(ic), txt);
const rdoClone = o => JSON.parse(JSON.stringify(o));
const rdoPlural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const rdoSoma = (l, f) => l.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const rdoIgual = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();
const rdoRot = (lista, v) => (lista.find(x => x[0] === v) || [v, v || "—"])[1];
const rdoIcn = (lista, v) => (lista.find(x => x[0] === v) || [])[2];
const rdoAgora = () => new Date().toTimeString().slice(0, 5);
const rdoAlternar = (l, x) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x]);

// ---- botões de escolha, campos e linhas ----
const rdoOps = (o, k, lista, re, { n = 2, cls = "", depois } = {}) => rdoH("div", { className: "rdo-ops", style: `--n:${n}`, role: "group" }, lista.map(([v, r, ic]) =>
  rdoBt("rdo-op " + cls, r, () => { o[k] = v; if (depois) depois(v); re(); }, ic, { "aria-pressed": o[k] === v })));
const rdoChip = (txt, on, fn, ic) => rdoBt("rdo-chip", txt, fn, ic, { "aria-pressed": !!on });
const rdoIncluir = (txt, fn) => rdoBt("rdo-chip", txt, fn, "mais");
function rdoCampo(rot, o, k, props = {}, depois) {
  return rdoH("label", { className: "rdo-campo" }, rot, h("input", { value: o[k] == null ? "" : o[k], maxLength: 200, autocomplete: "off", ...props, oninput: e => { o[k] = e.target.value; if (depois) depois(e.target); } }));
}
const rdoPassador = (rot, val, passo, muda) => rdoH("div", { className: "rdo-passador", role: "group", "aria-label": rot },
  rdoBt("rdo-bic", "", () => muda(Math.max(0, val - passo)), "menos", { "aria-label": "Diminuir " + rot }), h("output", {}, mpTempo(mpMin(val))),
  rdoBt("rdo-bic", "", () => muda(Math.min(24, val + passo)), "mais", { "aria-label": "Aumentar " + rot }));
const rdoMais = (titulo, ...c) => rdoH("details", { className: "rdo-mais" }, h("summary", {}, titulo), ...c);
const rdoSub = (t, cls = "") => h("h3", { className: "rdo-sub " + cls }, t);
const rdoNota = (...t) => rdoH("p", { className: "rdo-nota" }, ...t);
const rdoEtq = (t, cls = "") => h("span", { className: "rdo-etq " + cls }, t);
const rdoLinha = ({ icone, titulo, texto, etqs = [], abrir, antes, ruim }) => rdoH("div", { className: "rdo-linha" + (ruim ? " ruim" : "") }, antes,
  rdoH("button", { type: "button", className: "rdo-abre", "data-ver": "1", onclick: abrir }, icone && rdoIco(icone), rdoH("span", {}, h("b", {}, titulo), texto && h("small", {}, texto), ...etqs), rdoIco("dir")));
const rdoFaixa = (forte, texto, botao, cls = "am rdo-edita") => rdoH("div", { className: "rdo-faixa " + cls }, rdoH("span", {}, h("b", {}, forte), texto), botao);
const rdoVazio = (ic, t, s) => rdoH("div", { className: "rdo-vazio" }, rdoIco(ic), h("b", {}, t), s);
const rdoSugestoes = (lista, o, k, re) => rdoH("div", { className: "rdo-chips" }, lista.map(s => rdoChip(s, o[k] === s, () => { o[k] = o[k] === s ? "" : s; re(); })));
// ops: [[valor, rótulo]]
function rdoVarios(ops, o, k, re, todos) {
  const vs = ops.map(x => x[0]), cheio = vs.every(v => o[k].includes(v));
  return rdoH("div", { className: "rdo-chips" }, rdoChip(todos, cheio, () => { o[k] = cheio ? [] : [...vs]; re(); }),
    ops.map(([v, r]) => rdoChip(r, o[k].includes(v), () => { o[k] = rdoAlternar(o[k], v); re(); }, o[k].includes(v) ? "ok" : null)));
}
const rdoBusca = (rot, q, muda) => rdoH("label", { className: "rdo-busca" }, h("span", { className: "rdo-sr" }, rot), h("input", { type: "search", value: q, placeholder: rot, autocomplete: "off", oninput: e => muda(e.target.value.trim().toUpperCase()) }));

// ---- redesenhar sem perder o foco do teclado; travar no modo de só ver ----
function rdoComFoco(caixa, fn) {
  const chave = e => e.tagName + (e.getAttribute("aria-label") || e.textContent), a = document.activeElement, k = a && a !== caixa && caixa.contains(a) ? chave(a) : null;
  fn(); if (k) [...caixa.querySelectorAll("button,input,summary,select")].find(e => chave(e) === k)?.focus({ preventScroll: true });
}
const rdoTravar = raiz => raiz.querySelectorAll("button,input,textarea,select").forEach(e => { if (!e.closest("[data-ver]")) e.disabled = true; });

// ---- janelas ----
// corpo(redesenha) → lista de elementos. aoSair() → false segura a janela aberta.
function rdoJanela(titulo, corpo, rodape, aoSair) {
  const miolo = h("div", { className: "rdo-miolo" }), t = h("h2", { tabIndex: -1 }, titulo), recado = h("p", { className: "rdo-recado", role: "status" });
  const sair = async () => { if (!aoSair || await aoSair()) d.close(); };
  const d = rdoH("dialog", { className: "rdo-dlg" + (rdoLer() ? " rdo-ro" : ""), "aria-label": titulo, "data-semx": "1" },
    rdoH("div", { className: "rdo-dcab", "data-ver": "1" }, t, rdoBt("rdo-bic", "", sair, "x", { "aria-label": "Fechar" })), miolo, recado, rodape && rdoH("div", { className: "rdo-dpe" }, rodape));
  const msg = new MutationObserver(() => { recado.textContent = $("#msg").textContent; recado.classList.toggle("erro", $("#msg").className === "erro"); }); // o #msg da página fica atrás da janela
  msg.observe($("#msg"), { childList: true, characterData: true, subtree: true, attributes: true });
  d.oncancel = e => { e.preventDefault(); sair(); };
  d.onclose = () => { msg.disconnect(); d.remove(); };
  const redesenha = () => rdoComFoco(miolo, () => {
    const abertos = [...miolo.querySelectorAll("details")].map(x => x.open);
    miolo.replaceChildren(...corpo(redesenha).flat(5).filter(Boolean));
    miolo.querySelectorAll("details").forEach((x, i) => { if (abertos[i]) x.open = true; });
    if (rdoLer()) rdoTravar(miolo);
  });
  document.body.append(d); d.showModal(); redesenha(); t.focus(); return d;
}
// Edita uma cópia de obj; só vale ao guardar. valida(o) → texto do que falta.
function rdoFicha({ titulo, obj, corpo, guardar, valida, remover, okTxt = "Guardar" }) {
  const o = rdoClone(obj), antes = JSON.stringify(o), erro = h("p", { className: "rdo-erro", role: "alert" }), ler = rdoLer();
  const d = rdoJanela(titulo, re => [...corpo(o, () => { erro.textContent = ""; re(); }), erro], [
    remover && !ler && rdoBt("rdo-bt ruim", "", () => { d.close(); remover(); }, "lixo", { "aria-label": "Tirar do RDO" }),
    ler ? rdoBt("rdo-bt s", "Fechar", () => d.close()) : rdoBt("rdo-bt", okTxt, () => {
      const falta = valida && valida(o); erro.textContent = falta || ""; if (falta) return erro.scrollIntoView({ block: "center" });
      d.close(); rdoMudou(); guardar(o); mtRdoDesenhar();
    }, "ok")], async () => ler || JSON.stringify(o) === antes || confirmar("Sair sem guardar o que mudou?"));
  return d;
}
