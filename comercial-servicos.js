// COMERCIAL: serviços do contrato na proposta e a aba SERVIÇOS POR OBRA (o que decide se a obra aparece na Montagem).
// As regras puras (cmEscopo...) ficam em comercial-regras.js.
const comercial = () => eu && eu.perfil === "COMERCIAL"; // só o módulo Comercial
const cmPodeServicos = () => admin() || comercial();

function cmDesenharEscopoBox(sel) {
  cmEscopoSel = cmEscopoLer(sel);
  const conhecidos = [...CM_SERVICOS, ...CM_EXTRAS], temProd = cmEscopoSel.includes(CM_PRODUCAO);
  const marcar = (item, ligar) => { cmDesenharEscopoBox(cmEscopoMarcar(cmEscopoSel, item, ligar)); [...document.querySelectorAll("#cmescopobox input")].find(x => x.value === item)?.focus(); }; // redesenha: devolve o foco (teclado)
  const caixa = (item, rotulo) => h("label", {}, h("input", { type: "checkbox", value: item, checked: cmEscopoSel.includes(item), onchange: e => marcar(item, e.target.checked) }), " " + rotulo);
  const grupo = (titulo, dica, itens) => h("fieldset", { className: "cmgrupo" }, h("legend", {}, titulo), ...itens, ...(dica ? [h("small", {}, dica)] : []));
  const materiais = [...new Set([...CM_MATERIAIS, ...cmEscopoSel.filter(x => x.startsWith(CM_CLI)).map(x => x.slice(CM_CLI.length))])];
  const outro = h("input", { type: "text", maxLength: 40, placeholder: "Outro material", "aria-label": "Outro material fornecido pelo cliente" });
  outro.onchange = () => { const m = outro.value.trim(); if (m) cmDesenharEscopoBox(cmEscopoMarcar(cmEscopoSel, CM_CLI + (materiais.find(x => semAcento(x) === semAcento(m)) || m), true)); };
  $("#cmescopobox").replaceChildren(
    grupo("Serviços do contrato", "Só com Montagem marcada a obra aparece para a equipe de montagem.", CM_SERVICOS.map(s => caixa(s, s))),
    ...(temProd ? [grupo("Etapas de Produção e Concreto", "Desmarque o que não estiver no contrato.", CM_SUBETAPAS.map(s => caixa(CM_SUB + s, s)))] : []),
    grupo("Material fornecido pelo cliente", "Marque só se o cliente fornecer.", [...materiais.map(m => caixa(CM_CLI + m, m)), outro]),
    grupo("Itens extras", "", [...CM_EXTRAS, ...cmEscopoSel.filter(x => !conhecidos.includes(x) && !x.startsWith(CM_SUB) && !x.startsWith(CM_CLI))].map(s => caixa(s, s))));
}

// ---- aba SERVIÇOS POR OBRA ----
let cmObras = null;
async function cmObrasAbrir() { cmObras = (await api("getObras")).linhas; cmObrasDesenhar(); }
function cmObrasDesenhar() {
  if (!cmObras || !cmDados) return;
  const q = semAcento($("#cmobusca").value.trim()), f = $("#cmofiltro").value;
  const obras = cmObras.filter(o => o.ATIVA !== "NÃO").map(o => {
    const ab = String(o["ABREVIAÇÃO"]).trim(), props = cmDados.propostas.filter(p => p.STATUS === "APROVADA" && semAcento(p.OBRA_ABREV) === semAcento(ab)), comServico = props.filter(p => !p.ADITIVO_DE && cmTemAlgumServico(p.ESCOPO_BASE)), maisMontagem = props.some(p => p.ADITIVO_DE && cmTemServico(p.ESCOPO_BASE, "Montagem"));
    return { o, ab, props, contrato: comServico.length ? maisMontagem || comServico.some(p => cmTemServico(p.ESCOPO_BASE, "Montagem")) : maisMontagem || null };
  });
  const lista = obras.filter(x => (!f || (f === "sim") === !!x.o.TEM_MONTAGEM) && (!q || semAcento([x.ab, x.o.NOME, x.o.LOCAL, x.o.CONTRATANTE].join(" ")).includes(q)));
  $("#cmoinfo").textContent = obras.filter(x => x.o.TEM_MONTAGEM).length + " de " + obras.length + " obras ativas aparecem na Montagem.";
  $("#cmolista").replaceChildren(...(lista.length ? lista.map(cmObraCartao) : [h("p", { className: "dica" }, "Nenhuma obra encontrada.")]));
}
function cmObraCartao({ o, ab, props, contrato }) {
  const tem = !!o.TEM_MONTAGEM, difere = contrato !== null && contrato !== tem;
  return h("div", { className: "lgcard cmcard" },
    h("div", { className: "cmtopo" }, h("b", {}, ab), h("span", { className: "cmpill " + (tem ? "ap" : "") }, tem ? "Com montagem" : "Sem montagem")),
    ...(o.NOME && o.NOME !== ab ? [h("div", {}, o.NOME)] : []),
    ...(props.length ? props.map(p => h("div", { className: "dica" }, (p.ADITIVO_DE ? "Aditivo " : "Contrato ") + p.REF + ": " + cmPrecoTxt(p) + " · " + (cmEscopoResumo(p.ESCOPO_BASE).join(", ") || p.TIPO_SERVICO || "sem serviços marcados"))) : [h("div", { className: "dica" }, "Sem proposta aprovada no programa.")]),
    ...(props.some(p => p.ADITIVO_DE) ? [h("div", {}, h("b", {}, "Contrato + aditivos: " + plReais(props.reduce((s, p) => s + Math.round((Number(p.VALOR_TOTAL) || 0) * 100), 0) / 100)), props.every(p => p.ADITIVO_DE) ? " (o contrato principal não está no programa)" : "")] : []),
    ...(difere ? [h("div", { className: "lgerro" }, contrato ? "A proposta tem montagem, mas a obra não." : "A obra está com montagem, mas a proposta não tem.")] : []),
    h("div", { className: "barra" },
      ...(cmPodeServicos() && (contrato === null || difere) ? [h("button", { type: "button", className: difere ? "" : "sec", onclick: () => cmObraMudar(ab, !tem) }, difere ? "Seguir a proposta" : tem ? "Tirar montagem" : "Marcar montagem")] : []),
      ...(cmPodeServicos() ? [h("button", { type: "button", className: "sec", onclick: () => cmNovoAditivo(ab) }, "+ Aditivo"), h("button", { type: "button", className: "sec", onclick: () => cmHorasParadas(ab) }, "Cobrar horas paradas")] : []),
      ...props.map(p => h("button", { type: "button", className: "sec", onclick: () => cmAbrirProposta(p) }, props.length > 1 ? "Abrir " + p.REF : "Abrir proposta"))));
}
async function cmObraMudar(ab, ligar) {
  if (!ligar && !(await confirmar("Tirar a montagem da obra " + ab + "? Ela deixa de aparecer para lançar RDO. Os RDOs já lançados continuam para consulta."))) return;
  try { cmObras = (await api("setObraMontagem", ab, ligar)).linhas; enObras = null; cmObrasDesenhar(); aviso(ligar ? "A obra " + ab + " já aparece na Montagem." : "Montagem retirada da obra " + ab + "."); }
  catch (x) { /* o erro já aparece no aviso de api() */ }
}
