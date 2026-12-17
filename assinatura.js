// ASSINATURA NA TELA: o cliente digita nome, CPF e função e assina com o dedo num quadro de até 80% da tela.
// A assinatura vira uma imagem PNG pequena guardada junto do documento: {nome, cpf, funcao, img, em}.
const AS_IMG_LARG = 600; // largura da imagem guardada (px): nítida no A4 e leve no banco
const AS_IMG_MAX = 300000; // limite da imagem em texto (data URL); o servidor confere o mesmo

const asDigitos = v => String(v || "").replace(/\D/g, "");
const asCpfFmt = v => asDigitos(v).slice(0, 11).replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2").replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, "$1-$2");
function asCpfOk(v) {
  const d = asDigitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = n => { const s = [...d.slice(0, n)].reduce((t, c, i) => t + Number(c) * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
const asImgOk = img => typeof img === "string" && img.length <= AS_IMG_MAX && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(img);
// O que falta para poder assinar ("" = pronto)
function asFalta(a) {
  if (String(a.nome || "").trim().split(/\s+/).length < 2) return "Escreva o nome e o sobrenome de quem assina.";
  if (!asCpfOk(a.cpf)) return "CPF inválido. Confira os 11 números.";
  if (!String(a.funcao || "").trim()) return "Escreva a função de quem assina (ex.: fiscal de obra).";
  return "";
}
// marca curta do conteúdo assinado, para saber se mudou depois (não é segurança: só aviso)
const asImpressao = o => { let x = 5381; for (const ch of JSON.stringify(o)) x = ((x * 33) ^ ch.charCodeAt(0)) >>> 0; return x.toString(36); };
const asQuando = iso => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Quadro para assinar. resumo: uma linha do que está sendo assinado. pronto(img) recebe a imagem PNG.
function asQuadro(a, resumo, pronto) {
  const tracos = []; // pontos em 0..1, para redesenhar igual quando a tela gira
  const cv = h("canvas", { className: "asquadro", "aria-label": "Quadro para assinar com o dedo" });
  const ctx = cv.getContext("2d"), erro = h("p", { className: "lgerro", role: "alert" });
  const desenhar = () => {
    const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1;
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = 2.6; ctx.strokeStyle = "#0b2a6f";
    for (const t of tracos) { ctx.beginPath(); t.forEach(([x, y], i) => (i ? ctx.lineTo(x * r.width, y * r.height) : ctx.moveTo(x * r.width, y * r.height))); if (t.length === 1) ctx.lineTo(t[0][0] * r.width + 0.1, t[0][1] * r.height); ctx.stroke(); }
  };
  const ponto = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  let atual = null;
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); atual = [ponto(e)]; tracos.push(atual); erro.textContent = ""; desenhar(); };
  cv.onpointermove = e => { if (!atual) return; atual.push(ponto(e)); desenhar(); };
  cv.onpointerup = cv.onpointercancel = () => { atual = null; };
  const gerar = () => { // imagem menor, fundo transparente
    const r = cv.getBoundingClientRect(), out = h("canvas", { width: AS_IMG_LARG, height: Math.round(AS_IMG_LARG * r.height / r.width) }), c = out.getContext("2d");
    c.lineCap = c.lineJoin = "round"; c.lineWidth = 3.2; c.strokeStyle = "#0b2a6f";
    for (const t of tracos) { c.beginPath(); t.forEach(([x, y], i) => (i ? c.lineTo(x * out.width, y * out.height) : c.moveTo(x * out.width, y * out.height))); if (t.length === 1) c.lineTo(t[0][0] * out.width + 0.5, t[0][1] * out.height); c.stroke(); }
    return out.toDataURL("image/png");
  };
  const d = h("dialog", { className: "pergunta asdlg", "aria-label": "Assinatura" },
    h("h3", {}, "Assinatura de " + a.nome.trim()),
    h("p", { className: "dica" }, `CPF ${asCpfFmt(a.cpf)} · ${a.funcao.trim()}. ${resumo}`),
    cv, h("p", { className: "dica asdica" }, "Assine com o dedo dentro do quadro. Com o celular deitado, o quadro fica mais largo."), erro,
    h("div", { className: "barra" },
      h("button", { type: "button", onclick: () => {
        if (tracos.reduce((s, t) => s + t.length, 0) < 8) return (erro.textContent = "Assine dentro do quadro antes de confirmar.");
        const img = gerar();
        if (!asImgOk(img)) return (erro.textContent = "Assinatura grande demais. Limpe e assine de novo, mais simples.");
        d.close(); pronto(img);
      } }, "Confirmar assinatura"),
      h("button", { type: "button", className: "sec", onclick: () => { tracos.length = 0; desenhar(); } }, "Limpar"),
      h("button", { type: "button", className: "sec", onclick: () => d.close() }, "Cancelar")));
  const aoGirar = () => requestAnimationFrame(desenhar);
  d.onclose = () => { removeEventListener("resize", aoGirar); d.remove(); };
  addEventListener("resize", aoGirar);
  document.body.append(d); d.showModal(); desenhar();
}

// Bloco da assinatura do cliente para pôr no formulário.
// a: objeto que guarda {nome, cpf, funcao, img, em} (é alterado). ro: só ver.
// mudou(): campo digitado. assinar(img): quem chama guarda a assinatura (e salva, se for o caso). apagar(): tira a assinatura.
function asBloco(a, { ro = false, resumo = "", mudou = () => {}, assinar, apagar }) {
  if (a.img) {
    return h("div", { className: "asbloco assinado" }, h("img", { src: a.img, alt: "Assinatura de " + (a.nome || "") }),
      h("div", {}, h("b", {}, a.nome), h("small", {}, `CPF ${asCpfFmt(a.cpf)} · ${a.funcao}`), h("small", {}, "Assinado na tela em " + asQuando(a.em))),
      ...(ro ? [] : [h("button", { type: "button", className: "sec", onclick: async () => { if (await confirmar("Apagar a assinatura do cliente? Ele vai precisar assinar de novo.")) apagar(); } }, "Apagar assinatura")]));
  }
  if (ro) return h("p", { className: "dica" }, a.nome ? `Para assinar à mão: ${a.nome}${a.cpf ? " · CPF " + asCpfFmt(a.cpf) : ""}${a.funcao ? " · " + a.funcao : ""}.` : "Sem assinatura do cliente.");
  const campo = (k, rot, extra = {}) => {
    const e = h("input", { value: k === "cpf" ? asCpfFmt(a[k]) : a[k] || "", maxLength: 80, ...extra });
    e.oninput = () => { if (k === "cpf") e.value = asCpfFmt(e.value); a[k] = k === "cpf" ? asDigitos(e.value) : e.value; erro.textContent = ""; mudou(); };
    return h("label", { className: "rasccampo" }, rot, e);
  };
  const erro = h("p", { className: "lgerro", role: "alert" });
  return h("div", { className: "asbloco" },
    h("div", { className: "rasccampos" }, campo("nome", "Nome de quem assina", { autocomplete: "off" }), campo("cpf", "CPF", { inputMode: "numeric", placeholder: "000.000.000-00" }), campo("funcao", "Função", { placeholder: "Ex.: fiscal de obra" })),
    erro, h("button", { type: "button", onclick: () => { const f = asFalta(a); if (f) return (erro.textContent = f); asQuadro(a, resumo, img => assinar(img)); } }, "✍ Assinar na tela"),
    h("small", { className: "dica" }, "Sem assinar na tela, o nome sai impresso para assinar à mão."));
}

// Para o RDO impresso
function asHtml(a, titulo) {
  if (!a || !(a.img || a.nome)) return `<div class="asi"><div class="asl"></div><small>${titulo}</small></div>`;
  return `<div class="asi">${a.img && asImgOk(a.img) ? `<img src="${a.img}" alt="">` : ""}<div class="asl"></div><b>${_rfE(a.nome)}</b><small>${a.cpf ? "CPF " + _rfE(asCpfFmt(a.cpf)) + " · " : ""}${_rfE(a.funcao || "")}</small><small>${titulo}${a.img ? " · assinado na tela em " + _rfE(asQuando(a.em)) : ""}</small></div>`;
}

if (typeof module !== "undefined") module.exports = { asCpfOk, asCpfFmt, asFalta };
