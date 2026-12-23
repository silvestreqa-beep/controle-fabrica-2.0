// ADMINISTRAÇÃO › FÉRIAS E BAIXADA › CONTROLE DA FOLHA: editar um período, importar a planilha, imprimir e exportar (Excel e CSV).
// As contas e as telas estão em ferias-folha.js; a janela usa fbJanela (ferias-janelas.js).

async function ffGravarEFechar(erro, botao, fn, ok, fechar) {
  botao.disabled = true; erro.textContent = "";
  try { await fn(); } catch (x) { erro.textContent = x.message || String(x); botao.disabled = false; return; }
  fechar(); ffDados = null; await ffCarregar(); aviso(ok);
}
const ffCampo = (rot, el, dica) => h("label", { className: "ffcampo" }, h("span", {}, rot), el, dica ? h("small", { className: "dica" }, dica) : "");

// ---- EDITAR / NOVO PERÍODO ----
function ffJanela(r0) {
  const novo = !r0, r = { empresa: ffF.empresa || "", matricula: "", nome: "", nomeFolha: "", admissao: "", aqInicio: "", aqFim: "", direito: null, gozados: 0, restantes: 30, faltas: 0,
    limite: "", mes: "", inicio: "", fim: "", status: "", abono: null, obs: "", ativo: true, ...(r0 || {}) };
  const inp = (v, a = {}) => h("input", { value: v ?? "", autocomplete: "off", ...a });
  const data = v => inp(v, { type: "date" });
  const numero = (v, max) => inp(v == null ? "" : v, { type: "number", min: 0, max, step: "0.5", inputMode: "decimal" });
  const emps = [...new Set([...FF_EMPRESAS.map(e => (e === "RB PRE-FABRICADOS" ? "RB PRÉ-FABRICADOS" : e)), ...(ffDados?.linhas || []).map(x => x.empresa)])].sort(ffCmpEmp);
  const nomes = fbDados ? fbDados.pessoas.filter(p => p.tc === FB_TC).map(p => p.nome) : [];
  const dl = (id, ops) => h("datalist", { id }, ...ops.map(o => h("option", { value: o })));
  // programação (as colunas azuis da planilha)
  const mes = inp(r.mes ? r.mes.slice(0, 7) : "", { type: "month" }), ini = data(r.inicio), fim = data(r.fim);
  const status = h("select", {}, h("option", { value: "" }, "—"), ...FF_STATUS.map(s => h("option", { value: s, selected: r.status === s }, s)));
  const abono = h("select", {}, ...[["", "—"], ["N", "Não"], ["S", "Sim"]].map(([v, t]) => h("option", { value: v, selected: (r.abono == null ? "" : r.abono ? "S" : "N") === v }, t)));
  const obs = inp(r.obs, { maxLength: 300, placeholder: "Ex.: a partir do dia 22/04" });
  // dados da folha
  const emp = inp(r.empresa, { list: "ffemps", maxLength: 40, required: true }), mat = inp(r.matricula, { maxLength: 20, inputMode: "numeric" });
  const nome = inp(r.nome, { list: "ffnomes", maxLength: 120, required: true }), adm = data(r.admissao), aqI = data(r.aqInicio), aqF = data(r.aqFim);
  const dir = numero(r.direito, 30), goz = numero(r.gozados, 30), rest = numero(r.restantes, 30), falt = inp(r.faltas, { type: "number", min: 0, max: 366, step: 1, inputMode: "numeric" });
  const lim = data(r.limite), ativo = h("input", { type: "checkbox", checked: r.ativo });
  const valor = () => ({ ...r, empresa: emp.value.trim().toUpperCase(), matricula: mat.value.trim(), nome: nome.value.trim().replace(/\s+/g, " ").toUpperCase(),
    admissao: adm.value, aqInicio: aqI.value, aqFim: aqF.value, direito: dir.value === "" ? null : +dir.value, gozados: +goz.value || 0, restantes: +rest.value || 0,
    faltas: Math.round(+falt.value || 0), limite: lim.value, mes: mes.value ? mes.value + "-01" : "", inicio: ini.value, fim: fim.value, status: status.value,
    abono: abono.value ? abono.value === "S" : null, obs: obs.value.trim(), ativo: ativo.checked });
  const resumo = h("div", { className: "ffresumo", "aria-live": "polite" });
  const pinta = () => {
    const c = ffCalc(valor(), hoje);
    resumo.replaceChildren(ffSelo(c.prioridade), h("span", {}, c.diasLimite == null ? "sem limite" : c.diasLimite < 0 ? `limite passou há ${-c.diasLimite} dias` : `${c.diasLimite} dias até o limite`),
      h("span", {}, `saldo ${ffNum(c.restantes)} dias`), c.programados != null ? h("span", {}, `programados ${c.programados} dias`) : "", ffConfSelo(c.conferencia));
  };
  // ajudas: o mês acompanha o início; o restante acompanha faltas e gozados; o limite sai do fim do período
  ini.oninput = () => { if (ini.value) mes.value = ini.value.slice(0, 7); pinta(); };
  const recalcRest = () => { rest.value = Math.max(0, ffIntegral(+falt.value || 0) - (+goz.value || 0)); pinta(); };
  goz.oninput = recalcRest; falt.oninput = recalcRest;
  aqI.oninput = () => { if (aqI.value && !aqF.value) aqF.value = ffSoma(ffAnos(aqI.value, 1), -1); if (aqF.value && !lim.value) lim.value = ffLimitePadrao(aqF.value); pinta(); };
  aqF.oninput = () => { if (aqF.value && !lim.value) lim.value = ffLimitePadrao(aqF.value); pinta(); };
  [mes, fim, status, abono, obs, rest, lim, dir].forEach(e => e.addEventListener("input", pinta));
  const saldoBtn = fbBotao("Usar o saldo", () => { if (!ini.value) return ini.focus(); fim.value = ffSoma(ini.value, Math.max(1, +rest.value || 1) - 1); pinta(); });
  saldoBtn.title = "Fim = início + dias restantes";
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar"), titulo = novo ? "Novo período de férias" : `${r.nome} · ${r.empresa}`;
  const excluir = novo ? "" : fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir o período ${br(r.aqInicio)} a ${br(r.aqFim)} de ${r.nome}? Isso não pode ser desfeito.`))) return;
    ffGravarEFechar(erro, salvar, () => api("excluirFeriasFolha", r.id), "Período excluído.", fechar);
  });
  const folha = h("details", { className: "ffdet", open: novo }, h("summary", {}, "Dados da folha (empresa, período, saldo e limite)"),
    h("div", { className: "ffform" }, ffCampo("Empresa", emp), ffCampo("Matrícula", mat), ffCampo("Funcionário", nome, !novo && r.nomeFolha && ffNorm(r.nomeFolha) !== ffNorm(r.nome) ? "Na planilha: " + r.nomeFolha : ""),
      ffCampo("Admissão", adm), ffCampo("Início do período aquisitivo", aqI), ffCampo("Fim do período aquisitivo", aqF), ffCampo("Dias de direito (folha)", dir),
      ffCampo("Dias gozados", goz), ffCampo("Faltas no período", falt, "6 ou mais faltas reduzem o direito"), ffCampo("Dias restantes", rest), ffCampo("Limite p/ gozo", lim, "último dia para começar"),
      h("label", { className: "ffchk" }, ativo, " Ainda trabalha na empresa")));
  const fechar = fbJanela(titulo,
    novo ? "" : h("p", { className: "dica" }, `Período ${br(r.aqInicio)} a ${br(r.aqFim)}${r.matricula ? " · matrícula " + r.matricula : ""}`), resumo,
    h("h4", {}, "Programação das férias"),
    h("div", { className: "ffform" }, ffCampo("Mês escolhido", mes), ffCampo("Início das férias", ini), h("div", { className: "ffcampo" }, h("span", {}, "Fim das férias"), h("div", { className: "ffjunto" }, fim, saldoBtn)),
      ffCampo("Status", status), ffCampo("Abono pecuniário?", abono), ffCampo("Observação", obs)),
    folha, dl("ffemps", emps), dl("ffnomes", nomes), erro,
    h("div", { className: "barra fim" }, salvar, excluir, fbBotao("Cancelar", () => fechar())));
  salvar.onclick = () => {
    const v = valor();
    if (!v.empresa || v.nome.length < 2 || !v.aqInicio || !v.aqFim) { folha.open = true; erro.textContent = "Preencha empresa, funcionário e o período aquisitivo (início e fim)."; return; }
    if (v.aqFim < v.aqInicio) { folha.open = true; erro.textContent = "O fim do período aquisitivo está antes do início."; return; }
    if (v.inicio && v.fim && v.fim < v.inicio) { erro.textContent = "O fim das férias está antes do início."; return; }
    if (!v.nomeFolha) v.nomeFolha = v.nome;
    ffGravarEFechar(erro, salvar, () => api("salvarFeriasFolha", [v]), novo ? "Período cadastrado." : "Período salvo.", fechar);
  };
  pinta();
}

// ---- IMPORTAR PLANILHA ----
function ffImportar() {
  const arq = h("input", { type: "file", accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", hidden: true });
  arq.onchange = async () => {
    const f = arq.files[0]; arq.remove(); if (!f) return;
    let lido;
    try { aviso("Lendo a planilha..."); lido = ffLerPlanilha(await lerXlsx(await f.arrayBuffer()), +hoje.slice(0, 4)); aviso(""); }
    catch (x) { return aviso("Não consegui ler a planilha: " + (x.message || x), true); }
    if (!lido.linhas.length) return aviso("Nenhuma linha de férias encontrada. A planilha precisa ter a coluna Funcionário e o período aquisitivo.", true);
    ffConferirImportacao(f.name, lido);
  };
  document.body.append(arq); arq.click();
}
function ffConferirImportacao(nomeArq, lido) {
  const atuais = ffDados?.linhas || [], cmp = ffComparar(atuais, lido.linhas);
  // pessoa nova: o nome segue o cadastro (sem diferença de acento); empresa e matrícula vêm da planilha
  const cad = new Map((fbDados?.pessoas || []).map(p => [ffNorm(p.nome), p.nome]));
  const novas = cmp.novas.map(n => ({ ...n, nome: cad.get(ffNorm(n.nomeFolha)) || n.nomeFolha.toUpperCase() }));
  const ROT = { matricula: "matrícula", admissao: "admissão", aqFim: "fim do período", direito: "direito", gozados: "gozados", restantes: "restantes", faltas: "faltas", limite: "limite",
    mes: "mês", inicio: "início", fim: "fim", status: "status", abono: "abono", obs: "observação" };
  const mostra = (c, v) => (v == null || v === "" ? "vazio" : ["admissao", "aqFim", "limite", "inicio", "fim"].includes(c) ? br(v) : c === "mes" ? ffMesTexto(v) : c === "abono" ? (v ? "Sim" : "Não") : String(v));
  const lista = (tit, itens) => (itens.length ? h("details", { className: "ffdet" }, h("summary", {}, tit), h("ul", { className: "fflistaimp" }, ...itens.slice(0, 200).map(t => h("li", {}, t)))) : "");
  const erro = fbErro(), gravar = h("button", { type: "button" }, `Gravar ${novas.length} novos e ${cmp.alteradas.length} atualizados`);
  gravar.disabled = !novas.length && !cmp.alteradas.length;
  const fechar = fbJanela("Conferir a importação",
    h("p", { className: "dica" }, `${nomeArq}: ${fbPlural(lido.linhas.length, "período lido", "períodos lidos")}.`),
    h("ul", { className: "ffimpnums" }, h("li", { className: "bom" }, h("b", {}, String(novas.length)), " novos"), h("li", { className: "atento" }, h("b", {}, String(cmp.alteradas.length)), " com mudança"),
      h("li", { className: "neutro" }, h("b", {}, String(cmp.iguais)), " iguais"), h("li", { className: "azul" }, h("b", {}, String(cmp.ausentes.length)), " no programa e não na planilha")),
    lista("Novos períodos", novas.map(n => `${n.empresa} · ${n.nome} · ${br(n.aqInicio)} a ${br(n.aqFim)}`)),
    lista("O que muda", cmp.alteradas.map(a => `${a.atual.nome} (${br(a.atual.aqInicio)}): ` + a.campos.map(c => `${ROT[c]} ${mostra(c, a.atual[c])} → ${mostra(c, a.nova[c])}`).join("; "))),
    lista("No programa e não na planilha (ficam como estão)", cmp.ausentes.map(a => `${a.empresa} · ${a.nome} · ${br(a.aqInicio)}`)),
    lista("Linhas ignoradas", [...lido.ignoradas, ...cmp.repetidas.map(t => "repetida: " + t)]),
    h("p", { className: "dica" }, "Nome, empresa e \"ainda trabalha\" corrigidos no programa não mudam. Mês sem ano conta como " + hoje.slice(0, 4) + "."), erro,
    h("div", { className: "barra fim" }, gravar, fbBotao("Cancelar", () => fechar())));
  gravar.onclick = () => ffGravarEFechar(erro, gravar, () => api("salvarFeriasFolha", [...novas, ...cmp.alteradas.map(a => a.nova)]),
    `Importação gravada: ${novas.length} novos e ${cmp.alteradas.length} atualizados.`, fechar);
}

// ---- EXPORTAR (mesmas colunas da planilha, para abrir em qualquer programa) ----
const FF_EXP = [["Empresa", r => r.empresa], ["Matrícula", r => r.matricula], ["Funcionário", r => r.nome], ["Admissão", r => r.admissao, 1], ["Início Período Aquisitivo", r => r.aqInicio, 1],
  ["Fim Período Aquisitivo", r => r.aqFim, 1], ["Dias de Direito", r => r.direito], ["Dias Gozados", r => r.gozados], ["Dias Restantes", r => r.restantes], ["Faltas no Período", r => r.faltas],
  ["Limite p/ Gozo", r => r.limite, 1], ["Dias p/ Limite", r => r.diasLimite], ["Prioridade", r => r.prioridade], ["Mês Escolhido", r => (r.mes ? FF_MESES[+r.mes.slice(5, 7) - 1] + " – " + r.mes.slice(0, 4) : "")],
  ["Data Início Férias", r => r.inicio, 1], ["Data Fim Férias", r => r.fim, 1], ["Dias Programados", r => r.programados], ["Status", r => r.status], ["Abono Pecuniário?", r => (r.abono == null ? "" : r.abono ? "Sim" : "Não")],
  ["Observação", r => r.obs], ["Conferência", r => r.conferencia], ["Situação", r => (r.ativo ? "Ativo" : "Saiu")]];
const ffParaExportar = () => ffFiltradas();
function ffExcel() {
  const l = ffParaExportar(); if (!l.length) return aviso("Nada para exportar com esses filtros.", true);
  const aba = (nome, linhas) => ({ nome, cabecalho: FF_EXP.map(c => c[0]), linhas: linhas.map(r => FF_EXP.map(([, f]) => f(r) ?? "")),
    colunasData: FF_EXP.map((c, i) => (c[2] ? i : -1)).filter(i => i >= 0), larguras: [12, 10, 36, 11, 12, 12, 9, 9, 9, 9, 11, 9, 11, 16, 11, 11, 9, 11, 9, 28, 18, 8] });
  const emps = [...new Set(l.map(r => r.empresa))].sort(ffCmpEmp);
  baixarXlsx([aba("Consolidado", l), ...emps.map(e => aba(e, l.filter(r => r.empresa === e)))], `Controle de ferias ${hoje}.xlsx`);
}
function ffCsv() {
  const l = ffParaExportar(); if (!l.length) return aviso("Nada para exportar com esses filtros.", true);
  const cel = v => { const s = v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : /^\d{4}-\d{2}-\d{2}$/.test(v) ? br(v) : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const txt = "﻿" + [FF_EXP.map(c => c[0]), ...l.map(r => FF_EXP.map(([, f]) => f(r)))].map(x => x.map(cel).join(";")).join("\r\n");
  const a = h("a", { href: URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" })), download: `Controle de ferias ${hoje}.csv` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---- IMPRIMIR (A4 deitado, uma tabela por empresa, com os filtros da lista) ----
function ffImprimir() {
  const l = ffParaExportar(); if (!l.length) return aviso("Nada para imprimir com esses filtros.", true);
  const w = window.open("", "_blank"); if (!w) return aviso("O navegador bloqueou a janela de impressão. Permita janelas para este site.", true);
  const e = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const g = ffResumo(l.filter(r => r.ativo)).geral, emps = [...new Set(l.map(r => r.empresa))].sort(ffCmpEmp);
  const filtros = [ffF.empresa, ffF.prior, ffF.status && (ffF.status === "SEM" ? "sem status" : ffF.status), ffF.conf && (ffF.conf === "PEND" ? "com pendência" : ffF.conf), ffF.mesFiltro && (ffF.mesFiltro === "SEM" ? "sem mês escolhido" : ffMesTexto(ffF.mesFiltro)), ffF.busca && `"${ffF.busca}"`].filter(Boolean);
  const cols = [["Matr.", r => r.matricula], ["Funcionário", r => `<b>${e(r.nome)}</b>${r.ativo ? "" : " <i>(saiu)</i>"}`], ["Período aquisitivo", r => `${br(r.aqInicio)} a ${br(r.aqFim)}`], ["Rest.", r => ffNum(r.restantes)],
    ["Faltas", r => ffNum(r.faltas)], ["Limite", r => (r.limite ? br(r.limite) : "")], ["Dias p/ lim.", r => r.diasLimite ?? ""], ["Prioridade", r => `<span class="p ${FF_COR[r.prioridade]}">${e(r.prioridade)}</span>`],
    ["Mês", r => ffMesTexto(r.mes)], ["Início", r => (r.inicio ? br(r.inicio) : "")], ["Fim", r => (r.fim ? br(r.fim) : "")], ["Dias", r => r.programados ?? ""], ["Status", r => e(r.status)],
    ["Abono", r => (r.abono == null ? "" : r.abono ? "Sim" : "Não")], ["Observação", r => e(r.obs)], ["Conferência", r => (r.conferencia === "OK" ? "OK" : `<b class="ruim">${e(r.conferencia)}</b>`)]];
  const tabela = emp => { const ls = l.filter(r => r.empresa === emp);
    return `<h2>${e(emp)} <small>${ls.length} período(s) · ${ffNum(ls.reduce((s, r) => s + (Number(r.restantes) || 0), 0))} dias restantes</small></h2><table><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join("")}</tr></thead><tbody>${
      ls.map(r => `<tr>${cols.map(([, f]) => `<td>${f(r) ?? ""}</td>`).join("")}</tr>`).join("")}</tbody></table>`; };
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><title>Controle de férias ${br(hoje)}</title><style>
@page{size:A4 landscape;margin:9mm}*{box-sizing:border-box}body{margin:0;font:9px/1.3 Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{padding:8px;background:#eef2f6;border-bottom:1px solid #ccd}.bar button{font:600 13px Arial;padding:6px 14px}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #123f73;padding-bottom:4px;margin:6px 0 8px}h1{font-size:16px;margin:0;color:#123f73}header span{font-size:10px;color:#444}
.nums{display:flex;gap:6px;margin-bottom:6px}.nums div{flex:1;border:1px solid #ccd;border-radius:4px;padding:3px 6px}.nums b{display:block;font-size:14px}
h2{font-size:12px;margin:10px 0 3px;color:#123f73;break-after:avoid}h2 small{font-weight:400;color:#555}
table{width:100%;border-collapse:collapse;break-inside:auto}th{background:#123f73;color:#fff;text-align:left;padding:2px 3px;font-size:8.5px}td{border-bottom:1px solid #d5dbe3;padding:2px 3px;vertical-align:top}td:nth-child(3),td:nth-child(6),td:nth-child(10),td:nth-child(11){white-space:nowrap}tr{break-inside:avoid}
thead{display:table-header-group}.p{padding:0 4px;border-radius:6px;font-weight:700;white-space:nowrap}.ruim{color:#b91c1c}.p.ruim{background:#fdeaea}.p.atento{background:#fff3df;color:#9a4d00}.p.bom{background:#e4f6ea;color:#136c34}.p.neutro{background:#eceff3}.p.azul{background:#e6edfd;color:#1d4ed8}
@media print{.bar{display:none}}</style>
<div class="bar"><button onclick="print()">Imprimir / Salvar PDF</button> <span>A4 deitado · no diálogo escolha "Salvar como PDF" para guardar</span></div>
<header><h1>Controle de férias</h1><span>${filtros.length ? "Filtro: " + e(filtros.join(" · ")) + " · " : ""}emitido em ${br(hoje)}</span></header>
<div class="nums"><div>Registros<b>${g.registros}</b></div><div>Dias restantes<b>${ffNum(g.saldo)}</b></div><div>Vencidos<b class="ruim">${g.VENCIDO}</b></div><div>Urgentes<b class="ruim">${g.URGENTE}</b></div><div>Atenção<b>${g["ATENÇÃO"]}</b></div><div>Com pendência<b>${g.pend}</b></div></div>
${emps.map(tabela).join("")}
<p style="margin-top:8px;color:#555">Prioridade pelos dias até o limite para começar as férias: vencido (passou), urgente (até 30), atenção (até 90). Controle Fábrica · ${e(VERSAO)}</p>`);
  w.document.close();
}
