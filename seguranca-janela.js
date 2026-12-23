// SEGURANÇA DO TRABALHO: janelas (lançar/editar ASO, treinamento e documento; ficha da pessoa), impressão e exportação.
// As contas e as telas estão em seguranca.js; a janela usa fbJanela (ferias-janelas.js) e ffCampo (ferias-folha-janela.js).

async function segGravar(erro, botao, fn, ok, fechar) {
  botao.disabled = true; erro.textContent = "";
  try { await fn(); } catch (x) { erro.textContent = x.message || String(x); botao.disabled = false; return; }
  fechar(); segDados = null; await segCarregar(); aviso(ok);
}
const segDl = (id, ops) => h("datalist", { id }, ...ops.map(o => h("option", { value: o })));
const segSoLeitura = campos => { if (!segEdita()) campos.forEach(c => { c.disabled = true; }); };

// ---- ASO ou TREINAMENTO ----
function segJanela(r0) {
  const novo = !r0.id, aso = r0.tipo === "ASO", r = { tipo: "ASO", nome: "", item: aso ? "PERIÓDICO" : "", realizado: "", vencimento: "", agendado: "", obs: "", ...r0 };
  const inp = (v, a = {}) => h("input", { value: v ?? "", autocomplete: "off", ...a });
  const nome = inp(r.nome, { list: "segnomes", maxLength: 120, required: true }), item = inp(r.item, { list: "segitens", maxLength: 120, required: true });
  const feito = inp(r.realizado, { type: "date" }), validade = inp(segValidade(r.tipo, r.item) || "", { type: "number", min: 1, max: 9999, inputMode: "numeric" });
  const venc = inp(r.vencimento, { type: "date" }), agenda = inp(r.agendado, { type: "date" }), obs = inp(r.obs, { maxLength: 300, placeholder: aso ? "Ex.: clínica, restrição, afastado" : "Ex.: instrutor, carga horária, certificado" });
  const resumo = h("div", { className: "ffresumo", "aria-live": "polite" });
  const valor = () => ({ ...r, nome: nome.value.trim().replace(/\s+/g, " ").toUpperCase(), item: item.value.trim().replace(/\s+/g, " "), realizado: feito.value, vencimento: venc.value, agendado: agenda.value, obs: obs.value.trim() });
  const pinta = () => { const v = valor(), marcado = segSoAgenda(r) && !v.realizado && v.agendado, d = marcado ? segDias(hoje, v.agendado) : v.vencimento ? segDias(hoje, v.vencimento) : null, s = marcado && d >= 0 ? "AGENDADO" : segSituacao(d), f = segFuncao(v.nome);
    resumo.replaceChildren(segSelo(s), h("span", {}, marcado ? "marcado para " + br(v.agendado) : segPrazo(d)), h("span", {}, f ? "Função: " + f : v.nome.length > 2 ? "Fora do cadastro de Pessoas" : "")); };
  // o vencimento sai da realização + validade (como na planilha); dá para mudar à mão
  const recalc = () => { if (feito.value && +validade.value > 0) venc.value = segVence(feito.value, +validade.value); pinta(); };
  feito.oninput = recalc; validade.oninput = recalc;
  const info = h("p", { className: "dica seginfo" }), mostraInfo = () => { info.textContent = segInfo(r.tipo, item.value) ? "Norma: " + segInfo(r.tipo, item.value) : ""; };
  item.oninput = () => { const d = segValidade(r.tipo, item.value); if (d) { validade.value = d; recalc(); } mostraInfo(); }; mostraInfo();
  [nome, venc, agenda].forEach(e => e.addEventListener("input", pinta));
  const nomes = segDados.efetivo.filter(p => p.ativo).map(p => p.nome), itens = aso ? SEG_EXAMES : [...new Set([...SEG_TREINOS.map(t => t[0]), ...segDados.registros.filter(x => x.tipo === "TREINAMENTO").map(x => x.item)])];
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  const titulo = (novo ? (aso ? "Novo ASO" : "Novo treinamento") : (aso ? "ASO" : "Treinamento")) + (r.nome ? " · " + r.nome : "");
  const excluir = novo || !segEdita() ? "" : fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir ${aso ? "o ASO" : "o treinamento " + r.item} de ${r.nome}${r.realizado ? ", feito em " + br(r.realizado) : ""}? Isso não pode ser desfeito.`))) return;
    segGravar(erro, salvar, () => api("excluirSegRegistro", r.id), "Registro excluído.", fechar);
  });
  const fechar = fbJanela(titulo, resumo,
    h("div", { className: "ffform" }, ffCampo("Funcionário", nome), ffCampo(aso ? "Tipo do exame" : "Treinamento", item, aso ? "" : "escolha da lista ou escreva outro"),
      ffCampo(aso ? "Data do exame" : "Data do treinamento", feito), ffCampo("Validade (dias)", validade, aso ? "o PCMSO define: 365 ou 730" : "preenchida pela lista; confira com a NR"),
      ffCampo(aso ? "Próximo exame" : "Próxima reciclagem", venc, "calculado; pode mudar"), ffCampo("Agendado para", agenda, "quando já houver data marcada"), ffCampo("Observação", obs)),
    info, segDl("segnomes", nomes), segDl("segitens", itens), r.por ? h("p", { className: "dica" }, `Última alteração: ${r.por}${r.em ? " em " + br(r.em.slice(0, 10)) : ""}`) : "", erro,
    h("div", { className: "barra fim" }, ...(segEdita() ? [salvar, excluir] : []), fbBotao(segEdita() ? "Cancelar" : "Fechar", () => fechar())));
  segSoLeitura([nome, item, feito, validade, venc, agenda, obs]);
  salvar.onclick = () => {
    let v = valor();
    try { v = segAcertaAgenda(r, v); } catch (x) { erro.textContent = x.message; return; }
    if (v.nome.length < 2 || v.item.length < 2) { erro.textContent = `Preencha o funcionário e ${aso ? "o tipo do exame" : "o treinamento"}.`; return; }
    if (!v.realizado && !v.vencimento) { erro.textContent = "Informe a data de realização ou o vencimento."; return; }
    if (v.realizado && v.vencimento && v.vencimento < v.realizado) { erro.textContent = "O vencimento está antes da data de realização."; return; }
    if (v.realizado > hoje) { erro.textContent = "A data de realização está no futuro. Para um exame marcado, use Agendado para."; return; }
    segGravar(erro, salvar, () => api("salvarSegRegistro", v), novo ? (aso ? "ASO lançado." : "Treinamento lançado.") : "Alterações salvas.", fechar);
  };
  if (novo && !r.vencimento) recalc(); else pinta();
}

// ---- DOCUMENTO ----
function segJanelaDoc(d0) {
  const novo = !d0.id, d = { documento: "", empresa: "", emissao: "", validade: "", responsavel: "", obs: "", ...d0 };
  const inp = (v, a = {}) => h("input", { value: v ?? "", autocomplete: "off", ...a });
  const doc = inp(d.documento, { list: "segdocsug", maxLength: 120, required: true }), emp = inp(d.empresa, { list: "segemps", maxLength: 40 });
  const emi = inp(d.emissao, { type: "date" }), val = inp(d.validade, { type: "date" }), resp = inp(d.responsavel, { maxLength: 120, placeholder: "Ex.: empresa ou profissional que elaborou" }), obs = inp(d.obs, { maxLength: 300 });
  const resumo = h("div", { className: "ffresumo", "aria-live": "polite" }), pinta = () => { const dias = val.value ? segDias(hoje, val.value) : null; resumo.replaceChildren(segSelo(segSituacao(dias)), h("span", {}, segPrazo(dias))); };
  [val].forEach(e => e.addEventListener("input", pinta));
  const info = h("p", { className: "dica seginfo" }), mostraInfo = () => { const i = segDocInfo(doc.value); info.textContent = i ? "Referência: " + i[1] : ""; };
  emi.oninput = () => { const i = segDocInfo(doc.value), dias = i ? i[0] : 365; if (emi.value && !val.value && dias) val.value = segVence(emi.value, dias); pinta(); };
  doc.addEventListener("input", mostraInfo); mostraInfo();
  const emps = [...new Set([...segDados.efetivo.map(p => p.empresa), ...segDados.documentos.map(x => x.empresa)].filter(Boolean))].sort();
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  const excluir = novo || !segEdita() ? "" : fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir o documento ${d.documento}${d.validade ? " com validade " + br(d.validade) : ""}? Isso não pode ser desfeito.`))) return;
    segGravar(erro, salvar, () => api("excluirSegDocumento", d.id), "Documento excluído.", fechar);
  });
  const fechar = fbJanela(novo ? "Novo documento" : d.documento, resumo,
    h("div", { className: "ffform" }, ffCampo("Documento", doc, "PGR, PCMSO, LTCAT, laudos..."), ffCampo("Empresa", emp), ffCampo("Emissão / revisão", emi), ffCampo("Validade", val, "sem data = sem alerta"),
      ffCampo("Responsável", resp), ffCampo("Observação", obs)),
    info, segDl("segdocsug", SEG_DOCS), segDl("segemps", emps), erro,
    h("div", { className: "barra fim" }, ...(segEdita() ? [salvar, excluir] : []), fbBotao(segEdita() ? "Cancelar" : "Fechar", () => fechar())));
  segSoLeitura([doc, emp, emi, val, resp, obs]);
  salvar.onclick = () => {
    const v = { ...d, documento: doc.value.trim(), empresa: emp.value.trim().toUpperCase(), emissao: emi.value, validade: val.value, responsavel: resp.value.trim(), obs: obs.value.trim() };
    if (v.documento.length < 2) { erro.textContent = "Escreva o nome do documento."; return; }
    if (v.emissao && v.validade && v.validade < v.emissao) { erro.textContent = "A validade está antes da emissão."; return; }
    segGravar(erro, salvar, () => api("salvarSegDocumento", v), novo ? "Documento cadastrado." : "Documento salvo.", fechar);
  };
  pinta();
}

