// PEDIDOS DE REEMBOLSO: qualquer usuário pede (com a foto da nota); ADMIN e ADMINISTRATIVO aprovam ou recusam; quem tem o caixa paga.
// Banco e permissões: supabase/caixa2.sql. Aberto pelo menu Conta (todos) e pelo botão da aba Caixa. Usa cxCompactar e cxJanela.
const PD_STATUS = { PENDENTE: ["⏳ Esperando aprovação", "atento"], APROVADO: ["✅ Aprovado, falta pagar", "azul"], RECUSADO: ["❌ Recusado", "ruim"], PAGO: ["💵 Pago", "bom"] };
const PD_MAX = 1100 * 1024; // a nota vai dentro do banco: foto compactada (~150 KB) ou PDF pequeno
let pdReq = 0;

const pdDataUrl = b => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => falha(new Error("Não foi possível ler o arquivo.")); r.readAsDataURL(b); });
async function pdVerFoto(id, titulo) {
  const url = await api("getPedidoFoto", id);
  if (!url) return aviso("Este pedido não tem foto da nota.", true);
  const pdf = url.startsWith("data:application/pdf");
  cxJanela("🧾 " + titulo, [pdf ? h("p", {}, h("a", { href: url, download: "nota-pedido-" + id + ".pdf" }, "Baixar o PDF da nota")) : h("img", { src: url, alt: "Nota do pedido " + id, style: "max-width: 100%" })], () => []);
}

function pdCartao(p, acoes) {
  const [rot, cor] = PD_STATUS[p.status];
  return h("li", { className: "pdcard " + cor },
    h("div", {}, h("b", {}, p.nome), " · " + brl(p.valor), h("span", { className: "fbselo " + cor }, rot)),
    h("small", {}, "Gasto em " + br(p.data) + " · " + p.descricao + (p.obra ? " · obra " + p.obra : "") + (p.veiculo ? " · " + p.veiculo : "") + " · pedido por " + p.usuario + " em " + new Date(p.em).toLocaleDateString("pt-BR")),
    p.motivo ? h("small", {}, "Motivo: " + p.motivo + (p.decididoPor ? " (" + p.decididoPor + ")" : "")) : p.decididoPor ? h("small", {}, "Decidido por " + p.decididoPor) : "",
    h("div", { className: "barra" }, ...(p.temFoto ? [h("button", { type: "button", className: "sec", onclick: () => pdVerFoto(p.id, p.nome + " · " + brl(p.valor)) }, "🧾 Ver nota")] : [h("small", { className: "cxfalta" }, "sem foto da nota")]), ...acoes));
}

async function pdAbrir() {
  const req = ++pdReq; let d;
  try { d = await api("getPedidos"); } catch (x) { return; } // api() já mostrou o erro
  if (req !== pdReq) return;
  const meus = d.pedidos.filter(p => p.usuario === eu.usuario), outros = d.pedidos.filter(p => p.usuario !== eu.usuario);
  const decidir = d.aprova ? d.pedidos.filter(p => p.status === "PENDENTE") : [], pagar = d.paga ? d.pedidos.filter(p => p.status === "APROVADO") : [];
  const fim = d.aprova || d.paga ? outros.filter(p => !decidir.includes(p) && !pagar.includes(p)).slice(0, 40) : [];
  const recarregar = () => pdAbrir().then(() => { if (typeof cxDados !== "undefined" && cxDados && !$("#admcaixa").hidden) cxCarregar(); });
  const aprovar = p => h("button", { type: "button", onclick: async () => { if (await confirmar("Aprovar o reembolso de " + brl(p.valor) + " para " + p.nome + "?")) { await api("decidirPedido", p.id, true, ""); aviso("Pedido aprovado."); recarregar(); } } }, "✅ Aprovar");
  const recusar = p => h("button", { type: "button", className: "sec", onclick: async () => { const m = String(await perguntar("Recusar o reembolso de " + brl(p.valor) + " para " + p.nome + "? Escreva o motivo (a pessoa vai ver):", false, true) || "").trim(); if (m) { await api("decidirPedido", p.id, false, m); aviso("Pedido recusado."); recarregar(); } } }, "❌ Recusar");
  const pagarBt = p => h("button", { type: "button", onclick: async () => {
    if (!(await confirmar("Pagar " + brl(p.valor) + " a " + p.nome + " pelo caixa, com data de hoje?"))) return;
    const centro = typeof cxDados !== "undefined" && cxDados ? cxCentroDe(p.categoria || "Reembolso", cxDados.linhas) : "";
    const l = await api("pagarPedido", p.id, hoje, centro); aviso("Reembolso pago: lançamento nº " + l + " no caixa."); recarregar(); } }, "💵 Pagar pelo caixa");
  const desistir = p => h("button", { type: "button", className: "sec", onclick: async () => { if (await confirmar("Desistir do pedido de " + brl(p.valor) + "?")) { await api("excluirPedido", p.id); recarregar(); } } }, "Desistir");
  const bloco = (titulo, lista, acoes, vazio) => h("section", {}, h("h4", {}, titulo + (lista.length ? " (" + lista.length + ")" : "")), lista.length ? h("ul", { className: "pdlista" }, ...lista.map(p => pdCartao(p, acoes(p)))) : h("p", { className: "dica" }, vazio));
  const corpo = [pdForm(recarregar),
    ...(d.aprova ? [bloco("👀 Para aprovar", decidir, p => [aprovar(p), recusar(p)], "Nenhum pedido esperando aprovação.")] : []),
    ...(d.paga ? [bloco("💵 Aprovados, para pagar", pagar, p => [pagarBt(p)], "Nenhum pedido aprovado esperando pagamento.")] : []),
    bloco("🙋 Meus pedidos", meus, p => p.status === "PENDENTE" ? [desistir(p)] : [], "Você ainda não pediu reembolso."),
    ...(fim.length ? [h("details", {}, h("summary", {}, "📜 Pedidos já decididos de outras pessoas (" + fim.length + ")"), h("ul", { className: "pdlista" }, ...fim.map(p => pdCartao(p, []))))] : [])];
  const aberta = document.querySelector(".cxjan.pdjan");
  if (aberta) { aberta.querySelector(".pdcorpo").replaceChildren(...corpo); return; }
  const j = cxJanela("💸 Reembolsos", [h("div", { className: "pdcorpo" }, ...corpo)], () => []); j.classList.add("pdjan");
}

