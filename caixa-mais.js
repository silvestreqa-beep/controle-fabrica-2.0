// ADMINISTRAÇÃO › CAIXA, parte 2: a pagar (agenda e repetição), pagar vários, dinheiro a devolver, contagem, centros de custo, recibo e gastos por veículo.
// Banco: supabase/caixa2.sql. Usa os utilitários do index.html e o estado de caixa.js (cxDados, cxListas, cxCarregar).

// ---- valor por extenso (recibo) ----
const CX_UN = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const CX_DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CX_CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
function cxAte999(n) {
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100, partes = [];
  if (c) partes.push(CX_CEM[c]);
  if (r) partes.push(r < 20 ? CX_UN[r] : CX_DEZ[Math.floor(r / 10)] + (r % 10 ? " e " + CX_UN[r % 10] : ""));
  return partes.join(" e ");
}
function cxExtensoInteiro(n) {
  if (!n) return "zero";
  const grupos = [[Math.floor(n / 1e6), "milhão", "milhões"], [Math.floor(n / 1000) % 1000, "mil", "mil"], [n % 1000, "", ""]].filter(g => g[0]);
  return grupos.map(([v, um, varios], i) => {
    const txt = v === 1 && um === "mil" ? "mil" : (cxAte999(v) + (um ? " " + (v === 1 ? um : varios) : "")).trim();
    const ultimo = i === grupos.length - 1 && i > 0; // "mil e duzentos", "mil duzentos e trinta"
    return (ultimo ? (v < 100 || v % 100 === 0 ? " e " : " ") : i ? " " : "") + txt;
  }).join("");
}
function cxExtenso(valor) {
  const cent = Math.round(valor * 100), reais = Math.floor(cent / 100), c = cent % 100;
  const r = reais ? cxExtensoInteiro(reais) + (reais % 1e6 === 0 ? " de" : "") + (reais === 1 ? " real" : " reais") : "";
  const ce = c ? cxExtensoInteiro(c) + (c === 1 ? " centavo" : " centavos") : "";
  return r && ce ? r + " e " + ce : r || ce || "zero reais";
}

// ---- datas e saldo de cada linha ----
const CX_REPETE = { NAO: "Uma vez", SEMANAL: "Toda semana", QUINZENAL: "A cada 15 dias", MENSAL: "Todo mês" };
const cxDias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
// lista do mais novo para o mais antigo: o saldo depois de cada linha é o saldo do fim do período menos o que veio depois dela
function cxSaldos(linhas, saldoAte) {
  let atual = Math.round(saldoAte * 100); const m = new Map();
  linhas.forEach(l => { m.set(l.id, atual / 100); if (!l.cancelado) atual -= Math.round(l.valor * 100) * (l.tipo === "ENTRADA" ? 1 : -1); });
  return m;
}
// centro de custo sugerido: o último usado com a mesma categoria
const cxCentroDe = (categoria, linhas) => (linhas.find(l => l.categoria === categoria && l.centro) || {}).centro || "";