// ---- FICHA DA PESSOA (efetivo): dados básicos + tudo o que ela tem ----
function segFicha(nome) {
  const p = segPessoa(nome) || { nome }, l = segRegs().filter(r => segNorm(r.nome) === segNorm(nome)).sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === "ASO" ? -1 : 1) || (b.realizado || "").localeCompare(a.realizado || ""));
  const eps = segEpis().filter(e => e.vigente && segNorm(e.nome) === segNorm(nome)).sort((a, b) => a.epi.localeCompare(b.epi, "pt-BR"));
  const idade = segIdade(p.nascimento, hoje), dado = (rot, v) => (v ? h("div", {}, h("small", {}, rot), h("b", {}, v)) : "");
  const linha = r => h("li", { className: SEG_COR[r.situacao] + (r.vigente ? "" : " ffsaiu") },
    h("div", { className: "ffquem" }, h("b", {}, r.tipo === "ASO" ? "ASO · " + r.item : r.item), h("small", {}, (r.realizado ? "feito em " + br(r.realizado) : "") + (segSoAgenda(r) ? "marcado para " + br(r.agendado) : r.vencimento ? " · vence " + br(r.vencimento) : ""))),
    segSelo(r.situacao), fbBotao(segEdita() ? "Editar" : "Ver", () => { fechar(); segJanela(r); }));
  const fechar = fbJanela(p.nome,
    h("div", { className: "segdados" }, dado("Função", p.funcao), dado("Empresa", p.empresa), dado("Contrato", p.tc), dado("Nascimento", p.nascimento && `${br(p.nascimento)} (${idade} anos)`),
      dado("Admissão", p.admissao && br(p.admissao)), dado("Situação", p.ativo === false ? "Desligado" + (p.desligadoEm ? " em " + br(p.desligadoEm) : "") : p.funcao != null ? "Ativo" : "Fora do cadastro")),
    l.length ? h("ul", { className: "ffpend segficha" }, ...l.map(linha)) : h("p", { className: "dica" }, "Nenhum ASO ou treinamento lançado."),
    eps.length ? h("h4", { className: "segfichatit" }, "EPIs em uso") : "", eps.length ? h("ul", { className: "ffpend segficha" }, ...eps.map(e => h("li", { className: SEG_COR[e.situacao] },
      h("div", { className: "ffquem" }, h("b", {}, e.epi + (e.quantidade > 1 ? " (" + e.quantidade + ")" : "")), h("small", {}, "entregue em " + br(e.entregue) + (e.troca ? " · trocar " + br(e.troca) : "") + (e.ca ? " · CA " + e.ca : ""))),
      segSelo(e.situacao), fbBotao(segEdita() ? "Editar" : "Ver", () => { fechar(); segJanelaEpi(e); })))) : "",
    h("div", { className: "barra fim" }, ...(segEdita() ? [fbBotao("+ ASO", () => { fechar(); segJanela({ tipo: "ASO", nome: p.nome }); }, ""), fbBotao("+ Treinamento", () => { fechar(); segJanela({ tipo: "TREINAMENTO", nome: p.nome }); }, ""),
      fbBotao("+ EPI", () => { fechar(); segJanelaEpi({ nome: p.nome, motivo: "" }); }, "")] : []),
      fbBotao("Fichas para assinar", () => { fechar(); segFichas(p.nome); }), fbBotao("Fechar", () => fechar())), segPastaBloco(p.nome));
}

