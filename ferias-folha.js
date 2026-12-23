// ADMINISTRAÇÃO › FÉRIAS E BAIXADA › CONTROLE DA FOLHA: a planilha de controle de férias das empresas do grupo dentro do programa.
// Uma linha por período aquisitivo (dados da folha) + a programação (mês, datas, status, abono). As contas seguem as fórmulas da planilha.
// Janela de edição, importação, impressão e exportação: ferias-folha-janela.js.
const FF_EMPRESAS = ["ARN", "RB PRE-FABRICADOS", "MLR", "FORMA FACIL", "AQUASOLIS"]; // ordem da planilha; outras empresas entram depois, em ordem alfabética
const FF_STATUS = ["Pendente", "Programado", "Confirmado", "Gozado"];
const FF_PRIOR = ["VENCIDO", "URGENTE", "ATENÇÃO", "NO PRAZO", "SEM SALDO", "SEM LIMITE"];
const FF_COR = { VENCIDO: "ruim", URGENTE: "ruim", "ATENÇÃO": "atento", "NO PRAZO": "bom", "SEM SALDO": "neutro", "SEM LIMITE": "azul" };
const FF_URGENTE = 30, FF_ATENCAO = 90; // dias até o limite (mesmos da planilha)
const FF_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const FF_CONF = ["Sem saldo", "Programado > saldo", "Fim < início", "Escolher mês", "Faltam datas"];

