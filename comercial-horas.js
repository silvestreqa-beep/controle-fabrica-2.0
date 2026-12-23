// COMERCIAL · HORAS PARADAS: junta as horas paradas por causa do cliente (RDO da Montagem), aplica o preço de cada função e máquina e monta o aditivo.
// As contas do RDO são de montagem-pecas.js; o dia já cobrado é barrado também no banco (supabase/comercial_ciclo.sql).

const CM_HORA = "Hora parada: ";
const cmH2 = v => Math.round((Number(v) || 0) * 100) / 100;
const cmHoraChave = q => q.tipo + "|" + String(q.nome).trim().toUpperCase();
// dias [{data, motivo, quem: [{tipo, nome, qtd, horas}]}] → horas por função e máquina. Soma o que sai na tabela dia a dia, para o papel fechar
function cmHorasSomar(dias) {
  const m = new Map();
  for (const q of dias.flatMap(d => d.quem)) { const k = cmHoraChave(q), a = m.get(k) || { k, tipo: q.tipo, nome: q.nome, horas: 0 }; m.set(k, { ...a, horas: cmH2(a.horas + cmH2(q.horas)) }); }
  return [...m.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome));
}
// tópico da proposta com a prova de cada hora
const cmHorasMemoria = (dias, data, num) => ({ t: "Horas paradas por dia (RDO)", k: "tabela", c: ["Data", "Motivo", "Função ou máquina", "Quantidade", "Horas"],
  l: dias.flatMap(d => d.quem.map(q => [data(d.data), d.motivo, q.nome, String(q.qtd), num(cmH2(q.horas))])) });
// último preço usado para a mesma função: primeiro nesta obra, depois nas outras. Proposta perdida ou cancelada não conta
function cmHoraPreco(propostas, ab, nome) {
  const igual = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();
  const l = propostas.filter(p => ["EM ABERTO", "APROVADA"].includes(p.STATUS)).sort((a, b) => igual(b.ADITIVO_DE, ab) - igual(a.ADITIVO_DE, ab) || String(b.DATA_EMISSAO).localeCompare(String(a.DATA_EMISSAO)));
  for (const p of l) { const i = (p.ITENS || []).find(x => x.p > 0 && igual(x.d, CM_HORA + nome)); if (i) return { p: i.p, ref: p.REF }; }
  return null;
}