// ---- IMPORTAR a planilha do técnico ----
function segImportar() {
  const arq = h("input", { type: "file", accept: ".xlsx,.xls", hidden: true });
  arq.onchange = async () => {
    const f = arq.files[0]; arq.remove(); if (!f) return;
    if (/\.xls$/i.test(f.name)) return aviso("Essa planilha está no formato antigo (.xls). Abra no Excel, vá em Arquivo › Salvar como, escolha \"Pasta de Trabalho do Excel (.xlsx)\" e importe o arquivo novo.", true);
    let lido;
    try { aviso("Lendo a planilha..."); lido = segLerPlanilha(await lerXlsx(await f.arrayBuffer()), segDados.efetivo.map(p => p.nome), xlsxData); aviso(""); }
    catch (x) { return aviso("Não consegui ler a planilha: " + (x.message || x), true); }
    if (!lido.linhas.length) return aviso("Não achei exames nem treinamentos. A planilha precisa das abas EXAMES e TREINAMENTOS, com a coluna FUNCIONÁRIOS.", true);
    const tem = new Set(segDados.registros.map(segChaveImp)), vistos = new Set();
    const novos = lido.linhas.filter(r => { const k = segChaveImp(r); if (tem.has(k) || vistos.has(k)) return false; vistos.add(k); return true; });
    const fora = [...new Set(novos.filter(r => !segPessoa(r.nome)).map(r => r.nome))];
    const lista = (tit, itens) => (itens.length ? h("details", { className: "ffdet" }, h("summary", {}, tit), h("ul", { className: "fflistaimp" }, ...itens.slice(0, 300).map(t => h("li", {}, t)))) : "");
    const erro = fbErro(), gravar = h("button", { type: "button" }, `Gravar ${fbPlural(novos.length, "registro novo", "registros novos")}`);
    gravar.disabled = !novos.length;
    const fechar = fbJanela("Conferir a importação",
      h("p", { className: "dica" }, `${f.name}: abas ${lido.abas.join(" e ")}, ${fbPlural(lido.linhas.length, "registro lido", "registros lidos")}.`),
      h("ul", { className: "ffimpnums" }, h("li", { className: "bom" }, h("b", {}, String(novos.filter(r => r.tipo === "ASO").length)), " ASOs novos"), h("li", { className: "bom" }, h("b", {}, String(novos.filter(r => r.tipo === "TREINAMENTO").length)), " treinamentos novos"),
        h("li", { className: "neutro" }, h("b", {}, String(lido.linhas.length - novos.length)), " já no programa"), h("li", { className: fora.length ? "atento" : "neutro" }, h("b", {}, String(fora.length)), " nomes fora do cadastro")),
      lista("Novos", novos.map(r => `${r.nome} · ${r.tipo === "ASO" ? "ASO " + r.item : r.item} · ${br(r.realizado)} → ${br(r.vencimento)}`)),
      lista("Nomes que não estão no cadastro de Pessoas (entram assim mesmo)", fora), lista("Vencimentos corrigidos pela validade", lido.avisos),
      h("p", { className: "dica" }, "Nada é apagado nem alterado: só entram os exames e treinamentos que ainda não existem (mesma pessoa, mesmo item e mesma data)."), erro,
      h("div", { className: "barra fim" }, gravar, fbBotao("Cancelar", () => fechar())));
    gravar.onclick = () => segGravar(erro, gravar, () => api("importarSegRegistros", novos), `Importação gravada: ${fbPlural(novos.length, "registro novo", "registros novos")}.`, fechar);
  };
  document.body.append(arq); arq.click();
}