const ffNorm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const ffDias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
const ffSoma = (iso, dias) => new Date(Date.parse(iso) + dias * 864e5).toISOString().slice(0, 10);
const ffAnos = (iso, n) => { const [a, m, d] = iso.split("-").map(Number), x = new Date(Date.UTC(a + n, m - 1, d)); if (x.getUTCDate() !== d) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
const ffIntegral = faltas => (faltas <= 5 ? 30 : faltas <= 14 ? 24 : faltas <= 23 ? 18 : faltas <= 32 ? 12 : 0); // art. 130 da CLT
const ffLimitePadrao = aqFim => ffSoma(ffAnos(aqFim, 1), -29); // último dia para começar 30 dias de férias antes do fim do prazo
const ffMesTexto = mes => (mes ? FF_MESES[+mes.slice(5, 7) - 1] + "/" + mes.slice(0, 4) : "");
const ffChave = (nomeFolha, aqInicio) => ffNorm(nomeFolha) + "|" + aqInicio;
const ffOrdemEmp = e => { const i = FF_EMPRESAS.indexOf(ffNorm(e)); return i < 0 ? 99 : i; };
const ffCmpEmp = (a, b) => ffOrdemEmp(a) - ffOrdemEmp(b) || String(a).localeCompare(String(b), "pt-BR");

// as colunas calculadas da planilha: Dias p/ Limite, Prioridade, Dias Programados e Conferência
function ffCalc(r, hoje) {
  const diasLimite = r.limite ? ffDias(hoje, r.limite) : null;
  const prioridade = r.restantes <= 0 ? "SEM SALDO" : !r.limite ? "SEM LIMITE" : diasLimite < 0 ? "VENCIDO" : diasLimite <= FF_URGENTE ? "URGENTE" : diasLimite <= FF_ATENCAO ? "ATENÇÃO" : "NO PRAZO";
  const programados = r.inicio && r.fim ? ffDias(r.inicio, r.fim) + 1 : null;
  const preenchido = r.inicio || r.fim || r.status || r.abono != null || r.obs;
  const conferencia = r.restantes <= 0 ? "Sem saldo" : programados != null && programados > r.restantes ? "Programado > saldo"
    : r.inicio && r.fim && r.fim < r.inicio ? "Fim < início" : preenchido && !r.mes ? "Escolher mês"
    : r.status === "Confirmado" && !(r.inicio && r.fim) ? "Faltam datas" : "OK";
  return { ...r, diasLimite, prioridade, programados, conferencia };
}

// "Maio" (ano base), "Janeiro – 2027", "01/2027", "2027-01" ou data -> "2027-01-01"
function ffMesDaPlanilha(v, anoBase) {
  if (typeof v === "number") { const d = xlsxData(v); return d ? d.slice(0, 8) + "01" : ""; }
  const s = String(v ?? "").trim(); if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-01`;
  m = s.match(/^(\d{1,2})\/(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, "0")}-01`;
  const i = FF_MESES.findIndex(n => ffNorm(s).startsWith(ffNorm(n))); if (i < 0) return "";
  const ano = (s.match(/(\d{4})/) || [])[1] || anoBase;
  return `${ano}-${String(i + 1).padStart(2, "0")}-01`;
}

// lê as abas de uma planilha (a original ou a exportada pelo programa): acha a linha de cabeçalho pelo nome das colunas.
// Abas de resumo (Consolidado, Dashboard, Listas) ficam de fora para não contar a mesma linha duas vezes.
const FF_COLS = { empresa: "EMPRESA", matricula: "MATRICULA", nome: "FUNCIONARIO", admissao: "ADMISSAO", aqInicio: "INICIO PERIODO AQUISITIVO", aqFim: "FIM PERIODO AQUISITIVO",
  direito: "DIAS DE DIREITO", gozados: "DIAS GOZADOS", restantes: "DIAS RESTANTES", faltas: "FALTAS NO PERIODO", limite: "LIMITE P/ GOZO", mes: "MES ESCOLHIDO",
  inicio: "DATA INICIO FERIAS", fim: "DATA FIM FERIAS", status: "STATUS", abono: "ABONO PECUNIARIO?", obs: "OBSERVACAO", situacao: "SITUACAO" };
function ffLerPlanilha(abas, anoBase) {
  const linhas = [], ignoradas = [];
  const num = v => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
  for (const a of abas) {
    if (/consolidado|dashboard|painel|listas|programa/i.test(a.nome)) continue;
    const ih = a.linhas.findIndex(l => l.some(c => ffNorm(c) === "FUNCIONARIO"));
    if (ih < 0) continue;
    const col = {}; a.linhas[ih].forEach((c, i) => { for (const [k, n] of Object.entries(FF_COLS)) if (ffNorm(c) === n) col[k] = i; });
    a.linhas.slice(ih + 1).forEach((l, i) => {
      const g = k => (col[k] == null ? null : l[col[k]]), nome = String(g("nome") ?? "").trim().replace(/\s+/g, " ");
      if (!nome) return;
      const emp = String(g("empresa") ?? "").trim() || a.nome.trim(), r = { empresa: ffNorm(emp) === "RB" ? "RB PRÉ-FABRICADOS" : emp, // a planilha usa o nome curto
        matricula: g("matricula") == null ? "" : String(g("matricula")).trim(), nomeFolha: nome,
        admissao: xlsxData(g("admissao")), aqInicio: xlsxData(g("aqInicio")), aqFim: xlsxData(g("aqFim")), direito: num(g("direito")),
        gozados: num(g("gozados")) || 0, restantes: num(g("restantes")) ?? 0, faltas: Math.round(num(g("faltas")) || 0), limite: xlsxData(g("limite")),
        mes: ffMesDaPlanilha(g("mes"), anoBase), inicio: xlsxData(g("inicio")), fim: xlsxData(g("fim")),
        status: FF_STATUS.find(s => ffNorm(s) === ffNorm(g("status"))) || "", abono: /^s/i.test(String(g("abono") ?? "")) ? true : /^n/i.test(String(g("abono") ?? "")) ? false : null,
        obs: String(g("obs") ?? "").trim().slice(0, 300), ativo: !/saiu|deslig/i.test(String(g("situacao") ?? "")) };
      if (r.inicio && !r.mes) r.mes = r.inicio.slice(0, 8) + "01";
      if (!r.aqInicio || !r.aqFim) ignoradas.push(`${a.nome}, linha ${ih + i + 2}: ${nome} sem período aquisitivo`);
      else linhas.push(r);
    });
  }
  return { linhas, ignoradas };
}

// o que a importação muda: nome, empresa e "ainda trabalha" ficam como estão no programa (podem ter sido corrigidos aqui)
const FF_CAMPOS_FOLHA = ["matricula", "admissao", "aqFim", "direito", "gozados", "restantes", "faltas", "limite", "mes", "inicio", "fim", "status", "abono", "obs"];
function ffComparar(atuais, novas) {
  const porChave = new Map(atuais.map(r => [ffChave(r.nomeFolha, r.aqInicio), r])), vistas = new Set(), res = { novas: [], alteradas: [], iguais: 0, repetidas: [] };
  for (const n of novas) {
    const k = ffChave(n.nomeFolha, n.aqInicio);
    if (vistas.has(k)) { res.repetidas.push(n.nomeFolha + " " + n.aqInicio); continue; }
    vistas.add(k);
    const a = porChave.get(k);
    if (!a) { res.novas.push(n); continue; }
    const campos = FF_CAMPOS_FOLHA.filter(c => (a[c] ?? "") !== (n[c] ?? ""));
    if (campos.length) res.alteradas.push({ atual: a, nova: { ...a, ...Object.fromEntries(FF_CAMPOS_FOLHA.map(c => [c, n[c]])) }, campos }); else res.iguais++;
  }
  res.ausentes = atuais.filter(a => a.ativo && !vistas.has(ffChave(a.nomeFolha, a.aqInicio)));
  return res;
}

// totais do painel (as mesmas contas do Dashboard da planilha)
function ffResumo(linhas) {
  const conta = (l, f) => l.filter(f).length, emp = [...new Set(linhas.map(r => r.empresa))].sort(ffCmpEmp);
  const tot = l => ({ registros: l.length, saldo: l.reduce((s, r) => s + (Number(r.restantes) || 0), 0), comMes: conta(l, r => r.mes),
    ...Object.fromEntries(FF_PRIOR.map(p => [p, conta(l, r => r.prioridade === p)])), pend: conta(l, r => r.conferencia !== "OK"),
    ...Object.fromEntries(FF_CONF.map(c => [c, conta(l, r => r.conferencia === c)])) });
  return { geral: tot(linhas), empresas: emp.map(e => ({ empresa: e, ...tot(linhas.filter(r => r.empresa === e)) })) };
}

if (typeof module !== "undefined") module.exports = { ffCalc, ffMesDaPlanilha, ffLerPlanilha, ffComparar, ffResumo, ffNorm, ffLimitePadrao, ffIntegral, ffChave };

// ---------------------------------------------------------------- TELA ----------------------------------------------------------------
var ffDados = null, ffModo = "painel", ffCarregando = false;
var ffF = { empresa: "", prior: "", status: "", conf: "", busca: "", sairam: false, ordem: "empresa" };

async function ffCarregar() {
  if (ffCarregando) return; ffCarregando = true;
  try { ffDados = { linhas: await api("getFeriasFolha") }; } catch (e) { ffDados = { erro: e.message || String(e), linhas: [] }; }
  ffCarregando = false; fbDesenhar();
}
const ffTodas = () => (ffDados ? ffDados.linhas.map(r => ffCalc(r, hoje)) : []);
const ffAtivas = () => ffTodas().filter(r => r.ativo);
const ffSelo = p => h("span", { className: "fbselo " + (FF_COR[p] || "neutro") }, p);
const ffConfSelo = c => h("span", { className: "fbselo " + (c === "OK" ? "bom" : "ruim") }, c === "OK" ? "OK" : (FF_CONF_TXT[c] || c));
const ffNum = v => (v == null || v === "" ? "" : String(v).replace(".", ","));

// CLT ativos do Apontamento sem nenhuma linha da folha: pendência até a próxima importação (período calculado pela admissão)
function ffSemFolha() {
  if (!fbDados) return [];
  const nomes = new Set(ffTodas().map(r => ffNorm(r.nome)));
  return fbDados.pessoas.filter(p => p.ativo && p.tc === FB_TC && !nomes.has(ffNorm(p.nome))).map(p => {
    const adm = fbDados.admissao[p.nome] || "";
    let ini = adm; if (adm) while (ffAnos(ini, 1) <= hoje) ini = ffAnos(ini, 1);
    return { nome: p.nome, empresa: p.empresa, admissao: adm, aqInicio: ini, aqFim: ini ? ffSoma(ffAnos(ini, 1), -1) : "" };
  }).sort((a, b) => ffCmpEmp(a.empresa, b.empresa) || a.nome.localeCompare(b.nome, "pt-BR"));
}

function ffVer() {
  if (!ffDados) { ffCarregar(); return [h("p", { className: "dica" }, "Carregando o controle da folha...")]; }
  if (ffDados.erro) return [h("p", { className: "dica", role: "alert" }, ffDados.erro)];
  // uma barra só: Painel/Lista à esquerda; Novo em destaque e o resto discreto à direita
  const modos = h("div", { className: "ffseg", role: "group", "aria-label": "Ver como" }, ...[["painel", "Painel"], ["lista", "Lista de períodos"]].map(([v, t]) =>
    h("button", { type: "button", className: v === ffModo ? "" : "sec", "aria-pressed": v === ffModo, onclick: () => { ffModo = v; fbDesenhar(); } }, t)));
  const exportar = h("details", { className: "ffmenu" }, h("summary", { className: "sec" }, "Exportar"),
    h("div", { className: "ffmenucx" }, fbBotao("Imprimir (A4)", ffImprimir), fbBotao("Excel (.xlsx)", ffExcel), fbBotao("CSV (outros programas)", ffCsv)));
  exportar.addEventListener("click", e => { if (e.target.closest(".ffmenucx button")) exportar.open = false; });
  const barra = h("div", { className: "ffbarra" }, modos, h("div", { className: "ffacoes" }, fbBotao("+ Novo período", () => ffJanela(null), ""), fbBotao("Importar planilha", ffImportar), exportar));
  if (!ffDados.linhas.length) return [barra, h("div", { className: "fbvazio" }, h("b", {}, "Nenhum período da folha ainda."), h("p", {}, "Toque em Importar planilha e escolha a planilha de controle de férias (.xlsx). As abas de cada empresa são lidas e você confere antes de gravar."))];
  return [barra, ...(ffModo === "painel" ? ffVerPainel() : ffVerLista())];
}

// ---- PAINEL ----
const FF_CONF_TXT = { "Sem saldo": "Sem saldo de dias", "Programado > saldo": "Dias marcados passam do saldo", "Fim < início": "Datas trocadas (fim antes do início)", "Escolher mês": "Falta escolher o mês", "Faltam datas": "Confirmado sem as datas" };
const ffPrazo = d => (d == null ? "sem limite" : d < 0 ? `passou há ${-d} ${-d === 1 ? "dia" : "dias"}` : d === 0 ? "vence hoje" : `faltam ${d} ${d === 1 ? "dia" : "dias"}`);
const ffTraco = v => (v ? ffNum(v) : h("span", { className: "ffzero", "aria-label": "zero" }, "–"));
function ffIrLista(f) { ffF = { ...ffF, empresa: "", prior: "", status: "", conf: "", busca: "", mesFiltro: "", ...f }; ffModo = "lista"; fbDesenhar(); }
const ffBloco = (titulo, extra, ...corpo) => h("section", { className: "ffbloco" }, h("div", { className: "fftit" }, h("h3", {}, titulo), extra || ""), ...corpo);
const ffTab = (cab, linhas, cls = "") => h("div", { className: "rolagem fftab " + cls }, h("table", {}, h("thead", {}, h("tr", {}, ...cab.map(c => h("th", { scope: "col" }, c)))), h("tbody", {}, ...linhas)));
function ffVerPainel() {
  const l = ffAtivas(), g = ffResumo(l).geral, semMes = l.filter(r => !r.mes && r.prioridade !== "SEM SALDO");
  const num = (rot, v, cor, f) => h("button", { type: "button", className: "fbnum " + (v ? cor : "neutro"), onclick: () => ffIrLista(f) }, h("b", {}, String(v)), h("small", {}, rot));
  const faixa = h("div", { className: "fffaixa" },
    num("vencidos", g.VENCIDO, "ruim", { prior: "VENCIDO" }), num("urgentes", g.URGENTE, "ruim", { prior: "URGENTE" }),
    num("em atenção", g["ATENÇÃO"], "atento", { prior: "ATENÇÃO" }), num("sem mês escolhido", semMes.length, "azul", { mesFiltro: "SEM" }),
    h("p", { className: "fftotais" }, h("b", {}, fbPlural(g.registros, "período", "períodos")), ` de ${fbPlural(new Set(l.map(r => ffNorm(r.nome))).size, "pessoa", "pessoas")} · ${ffNum(g.saldo)} dias de saldo`));
  return [faixa, ffBlocoAtencao(l), ffBlocoPend(l), ffBlocoMeses(l), ffBlocoEmpresas(l, g), ffBlocoSemFolha()].filter(Boolean);
}
// quem precisa de férias logo: vencido, urgente e atenção, do prazo mais curto ao mais longo
function ffBlocoAtencao(l) {
  const MAX = 12, lista = l.filter(r => ["VENCIDO", "URGENTE", "ATENÇÃO"].includes(r.prioridade)).sort((a, b) => a.diasLimite - b.diasLimite || a.nome.localeCompare(b.nome, "pt-BR"));
  const item = r => h("li", { className: FF_COR[r.prioridade] },
    h("div", { className: "ffquem" }, h("b", {}, r.nome), h("small", {}, `${r.empresa} · período ${br(r.aqInicio)} a ${br(r.aqFim)}`)),
    h("div", { className: "ffprazo" }, ffSelo(r.prioridade), h("small", {}, `começar até ${br(r.limite)} · ${ffPrazo(r.diasLimite)}`)),
    h("div", { className: "ffferias" }, r.inicio ? h("span", {}, `Férias ${br(r.inicio)}${r.fim ? " a " + br(r.fim) : ""}`) : r.mes ? h("span", {}, "Mês: " + ffMesTexto(r.mes)) : h("span", { className: "ffsemdata" }, "Sem data marcada"),
      h("small", {}, `saldo ${ffNum(r.restantes)} dias${r.status ? " · " + r.status : ""}`)),
    fbBotao(r.inicio ? "Ver" : "Programar", () => ffJanela(r), r.inicio ? "sec" : ""));
  const corpo = lista.length ? [h("ul", { className: "ffatencao" }, ...lista.slice(0, MAX).map(item)),
    lista.length > MAX ? fbBotao(`Ver todos os ${lista.length}`, () => ffIrLista({ ordem: "urgencia", prior: "" })) : ""]
    : [h("p", { className: "ffok" }, "Ninguém com o prazo de férias perto do limite.")];
  return h("section", { className: "ffbloco ffprincipal" }, h("div", { className: "fftit" }, h("h3", {}, "Precisa de atenção"), h("small", { className: "dica" }, `do prazo mais curto ao mais longo · urgente: até ${FF_URGENTE} dias do limite; atenção: até ${FF_ATENCAO}`)), ...corpo);
}
function ffBlocoPend(l) {
  const p = l.filter(r => r.conferencia !== "OK").sort((a, b) => ffCmpEmp(a.empresa, b.empresa) || a.nome.localeCompare(b.nome, "pt-BR"));
  if (!p.length) return null;
  return ffBloco(`Conferir (${p.length})`, h("small", { className: "dica" }, "as mesmas checagens da coluna Conferência da planilha"),
    h("ul", { className: "ffpend" }, ...p.map(r => h("li", {}, h("div", { className: "ffquem" }, h("b", {}, r.nome), h("small", {}, `${r.empresa} · período ${br(r.aqInicio)}`)),
      h("span", { className: "ffproblema" }, FF_CONF_TXT[r.conferencia] || r.conferencia), fbBotao("Corrigir", () => ffJanela(r))))));
}
// próximos 12 meses a partir do mês atual, pelo mês escolhido
function ffBlocoMeses(l) {
  const [a0, m0] = hoje.split("-").map(Number), meses = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(a0, m0 - 1 + i, 1)); return d.toISOString().slice(0, 10); });
  const emps = [...new Set(l.map(r => r.empresa))].sort(ffCmpEmp), conta = (e, m) => l.filter(r => r.mes === m && (!e || r.empresa === e)).length;
  const total = meses.reduce((s, m) => s + conta("", m), 0);
  const titulo = `Férias por mês · ${ffMesTexto(meses[0])} a ${ffMesTexto(meses[11])}`;
  if (!total) return ffBloco(titulo, null, h("p", { className: "dica" }, "Nenhuma férias com mês escolhido nos próximos 12 meses."));
  const max = Math.max(1, ...emps.flatMap(e => meses.map(m => conta(e, m))));
  const cel = (n, m, e) => (n ? h("td", { className: "ffcalor ffclic", style: `--a:${0.15 + 0.85 * Math.min(1, n / max)};color:${n / max > 0.5 ? "#fff" : "#123f73"}`, title: `${n} em ${ffMesTexto(m)}`,
    tabIndex: 0, onclick: () => ffIrLista({ empresa: e, mesFiltro: m }), onkeydown: ev => { if (ev.key === "Enter") ffIrLista({ empresa: e, mesFiltro: m }); } }, String(n)) : h("td", {}, ffTraco(0)));
  const rot = m => FF_MESES[+m.slice(5, 7) - 1].slice(0, 3) + "/" + m.slice(2, 4);
  return ffBloco(titulo, null, ffTab(["Empresa", ...meses.map(rot), "Total"],
    [...emps.map(e => h("tr", {}, h("td", {}, h("b", {}, e)), ...meses.map(m => cel(conta(e, m), m, e)), h("td", {}, h("b", {}, String(meses.reduce((s, m) => s + conta(e, m), 0)))))),
      h("tr", { className: "fftotal" }, h("td", {}, "Total"), ...meses.map(m => h("td", {}, ffTraco(conta("", m)))), h("td", {}, String(total)))], "ffmeses"));
}
function ffBlocoEmpresas(l, g) {
  const R = ffResumo(l), f = e => ({ empresa: e });
  const lin = e => h("tr", { className: "ffclic", tabIndex: 0, onclick: () => ffIrLista(f(e.empresa)), onkeydown: ev => { if (ev.key === "Enter") ffIrLista(f(e.empresa)); } },
    h("td", {}, h("b", {}, e.empresa)), ...[e.registros, e.saldo, e.VENCIDO, e.URGENTE, e["ATENÇÃO"], e.comMes].map(v => h("td", {}, ffTraco(v))));
  return ffBloco("Por empresa", h("small", { className: "dica" }, "toque na empresa para ver os períodos"),
    ffTab(["Empresa", "Períodos", "Dias de saldo", "Vencidos", "Urgentes", "Atenção", "Mês escolhido"],
      [...R.empresas.map(lin), h("tr", { className: "fftotal" }, ...["Total", g.registros, ffNum(g.saldo), g.VENCIDO, g.URGENTE, g["ATENÇÃO"], g.comMes].map(c => h("td", {}, String(c))))]));
}
function ffBlocoSemFolha() {
  const sem = ffSemFolha();
  if (!sem.length) return null;
  return h("details", { className: "ffbloco ffsem" }, h("summary", {}, h("b", {}, `CLT ativos sem período na folha (${sem.length})`), h("small", {}, " · aparecem aqui até a próxima importação da planilha")),
    ffTab(["Empresa", "Nome", "Admissão", "Período atual (pela admissão)"], sem.map(p => h("tr", {}, h("td", {}, p.empresa), h("td", {}, p.nome), h("td", {}, p.admissao ? br(p.admissao) : "sem admissão"),
      h("td", {}, p.aqInicio ? `${br(p.aqInicio)} a ${br(p.aqFim)}` : "—")))));
}