// ---- painel de pendências (a pagar e a devolver) ----
function cxPendencias() {
  const d = cxDados, venc = d.agenda.filter(a => a.proxima <= hoje), sel = new Set();
  const agenda = d.agenda.map(a => {
    const c = h("input", { type: "checkbox", checked: a.proxima <= hoje, "aria-label": "Pagar " + a.favorecido, onchange: ev => { ev.target.checked ? sel.add(a.id) : sel.delete(a.id); } });
    if (c.checked) sel.add(a.id);
    return h("li", { className: a.proxima < hoje ? "atrasado" : a.proxima === hoje ? "hoje" : "" }, c,
      h("span", {}, h("b", {}, a.favorecido), " · " + brl(a.valor), h("small", {}, (a.proxima < hoje ? "⚠️ venceu " : a.proxima === hoje ? "📌 hoje " : "📅 ") + br(a.proxima) + " · " + CX_REPETE[a.repete] + " · " + a.categoria + (a.descricao ? " · " + a.descricao : ""))),
      h("span", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: () => cxNovo(a.tipo, a) }, "Alterar"), h("button", { type: "button", className: "sec", onclick: () => cxTirarAgenda(a) }, "Tirar")));
  });
  const devolver = d.devolver.map(l => h("li", { className: cxDias(l.data, hoje) > 15 ? "atrasado" : "" },
    h("span", {}, h("b", {}, l.favorecido), " · " + brl(l.valor), h("small", {}, "desde " + br(l.data) + " (há " + cxDias(l.data, hoje) + " dias) · " + l.categoria + (l.descricao ? " · " + l.descricao : "") + " · nº " + l.id)),
    h("button", { type: "button", onclick: () => cxAcertar(l) }, "✔️ Acertar")));
  const somaDev = d.devolver.reduce((s, l) => s + l.valor, 0);
  return [
    h("section", { className: "cxpend" }, h("h3", {}, "📅 A pagar " + (venc.length ? "(" + venc.length + " para hoje ou atrasado)" : "")),
      d.agenda.length ? h("ul", {}, ...agenda) : h("p", { className: "dica" }, "Nada agendado. Em \"Dar dinheiro\", marque \"Agendar\" para pagamentos futuros ou que se repetem."),
      h("div", { className: "barra" }, ...(d.agenda.length ? [h("button", { type: "button", onclick: () => cxPagarAgenda([...sel]) }, "💵 Pagar marcados")] : []), h("button", { type: "button", className: "sec", onclick: () => cxNovo("SAIDA", { agendar: true }) }, "+ Agendar"))),
    h("section", { className: "cxpend" }, h("h3", {}, "↩️ Dinheiro a devolver " + (d.devolver.length ? "(" + brl(somaDev) + " com " + new Set(d.devolver.map(l => l.favorecido)).size + " pessoa(s))" : "")),
      d.devolver.length ? h("ul", {}, ...devolver) : h("p", { className: "dica" }, "Ninguém com dinheiro a prestar contas. Ao dar dinheiro, marque \"Precisa devolver\" para adiantamentos, caixa do caminhão ou quem fica devendo.")),
  ];
}
async function cxTirarAgenda(a) {
  if (!(await confirmar("Tirar " + a.favorecido + " (" + brl(a.valor) + ", " + CX_REPETE[a.repete].toLowerCase() + ") da agenda? O que já foi pago continua no caixa."))) return;
  await api("excluirCaixaAgenda", a.id); await cxCarregar(); aviso("Pagamento tirado da agenda.");
}

// janela genérica do caixa: título, corpo e botões; devolve o dialog
function cxJanela(titulo, corpo, botoes) {
  document.querySelector(".cxjan")?.remove();
  const erro = h("div", { className: "lgerro", role: "alert" });
  const d = h("dialog", { className: "pergunta cxjan", onclose: () => d.remove() }, h("b", {}, titulo), ...corpo, erro, h("div", { className: "barra" }, ...botoes(erro), h("button", { type: "button", className: "sec", onclick: () => d.close() }, "Fechar")));
  document.body.append(d); d.showModal(); return d;
}
const cxInputValor = (v, rotulo) => h("input", { inputmode: "decimal", maxLength: 13, autocomplete: "off", value: v == null ? "" : String(v.toFixed(2)).replace(".", ","), placeholder: "0,00", "aria-label": rotulo });