async function cmHorasParadas(ab) {
  let dias;
  try { dias = await api("getHorasParadas", ab); } catch (e) { return; /* o aviso já aparece em api() */ }
  const comCliente = dias.filter(d => d.quem.length), semResp = dias.filter(d => d.semResp).length;
  const notaResp = semResp ? h("p", { className: "dica" }, `${semResp} dia(s) têm parada sem dizer de quem foi a causa. Essas horas não entram: peça à Montagem para completar o RDO.`) : "";
  if (!comCliente.length) { const f = fbJanela("Cobrar horas paradas · " + ab, h("p", {}, "Nenhum RDO desta obra tem parada por causa do cliente."), notaResp, h("div", { className: "barra fim" }, fbBotao("Fechar", () => f()))); return; }
  const livres = comCliente.filter(d => !d.cobrado), marcados = new Set(livres.map(d => d.data)), precos = {};
  const de = h("input", { type: "date", value: livres[0]?.data || "" }), ate = h("input", { type: "date", value: livres.at(-1)?.data || "" });
  const lista = h("div", { className: "cmhdias" }), tabela = h("div", { className: "cmhprecos" }), total = h("p", { className: "cmitenstotal", role: "status" }), erro = fbErro();
  const escolhidos = () => comCliente.filter(d => marcados.has(d.data));
  const somar = () => {
    erro.textContent = "";
    const itens = cmHorasSomar(escolhidos()).map(x => ({ q: x.horas, p: Number(precos[x.k]) || 0 }));
    total.textContent = itens.length ? "Valor total: " + plReais(cmItensTotal(itens, 0).total) : "Escolha pelo menos um dia.";
  };
  const desenharPrecos = () => {
    tabela.replaceChildren(...cmHorasSomar(escolhidos()).map(x => {
      const ult = cmHoraPreco(cmDados.propostas, ab, x.nome);
      if (precos[x.k] === undefined) precos[x.k] = ult ? String(ult.p) : "";
      const el = h("input", { type: "number", min: "0", step: "0.01", inputMode: "decimal", value: precos[x.k] }), valor = h("output", {});
      const mostra = () => { valor.textContent = plReais(cmItemValor({ q: x.horas, p: Number(precos[x.k]) || 0 })); };
      el.oninput = () => { precos[x.k] = el.value; mostra(); somar(); }; mostra();
      return h("div", { className: "cmhpreco" }, h("span", {}, h("b", {}, x.nome), h("small", {}, `${x.tipo} · ${mpNum(x.horas)} h`)), h("label", {}, "Preço da hora (R$) ", el, ult ? h("small", {}, "usado na " + ult.ref) : ""), valor);
    }));
    somar();
  };
  const desenharDias = () => lista.replaceChildren(...comCliente.map(d => h("label", {},
    h("input", { type: "checkbox", checked: marcados.has(d.data), disabled: d.preso, onchange: e => { if (e.target.checked) marcados.add(d.data); else marcados.delete(d.data); desenharPrecos(); } }),
    h("span", {}, h("b", {}, br(d.data)), ` · ${mpNum(d.quem.reduce((s, q) => s + cmH2(q.horas), 0))} h · ${d.motivo}`,
      d.cobrado ? h("small", { className: "cmhaviso" }, "Já está em: " + d.cobrado) : "", d.assinado ? "" : h("small", { className: "cmhaviso" }, "RDO sem assinatura do cliente")))));
  de.onchange = ate.onchange = () => {
    marcados.clear(); livres.filter(d => (!de.value || d.data >= de.value) && (!ate.value || d.data <= ate.value)).forEach(d => marcados.add(d.data));
    desenharDias(); desenharPrecos();
  };
  const montar = async () => {
    const sel = escolhidos(), soma = cmHorasSomar(sel), falta = soma.filter(x => precos[x.k] === "" || !(Number(precos[x.k]) >= 0));
    if (!sel.length) { erro.textContent = "Escolha pelo menos um dia."; return; }
    if (falta.length) { erro.textContent = "Falta o preço da hora de: " + falta.map(x => x.nome).join(", ") + ". Use 0 para não cobrar."; return; }
    fechar();
    await cmNovoAditivo(ab, { TIPO_SERVICO: `Horas paradas por responsabilidade do cliente, de ${br(sel[0].data)} a ${br(sel.at(-1).data)}`, RDO_DIAS: sel.map(d => d.data),
      ITENS: soma.map(x => ({ d: CM_HORA + x.nome, q: x.horas, u: "h", p: Number(precos[x.k]) || null })) }, cmHorasMemoria(sel, br, mpNum));
  };
  desenharDias(); desenharPrecos();
  const fechar = fbJanela("Cobrar horas paradas · " + ab, h("p", { className: "dica" }, "Só entram as paradas que o RDO marca como causa do cliente. Confira os dias e o preço de cada hora."), notaResp,
    h("div", { className: "cmhper" }, h("label", {}, "De ", de), h("label", {}, "Até ", ate)), h("fieldset", { className: "cmhbloco" }, h("legend", {}, "Dias de RDO"), lista),
    h("fieldset", { className: "cmhbloco" }, h("legend", {}, "Preço por função e máquina"), tabela), total, erro,
    h("div", { className: "barra fim" }, fbBotao("Montar proposta", montar, ""), fbBotao("Cancelar", () => fechar())));
}

if (typeof module !== "undefined") module.exports = { cmHorasSomar, cmHorasMemoria, cmHoraPreco };
