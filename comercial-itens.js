// COMERCIAL · ITENS DE PREÇO E ADITIVOS: vários preços na mesma proposta (kg, viagem, dia...) e a ligação com a obra que já existe.
// A conta é a de cmItensTotal (comercial-regras.js); o banco refaz a mesma soma (supabase/comercial_ciclo.sql).

let cmItens = [];
let cmRdo = { obra: "", dias: [] }; // dias de RDO cobrados nesta proposta; soltam se ela mudar de obra ou ficar sem itens
const cmRdoDias = obra => (cmItens.length && obra && obra === cmRdo.obra ? cmRdo.dias : []);
const cmQtdTxt = i => Number(i.q).toLocaleString("pt-BR", { maximumFractionDigits: 3 }) + " " + (i.u || "un.");
const cmPorUnidade = i => plReais(Number(i.p)) + " por " + (i.u || "unidade");
// preço para listas e cartões: total e/ou o que é cobrado conforme o uso
function cmPrecoTxt(p) {
  const abertos = (p.ITENS || []).filter(i => cmItemTipo(i) === "USO").map(cmPorUnidade), total = Number(p.VALOR_TOTAL) || 0;
  return [...(total || !abertos.length ? [plReais(total)] : []), ...abertos].join(" + ");
}
// o que vai no quadro "Preço" da impressão
function cmTabelaItens(itens, desconto) {
  const r = cmItensTotal(itens, desconto), linhas = itens.map((i, n) => {
    const t = cmItemTipo(i);
    return [String(n + 1), i.d, t === "USO" ? "conforme o uso" : i.q ? cmQtdTxt(i) : "—", t === "INCLUSO" ? "—" : cmPorUnidade(i), t === "SOMA" ? plReais(cmItemValor(i)) : t === "USO" ? "conforme medição" : "incluso"];
  });
  return { t: "Preço", k: "tabela", c: ["Item", "Descrição", "Quantidade", "Preço unitário", "Valor"], l: [...linhas,
    ...(r.desconto ? [["", "Desconto", "", "", "– " + plReais(r.desconto)]] : []), ...(r.total ? [["", "Valor total", "", "", plReais(r.total)]] : [])] };
}

// ---- editor, dentro do bloco Preço ----
const CM_PRECO_UNICO = ["VALOR_M3", "QUANTIDADE", "UNIDADE", "VALOR_UNITARIO", "VALOR_TOTAL"]; // somem quando há itens: o preço vem deles
const cmItensDesconto = () => Number($("#cmitensbox [data-c='DESCONTO']")?.value) || 0;
function cmItensMudar(nova, foco) {
  const desc = cmItensDesconto() || "";
  cmItens = nova; cmItensDesenhar(desc);
  if (foco) $("#cmitensbox").querySelectorAll(".cmitem")[foco.i]?.querySelector(foco.s)?.focus();
}
// o preço já digitado do jeito simples vira o primeiro item
function cmItensComecar() {
  const v = c => $("#cmcampos [data-c='" + c + "']").value, n = c => Number(v(c)) || null, d = v("TIPO_SERVICO").trim();
  const um = n("QUANTIDADE") && n("VALOR_UNITARIO") ? { d, q: n("QUANTIDADE"), u: v("UNIDADE"), p: n("VALOR_UNITARIO") }
    : n("VOLUME_M3") && n("VALOR_M3") ? { d, q: n("VOLUME_M3"), u: "m³", p: n("VALOR_M3") } : n("VALOR_TOTAL") ? { d, q: 1, u: "serviço", p: n("VALOR_TOTAL") } : { d: "", q: null, u: "", p: null };
  cmItensMudar([um], { i: 0, s: "input" });
}
function cmItensDesenhar(desconto = "") {
  const box = $("#cmitensbox"), tem = cmItens.length > 0, total = h("p", { className: "cmitenstotal", role: "status" });
  CM_PRECO_UNICO.forEach(c => { const el = $("#cmcampos [data-c='" + c + "']"); if (el) el.closest("label").hidden = tem; });
  cmUnitInfoEl.hidden = tem;
  if (!tem) { box.replaceChildren(h("button", { type: "button", className: "sec", onclick: cmItensComecar }, "+ Usar vários itens de preço")); return; }
  const somar = () => {
    const r = cmItensTotal(cmItens, cmItensDesconto());
    total.textContent = r.total < 0 ? "O desconto é maior que a soma dos itens." : (r.soma || !r.abertos.length ? "Valor total: " + plReais(r.total) + (r.abertos.length ? ", mais " : "") : "Sem valor total: ") + (r.abertos.length ? r.abertos.map(cmPorUnidade).join(" e ") + ", conforme o uso" : "") + ".";
    total.classList.toggle("lgerro", r.total < 0);
  };
  const linha = (item, i) => {
    const valor = h("output", {}), mostrar = () => { const t = cmItemTipo(cmItens[i]); valor.textContent = t === "SOMA" ? plReais(cmItemValor(cmItens[i])) : t === "USO" ? "Cobrado conforme o uso" : "Incluso, sem preço"; };
    const campo = (k, rotulo, props) => {
      const el = h("input", { value: item[k] ?? "", autocomplete: "off", ...props });
      el.oninput = () => { const x = k === "q" || k === "p" ? (el.value === "" ? null : Number(el.value)) : el.value; cmItens = cmItens.map((y, j) => (j === i ? { ...y, [k]: x } : y)); mostrar(); somar(); };
      return h("label", { className: k === "d" ? "cheio" : "" }, rotulo, " ", el);
    };
    mostrar();
    return h("fieldset", { className: "cmitem" }, h("legend", {}, "Item " + (i + 1)),
      campo("d", "O que é", { type: "text", maxLength: 300, placeholder: "Ex.: Pintura dos reforços metálicos" }),
      campo("q", "Quantidade", { type: "number", min: "0", step: "any", inputMode: "decimal" }), campo("u", "Unidade", { type: "text", maxLength: 20, placeholder: "kg, viagem, dia…" }), campo("p", "Preço unitário (R$)", { type: "number", min: "0", step: "any", inputMode: "decimal" }),
      valor, h("button", { type: "button", className: "sec", "aria-label": "Tirar o item " + (i + 1), onclick: () => cmItensMudar(cmItens.filter((_, j) => j !== i)) }, "Tirar"));
  };
  const desc = h("input", { type: "number", min: "0", step: "0.01", inputMode: "decimal", value: desconto ?? "" });
  desc.dataset.c = "DESCONTO"; desc.oninput = somar;
  const dias = cmRdoDias($("#cmcampos [data-c='ADITIVO_DE']").value);
  box.replaceChildren(dias.length ? h("p", { className: "cmrdodias" }, `Horas de ${dias.length} dia(s) de RDO, de ${br(dias[0])} a ${br(dias.at(-1))}. Com a proposta salva, esses dias não entram em outra.`) : "",
    h("p", { className: "dica" }, "Quantidade e preço: entra na soma. Preço sem quantidade: cobrado conforme o uso (ex.: diária). Sem preço: sai como incluso."),
    ...cmItens.map(linha), h("button", { type: "button", className: "sec", onclick: () => cmItensMudar([...cmItens, { d: "", q: null, u: "", p: null }], { i: cmItens.length, s: "input" }) }, "+ Item"),
    h("label", { className: "cmitensdesc" }, "Desconto (R$) ", desc), total);
  somar();
}
// "" = pode salvar
function cmItensFaltando() {
  const i = cmItens.findIndex(x => !String(x.d || "").trim());
  if (i >= 0) { const el = $("#cmitensbox").querySelectorAll(".cmitem")[i].querySelector("input"); el.closest("details").open = true; el.focus(); return "Escreva o que é o item " + (i + 1) + " do preço, ou tire o item."; }
  return cmItens.length && (cmItensTotal(cmItens, cmItensDesconto()).total < 0 || (cmItensDesconto() && !cmItensTotal(cmItens, 0).soma)) ? "O desconto é maior que a soma dos itens." : "";
}