// ---- pagar itens da agenda (lote do mês) ----
function cxPagarAgenda(ids) {
  const itens = cxDados.agenda.filter(a => ids.includes(a.id));
  if (!itens.length) return aviso("Marque ao menos um pagamento.", true);
  const linhas = itens.map(a => ({ a, v: cxInputValor(a.valor, "Valor para " + a.favorecido), d: h("input", { type: "date", value: hoje, max: hoje, "aria-label": "Data do pagamento de " + a.favorecido }) }));
  const total = h("b", {}); const somar = () => { total.textContent = "Total: " + brl(linhas.reduce((s, l) => s + (cxValor(l.v.value) || 0), 0)); };
  linhas.forEach(l => { l.v.oninput = somar; }); somar();
  const d = cxJanela("💵 Pagar " + itens.length + " item(ns) da agenda", [h("p", { className: "dica" }, "Confira o valor de cada um. O que se repete já fica agendado para a próxima data."),
    ...linhas.map(l => h("div", { className: "cxgrupo cxpagar" }, h("b", {}, l.a.favorecido), h("small", { className: "dica" }, l.a.categoria + " · " + CX_REPETE[l.a.repete] + (l.a.descricao ? " · " + l.a.descricao : "")),
      h("div", { className: "lgcampos" }, h("label", {}, "Valor (R$)", l.v), h("label", {}, "Data do pagamento", l.d)))), h("p", { className: "cxtotal" }, total)],
  erro => [h("button", { type: "button", onclick: async ev => {
    const p = linhas.map(l => ({ id: l.a.id, valor: cxValor(l.v.value), data: l.d.value }));
    const ruim = p.find(x => !x.valor || !x.data || x.data > hoje);
    if (ruim) { erro.textContent = "Confira valor e data de " + itens.find(a => a.id === ruim.id).favorecido + "."; return; }
    ev.target.disabled = true;
    try { const n = await api("pagarCaixaAgenda", p); d.close(); await cxCarregar(); aviso(n + " pagamento(s) lançado(s) no caixa."); } catch (x) { erro.textContent = x.message; } finally { ev.target.disabled = false; }
  } }, "Lançar pagamentos")]);
}

// ---- pagar várias pessoas de uma vez ----
function cxLote() {
  if (!cxDados || !cxListas) return;
  const cat = h("select", { "aria-label": "Categoria" }, h("option", { value: "" }, "Escolha"), ...cxDoTipo("SAIDA").map(c => h("option", { value: c.nome }, c.nome)));
  const data = h("input", { type: "date", value: hoje, max: hoje }), desc = h("input", { maxLength: 200, autocomplete: "off", placeholder: "Ex.: Complemento de salário de dezembro" });
  const centro = h("input", { list: "cxcentroslist", maxLength: 20, autocomplete: "off" }), corpo = h("div", { className: "cxlinhas" }), total = h("b", {});
  cat.onchange = () => { if (!centro.value) centro.value = cxCentroDe(cat.value, cxDados.linhas); };
  const somar = () => { total.textContent = "Total: " + brl([...corpo.children].reduce((s, tr) => s + (cxValor(tr.querySelector(".v").value) || 0), 0)); };
  const linha = () => { const tr = h("div", { className: "cxlinha" }, h("input", { list: "cxpessoas", maxLength: 80, autocomplete: "off", className: "q", placeholder: "Nome", "aria-label": "Pessoa" }),
    h("input", { inputmode: "decimal", maxLength: 13, autocomplete: "off", placeholder: "0,00", className: "v", "aria-label": "Valor", oninput: somar }),
    h("button", { type: "button", className: "sec", "aria-label": "Tirar esta linha", title: "Tirar esta linha", onclick: () => { tr.remove(); somar(); } }, "✕")); corpo.append(tr); return tr; };
  for (let i = 0; i < 5; i++) linha();
  const d = cxJanela("👥 Pagar várias pessoas", [h("div", { className: "lgcampos" }, h("label", {}, "Categoria *", cat), h("label", {}, "Data *", data), h("label", {}, "Centro de custo", centro), h("label", { className: "cheio" }, "Descrição (vale para todos)", desc)),
    h("div", { className: "cxgrupo" }, h("div", { className: "cxlinhas-cab" }, h("span", {}, "Pessoa"), h("span", {}, "Valor (R$)"), h("span", {})), corpo,
      h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: () => linha().querySelector("input").focus() }, "➕ Mais uma pessoa"), total))],
  erro => [h("button", { type: "button", onclick: async ev => {
    const ls = [...corpo.children].map(tr => ({ q: tr.querySelector(".q").value.trim().replace(/\s+/g, " "), v: tr.querySelector(".v").value.trim() })).filter(x => x.q || x.v);
    if (!cat.value) { erro.textContent = "Escolha a categoria."; return cat.focus(); }
    if (!data.value || data.value > hoje) { erro.textContent = "Escolha a data, até hoje."; return; }
    if (!ls.length) { erro.textContent = "Preencha ao menos uma pessoa e o valor."; return; }
    const ruim = ls.find(x => !x.q || !cxValor(x.v)); if (ruim) { erro.textContent = "Confira a linha de " + (ruim.q || "valor " + ruim.v) + ": pessoa e valor (ex.: 150,00)."; return; }
    const lista = ls.map(x => { const cad = cxListas.pessoas.find(p => cxChave(p) === cxChave(x.q)); return { data: data.value, tipo: "SAIDA", valor: cxValor(x.v), favorecido: cad || x.q, funcionario: !!cad, obra: "", categoria: cat.value, descricao: desc.value, centro: centro.value.trim().toUpperCase() }; });
    const soma = lista.reduce((s, l) => s + l.valor, 0);
    if (soma > cxDados.saldo && !(await confirmar("O caixa tem " + brl(cxDados.saldo) + " e o total é " + brl(soma) + ". O saldo vai ficar negativo. Lançar mesmo assim?"))) return;
    ev.target.disabled = true;
    try { await api("salvarCaixaLote", lista); d.close(); await cxCarregar(); aviso(lista.length + " pagamento(s) lançado(s): " + brl(soma) + "."); } catch (x) { erro.textContent = x.message; } finally { ev.target.disabled = false; }
  } }, "Lançar todos")]);
  d.querySelector(".cxlinhas input").focus();
}

