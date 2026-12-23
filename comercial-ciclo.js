// COMERCIAL · CICLO DA PROPOSTA: quadro por etapa, resposta do cliente, conferência e liberação da obra.
// As regras valem no banco (supabase/comercial_ciclo.sql); aqui é a tela. Contas puras (cmEtapaDe, cmConferencia) em comercial-regras.js.

const CM_ETAPAS = [["ELABORANDO", "1. Elaborando", "Preço e textos em preparo"], ["ENVIADA", "2. Enviada", "Esperando a resposta do cliente"], ["ACEITA", "3. Aceita", "Falta o documento assinado"],
  ["CONFERENCIA", "4. Conferência", "Documento anexado, conferir o resto"], ["OBRA", "5. Virou obra", "Liberada nos últimos 30 dias ou com kick-off aberto"]];
const CM_MOTIVOS = ["Preço", "Prazo", "Escolheu o concorrente", "Obra cancelada ou adiada", "Sem resposta do cliente", "Outro"];
const CM_ARQ_MAX = 4 * 1024 * 1024; // o banco confere o mesmo limite

const cmEtapa = p => cmEtapaDe(p, cmDoProposta("documentos", p.ID));
const cmTravada = p => !!p && p.ETAPA !== "ELABORANDO"; // já saiu para o cliente: só muda com revisão nova
const cmDiasDe = d => Math.round((new Date(d + "T12:00:00") - new Date(hoje + "T12:00:00")) / 86400000);
const cmKickQuando = p => br(p.KICKOFF_EM) + (p.KICKOFF_HORA ? " às " + p.KICKOFF_HORA : "");
const cmEtiqueta = (texto, cls) => h("span", { className: "cmpill " + cls }, texto);

// ---- QUADRO ----
function cmQuadroDesenhar() {
  const q = semAcento($("#cmqbusca").value.trim()), corte = plSoma(hoje, -30);
  const visiveis = cmDados.propostas.filter(p => !q || [p.REF, p.OBRA, p.CLIENTE, p.OBRA_ABREV, p.RESPONSAVEL].some(x => semAcento(x || "").includes(q)));
  $("#cmqcolunas").replaceChildren(...CM_ETAPAS.map(([k, titulo, dica]) => {
    const l = visiveis.filter(p => cmEtapa(p) === k && (k !== "OBRA" || p.LIBERADA_EM >= corte || cmDoProposta("kickoff", p.ID).some(t => t.STATUS !== "FEITO")))
      .sort((a, b) => String(a.RETORNO_EM || a.DATA_EMISSAO).localeCompare(String(b.RETORNO_EM || b.DATA_EMISSAO)));
    return h("section", { className: "cmqcol" + (l.length ? "" : " vazia"), "aria-label": titulo }, h("h3", {}, titulo, h("span", { className: "cmqn" }, String(l.length))), h("p", { className: "dica" }, dica), ...l.map(p => cmQuadroCartao(p, k)));
  }));
  const fora = visiveis.filter(p => cmEtapa(p) === "PERDIDA").length;
  $("#cmqfora").textContent = fora ? `${fora} proposta(s) perdida(s) ou cancelada(s) ficam só na aba Propostas.` : "";
}
function cmQuadroCartao(p, k) {
  const falta = k === "CONFERENCIA" ? cmConferencia(p, cmDoProposta("documentos", p.ID)).filter(x => !x.ok).length : 0, dias = k === "ENVIADA" && p.RETORNO_EM ? cmDiasDe(p.RETORNO_EM) : null, tarefas = k === "OBRA" ? cmDoProposta("kickoff", p.ID) : [];
  const conf = cmConferencia(p, cmDoProposta("documentos", p.ID)).length;
  const etiquetas = [
    p.ADITIVO_DE && cmEtiqueta("Aditivo da obra " + p.ADITIVO_DE, "ab"),
    k === "ELABORANDO" && p.PEDIDO_CLIENTE && cmEtiqueta("REV " + p.REV + ": cliente pediu alteração", "ab"),
    dias !== null && cmEtiqueta(dias < 0 ? `Cobrar retorno: ${-dias} dia(s) de atraso` : dias === 0 ? "Cobrar retorno hoje" : "Cobrar retorno em " + br(p.RETORNO_EM), dias <= 0 ? "at" : "ab"),
    k === "ACEITA" && cmEtiqueta("Falta o documento", "ab"),
    k === "CONFERENCIA" && cmEtiqueta(falta ? `Falta(m) ${falta} de ${conf} itens` : "Tudo conferido", falta ? "ab" : "ap"),
    k === "OBRA" && cmEtiqueta(p.ADITIVO_DE ? "Liberado" : p.KICKOFF_EM ? "Kick-off " + cmKickQuando(p) : p.OBRA_ABREV || "Aprovada", "ap"),
  ].filter(Boolean);
  const acao = { ELABORANDO: ["Marcar como enviada", () => cmJanelaEnviar(p)], ENVIADA: ["Registrar resposta", () => cmJanelaResposta(p)], ACEITA: ["Anexar e conferir", () => cmJanelaLiberar(p.ID)], CONFERENCIA: ["Conferir e liberar", () => cmJanelaLiberar(p.ID)] }[k];
  return h("div", { className: "cmqcard" },
    h("button", { type: "button", className: "cmqabrir", onclick: () => cmAbrirProposta(p) }, h("b", {}, p.REF + " · REV " + p.REV), h("span", {}, p.OBRA || "—"), h("small", {}, p.CLIENTE || "—"), h("small", {}, cmPrecoTxt(p))),
    ...etiquetas,
    ...(k === "ELABORANDO" && p.PEDIDO_CLIENTE ? [h("p", { className: "cmqpedido" }, "Pediu: " + p.PEDIDO_CLIENTE)] : []),
    ...(tarefas.length ? [h("small", {}, tarefas.filter(t => t.STATUS === "FEITO").length + " de " + tarefas.length + " tarefas do kick-off feitas")] : []),
    ...(acao && cmPodeServicos() ? [h("button", { type: "button", className: "sec", onclick: acao[1] }, acao[0])] : []));
}
function cmAtualizarTelas() {
  if (!$("#cmquadro").hidden) cmQuadroDesenhar();
  if (!$("#cmpropostas").hidden) cmDesenharLista();
  if (!$("#cmkickoff").hidden) cmDesenharKickoff();
}
$("#cmqbusca").oninput = cmQuadroDesenhar;
$("#cmqnova").onclick = () => $("#cmnova").click();