// ---- EXPORTAR e IMPRIMIR: o que está na tela, com os filtros ----
function segParaExportar() {
  const sit = r => r.situacao.charAt(0) + r.situacao.slice(1).toLowerCase();
  if (segAba === "segdocs") return { titulo: "Documentos de segurança", linhas: segOrdenada("segdoclista", SEG_DOC_TAB, segDocsTela()), cols: [["Documento", d => d.documento], ["Empresa", d => d.empresa], ["Emissão", d => d.emissao, 1],
    ["Validade", d => d.validade, 1], ["Dias para vencer", d => d.dias], ["Situação", sit], ["Responsável", d => d.responsavel], ["Observação", d => d.obs]] };
  if (segAba === "segctl") return { titulo: "Equipamentos e controles", linhas: segOrdenada("segctlista", SEG_CT_TAB, segCtrlFiltrados()), cols: [["Item", c => c.item], ["Categoria", c => c.categoria], ["Identificação", c => c.identificacao],
    ["Local", c => c.local], ["Última", c => c.ultima, 1], ["Próxima", c => c.vencimento, 1], ["Dias para vencer", c => (c.vigente ? c.dias : "")], ["Situação", sit], ["Avisar (dias antes)", c => c.aviso],
    ["Repetir a cada (dias)", c => c.periodicidade], ["Responsável", c => c.responsavel], ["Observação", c => c.obs]] };
  if (segAba === "segepi") return { titulo: "Entregas de EPI", linhas: segOrdenada("segeplista", SEG_EP_TAB, segEpiFiltrados()), cols: [["Funcionário", e => e.nome], ["Função", e => segFuncao(e.nome)], ["EPI", e => e.epi], ["CA", e => e.ca],
    ["Validade do CA", e => e.caValidade, 1], ["Qtd.", e => e.quantidade], ["Entregue", e => e.entregue, 1], ["Troca prevista", e => e.troca, 1], ["Devolvido", e => e.devolvido, 1], ["Situação", sit], ["Motivo", e => e.motivo], ["Observação", e => e.obs]] };
  if (segAba === "segefe") { const regs = segRegs().filter(r => r.vigente), aso = n => regs.find(r => r.tipo === "ASO" && segNorm(r.nome) === segNorm(n));
    return { titulo: "Efetivo", linhas: segOrdenada("segeflista", segEfCols(regs), segEfetivoFiltrado()), cols: [["Funcionário", p => p.nome], ["Função", p => p.funcao], ["Empresa", p => p.empresa], ["Equipe", p => p.equipe], ["Contrato", p => p.tc],
      ["Nascimento", p => p.nascimento, 1], ["Idade", p => segIdade(p.nascimento, hoje)], ["Admissão", p => p.admissao, 1], ["Situação", p => (p.ativo ? "Ativo" : "Desligado")], ["Desligado em", p => p.desligadoEm, 1],
      ["Vencimento do ASO", p => (aso(p.nome) && !segSoAgenda(aso(p.nome)) ? aso(p.nome).vencimento : ""), 1], ["Situação do ASO", p => (aso(p.nome) ? sit(aso(p.nome)) : "")]] }; }
  return { titulo: "ASOs e treinamentos", linhas: segOrdenada("segreglista", SEG_TAB, segFiltrados()), cols: [["Tipo", r => (r.tipo === "ASO" ? "ASO" : "Treinamento")], ["Funcionário", r => r.nome], ["Função", r => segFuncao(r.nome)],
    ["Exame / treinamento", r => r.item], ["Realizado", r => r.realizado, 1], ["Vencimento", r => (segSoAgenda(r) ? "" : r.vencimento), 1], ["Dias para vencer", r => (r.vigente && !segSoAgenda(r) ? r.dias : "")], ["Situação", sit],
    ["Agendado", r => r.agendado, 1], ["Observação", r => r.obs]] };
}
function segExportar(fmt) {
  const { titulo, linhas, cols } = segParaExportar(); if (!linhas.length) return aviso("Nada para exportar com esses filtros.", true);
  const arq = `${titulo} ${hoje}`;
  if (fmt === "xlsx") return baixarXlsx([{ nome: titulo.slice(0, 31), cabecalho: cols.map(c => c[0]), linhas: linhas.map(r => cols.map(([, f]) => f(r) ?? "")),
    colunasData: cols.map((c, i) => (c[2] ? i : -1)).filter(i => i >= 0), larguras: cols.map(c => (c[2] ? 11 : /Funcion|Documento|Exame/.test(c[0]) ? 36 : 16)) }], arq + ".xlsx");
  if (fmt === "csv") {
    const cel = v => { const s = v == null ? "" : /^\d{4}-\d{2}-\d{2}$/.test(v) ? br(v) : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const txt = "﻿" + [cols.map(c => c[0]), ...linhas.map(r => cols.map(([, f]) => f(r)))].map(x => x.map(cel).join(";")).join("\r\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" })), download: arq + ".csv" });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); return;
  }
  const e = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), m = segMes();
  const val = (v, d) => (d && v ? br(v) : e(v));
  segImprimir("lista", `${titulo} ${br(hoje)}`, "A4 landscape", "9mm", `*{box-sizing:border-box}body{margin:0;font:9.5px/1.3 Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{padding:8px;background:#eef2f6;border-bottom:1px solid #ccd}.bar button{font:600 13px Arial;padding:6px 14px}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid ${m.cor};padding-bottom:4px;margin:6px 0 8px}h1{font-size:16px;margin:0;color:${m.cor}}header span{font-size:10px;color:#444}
table{width:100%;border-collapse:collapse}th{background:${m.cor};color:#fff;text-align:left;padding:3px 4px;font-size:9px}td{border-bottom:1px solid #d5dbe3;padding:3px 4px;vertical-align:top}tr{break-inside:avoid}thead{display:table-header-group}
td.d{white-space:nowrap}.ruim{color:#b91c1c;font-weight:700}.atento{color:#9a4d00;font-weight:700}
body[data-papel^="A4 p"],body[data-papel^="A5"],body[data-papel$="portrait"]{font-size:8px}body[data-papel^="A3"]{font-size:11px}`,
`<header><h1>${e(titulo)} · Segurança do Trabalho</h1><span>${linhas.length} linha(s) · emitido em ${br(hoje)} · ${e(m.nome)}</span></header>
<table><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join("")}</tr></thead><tbody>${linhas.map(r => `<tr>${cols.map(([rot, f, d]) => `<td class="${d ? "d" : ""} ${rot === "Situação" || rot === "Situação do ASO" ? SEG_COR[r.situacao] || "" : ""}">${val(f(r), d)}</td>`).join("")}</tr>`).join("")}</tbody></table>
<p style="margin-top:8px;color:#555">Alertas: vencido, até ${SEG_URGENTE} dias e até ${SEG_ALERTA} dias. Controle Fábrica · ${e(VERSAO)}</p>`);
}