// ---- acertar dinheiro a devolver ----
function cxAcertar(l) {
  const gasto = cxInputValor(null, "Quanto gastou"), data = h("input", { type: "date", value: hoje, max: hoje, min: l.data }), obs = h("input", { maxLength: 200, autocomplete: "off", placeholder: "Ex.: 3 notas de diesel" }), res = h("p", { className: "cxres" });
  const ver = () => { const g = gasto.value.trim() === "" ? null : gasto.value.trim() === "0" ? 0 : cxValor(gasto.value); if (g == null) return res.textContent = "";
    const dif = Math.round((l.valor - g) * 100) / 100; res.textContent = dif > 0 ? "↩️ Volta para o caixa: " + brl(dif) : dif < 0 ? "💵 O caixa paga a diferença: " + brl(-dif) : "✅ Gastou tudo, nada a devolver."; };
  gasto.oninput = ver;
  const d = cxJanela("✔️ Acertar " + l.favorecido, [h("p", {}, "Recebeu " + brl(l.valor) + " em " + br(l.data) + " (" + l.categoria + (l.descricao ? ", " + l.descricao : "") + ")."),
    h("div", { className: "lgcampos" }, h("label", {}, "Quanto gastou, com nota (R$) *", gasto), h("label", {}, "Data do acerto", data), h("label", { className: "cheio" }, "Observação", obs)), res,
    h("p", { className: "dica" }, "Se ficou devendo e devolveu tudo, escreva 0 em \"Quanto gastou\".")],
  erro => [h("button", { type: "button", onclick: async ev => {
    const g = gasto.value.trim() === "0" ? 0 : cxValor(gasto.value);
    if (g == null) { erro.textContent = "Escreva quanto foi gasto (ex.: 450,00 ou 0)."; return gasto.focus(); }
    ev.target.disabled = true;
    try { await api("acertarCaixa", l.id, g, data.value, obs.value); d.close(); await cxCarregar(); aviso("Acerto de " + l.favorecido + " registrado."); } catch (x) { erro.textContent = x.message; } finally { ev.target.disabled = false; }
  } }, "Registrar acerto")]);
  gasto.focus();
}