// ---- MOVIMENTOS ----
// Move no servidor, atualiza as telas e mantém a proposta aberta, se estava. Quem chama trata o erro
async function cmMover(id, acao, dados, ok) {
  cmDados = await api("mudarEtapaProposta", id, acao, dados);
  cmAtualizarTelas();
  if ($("#cmdlg").open) await cmAbrirProposta(cmPropostaPorId(id));
  aviso(ok);
}
// Janela com campos e um botão: valida no servidor e mostra o erro dentro dela
function cmJanelaMover(titulo, p, acao, campos, botao, ok, depois) {
  const erro = fbErro(), ir = h("button", { type: "button" }, botao);
  const fechar = fbJanela(titulo, h("p", { className: "dica" }, p.REF + " · REV " + p.REV + " · " + p.CLIENTE), h("div", { className: "ffform" }, ...campos.map(c => c.el)), erro, h("div", { className: "barra fim" }, ir, fbBotao("Voltar", () => fechar())));
  ir.onclick = async () => {
    ir.disabled = true; erro.textContent = "";
    try { await cmMover(p.ID, acao, Object.assign({}, ...campos.map(c => ({ [c.k]: c.valor() }))), ok); fechar(); if (depois) await depois(); }
    catch (x) { erro.textContent = x.message; ir.disabled = false; }
  };
}
function cmCampoJanela(k, rotulo, tipo, valor = "", dica = "") {
  const i = tipo === "area" ? h("textarea", { rows: 3, maxLength: 1000, value: valor }) : h("input", { type: tipo, value: valor });
  return { k, el: ffCampo(rotulo, i, dica), valor: () => i.value.trim() };
}
const cmJanelaEnviar = p => cmJanelaMover("Marcar como enviada", p, "ENVIAR",
  [cmCampoJanela("data", "Enviada em", "date", hoje), cmCampoJanela("retorno", "Cobrar retorno em", "date", plSoma(hoje, 7), "o quadro avisa neste dia")],
  "Marcar como enviada", "Proposta enviada. Esta revisão ficou travada para não mudar.");