function pdForm(recarregar) {
  const nome = h("input", { value: eu.nome || "", maxLength: 80, autocomplete: "off", list: "pdpessoas" }), valor = h("input", { inputmode: "decimal", maxLength: 13, autocomplete: "off", placeholder: "0,00" });
  const data = h("input", { type: "date", value: hoje, max: hoje }), desc = h("input", { maxLength: 300, autocomplete: "off", placeholder: "Ex.: almoço da equipe na obra, diesel do caminhão" });
  const obra = h("input", { maxLength: 40, autocomplete: "off", placeholder: "Opcional" }), veic = h("input", { maxLength: 40, autocomplete: "off", placeholder: "Placa, se for gasto de veículo" });
  const arq = h("input", { type: "file", accept: "image/*,application/pdf" }), info = h("small", { className: "dica" }), erro = h("div", { className: "lgerro", role: "alert" });
  let foto = null;
  arq.onchange = async () => { foto = null; info.textContent = ""; erro.textContent = ""; const a = arq.files[0]; if (!a) return;
    try { const b = await cxCompactar(a); if (b.size > PD_MAX) throw new Error("Arquivo grande demais (" + cxTam(b.size) + "). Tire uma foto da nota em vez do PDF."); foto = await pdDataUrl(b); info.textContent = "Nota pronta (" + cxTam(b.size) + ")."; }
    catch (x) { erro.textContent = x.message; arq.value = ""; } };
  const pessoas = typeof cad !== "undefined" && cad && cad.pessoas ? cad.pessoas.filter(p => p.ATIVO !== "NÃO").map(p => h("option", { value: p.NOME })) : [];
  const enviar = async ev => {
    ev.preventDefault(); erro.textContent = "";
    const v = cxValor(valor.value), n = nome.value.trim().replace(/\s+/g, " ");
    if (n.length < 2) { erro.textContent = "Informe quem recebe o reembolso."; return nome.focus(); }
    if (!v) { erro.textContent = "Valor inválido. Escreva assim: 35,50"; return valor.focus(); }
    if (!data.value || data.value > hoje) { erro.textContent = "Escolha a data do gasto, até hoje."; return; }
    if (desc.value.trim().length < 3) { erro.textContent = "Conte o que foi comprado ou pago."; return desc.focus(); }
    if (!foto && !(await confirmar("Enviar sem a foto da nota? Sem ela o pedido pode ser recusado."))) return;
    const bt = ev.submitter; if (bt) bt.disabled = true;
    try { await api("salvarPedido", { nome: n.toUpperCase(), valor: v, data: data.value, descricao: desc.value.trim(), obra: obra.value.trim().toUpperCase(), veiculo: veic.value.trim().toUpperCase(), foto }); aviso("Pedido enviado. Você recebe um aviso quando ele for decidido."); recarregar(); }
    catch (x) { erro.textContent = x.message; } finally { if (bt) bt.disabled = false; }
  };
  return h("details", { className: "pdnovo" }, h("summary", {}, "➕ Pedir reembolso"),
    h("form", { onsubmit: enviar }, h("div", { className: "lgcampos" }, h("label", {}, "Quem recebe *", nome), h("label", {}, "Valor (R$) *", valor), h("label", {}, "Data do gasto *", data),
      h("label", { className: "cheio" }, "O que foi *", desc), h("label", {}, "Obra", obra), h("label", {}, "Veículo", veic), h("label", { className: "cheio" }, "📷 Foto da nota (ou PDF)", arq)), info, erro,
      h("datalist", { id: "pdpessoas" }, ...pessoas), h("button", {}, "Enviar pedido")));
}