// ---- contar o dinheiro ----
const CX_CEDULAS = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05];
function cxContar() {
  if (!cxDados) return;
  const qt = CX_CEDULAS.map(v => ({ v, i: h("input", { type: "number", min: 0, max: 9999, inputmode: "numeric", "aria-label": "Quantidade de " + brl(v) }) }));
  const direto = cxInputValor(null, "Total contado"), res = h("div", { className: "cxres" }), obs = h("input", { maxLength: 200, autocomplete: "off", placeholder: "Explique a diferença, se houver" });
  const ajustar = h("input", { type: "checkbox" }), saldo = cxDados.saldo;
  const total = () => { const s = qt.reduce((t, q) => t + Math.round(q.v * 100) * (Number(q.i.value) || 0), 0); return s ? s / 100 : cxValor(direto.value) ?? (direto.value.trim() === "0" ? 0 : null); };
  const ver = () => { const t = total(); if (t == null) return res.replaceChildren();
    const dif = Math.round((t - saldo) * 100) / 100;
    res.replaceChildren(h("div", {}, "Contado: ", h("b", {}, brl(t))), h("div", {}, "O app diz: ", h("b", {}, brl(saldo))),
      h("div", { className: dif ? "neg" : "ok" }, dif === 0 ? "✅ Bateu certinho." : (dif > 0 ? "⬆️ Sobra de " : "⬇️ Falta de ") + brl(Math.abs(dif)))); };
  qt.forEach(q => { q.i.oninput = () => { if (q.i.value) direto.value = ""; ver(); }; }); direto.oninput = () => { if (direto.value) qt.forEach(q => { q.i.value = ""; }); ver(); };
  const hist = cxDados.contagens.slice(0, 8).map(c => { const dif = Math.round((c.contado - c.saldo) * 100) / 100;
    return h("tr", {}, h("td", {}, new Date(c.em).toLocaleDateString("pt-BR")), h("td", { className: "cxv" }, brl(c.contado)), h("td", { className: "cxv" + (dif ? " sai" : "") }, dif ? (dif > 0 ? "+ " : "− ") + brl(Math.abs(dif)) : "ok"), h("td", {}, c.por + (c.ajuste ? " · acertou" : ""), c.obs ? h("div", { className: "dica" }, c.obs) : "")); });
  const grupo = (titulo, lista) => h("div", { className: "cxgrupo" }, h("b", {}, titulo), h("div", { className: "cxcedulas" }, ...lista.map(q => h("label", {}, (q.v >= 1 ? "R$ " + q.v : brl(q.v)) + " ×", q.i))));
  const d = cxJanela("🧮 Contar o dinheiro do caixa", [h("p", { className: "dica" }, "Escreva quantas notas e moedas de cada valor há na gaveta. Ou digite só o total."),
    grupo("💵 Notas", qt.filter(q => q.v >= 2)), grupo("🪙 Moedas", qt.filter(q => q.v < 2)), h("div", { className: "lgcampos" }, h("label", {}, "Ou o total contado (R$)", direto)), res,
    h("label", { className: "chk" }, ajustar, " Acertar o saldo do app com a contagem (lança a sobra ou a falta)"), h("label", { className: "cheio" }, "Observação", obs),
    ...(hist.length ? [h("h4", {}, "📜 Últimas contagens"), h("div", { className: "rolagem" }, h("table", { className: "cxtab" }, h("thead", {}, h("tr", {}, ...["DATA", "CONTADO", "DIFERENÇA", "QUEM"].map(x => h("th", {}, x)))), h("tbody", {}, ...hist)))] : [])],
  erro => [h("button", { type: "button", onclick: async ev => {
    const t = total(); if (t == null) { erro.textContent = "Preencha as quantidades ou o total contado."; return; }
    const notas = Object.fromEntries(qt.filter(q => Number(q.i.value) > 0).map(q => [String(q.v), Number(q.i.value)]));
    if (ajustar.checked && Math.round((t - saldo) * 100) && obs.value.trim().length < 3) { erro.textContent = "Para acertar o saldo, explique a diferença na observação."; return obs.focus(); }
    ev.target.disabled = true;
    try { await api("contarCaixa", t, notas, obs.value, ajustar.checked); d.close(); await cxCarregar(); aviso("Contagem registrada: " + brl(t) + "."); } catch (x) { erro.textContent = x.message; } finally { ev.target.disabled = false; }
  } }, "Registrar contagem")]);
  qt[0].i.focus();
}