const cmJanelaAceite = p => cmJanelaMover("Cliente aceitou a REV " + p.REV, p, "ACEITAR", [cmCampoJanela("data", "Aceita em", "date", hoje)], "Registrar aceite", "Aceite registrado. Agora anexe o documento.");
const cmJanelaRetorno = p => cmJanelaMover("Ainda não respondeu", p, "RETORNO", [cmCampoJanela("retorno", "Cobrar de novo em", "date", plSoma(hoje, 7)), cmCampoJanela("texto", "O que foi conversado", "area", "", "opcional")], "Salvar retorno", "Novo retorno marcado.");
const cmJanelaAlterar = p => cmJanelaMover("Cliente pediu alteração", p, "ALTERAR", [cmCampoJanela("texto", "O que o cliente pediu", "area", "", "A REV " + p.REV + " fica guardada como foi enviada, e a próxima já vem preenchida.")],
  "Criar nova revisão", "Nova revisão criada. Altere o que o cliente pediu e envie de novo.", () => cmAbrirRevisaoNova(p.ID));
const cmJanelaReabrir = p => cmJanelaMover("Reabrir proposta", p, "REABRIR", [cmCampoJanela("texto", "Por que voltou", "area")], "Reabrir", "Proposta reaberta.", () => cmAbrirRevisaoNova(p.ID));
function cmJanelaPerder(p) {
  const contrato = p.STATUS === "APROVADA", sel = h("select", {}, h("option", { value: "" }, "— escolha —"), ...CM_MOTIVOS.map(m => h("option", {}, m))), det = cmCampoJanela("det", "Detalhes", "area", "", "opcional");
  const campo = { k: "texto", el: h("div", { className: "ffform" }, ffCampo("Motivo", sel), det.el), valor: () => (sel.value ? sel.value + (det.valor() ? ": " + det.valor().slice(0, 400) : "") : "") };
  cmJanelaMover(contrato ? (p.ADITIVO_DE ? "Cancelar aditivo" : "Cancelar contrato") : "Cliente recusou", p, "PERDER", [campo], contrato ? (p.ADITIVO_DE ? "Cancelar aditivo" : "Cancelar contrato") : "Registrar recusa", contrato ? (p.ADITIVO_DE ? "Aditivo cancelado." : "Contrato cancelado.") + " A obra continua no cadastro da Engenharia." : "Proposta marcada como perdida. Dá para reabrir na aba Propostas.");
}
const cmJanelaKickoff = p => cmJanelaMover("Data do kick-off", p, "KICKOFF", [cmCampoJanela("data", "Dia", "date", p.KICKOFF_EM), cmCampoJanela("hora", "Hora", "time", p.KICKOFF_HORA)], "Salvar data", "Data do kick-off salva.");
async function cmVoltarEtapa(p) {
  if (!(await confirmar(p.ETAPA === "ACEITA" ? "Desfazer o aceite? A proposta volta para Enviada." : "A proposta ainda não foi enviada? Ela volta para Elaborando com a mesma revisão."))) return;
  try { await cmMover(p.ID, "VOLTAR", {}, "Etapa desfeita."); } catch (x) { /* api() já mostrou o erro */ }
}
function cmJanelaResposta(p) {
  const ir = f => () => { fechar(); f(p); };
  const fechar = fbJanela("O que o cliente respondeu?", h("p", { className: "dica" }, p.REF + " · REV " + p.REV + " · " + p.CLIENTE),
    h("div", { className: "cmresposta" }, fbBotao("Aceitou", ir(cmJanelaAceite), ""), fbBotao("Pediu alteração", ir(cmJanelaAlterar)), fbBotao("Recusou", ir(cmJanelaPerder)), fbBotao("Ainda não respondeu", ir(cmJanelaRetorno))),
    h("div", { className: "barra fim" }, fbBotao("Voltar", () => fechar())));
}
// a revisão nova abre com a data de hoje; os textos que dependem dela (validade) acompanham
async function cmAbrirRevisaoNova(id) {
  await cmAbrirProposta(cmPropostaPorId(id));
  if (cmTravada(cmPropostaPorId(id))) return;
  $("#cmcampos [data-c='DATA_EMISSAO']").value = hoje; cmRegistrarPasso();
}