// ---- aditivo: a proposta aponta para a obra que já existe ----
const cmObraDados = ab => cmDados.obras.find(o => semAcento(o.ab) === semAcento(ab));
const cmPropostasDaObra = ab => cmDados.propostas.filter(p => p.STATUS === "APROVADA" && semAcento(p.OBRA_ABREV) === semAcento(ab));
function cmSelectObra(valor) {
  const l = cmDados.obras.map(o => o.ab);
  if (valor && !cmObraDados(valor)) l.push(valor);
  return h("select", {}, h("option", { value: "" }, "Obra nova"), h("optgroup", { label: "Aditivo de obra que já existe" }, ...l.map(ab => h("option", { value: ab, selected: semAcento(ab) === semAcento(valor || "") }, "Aditivo da obra " + ab))));
}
// ao escolher a obra, completa o que ainda está em branco com os dados dela
function cmAditivoEscolhido(ab) {
  if (!ab) return;
  const d = cmDadosDoAditivo(ab);
  for (const c of ["OBRA", "CLIENTE", "EMPRESA"]) { const el = $("#cmcampos [data-c='" + c + "']"); if (!el.value && d[c]) el.value = d[c]; }
  cmSugerirRef(); cmTirarEnsaios();
}
// o quadro de ensaios do concreto não cabe em aditivo sem produção (pintura, locação...): sai, se ninguém mexeu nele
function cmTirarEnsaios() {
  const ensaios = cmTextosAuto.find(s => s.t.startsWith("Responsabilidade pela apresentação do controle"));
  if (!cmAtual && ensaios && !cmTemServico(cmEscopoSel, CM_PRODUCAO)) cmEditarSecoes(cmSecoes.filter(s => cmTextoDe(s) !== cmTextoDe(ensaios)));
}
function cmDadosDoAditivo(ab) {
  const o = cmObraDados(ab) || { nome: "", cliente: "" }, base = cmPropostasDaObra(ab).find(p => !p.ADITIVO_DE) || cmPropostasDaObra(ab)[0], cli = base?.CLIENTE || o.cliente;
  return { OBRA: o.nome || base?.OBRA || ab, CLIENTE: cmDados.empresas.clientes.includes(cli) ? cli : "", EMPRESA: base?.EMPRESA || "" };
}
// extra: valores já prontos (horas paradas); topico: entra logo depois do Preço
async function cmNovoAditivo(ab, extra = {}, topico = null) {
  await cmAbrirProposta(null, { STATUS: "EM ABERTO", REV: "00", DATA_EMISSAO: hoje, ADITIVO_DE: ab, ...cmDadosDoAditivo(ab), ...extra });
  if (topico) cmEditarSecoes(cmSecoes.flatMap(s => (s.t === "Preço" ? [s, topico] : [s])));
  cmSugerirRef(); cmTirarEnsaios(); cmRegistrarPasso(); cmPassos = []; cmBotaoDesfazer();
}