// ---- LISTA ----
function ffFiltradas() {
  const b = ffNorm(ffF.busca);
  const l = ffTodas().filter(r => (ffF.sairam || r.ativo) && (!ffF.empresa || r.empresa === ffF.empresa) && (!ffF.prior || r.prioridade === ffF.prior)
    && (!ffF.status || (ffF.status === "SEM" ? !r.status : r.status === ffF.status)) && (!ffF.conf || (ffF.conf === "PEND" ? r.conferencia !== "OK" : r.conferencia === ffF.conf))
    && (!ffF.mesFiltro || (ffF.mesFiltro === "SEM" ? !r.mes && r.prioridade !== "SEM SALDO" : r.mes === ffF.mesFiltro)) && (!b || ffNorm([r.nome, r.nomeFolha, r.matricula, r.obs].join(" ")).includes(b)));
  const porNome = (a, c) => ffCmpEmp(a.empresa, c.empresa) || a.nome.localeCompare(c.nome, "pt-BR") || a.aqInicio.localeCompare(c.aqInicio);
  return ffF.ordem === "urgencia" ? l.sort((a, c) => FF_PRIOR.indexOf(a.prioridade) - FF_PRIOR.indexOf(c.prioridade) || (a.diasLimite ?? 1e9) - (c.diasLimite ?? 1e9) || porNome(a, c)) : l.sort(porNome);
}
const FF_TAB = [["Empresa", r => r.empresa], ["Matr.", r => r.matricula], ["Funcionário", r => h("b", {}, r.nome)], ["Admissão", r => (r.admissao ? br(r.admissao) : "")],
  ["Período aquisitivo", r => `${br(r.aqInicio)} a ${br(r.aqFim)}`], ["Direito", r => ffNum(r.direito)], ["Gozados", r => ffNum(r.gozados)], ["Restantes", r => h("b", {}, ffNum(r.restantes))],
  ["Faltas", r => ffNum(r.faltas)], ["Limite p/ gozo", r => (r.limite ? br(r.limite) : "")], ["Dias p/ limite", r => (r.diasLimite == null ? "" : String(r.diasLimite))], ["Prioridade", r => ffSelo(r.prioridade)],
  ["Mês", r => ffMesTexto(r.mes)], ["Início", r => (r.inicio ? br(r.inicio) : "")], ["Fim", r => (r.fim ? br(r.fim) : "")], ["Dias", r => ffNum(r.programados)], ["Status", r => r.status],
  ["Abono", r => (r.abono == null ? "" : r.abono ? "Sim" : "Não")], ["Observação", r => r.obs], ["Conferência", r => ffConfSelo(r.conferencia)]];