// ---- faixa do ciclo dentro da proposta ----
let cmFotoSalva = "";
function cmFaixaCiclo(p) {
  const box = $("#cmciclo"), trava = cmTravada(p), k = p && cmEtapa(p);
  box.hidden = !p;
  $("#cmsalvar").hidden = trava; $("#cmdesfazer").hidden = trava;
  document.querySelectorAll("#cmcampos input, #cmcampos select, #cmcampos textarea, #cmcampos button, #cmsecoes input, #cmsecoes select, #cmsecoes textarea, #cmsecoes button").forEach(e => { if (trava) e.disabled = true; });
  cmMotivoVisivel();
  if (!p) return;
  const enviar = async () => { if (cmFotografar() !== cmFotoSalva && !(await cmSalvarProposta())) return; cmJanelaEnviar(cmPropostaPorId(cmAtual)); };
  const b = (t, f, cls = "sec") => fbBotao(t, () => f(cmPropostaPorId(p.ID)), cls), engano = b("Foi engano", cmVoltarEtapa);
  const [frase, ...botoes] = {
    ELABORANDO: [p.PEDIDO_CLIENTE ? "O cliente pediu: " + p.PEDIDO_CLIENTE : "Em preparo. Quando mandar ao cliente, marque como enviada.", b("Marcar como enviada", enviar, ""), b("Desistir desta proposta", cmJanelaPerder)],
    ENVIADA: ["Enviada em " + br(p.ENVIADA_EM) + ", cobrar retorno em " + (p.RETORNO_EM ? br(p.RETORNO_EM) : "—") + ". Esta revisão está travada. O que o cliente respondeu?", b("Aceitou", cmJanelaAceite, ""), b("Pediu alteração", cmJanelaAlterar), b("Recusou", cmJanelaPerder), b("Ainda não respondeu", cmJanelaRetorno), engano],
    ACEITA: ["Cliente aceitou em " + br(p.ACEITA_EM) + ". Falta anexar a proposta assinada, o contrato ou a O.C.", b("Anexar e conferir", x => cmJanelaLiberar(x.ID), ""), b("Pediu alteração", cmJanelaAlterar), b("Desistiu", cmJanelaPerder), engano],
    CONFERENCIA: ["Documento anexado. Confira o resto para liberar a obra.", b("Conferir e liberar", x => cmJanelaLiberar(x.ID), ""), b("Pediu alteração", cmJanelaAlterar), b("Desistiu", cmJanelaPerder), engano],
    OBRA: p.ADITIVO_DE ? ["Aditivo liberado na obra " + p.OBRA_ABREV + ".", b("Cancelar aditivo", cmJanelaPerder)] : ["Virou a obra " + (p.OBRA_ABREV || p.OBRA) + (p.KICKOFF_EM ? ", com kick-off em " + cmKickQuando(p) : "") + "." + (trava ? " Se o cliente mudar algo agora, faça um aditivo." : ""), ...(p.OBRA_ABREV ? [b("+ Aditivo", x => cmNovoAditivo(x.OBRA_ABREV))] : []), ...(p.LIBERADA_EM ? [b("Mudar kick-off", cmJanelaKickoff)] : []), b("Cancelar contrato", cmJanelaPerder)],
    PERDIDA: [(p.STATUS === "CANCELADA" ? "Cancelada. " : "Perdida. ") + (p.MOTIVO_PERDA ? "Motivo: " + p.MOTIVO_PERDA : ""), b("Reabrir", cmJanelaReabrir, "")],
  }[k];
  const pos = CM_ETAPAS.findIndex(e => e[0] === k);
  box.replaceChildren(...(pos < 0 ? [] : [h("ol", { className: "cmtrilha", "aria-label": "Etapa da proposta" }, ...CM_ETAPAS.map(([, t], i) => h("li", { className: i < pos ? "feito" : i === pos ? "atual" : "", ...(i === pos ? { ariaCurrent: "step" } : {}) }, t)))]),
    h("p", {}, frase), ...(cmPodeServicos() ? [h("div", { className: "barra" }, ...botoes)] : []));
}
// "Motivo da nova revisão" só aparece quando o número da revisão foi trocado à mão
function cmMotivoVisivel() {
  const p = cmPropostaPorId(cmAtual);
  $("#cmmotivo").closest("label").hidden = !p || cmTravada(p) || $("#cmcampos [data-c='REV']").value.trim() === p.REV;
}
$("#cmform").addEventListener("input", cmMotivoVisivel);