// ---- centros de custo ----
async function cxCentros() {
  if (!cxListas) cxListas = await api("getCaixaListas");
  const usados = new Map(); cxDados.linhas.forEach(l => { if (l.centro) usados.set(l.centro, (usados.get(l.centro) || 0) + 1); });
  const cod = h("input", { maxLength: 20, autocomplete: "off", placeholder: "Código", "aria-label": "Código novo" }), nome = h("input", { maxLength: 60, autocomplete: "off", placeholder: "Nome (opcional)", "aria-label": "Nome do código novo" });
  const salvar = async (c, n) => { await api("salvarCaixaCentro", c, n); cxListas = await api("getCaixaListas"); cxCentros(); };
  const linhas = cxListas.centros.map(c => { const n = h("input", { value: c.nome || "", maxLength: 60, autocomplete: "off", placeholder: "sem nome", "aria-label": "Nome do centro " + c.codigo });
    return h("div", { className: "cxcentro" }, h("b", {}, c.codigo, h("small", {}, usados.get(c.codigo) ? usados.get(c.codigo) + " uso(s) no período" : "")), n,
      h("button", { type: "button", className: "sec", title: "Salvar o nome", "aria-label": "Salvar o nome do centro " + c.codigo, onclick: () => salvar(c.codigo, n.value).then(() => aviso("Centro " + c.codigo + " salvo.")) }, "💾"),
      h("button", { type: "button", className: "sec", title: "Remover da lista", "aria-label": "Remover o centro " + c.codigo, onclick: async () => { if (await confirmar("Remover o centro " + c.codigo + " da lista? Os lançamentos continuam com o código.")) { await api("excluirCaixaCentro", c.codigo); cxListas = await api("getCaixaListas"); cxCentros(); } } }, "🗑️")); });
  cxJanela("🏷️ Centros de custo", [h("p", { className: "dica" }, "Códigos da contabilidade. Complete o nome quando souber; o código aparece como sugestão ao lançar."),
    h("form", { className: "barra cxcentronovo", onsubmit: ev => { ev.preventDefault(); const c = cod.value.trim().toUpperCase(); if (!/^[0-9A-Z.\-]{1,20}$/.test(c)) { cod.setCustomValidity("Use só números, letras, ponto ou hífen."); return cod.reportValidity(); } salvar(c, nome.value).then(() => aviso("Centro " + c + " cadastrado.")); } }, cod, nome, h("button", {}, "Adicionar")),
    h("div", { className: "cxgrupo cxcentros" }, ...(linhas.length ? linhas : [h("p", { className: "dica" }, "Nenhum código cadastrado.")]))], () => []);
  cod.oninput = () => cod.setCustomValidity("");
}