function ffVerLista() {
  const emps = [...new Set(ffTodas().map(r => r.empresa))].sort(ffCmpEmp);
  const muda = (k, v) => { ffF = { ...ffF, [k]: v }; fbDesenhar(); };
  const chips = h("div", { className: "ffchips", role: "group", "aria-label": "Empresa" }, ...["", ...emps].map(e =>
    h("button", { type: "button", className: ffF.empresa === e ? "" : "sec", "aria-pressed": ffF.empresa === e, onclick: () => muda("empresa", e) }, e || "Todas")));
  const sel = (k, rot, ops) => h("select", { "aria-label": rot, onchange: e => muda(k, e.target.value) }, ...ops.map(([v, t]) => h("option", { value: v, selected: ffF[k] === v }, t)));
  const busca = h("input", { type: "search", id: "ffbusca", placeholder: "Buscar nome, matrícula ou observação", value: ffF.busca, "aria-label": "Buscar" });
  busca.oninput = () => { ffF.busca = busca.value; const t = $("#fftabela"); if (t) t.replaceWith(ffTabela()); };
  const filtros = h("div", { className: "cxfiltros fffiltros" },
    sel("prior", "Prioridade", [["", "Todas as prioridades"], ...FF_PRIOR.map(p => [p, p])]),
    sel("status", "Status", [["", "Todos os status"], ["SEM", "Sem status"], ...FF_STATUS.map(s => [s, s])]),
    sel("conf", "Conferência", [["", "Conferência: todas"], ["PEND", "Só com pendência"], ...FF_CONF.map(c => [c, FF_CONF_TXT[c]])]),
    sel("ordem", "Ordem", [["empresa", "Ordem: empresa e nome"], ["urgencia", "Ordem: mais urgente primeiro"]]),
    busca, h("label", { className: "ffchk" }, h("input", { type: "checkbox", checked: ffF.sairam, onchange: e => muda("sairam", e.target.checked) }), " Mostrar quem saiu"));
  const mesF = ffF.mesFiltro ? h("p", { className: "dica" }, ffF.mesFiltro === "SEM" ? "Mostrando só quem tem saldo e ainda não tem mês escolhido. " : `Mostrando só o mês ${ffMesTexto(ffF.mesFiltro)}. `, fbBotao("Tirar filtro do mês", () => muda("mesFiltro", ""))) : "";
  return [chips, filtros, mesF, ffTabela()];
}
function ffTabela() {
  const l = ffFiltradas();
  const linha = r => h("tr", { className: "ffclic " + (FF_COR[r.prioridade] || "") + (r.ativo ? "" : " ffsaiu"), tabIndex: 0, title: "Abrir " + r.nome,
    onclick: () => ffJanela(r), onkeydown: e => { if (e.key === "Enter") ffJanela(r); } }, ...FF_TAB.map(([rot, f]) => h("td", { "data-r": rot }, f(r))));
  return h("div", { id: "fftabela" }, h("p", { className: "dica ffconta" }, `${fbPlural(l.length, "período", "períodos")} · ${ffNum(l.reduce((s, r) => s + (Number(r.restantes) || 0), 0))} dias restantes · toque na linha para editar`),
    l.length ? h("div", { className: "rolagem fflista" }, h("table", {}, h("thead", {}, h("tr", {}, ...FF_TAB.map(([rot]) => h("th", {}, rot)))), h("tbody", {}, ...l.map(linha))))
      : h("div", { className: "fbvazio" }, "Nenhum período com esses filtros."));
}

