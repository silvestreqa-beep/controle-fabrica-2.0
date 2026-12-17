// MEDIÇÕES E PLEITOS: janelas de medição, pleito e dados do contrato da obra. Contas e aba em medicoes.js.
// Quem não lança (Montagem, Planejamento, Logística, Administração) vê as mesmas janelas só para leitura.

const medNum = txt => { const s = String(txt ?? "").trim().replace(",", "."); return s === "" ? "" : /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const medSel = (opcoes, valor) => h("select", {}, ...Object.entries(opcoes).map(([v, t]) => h("option", { value: v, selected: v === valor }, t)));
const medIn = (valor, extra = {}) => h("input", { type: "text", value: valor ?? "", ...extra });
const medData = valor => h("input", { type: "date", value: valor || "" });
const medTexto = (valor, max) => h("textarea", { rows: 2, maxLength: max, value: valor || "" });
const medSetorPadrao = () => (engenharia() ? "ENGENHARIA" : "COMERCIAL");
function medTodasObras() { return [...new Set([...medObras(medDados), ...medCad.map(c => c.obra)])].sort((a, b) => a.localeCompare(b, "pt-BR")); }
function medCampoObra(obra, fixa) {
  if (fixa) return h("input", { type: "text", value: medNomeObra(obra), disabled: true });
  return h("select", {}, h("option", { value: "" }, "Escolha a obra"), ...medTodasObras().map(o => h("option", { value: o, selected: o === obra }, medNomeObra(o))));
}
// só leitura: tudo travado e só o botão Fechar
function medTravar(form) { form.querySelectorAll("input, select, textarea").forEach(e => { e.disabled = true; }); }
async function medGravar(erro, botao, acao, v, ok, fechar) {
  botao.disabled = true; erro.textContent = "";
  try { await api(acao, v); } catch (x) { erro.textContent = x.message || String(x); botao.disabled = false; return; }
  fechar(); await medAbrir(); aviso(ok);
}
function medBotaoExcluir(novo, texto, acao, id, ok, fechar) {
  if (novo || !medPode()) return "";
  return fbBotao("Excluir", async () => {
    if (!(await confirmar(texto))) return;
    try { await api(acao, id); } catch (x) { return aviso(x.message || String(x), true); }
    fechar(); await medAbrir(); aviso(ok);
  });
}

// ---- MEDIÇÃO ----
function medJanelaMedicao(m) {
  const novo = !m.id, pode = medPode(), s0 = m.obra ? medResumo(m.obra, medDados) : null;
  const proximo = o => Math.max(0, ...medDados.medicoes.filter(x => x.obra === o).map(x => x.numero)) + 1;
  const obra = medCampoObra(m.obra || "", !novo), numero = h("input", { type: "number", min: 1, max: 999, value: m.numero || (m.obra ? proximo(m.obra) : 1) });
  const tipo = medSel(MED_TIPOS, m.tipo || "FABRICACAO"), setor = medSel(MED_SETOR, m.setor || medSetorPadrao());
  const ini = medData(m.periodoIni), corte = medData(m.corte || hoje), desc = medTexto(m.descricao, 500);
  const m3 = medIn(m.m3 == null ? "" : String(m.m3).replace(".", ","), { inputMode: "decimal", placeholder: "opcional" });
  const bruto = medIn(medTxtValor(m.bruto), { inputMode: "decimal", placeholder: "0,00" }), glosa = medIn(medTxtValor(m.glosa || ""), { inputMode: "decimal", placeholder: "0,00" });
  const motivo = medIn(m.glosaMotivo, { maxLength: 300, placeholder: "o que o fiscal cortou e por quê" });
  const ret = medIn(m.retencao != null ? String(m.retencao).replace(".", ",") : String(s0?.ctr.retencao || 0).replace(".", ","), { inputMode: "decimal" });
  const amort = medIn(medTxtValor(m.amortizacao || ""), { inputMode: "decimal", placeholder: "0,00" });
  const status = medSel(MED_STATUS, m.status || "RASCUNHO"), env = medData(m.enviadaEm), apr = medData(m.aprovadaEm), nf = medIn(m.nf, { maxLength: 60 });
  const prev = medData(m.pagPrevisto), pago = medData(m.pagoEm), obs = medTexto(m.obs, 1000);
  const liquido = h("p", { className: "medliq", "aria-live": "polite" }), dicaAmort = h("small", { className: "dica" }), sugestao = h("p", { className: "dica" });
  const obraAtual = () => (novo ? obra.value : m.obra);
  const conta = () => {
    const b = medValor(bruto.value), g = medValor(glosa.value) || 0, r = medNum(ret.value) || 0, a = medValor(amort.value) || 0;
    if (b === null || b === "") return (liquido.textContent = "");
    const base = b - (g || 0), liq = base - (base * r) / 100 - a;
    liquido.textContent = `Valor líquido a receber: ${medReal(Math.round(liq * 100) / 100)}` + (r ? ` (retenção de ${medReal(Math.round(base * r) / 100)} volta no fim da obra)` : "");
  };
  const atualizaObra = () => {
    const o = obraAtual(); if (!o) return;
    const s = medResumo(o, medDados);
    if (novo) { numero.value = proximo(o); ret.value = String(s.ctr.retencao || 0).replace(".", ","); }
    dicaAmort.textContent = s.adiantamento ? `Adiantamento de ${medReal(s.adiantamento)}; falta descontar ${medReal(s.aAmortizar)}.` : "";
  };
  if (novo) obra.onchange = () => { atualizaObra(); conta(); };
  [bruto, glosa, ret, amort].forEach(e => { e.oninput = conta; });
  status.onchange = () => { // a data da mudança vem sozinha; dá para corrigir
    if (status.value === "ENVIADA" && !env.value) env.value = hoje;
    if (status.value === "APROVADA" && !apr.value) apr.value = hoje;
    if (status.value === "PAGA" && !pago.value) pago.value = hoje;
  };
  const sugerir = fbBotao("Sugerir pelo que foi feito na obra", async () => {
    const o = obraAtual();
    if (!o) return (sugestao.textContent = "Escolha a obra primeiro.");
    if (!MED_ETAPA[tipo.value]) return (sugestao.textContent = "A sugestão vale para fabricação, entrega e montagem. Marco e serviço extra são digitados.");
    sugestao.textContent = "Lendo as peças da obra…";
    const p = await medCarregarPecas(o), s = medResumo(o, medDados), r = p && medSugerir(tipo.value, p, s, m.id);
    if (!r) return (sugestao.textContent = "Não deu para ler as peças da obra agora.");
    const nome = { FABRICACAO: "produzido", ENTREGA: "enviado", MONTAGEM: "montado" }[tipo.value];
    let t = `${medM3(r.acumulado)} ${nome} até hoje; ${medM3(r.m3Periodo)} ainda não medidos nesta etapa.`;
    if (r.m3Periodo > 0) m3.value = String(r.m3Periodo).replace(".", ",");
    if (r.valor == null) t += " Para sugerir o valor, preencha o preço do m³ e a % desta etapa em Dados do contrato.";
    else if (r.valor > 0) { bruto.value = medTxtValor(r.valor); t += ` Valor: ${medM3(r.acumulado)} × ${medReal(r.vm3)} × ${r.pct}% − ${medReal(r.jaValor)} já medidos = ${medReal(r.valor)}. Confira antes de salvar.`; }
    else t += ` Nesta etapa já foram medidos ${medReal(r.jaValor)}, o que cobre tudo o que foi ${nome} até hoje. Nada a sugerir.`;
    sugestao.textContent = t; conta();
  });
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  const valor = () => {
    const v = { id: m.id, obra: obraAtual(), numero: Number(numero.value), tipo: tipo.value, setor: setor.value, periodoIni: ini.value, corte: corte.value, descricao: desc.value.trim(),
      m3: medNum(m3.value), bruto: medValor(bruto.value), glosa: medValor(glosa.value), glosaMotivo: motivo.value.trim(), retencao: medNum(ret.value), amortizacao: medValor(amort.value),
      status: status.value, enviadaEm: env.value, aprovadaEm: apr.value, nf: nf.value.trim(), pagPrevisto: prev.value, pagoEm: pago.value, obs: obs.value.trim() };
    const falha = t => ((erro.textContent = t), null);
    if (!v.obra) return falha("Escolha a obra.");
    if (!(v.numero >= 1 && v.numero <= 999)) return falha("Informe o número da medição (1 a 999).");
    if (!v.corte) return falha("Informe a data de corte da medição.");
    if (v.periodoIni && v.periodoIni > v.corte) return falha("O início do período está depois do corte.");
    if (v.bruto === null || v.bruto === "") return falha("Informe o valor bruto medido. Use vírgula nos centavos, por exemplo 125.000,00.");
    if (v.glosa === null || v.amortizacao === null) return falha("Confira a glosa e o desconto do adiantamento. Use vírgula nos centavos.");
    if (v.m3 === null) return falha("Confira o m³. Use vírgula nos decimais, por exemplo 12,5.");
    if (v.retencao === null || v.retencao === "" || v.retencao > 30) return falha("A retenção vai de 0 a 30%.");
    v.glosa = v.glosa || 0; v.amortizacao = v.amortizacao || 0;
    if (v.glosa > v.bruto) return falha("A glosa não pode passar do valor bruto.");
    if (v.glosa && v.glosaMotivo.length < 3) return falha("Escreva o motivo da glosa (o que o fiscal cortou).");
    if (v.amortizacao > v.bruto - v.glosa) return falha("O desconto do adiantamento não pode passar do valor medido menos a glosa.");
    if (v.status !== "RASCUNHO" && v.status !== "CANCELADA" && !v.enviadaEm) return falha("Informe quando a medição foi enviada ao cliente.");
    if (v.status === "PAGA" && !v.pagoEm) return falha("Informe a data do pagamento.");
    return v;
  };
  salvar.onclick = () => { const v = valor(); if (v) medGravar(erro, salvar, "salvarMedicao", v, novo ? `Medição nº ${v.numero} lançada.` : `Medição nº ${v.numero} salva.`, fechar); };
  const form = h("div", { className: "ffform medform" },
    ffCampo("Obra", obra), ffCampo("Nº da medição", numero), ffCampo("Tipo", tipo), ffCampo("Lançada por", setor), ffCampo("Período de", ini, "opcional"), ffCampo("Data de corte", corte),
    ffCampo("O que foi medido", desc, "peças, etapa ou serviço"), ffCampo("Quantidade (m³)", m3),
    h("div", { className: "medsug" }, pode ? sugerir : "", sugestao),
    ffCampo("Valor bruto (R$)", bruto), ffCampo("Glosa (R$)", glosa, "o que o cliente cortou"), ffCampo("Motivo da glosa", motivo), ffCampo("Retenção (%)", ret, "garantia, devolvida no fim"),
    ffCampo("Desconto do adiantamento (R$)", amort, ""), dicaAmort, liquido,
    ffCampo("Situação", status), ffCampo("Enviada ao cliente em", env), ffCampo("Aprovada em", apr), ffCampo("Nota fiscal nº", nf), ffCampo("Pagamento previsto", prev), ffCampo("Paga em", pago),
    ffCampo("Observação", obs));
  if (!pode) medTravar(form);
  const fechar = fbJanela(novo ? "Nova medição" : `Medição nº ${m.numero} · ${m.obra}`, form,
    !novo && m.por ? h("p", { className: "dica" }, `Última alteração por ${m.por} em ${medBr(String(m.em).slice(0, 10))}.`) : "", erro,
    h("div", { className: "barra fim" }, ...(pode ? [salvar, medBotaoExcluir(novo, `Excluir a medição nº ${m.numero} da obra ${m.obra}? Prefira mudar a situação para Cancelada, que mantém o histórico.`, "excluirMedicao", m.id, "Medição excluída.", () => fechar())] : []),
      fbBotao(pode ? "Cancelar" : "Fechar", () => fechar())));
  atualizaObra(); conta();
}

// ---- PLEITO ----
function medJanelaPleito(p) {
  const novo = !p.id, pode = medPode();
  const obra = medCampoObra(p.obra || "", !novo), titulo = medIn(p.titulo, { maxLength: 160, placeholder: "ex.: Guindaste parado por fundação fora de cota" });
  const motivo = medSel(PLE_MOTIVOS, p.motivo || "FRENTE"), setor = medSel(MED_SETOR, p.setor || medSetorPadrao());
  const fato = medData(p.fatoEm || hoje), notificar = medData(p.notificarAte), notificado = medData(p.notificadoEm);
  const desc = medTexto(p.descricao, 2000), valorPed = medIn(medTxtValor(p.valorPleiteado || ""), { inputMode: "decimal", placeholder: "0,00" });
  const diasPed = h("input", { type: "number", min: 0, max: 999, value: p.diasPleiteados || "" });
  const status = medSel(PLE_STATUS, p.status || "ELABORACAO"), valorApr = medIn(medTxtValor(p.valorAprovado), { inputMode: "decimal" });
  const diasApr = h("input", { type: "number", min: 0, max: 999, value: p.diasAprovados ?? "" }), aditivo = medIn(p.aditivo, { maxLength: 60 }), provas = medTexto(p.provas, 1000);
  const dicaMotivo = h("small", { className: "dica" }), dicaPrazo = h("small", { className: "dica" });
  let rdos = [...(p.rdoDatas || [])], notificarMexido = !!p.notificarAte;
  const obraAtual = () => (novo ? obra.value : p.obra);
  const prazoDe = () => { const o = obraAtual(), c = o && medDados.contratos.find(x => x.obra === o); return c ? c.prazoNotif : 15; };
  const sugereNotificar = () => {
    const dias = prazoDe();
    dicaPrazo.textContent = `Prazo do contrato: ${dias} dias depois do fato (mude em Dados do contrato).`;
    if (!notificarMexido && fato.value) { const d = new Date(fato.value + "T12:00:00"); d.setDate(d.getDate() + dias); notificar.value = d.toISOString().slice(0, 10); }
  };
  notificar.oninput = () => { notificarMexido = true; };
  fato.onchange = sugereNotificar; if (novo) obra.onchange = sugereNotificar;
  const dicas = { CHUVA: "Chuva comum costuma ser recusada: só vale se for fora do normal para a época, estiver no RDO e atrasar o caminho crítico.",
    INSUMOS: "Só cabe quando a alta é fora do comum e o reajuste do contrato não cobre.", GUINDASTE: "Junte os dias de RDO com as horas paradas e a nota de aluguel do guindaste.",
    FRENTE: "Registre no RDO o dia em que a frente ou a fundação não estava liberada, com fotos.", PROJETO: "Guarde a revisão do projeto e o e-mail do cliente pedindo a mudança." };
  const mudaMotivo = () => { dicaMotivo.textContent = dicas[motivo.value] || ""; };
  motivo.onchange = mudaMotivo;
  status.onchange = () => { if (status.value !== "ELABORACAO" && !notificado.value) notificado.value = hoje; };
  const chips = h("div", { className: "medchips" }), novaData = medData("");
  const desenhaChips = () => chips.replaceChildren(...(rdos.length ? rdos.sort().map(d => pode
    ? h("button", { type: "button", className: "sec", "aria-label": "Tirar o dia " + medBr(d), onclick: () => { rdos = rdos.filter(x => x !== d); desenhaChips(); } }, medBr(d) + " ×")
    : h("span", { className: "medselo neutro" }, medBr(d))) : [h("small", { className: "dica" }, "Nenhum dia de RDO ligado.")]));
  const somaRdo = fbBotao("Acrescentar dia", () => { if (novaData.value && !rdos.includes(novaData.value)) rdos.push(novaData.value); novaData.value = ""; desenhaChips(); });
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  const valor = () => {
    const v = { id: p.id, obra: obraAtual(), titulo: titulo.value.trim().replace(/\s+/g, " "), motivo: motivo.value, setor: setor.value, fatoEm: fato.value, notificarAte: notificar.value, notificadoEm: notificado.value,
      valorPleiteado: medValor(valorPed.value), diasPleiteados: Number(diasPed.value || 0), status: status.value, valorAprovado: medValor(valorApr.value), diasAprovados: diasApr.value === "" ? null : Number(diasApr.value),
      aditivo: aditivo.value.trim(), rdoDatas: rdos, descricao: desc.value.trim(), provas: provas.value.trim() };
    const falha = t => ((erro.textContent = t), null);
    if (!v.obra) return falha("Escolha a obra.");
    if (v.titulo.length < 3) return falha("Dê um nome curto ao pleito.");
    if (!v.fatoEm) return falha("Informe a data do fato (quando aconteceu).");
    if (v.notificarAte && v.notificarAte < v.fatoEm) return falha("O prazo para notificar não pode vir antes do fato.");
    if (v.notificadoEm && v.notificadoEm < v.fatoEm) return falha("A notificação não pode vir antes do fato.");
    if (v.valorPleiteado === null || v.valorAprovado === null) return falha("Confira os valores. Use vírgula nos centavos, por exemplo 8.500,00.");
    if (!(v.diasPleiteados >= 0 && v.diasPleiteados <= 999) || (v.diasAprovados != null && !(v.diasAprovados >= 0 && v.diasAprovados <= 999))) return falha("Os dias vão de 0 a 999.");
    if (!v.valorPleiteado && !v.diasPleiteados) return falha("Informe o valor ou os dias de prazo pedidos.");
    if (PLE_GANHO.includes(v.status) && v.valorAprovado === "" && v.diasAprovados == null) return falha("Informe o que foi aprovado (valor ou dias).");
    v.valorPleiteado = v.valorPleiteado || 0; if (v.valorAprovado === "") v.valorAprovado = null;
    return v;
  };
  salvar.onclick = () => { const v = valor(); if (v) medGravar(erro, salvar, "salvarPleito", v, novo ? "Pleito registrado." : "Pleito salvo.", fechar); };
  const form = h("div", { className: "ffform medform" },
    ffCampo("Obra", obra), ffCampo("Pleito", titulo), ffCampo("Motivo", motivo), dicaMotivo, ffCampo("Lançado por", setor), ffCampo("Fato em", fato, "quando aconteceu"),
    ffCampo("Notificar o cliente até", notificar), dicaPrazo, ffCampo("Cliente notificado em", notificado), ffCampo("O que aconteceu", desc),
    ffCampo("Valor pedido (R$)", valorPed), ffCampo("Dias de prazo pedidos", diasPed), ffCampo("Situação", status), ffCampo("Valor aprovado (R$)", valorApr), ffCampo("Dias aprovados", diasApr),
    ffCampo("Aditivo nº", aditivo, "quando o cliente assinar"),
    h("fieldset", { className: "segddsfs" }, h("legend", {}, "Dias de RDO que provam"), chips, pode ? h("div", { className: "segddsmais" }, novaData, somaRdo) : ""),
    ffCampo("Outras provas", provas, "e-mails, atas, fotos, notas de aluguel"));
  if (!pode) medTravar(form);
  desenhaChips(); mudaMotivo(); sugereNotificar();
  const fechar = fbJanela(novo ? "Novo pleito" : `Pleito · ${p.obra}`, form,
    !novo && p.por ? h("p", { className: "dica" }, `Última alteração por ${p.por} em ${medBr(String(p.em).slice(0, 10))}.`) : "", erro,
    h("div", { className: "barra fim" }, ...(pode ? [salvar, medBotaoExcluir(novo, `Excluir o pleito "${p.titulo}"? Prefira mudar a situação para Recusado, que mantém o histórico.`, "excluirPleito", p.id, "Pleito excluído.", () => fechar())] : []),
      fbBotao(pode ? "Cancelar" : "Fechar", () => fechar())));
}

// ---- DADOS DO CONTRATO ----
function medJanelaContrato(obra) {
  const c = medDados.contratos.find(x => x.obra === obra) || {}, prop = medDados.propostas.find(x => x.obra === obra) || {};
  const valor = medIn(medTxtValor(c.valor), { inputMode: "decimal", placeholder: prop.valor != null ? medTxtValor(prop.valor) + " (das propostas)" : "0,00" });
  const vm3 = medIn(medTxtValor(c.valorM3), { inputMode: "decimal", placeholder: prop.valorM3 != null ? medTxtValor(prop.valorM3) + " (da proposta)" : "0,00" });
  const pct = v => medIn(v ? String(v).replace(".", ",") : "", { inputMode: "decimal", placeholder: "0" });
  const ret = pct(c.retencao), adi = medIn(medTxtValor(c.adiantamento || ""), { inputMode: "decimal", placeholder: "0,00" });
  const fab = pct(c.pctFab), ent = pct(c.pctEnt), mont = pct(c.pctMont), prazo = h("input", { type: "number", min: 1, max: 120, value: c.prazoNotif || 15 }), obs = medTexto(c.obs, 500);
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  salvar.onclick = () => {
    const v = { obra, valor: medValor(valor.value), valorM3: medValor(vm3.value), retencao: medNum(ret.value), adiantamento: medValor(adi.value), pctFab: medNum(fab.value), pctEnt: medNum(ent.value),
      pctMont: medNum(mont.value), prazoNotif: Number(prazo.value), obs: obs.value.trim() };
    const falha = t => { erro.textContent = t; };
    if ([v.valor, v.valorM3, v.adiantamento].includes(null)) return falha("Confira os valores. Use vírgula nos centavos, por exemplo 1.250.000,00.");
    if ([v.retencao, v.pctFab, v.pctEnt, v.pctMont].includes(null)) return falha("Confira as porcentagens: só números, por exemplo 5 ou 2,5.");
    if ((v.retencao || 0) > 30) return falha("A retenção vai de 0 a 30%.");
    if ((v.pctFab || 0) + (v.pctEnt || 0) + (v.pctMont || 0) > 100) return falha("As porcentagens de fabricação, entrega e montagem somam no máximo 100%.");
    if (!(v.prazoNotif >= 1 && v.prazoNotif <= 120)) return falha("O prazo para notificar vai de 1 a 120 dias.");
    if (v.valor === "") v.valor = null; if (v.valorM3 === "") v.valorM3 = null;
    medGravar(erro, salvar, "salvarMedContrato", v, "Dados do contrato salvos.", fechar);
  };
  const fechar = fbJanela("Dados do contrato · " + medNomeObra(obra),
    h("p", { className: "dica" }, "Em branco, o valor e o preço do m³ vêm das propostas aprovadas no Comercial."),
    h("div", { className: "ffform medform" }, ffCampo("Valor contratado (R$)", valor), ffCampo("Preço do m³ (R$)", vm3), ffCampo("Retenção (%)", ret, "garantia descontada de cada medição"),
      ffCampo("Adiantamento recebido (R$)", adi, "descontado aos poucos nas medições"), ffCampo("Fabricação (% do valor)", fab), ffCampo("Entrega (% do valor)", ent, "nota de venda a cada carga fabricada e entregue: 100 aqui e 0 em Fabricação"), ffCampo("Montagem (% do valor)", mont),
      ffCampo("Prazo para notificar pleitos (dias)", prazo, "o que o contrato manda; costuma ser de 5 a 30"), ffCampo("Observação", obs)),
    erro, h("div", { className: "barra fim" }, salvar, fbBotao("Cancelar", () => fechar())));
}