// ---- CONFERÊNCIA E LIBERAÇÃO ----
function cmJanelaLiberar(id) {
  let aditivoDe = cmPropostaPorId(id).ADITIVO_DE; // dá para corrigir aqui: a proposta aceita está travada
  const atual = () => ({ ...cmPropostaPorId(id), ADITIVO_DE: aditivoDe });
  const corpo = h("div", {}), erro = fbErro(), fechar = fbJanela("Conferir e liberar", corpo);
  const tentar = async (botao, fn) => { botao.disabled = true; erro.textContent = ""; try { await fn(); return true; } catch (x) { erro.textContent = x.message; return false; } finally { botao.disabled = false; } };
  const recarregar = () => { cmAtualizarTelas(); if ($("#cmdlg").open) cmAbrirProposta(cmPropostaPorId(id)); desenhar(); };
  function desenhar() {
    const p = atual(), docs = cmDoProposta("documentos", id), itens = cmConferencia(p, docs), temDoc = itens[0].ok && itens[1].ok;
    const sigla = h("input", { value: corpo.querySelector("[data-sigla]")?.value || "", maxLength: 20, autocomplete: "off", placeholder: "Ex.: GALPAO NORTE" }); sigla.dataset.sigla = "1";
    const dia = h("input", { type: "date", value: p.KICKOFF_EM, min: hoje }), hora = h("input", { type: "time", value: p.KICKOFF_HORA });
    const marcar = h("button", { type: "button", className: p.KICKOFF_EM ? "sec" : "" }, p.KICKOFF_EM ? "Mudar data" : "Marcar kick-off"), liberar = h("button", { type: "button" }, aditivoDe ? "Liberar aditivo" : "Liberar obra"), qual = cmSelectObra(aditivoDe);
    qual.onchange = () => { aditivoDe = qual.value; erro.textContent = ""; desenhar(); corpo.querySelector(".cmqual select").focus(); };
    marcar.onclick = () => tentar(marcar, async () => { cmDados = await api("mudarEtapaProposta", id, "KICKOFF", { data: dia.value, hora: hora.value }); recarregar(); });
    liberar.onclick = () => tentar(liberar, async () => {
      const falta = cmConferencia(atual(), cmDoProposta("documentos", id)).filter(x => !x.ok), ab = (aditivoDe || sigla.value).trim().toUpperCase();
      if (falta.length) throw new Error("Ainda falta: " + falta.map(x => x.falta).join(" "));
      if (!ab) { sigla.focus(); throw new Error("Dê uma abreviação para a obra: é o nome que aparece em todos os módulos."); }
      const existe = (await api("getObras")).linhas.some(o => semAcento(String(o["ABREVIAÇÃO"]).trim()) === semAcento(ab)), dona = cmPropostasDaObra(ab).find(x => !x.ADITIVO_DE);
      if (!aditivoDe && existe && dona) throw new Error("A obra " + ab + " já tem o contrato principal (" + dona.REF + "). Em “Esta proposta é de”, escolha o aditivo dela.");
      if (!(await confirmar(aditivoDe ? `Liberar esta proposta como aditivo da obra ${ab}? O valor entra no contrato dela e os setores são avisados.`
        : existe ? `A obra ${ab} já está no cadastro. Esta proposta é o contrato principal dela? Se for serviço a mais, volte e escolha o aditivo.` : `Liberar a obra ${ab}? Todos os setores serão avisados e o kick-off começa.`))) return;
      cmDados = await api("aprovarProposta", id, ab, !!aditivoDe);
      fechar(); $("#cmdlg").close(); cmAtualizarTelas(); aviso((aditivoDe ? "Aditivo liberado na obra " : "Obra liberada: ") + ab + ". Os setores já veem o aviso na tela inicial.");
    });
    corpo.replaceChildren(h("p", { className: "dica" }, p.REF + " · REV " + p.REV + " · " + p.CLIENTE + " · " + cmPrecoTxt(p)),
      h("div", { className: "cmqual" }, ffCampo("Esta proposta é de", qual)),
      h("ul", { className: "cmconf" }, ...itens.map(x => h("li", { className: x.ok ? "ok" : "" }, h("b", { "aria-hidden": "true" }, x.ok ? "✓" : "!"), h("span", {}, x.ok ? x.txt : x.falta)))),
      ...(temDoc ? [] : [cmFormDocumento(p, recarregar, tentar)]),
      ...(aditivoDe ? [] : [h("fieldset", { className: "cmbox" }, h("legend", {}, "Reunião de kick-off"), h("div", { className: "ffform" }, ffCampo("Dia", dia), ffCampo("Hora", hora, "opcional")), marcar),
      h("fieldset", { className: "cmbox" }, h("legend", {}, "Obra"), ffCampo("Abreviação da obra", sigla, "o nome curto que todos os módulos usam"))]),
      erro, h("div", { className: "barra fim" }, liberar, fbBotao("Fechar", () => fechar())));
  }
  desenhar();
}
function cmFormDocumento(p, recarregar, tentar) {
  const tipo = h("select", {}, ...Object.entries(CM_DOC_PROVA).map(([v, r]) => h("option", { value: v }, r))), num = h("input", { maxLength: 60, autocomplete: "off" }), data = h("input", { type: "date", value: hoje, max: hoje });
  const semTotal = !(Number(p.VALOR_TOTAL) > 0), valor = h("input", { type: "number", min: "0", step: "0.01", inputMode: "decimal" }), arq = h("input", { type: "file", accept: "application/pdf,image/*" }), botao = h("button", { type: "button" }, "Anexar documento");
  botao.onclick = () => tentar(botao, async () => {
    if (!arq.files[0]) throw new Error("Escolha o arquivo do documento (PDF ou foto).");
    if (!semTotal && !(Number(valor.value) > 0)) throw new Error("Escreva o valor que está no documento.");
    const dados = await cmLerArquivo(arq.files[0]);
    cmDados = await api("salvarDocumentoProposta", { ID_PROPOSTA: p.ID, TIPO: tipo.value, NUMERO: num.value, DATA: data.value, VALOR: valor.value, ARQUIVO: arq.files[0].name.slice(-200) }, dados);
    aviso("Documento anexado."); recarregar();
  });
  return h("fieldset", { className: "cmbox" }, h("legend", {}, "Documento que comprova"), h("div", { className: "ffform" }, ffCampo("Qual documento", tipo), ffCampo("Número", num, "opcional"), ffCampo("Data", data), ffCampo("Valor no documento (R$)", valor, semTotal ? "opcional: esta proposta não tem valor total" : "copie do papel: serve para conferir com a proposta"), ffCampo("Arquivo", arq, "PDF ou foto, até 4 MB")), botao);
}
async function cmLerArquivo(a) {
  if (a.type === "application/pdf" || /\.pdf$/i.test(a.name)) {
    if (a.size > CM_ARQ_MAX) throw new Error("O PDF tem mais de 4 MB. Salve uma versão menor e tente de novo.");
    const b = new Uint8Array(await a.arrayBuffer());
    if (String.fromCharCode(...b.slice(0, 4)) !== "%PDF") throw new Error("Este arquivo não é um PDF de verdade.");
    return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => falha(new Error("Não foi possível ler o arquivo.")); r.readAsDataURL(new Blob([b], { type: "application/pdf" })); });
  }
  const img = await mfAbrirImagem(a), e = Math.min(1, 2200 / Math.max(img.width, img.height)); // 2200 px: letra miúda do contrato continua legível
  const c = h("canvas", { width: Math.round(img.width * e), height: Math.round(img.height * e) }), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}
async function cmAbrirArquivo(doc, acao = "getArquivoProposta") {
  let dados;
  try { dados = await api(acao, doc.ID); } catch (x) { return; /* api() já mostrou o erro */ }
  const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(dados || "");
  if (!m) return aviso("Arquivo não encontrado.", true);
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }));
  const fechar = fbJanela(doc.ARQUIVO, m[1] === "application/pdf" ? h("p", {}, "Documento em PDF.") : h("img", { src: url, alt: doc.ARQUIVO, className: "cmarqimg" }),
    h("div", { className: "barra fim" }, h("a", { href: url, target: "_blank", rel: "noopener", className: "cmarqlink" }, "Abrir em outra aba"), h("a", { href: url, download: doc.ARQUIVO, className: "cmarqlink" }, "Baixar"), fbBotao("Fechar", () => fechar())));
}
async function cmVerRevisao(r) {
  try { cmVisualizar(await api("getRevisaoProposta", r.ID)); } catch (x) { /* api() já mostrou o erro */ }
}