// ---- recibo para assinar ----
async function cxRecibo(l) {
  const { linhas: emp } = await api("getEmpresasGrupo"), ativas = emp.filter(e => e.ATIVA !== "NÃO");
  const padrao = ativas.find(e => /^RB\b/i.test(e.SIGLA || "") || /\bRB\b/i.test(e.NOME)) || ativas[0];
  const sel = h("select", { "aria-label": "Empresa do recibo" }, ...ativas.map(e => h("option", { value: e.ID, selected: e === padrao }, e.NOME + (e.CNPJ ? "" : " (sem CNPJ no cadastro)"))));
  const d = cxJanela("🧾 Recibo de " + l.favorecido, [h("p", {}, brl(l.valor) + " · " + br(l.data) + " · " + l.categoria), h("label", {}, "Em nome de", sel)],
    () => [h("button", { type: "button", onclick: () => { cxImprimirRecibo(l, ativas.find(e => e.ID === sel.value)); d.close(); } }, "🖨️ Gerar recibo")]);
}
const cxEsc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cxCnpj = c => /^[A-Z0-9]{12}\d{2}$/.test(c || "") ? c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5") : c || "";
function cxImprimirRecibo(l, e) {
  const w = open("", "_blank"); if (!w) return aviso("O navegador bloqueou a janela do recibo. Libere pop-ups para este site.", true);
  const dia = new Date(l.data + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  const via = n => `<section><header>${e && e.LOGO ? `<img src="${cxEsc(e.LOGO)}" alt="">` : ""}<div><b>${cxEsc(e ? e.RAZAO_SOCIAL || e.NOME : "")}</b><br>${e && e.CNPJ ? "CNPJ " + cxEsc(cxCnpj(e.CNPJ)) : ""}${e && e.CIDADE_UF ? " · " + cxEsc(e.CIDADE_UF) : ""}</div><span>Nº ${l.id}<br>${n}ª via</span></header>
    <h1>RECIBO <em>${cxEsc(brl(l.valor))}</em></h1>
    <p>Recebi de <b>${cxEsc(e ? e.RAZAO_SOCIAL || e.NOME : "")}</b> a importância de <b>${cxEsc(brl(l.valor))}</b> (${cxEsc(cxExtenso(l.valor))}), referente a <b>${cxEsc(l.descricao || l.categoria)}</b>${l.obra ? ", obra " + cxEsc(l.obra) : ""}.</p>
    <p class="loc">${cxEsc(e && e.CIDADE_UF ? e.CIDADE_UF.split(/[/-]/)[0].trim() + ", " : "")}${cxEsc(dia)}.</p>
    <div class="ass"><div>${cxEsc(l.favorecido)}<br><small>Nome legível e CPF: ______________________________</small></div></div></section>`;
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><title>Recibo ${l.id} - ${cxEsc(l.favorecido)}</title><style>
    @page{size:A4;margin:12mm} body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:0} section{border:1px solid #999;border-radius:6px;padding:14px 18px;height:128mm;box-sizing:border-box;display:flex;flex-direction:column;margin-bottom:8mm;break-inside:avoid}
    header{display:flex;gap:12px;align-items:center;border-bottom:1px solid #ccc;padding-bottom:8px} header img{max-height:44px;max-width:120px} header div{flex:1;font-size:12px} header span{font-size:12px;text-align:right}
    h1{display:flex;justify-content:space-between;font-size:22px;margin:14px 0 6px;letter-spacing:.08em} h1 em{font-style:normal;border:2px solid #111;padding:2px 10px;letter-spacing:0} p{margin:6px 0;text-align:justify} .loc{text-align:right;margin-top:10px}
    .ass{margin-top:auto;display:flex;justify-content:center} .ass div{border-top:1px solid #111;min-width:70%;text-align:center;padding-top:4px} .ass small{display:block;margin-top:10px;color:#444}
    </style><body>${via(1)}${via(2)}<script>onload=()=>print()<\/script></body></html>`);
  w.document.close();
}

// ---- gastos do caixa por veículo (janela da Frota) ----
async function cxGastosVeiculo(veiculo, titulo) {
  const ls = await api("getCaixaVeiculo", veiculo), total = ls.reduce((s, x) => s + x.valor, 0);
  cxJanela("💵 Gastos pelo caixa · " + titulo, [h("p", {}, ls.length ? "Total: " + brl(total) + " em " + ls.length + " lançamento(s)." : "Nenhum gasto do caixa ligado a este veículo."),
    ...(ls.length ? [h("div", { className: "rolagem" }, h("table", { className: "cxtab" }, h("thead", {}, h("tr", {}, ...["DATA", "VALOR", "PARA QUEM", "CATEGORIA", "DESCRIÇÃO"].map(x => h("th", {}, x)))),
      h("tbody", {}, ...ls.map(x => h("tr", {}, h("td", {}, br(x.data)), h("td", { className: "cxv" }, brl(x.valor)), h("td", {}, x.favorecido), h("td", {}, x.categoria), h("td", { className: "cxdesc" }, x.descricao))))))] : [])], () => []);
}

if (typeof module !== "undefined") module.exports = { cxExtenso, cxSaldos, cxCentroDe };
