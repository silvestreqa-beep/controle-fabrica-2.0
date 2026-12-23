// SEGURANÇA DO TRABALHO: equipamentos e controles que o técnico cria (com o aviso de cada um) e entregas de EPI (ficha da NR-06).
// Contas puras no começo (rodam no Node); telas e janelas depois. Usa o que está em seguranca.js e seguranca-janela.js.

// sugestões para começar: [item, categoria, a cada quantos dias, avisar quantos dias antes, de onde vem o prazo]
const SEG_CTRL_SUG = [
  ["Extintor · inspeção visual", "Extintores", 30, 5, "NBR 12962: inspeção mensal"],
  ["Extintor · manutenção e recarga", "Extintores", 365, 30, "NBR 12962: manutenção de 2º nível anual"],
  ["Extintor · teste hidrostático", "Extintores", 1825, 60, "NBR 12962: a cada 5 anos"],
  ["Hidrante e mangueira · inspeção", "Combate a incêndio", 180, 15, "NBR 12779: inspeção semestral"],
  ["Iluminação de emergência · teste", "Combate a incêndio", 30, 5, "NBR 10898: teste mensal"],
  ["Ponte rolante · laudo de inspeção", "Içamento", 365, 30, "NR-11/NR-12: manutenção conforme o fabricante; no mercado, laudo anual com ART"],
  ["Talha e guincho · laudo de inspeção", "Içamento", 365, 30, "NR-11/NR-12: manutenção conforme o fabricante; no mercado, laudo anual com ART"],
  ["Cintas, cabos de aço, ganchos e manilhas · inspeção", "Içamento", 90, 10, "NR-11: inspeção permanente pelo operador; no mercado, inspeção técnica mensal ou trimestral"],
  ["Cinto paraquedista e talabarte · inspeção periódica", "Trabalho em altura", 365, 30, "NR-35 (35.6): no máximo a cada 12 meses (ou menos, pelo fabricante), além da inspeção antes de cada uso"],
  ["Linha de vida · inspeção", "Trabalho em altura", 365, 30, "NR-35 e projeto do sistema"],
  ["Escadas portáteis · inspeção", "Trabalho em altura", 90, 10, "NR-35, Anexo III (desde 01/2026): antes do uso e periódica"],
  ["Andaime · inspeção", "Trabalho em altura", 30, 5, "NR-18 (18.12): inspeção antes de iniciar o trabalho; a periódica fica a critério do PGR"],
  ["Compressor / vaso de pressão · inspeção externa", "Vasos de pressão", 365, 60, "NR-13: categoria I 1 ano, II 2, III 3, IV 4 e V 5 anos (sem SPIE); ajuste pela categoria"],
  ["Para-raios (SPDA) · inspeção visual", "Instalações", 365, 30, "NBR 5419-3: inspeção visual anual"],
  ["Para-raios (SPDA) · inspeção completa e medições", "Instalações", 1095, 60, "NBR 5419-3: a cada 3 anos na indústria comum (1 ano com inflamáveis ou corrosão severa)"],
  ["Prontuário das instalações elétricas · revisão", "Instalações", 365, 30, "NR-10 (10.2.4): sem prazo, manter sempre atualizado; obrigatório acima de 75 kW"],
  ["Caixa de primeiros socorros · conferência", "Primeiros socorros", 30, 5, "rotina interna"],
  ["Chuveiro e lava-olhos · teste", "Primeiros socorros", 7, 2, "rotina interna (fabricante)"],
];
// EPIs comuns na fábrica, com a troca prevista em dias. A NR-06 não fixa vida útil: são referências de mercado para cimento e concreto
// (pesquisa de 12/2026); vale o manual do fabricante, e troca na hora se danificar. 0 = sem troca prevista.
const SEG_EPI_SUG = [["Capacete (casco)", 1825], ["Carneira do capacete", 365], ["Jugular do capacete", 365], ["Botina de segurança", 180], ["Luva de vaqueta", 15], ["Luva de raspa", 15], ["Luva nitrílica", 7],
  ["Luva de PVC", 7], ["Protetor auricular de inserção (plug de silicone)", 90], ["Protetor auricular de espuma", 1], ["Protetor auricular tipo concha", 365], ["Óculos de proteção", 180],
  ["Máscara PFF2", 1], ["Respirador semifacial", 365], ["Filtro do respirador", 30], ["Cinto paraquedista", 1825], ["Talabarte com absorvedor", 1825], ["Avental de raspa", 60], ["Avental de PVC", 30],
  ["Perneira", 60], ["Mangote de raspa", 60], ["Protetor facial", 365], ["Uniforme", 180], ["Protetor solar", 30]];
const SEG_EPI_MOTIVOS = ["Admissão", "Troca por desgaste", "Troca prevista", "Perda", "Dano", "Mudança de função"];

// o controle entra em alerta só quando faltam "aviso" dias ou menos (o técnico escolhe em cada item)
const segSitAviso = (dias, aviso) => (dias == null ? "SEM VENCIMENTO" : dias < 0 ? "VENCIDO" : dias > aviso ? "EM DIA" : dias <= SEG_URGENTE ? "VENCE EM 15 DIAS" : dias <= SEG_ALERTA ? "VENCE EM 30 DIAS" : "VENCE EM BREVE");
// um item = categoria + nome + identificação; a inspeção mais recente vale, as anteriores ficam como histórico
const segCtrlChave = c => [c.categoria, c.item, c.identificacao].map(segNorm).join("|");
function segCtrlCalc(ctrls, hoje) {
  const ult = segUltimos(ctrls, segCtrlChave, c => c.ultima || c.vencimento);
  return ctrls.map(c => { const dias = c.vencimento ? segDias(hoje, c.vencimento) : null, situacao = ult.get(segCtrlChave(c)) !== c ? "HISTÓRICO" : segSitAviso(dias, c.aviso || SEG_ALERTA);
    return { ...c, dias, situacao, vigente: situacao !== "HISTÓRICO" }; });
}
// EPI: vale a entrega mais recente de cada pessoa + EPI que não foi devolvida; quem foi desligado aparece para recolher
function segEpiCalc(epis, efetivo, hoje) {
  const desl = new Set(efetivo.filter(p => !p.ativo).map(p => segNorm(p.nome))), ch = e => segNorm(e.nome) + "|" + segNorm(e.epi), ult = segUltimos(epis, ch, e => e.entregue);
  return epis.map(e => { const dias = e.troca ? segDias(hoje, e.troca) : null;
    const situacao = e.devolvido || ult.get(ch(e)) !== e ? "HISTÓRICO" : desl.has(segNorm(e.nome)) ? "DESLIGADO" : segSituacao(dias);
    return { ...e, dias, situacao, vigente: situacao !== "HISTÓRICO", caVencido: !!(e.caValidade && e.caValidade < e.entregue) }; });
}

if (typeof module !== "undefined") module.exports = { segSitAviso, segCtrlCalc, segEpiCalc, SEG_CTRL_SUG, SEG_EPI_SUG };

// ---------------------------------------------------------------- TELA ----------------------------------------------------------------
var segCt = { cat: "", sit: "", busca: "", hist: false }, segEp = { epi: "", sit: "", busca: "", hist: false, desl: false };
const segCtrls = () => (segDados ? segCtrlCalc(segDados.controles || [], hoje) : []);
const segEpis = () => (segDados ? segEpiCalc(segDados.epis || [], segDados.efetivo, hoje) : []);
const segPrazoTroca = d => (d == null ? "sem troca prevista" : d < 0 ? `troca atrasada há ${-d} ${-d === 1 ? "dia" : "dias"}` : d === 0 ? "trocar hoje" : `trocar em ${d} ${d === 1 ? "dia" : "dias"}`);
const segBate = (sit, f) => !f || (f === "ALERTAS" ? SEG_ALERTAS.includes(sit) : sit === f);
const segOrdem = (a, b) => (a.dias ?? 1e9) - (b.dias ?? 1e9);
const segSelSit = (valor, muda) => h("select", { "aria-label": "Situação", onchange: e => muda(e.target.value) },
  ...[["", "Todas as situações"], ["ALERTAS", "Só vencidos e vencendo"], ...SEG_SIT.filter(s => s !== "HISTÓRICO" && s !== "AGENDADO").map(s => [s, s.charAt(0) + s.slice(1).toLowerCase()])].map(([v, t]) => h("option", { value: v, selected: valor === v }, t)));
// ORDENAR: clique no título da coluna (1º crescente, 2º decrescente, 3º volta ao normal). A exportação e a impressão saem na mesma ordem.
// coluna = [título, conteúdo, chave de ordem opcional]; sem chave, ordena pelo texto (datas dd/mm/aaaa viram aaaammdd). Vazios sempre no fim.
var segOrd = {};
function segOrdenada(id, cols, l) {
  const o = segOrd[id]; if (!o || !cols[o.i]) return l;
  const [, f, k] = cols[o.i], vazio = v => v == null || v === "";
  const texto = v => (v == null ? "" : Array.isArray(v) ? v.map(texto).join("") : typeof v === "object" ? v.textContent || "" : String(v));
  const chave = x => { if (k) return k(x); const s = texto(f(x)).trim(), d = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return d ? d[3] + d[2] + d[1] : s; };
  const cmp = (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR", { numeric: true }));
  return l.map(x => [chave(x), x]).sort((a, b) => (vazio(a[0]) ? (vazio(b[0]) ? 0 : 1) : vazio(b[0]) ? -1 : cmp(a[0], b[0]) * o.d)).map(p => p[1]);
}
const segOrdenar = (id, i) => { const o = segOrd[id]; segOrd = { ...segOrd, [id]: !o || o.i !== i ? { i, d: 1 } : o.d === 1 ? { i, d: -1 } : null }; segDesenhar(); };
// no celular a tabela vira cartões (sem títulos): a ordem é escolhida numa lista
const segOrdSel = (id, cols) => { const o = segOrd[id];
  return h("label", { className: "segordsel" }, "Ordenar por ", h("select", { onchange: e => { const [i, d] = e.target.value.split(":").map(Number); segOrd = { ...segOrd, [id]: e.target.value ? { i, d } : null }; segDesenhar(); } },
    h("option", { value: "" }, "padrão"), ...cols.flatMap(([r], i) => [h("option", { value: i + ":1", selected: o?.i === i && o.d === 1 }, r + " (A→Z, 0→9)"), h("option", { value: i + ":-1", selected: o?.i === i && o.d === -1 }, r + " (Z→A, 9→0)")]))); };
// tabela clicável comum a todas as abas
function segLista(id, cls, cols, l, abrir, vazio) {
  if (!l.length) return h("div", { id, className: "fbvazio" }, vazio);
  const o = segOrd[id], seta = i => (o?.i === i ? (o.d === 1 ? " ▲" : " ▼") : "");
  return h("div", {}, segOrdSel(id, cols), h("div", { id, className: "rolagem fflista " + cls }, h("table", {},
    h("thead", {}, h("tr", {}, ...cols.map((c, i) => h("th", { "aria-sort": o?.i === i ? (o.d === 1 ? "ascending" : "descending") : "none" },
      h("button", { type: "button", className: "segord", title: "Ordenar por " + c[0], onclick: () => segOrdenar(id, i) }, c[0], h("span", { "aria-hidden": "true" }, seta(i))))))),
    h("tbody", {}, ...segOrdenada(id, cols, l).map(x => h("tr", { className: "ffclic " + (SEG_COR[x.situacao] || "") + (x.vigente ? "" : " ffsaiu"), tabIndex: 0, onclick: () => abrir(x), onkeydown: e => { if (e.key === "Enter") abrir(x); } },
      ...cols.map(([r, f]) => h("td", { "data-r": r }, f(x)))))))));
}
// IMPRIMIR em vários tamanhos: a janela traz a escolha do papel; a última escolha de cada tipo de impressão fica guardada neste aparelho
const SEG_PAPEIS = [["A4 landscape", "A4 deitado"], ["A4 portrait", "A4 em pé"], ["A3 landscape", "A3 deitado"], ["A3 portrait", "A3 em pé"], ["A5 portrait", "A5 em pé"],
  ["letter landscape", "Carta deitado"], ["letter portrait", "Carta em pé"], ["legal landscape", "Ofício deitado"], ["legal portrait", "Ofício em pé"]];
function segImprimir(tipo, titulo, padrao, margem, css, corpo) {
  const w = window.open("", "_blank"); if (!w) return aviso("O navegador bloqueou a janela de impressão. Permita janelas para este site.", true);
  let papel = padrao; try { papel = localStorage.getItem("seg:papel:" + tipo) || padrao; } catch (e) { /* sem localStorage: usa o padrão */ }
  if (!SEG_PAPEIS.some(p => p[0] === papel)) papel = padrao;
  const x = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><title>${x(titulo)}</title><style id="pg">@page{size:${papel};margin:${margem}}</style><style>
.bar{padding:8px;background:#eef2f6;border-bottom:1px solid #ccd;font:13px Arial;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.bar button,.bar select{font:600 13px Arial;padding:6px 10px}@media print{.bar{display:none}}${css}</style>
<div class="bar"><button onclick="print()">Imprimir / Salvar PDF</button><label>Papel <select id="papel">${SEG_PAPEIS.map(([v, t]) => `<option value="${v}"${v === papel ? " selected" : ""}>${t}</option>`).join("")}</select></label>
<span>no diálogo, escolha o mesmo papel; "Salvar como PDF" guarda o arquivo</span></div>${corpo}
<script>document.getElementById("papel").onchange=function(){document.getElementById("pg").textContent="@page{size:"+this.value+";margin:${margem}}";document.body.dataset.papel=this.value;try{localStorage.setItem("seg:papel:${tipo}",this.value)}catch(e){}};document.body.dataset.papel="${papel}"</script>`);
  w.document.close();
}

// linha de equipamento ou EPI no bloco "Precisa de atenção" do painel
function segAtencaoItem(r) {
  const venc = r.ctl ? r.vencimento : r.troca;
  return h("li", { className: SEG_COR[r.situacao] },
    h("div", { className: "ffquem" }, h("b", {}, r.ctl ? r.item : r.nome), h("small", {}, r.ctl ? ["Equipamento", r.categoria, r.identificacao].filter(Boolean).join(" · ") : segFuncao(r.nome) || "EPI")),
    h("div", { className: "ffprazo" }, segSelo(r.situacao), h("small", {}, `${r.ctl ? "próxima" : "troca"} ${br(venc)} · ${(r.ep ? segPrazoTroca(r.dias) : segPrazo(r.dias))}`)),
    h("div", { className: "ffferias" }, h("span", {}, r.ctl ? "Inspeção / manutenção" : "Trocar o EPI · " + r.epi), h("small", { className: "ffsemdata" }, r.ctl ? `aviso ${r.aviso} dias antes` : r.ca ? "CA " + r.ca : "sem CA")),
    segEdita() ? fbBotao(r.ctl ? "Registrar nova" : "Trocar", () => (r.ctl ? segJanelaCtrl({ ...r, id: undefined, ultima: hoje, vencimento: r.periodicidade ? segVence(hoje, r.periodicidade) : "", obs: "", por: "" })
      : segJanelaEpi({ nome: r.nome, epi: r.epi, ca: r.ca, caValidade: r.caValidade, quantidade: r.quantidade, motivo: "Troca prevista" })), "") : fbBotao("Ver", () => (r.ctl ? segJanelaCtrl(r) : segJanelaEpi(r))));
}

// ---- EQUIPAMENTOS E CONTROLES ----
function segCtrlFiltrados() {
  const b = segNorm(segCt.busca);
  return segCtrls().filter(c => (segCt.hist || c.vigente) && (!segCt.cat || c.categoria === segCt.cat) && segBate(c.situacao, segCt.sit)
    && (!b || segNorm([c.item, c.categoria, c.identificacao, c.local, c.responsavel, c.obs].join(" ")).includes(b))).sort((a, c) => segOrdem(a, c) || a.item.localeCompare(c.item, "pt-BR"));
}
const SEG_CT_TAB = [["Item", c => h("b", {}, c.item)], ["Categoria", c => c.categoria], ["Identificação", c => c.identificacao], ["Local", c => c.local], ["Última", c => (c.ultima ? br(c.ultima) : "")],
  ["Próxima", c => (c.vencimento ? br(c.vencimento) : "")], ["Prazo", c => (c.vigente ? segPrazo(c.dias) : "substituído"), c => (c.vigente ? c.dias : null)], ["Situação", c => segSelo(c.situacao)], ["Avisar", c => `${c.aviso} dias antes`, c => c.aviso], ["Responsável", c => c.responsavel]];
function segVerControles() {
  const barra = segBarra(null, fbBotao("+ Novo controle", () => segJanelaCtrl({}), ""));
  const sugs = segEdita() ? h("div", { className: "ffchips segsug" }, ...SEG_CTRL_SUG.map(s => fbBotao(s[0], () => segJanelaCtrl({ item: s[0], categoria: s[1], periodicidade: s[2], aviso: s[3] })))) : "";
  if (!(segDados.controles || []).length) return [barra, h("div", { className: "fbvazio" }, h("b", {}, "Nenhum equipamento ou controle cadastrado ainda."),
    h("p", {}, "Crie um controle para tudo o que tem prazo: extintores, talhas, cintos, compressores, andaimes, caixa de primeiros socorros... Cada um avisa com a antecedência que você escolher." + (segEdita() ? " Toque num exemplo para começar:" : "")), sugs)];
  const muda = (k, v) => { segCt = { ...segCt, [k]: v }; segDesenhar(); };
  const cats = [...new Set(segCtrls().map(c => c.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const busca = h("input", { type: "search", id: "segctbusca", placeholder: "Buscar item, nº, local ou responsável", value: segCt.busca, "aria-label": "Buscar" });
  busca.oninput = () => { segCt.busca = busca.value; $("#segcttab")?.replaceWith(segCtTabela()); };
  const filtros = h("div", { className: "cxfiltros fffiltros" },
    h("select", { "aria-label": "Categoria", onchange: e => muda("cat", e.target.value) }, h("option", { value: "" }, "Todas as categorias"), ...cats.map(c => h("option", { value: c, selected: segCt.cat === c }, c))),
    segSelSit(segCt.sit, v => muda("sit", v)), busca,
    h("label", { className: "ffchk" }, h("input", { type: "checkbox", checked: segCt.hist, onchange: e => muda("hist", e.target.checked) }), " Mostrar inspeções antigas"));
  return [barra, filtros, segCtTabela(), h("p", { className: "dica" }, "Fez a inspeção, recarga ou manutenção? Abra o item e toque em \"Registrar nova\": a anterior vira histórico."),
    segEdita() ? h("details", { className: "ffdet" }, h("summary", {}, "Exemplos de controles para criar"), sugs) : ""];
}
const segCtTabela = () => { const l = segCtrlFiltrados(); return h("div", { id: "segcttab" }, h("p", { className: "dica ffconta" }, fbPlural(l.length, "item", "itens") + " · toque para abrir"),
  segLista("segctlista", "segctlista", SEG_CT_TAB, l, segJanelaCtrl, "Nenhum item com esses filtros.")); };

function segJanelaCtrl(c0) {
  const novo = !c0.id, c = { item: "", categoria: "", identificacao: "", local: "", ultima: "", periodicidade: "", vencimento: "", aviso: 30, responsavel: "", obs: "", ...c0 };
  const inp = (v, a = {}) => h("input", { value: v ?? "", autocomplete: "off", ...a });
  const item = inp(c.item, { list: "segctsug", maxLength: 120 }), cat = inp(c.categoria, { list: "segctcats", maxLength: 60 }), ident = inp(c.identificacao, { maxLength: 80, placeholder: "Ex.: EXT-07, nº de série" });
  const local = inp(c.local, { maxLength: 80, placeholder: "Ex.: galpão 2, pista de montagem" }), ultima = inp(c.ultima, { type: "date" }), per = inp(c.periodicidade, { type: "number", min: 1, max: 3650, inputMode: "numeric" });
  const venc = inp(c.vencimento, { type: "date" }), aviso = inp(c.aviso, { type: "number", min: 1, max: 365, inputMode: "numeric" }), resp = inp(c.responsavel, { maxLength: 120, placeholder: "Ex.: empresa de manutenção" });
  const obs = inp(c.obs, { maxLength: 300 }), resumo = h("div", { className: "ffresumo", "aria-live": "polite" });
  const valor = () => ({ ...c, item: item.value.trim().replace(/\s+/g, " "), categoria: cat.value.trim(), identificacao: ident.value.trim().toUpperCase(), local: local.value.trim(), ultima: ultima.value,
    periodicidade: +per.value || null, vencimento: venc.value, aviso: +aviso.value || 30, responsavel: resp.value.trim(), obs: obs.value.trim() });
  const pinta = () => { const v = valor(), d = v.vencimento ? segDias(hoje, v.vencimento) : null;
    resumo.replaceChildren(segSelo(segSitAviso(d, v.aviso)), h("span", {}, segPrazo(d)), h("span", {}, `alerta ${v.aviso} ${v.aviso === 1 ? "dia" : "dias"} antes`)); };
  const recalc = () => { if (ultima.value && +per.value > 0) venc.value = segVence(ultima.value, +per.value); pinta(); };
  ultima.oninput = recalc; per.oninput = recalc; [venc, aviso].forEach(e => e.addEventListener("input", pinta));
  item.oninput = () => { const s = SEG_CTRL_SUG.find(x => segNorm(x[0]) === segNorm(item.value)); if (s) { if (!cat.value) cat.value = s[1]; per.value = s[2]; aviso.value = s[3]; recalc(); } };
  const fonte = SEG_CTRL_SUG.find(x => segNorm(x[0]) === segNorm(c.item))?.[4];
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  const excluir = novo || !segEdita() ? "" : fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir o controle ${c.item}${c.identificacao ? " (" + c.identificacao + ")" : ""}${c.ultima ? " de " + br(c.ultima) : ""}? Isso não pode ser desfeito.`))) return;
    segGravar(erro, salvar, () => api("excluirSegControle", c.id), "Controle excluído.", fechar);
  });
  // nova inspeção: copia o item; a data da última vira a de hoje e a próxima é recalculada
  const nova = novo || !segEdita() ? "" : fbBotao("Registrar nova", () => { fechar(); segJanelaCtrl({ ...c, id: undefined, ultima: hoje, vencimento: c.periodicidade ? segVence(hoje, c.periodicidade) : "", obs: "", por: "" }); }, "");
  const cats = [...new Set([...SEG_CTRL_SUG.map(s => s[1]), ...(segDados.controles || []).map(x => x.categoria)].filter(Boolean))].sort();
  const fechar = fbJanela(novo ? "Novo controle" : c.item, resumo,
    h("div", { className: "ffform" }, ffCampo("Item", item, "o que precisa de controle"), ffCampo("Categoria", cat), ffCampo("Identificação", ident, "separa itens iguais"), ffCampo("Local", local),
      ffCampo("Última inspeção / recarga", ultima), ffCampo("Repetir a cada (dias)", per, "30 = mensal · 365 = anual"), ffCampo("Próxima", venc, "calculada; pode mudar"),
      ffCampo("Avisar (dias antes)", aviso, "quando começa o alerta"), ffCampo("Responsável", resp), ffCampo("Observação", obs)),
    fonte ? h("p", { className: "dica" }, "Prazo sugerido: " + fonte + ". Confira com o fabricante e o PGR.") : "",
    segDl("segctsug", SEG_CTRL_SUG.map(s => s[0])), segDl("segctcats", cats), c.por ? h("p", { className: "dica" }, `Última alteração: ${c.por}${c.em ? " em " + br(c.em.slice(0, 10)) : ""}`) : "", erro,
    h("div", { className: "barra fim" }, ...(segEdita() ? [salvar, nova, excluir] : []), fbBotao("Ficha de inspeção", () => segFichaInspecao(valor())), fbBotao(segEdita() ? "Cancelar" : "Fechar", () => fechar())));
  segSoLeitura([item, cat, ident, local, ultima, per, venc, aviso, resp, obs]);
  salvar.onclick = () => {
    const v = valor();
    if (v.item.length < 2) { erro.textContent = "Escreva o item a controlar."; return; }
    if (!v.ultima && !v.vencimento) { erro.textContent = "Informe a última inspeção ou a próxima data."; return; }
    if (v.ultima && v.vencimento && v.vencimento < v.ultima) { erro.textContent = "A próxima data está antes da última."; return; }
    if (v.ultima > hoje) { erro.textContent = "A última inspeção está no futuro."; return; }
    segGravar(erro, salvar, () => api("salvarSegControle", v), novo ? "Controle criado." : "Controle salvo.", fechar);
  };
  if (novo && !c.vencimento) recalc(); else pinta();
}

// ---- EPIs ----
function segEpiFiltrados() {
  const b = segNorm(segEp.busca);
  return segEpis().filter(e => (segEp.hist || e.vigente) && (segEp.desl || e.situacao !== "DESLIGADO") && (!segEp.epi || e.epi === segEp.epi) && segBate(e.situacao, segEp.sit)
    && (!b || segNorm([e.nome, e.epi, e.ca, e.motivo, e.obs, segFuncao(e.nome)].join(" ")).includes(b))).sort((a, c) => a.nome.localeCompare(c.nome, "pt-BR") || a.epi.localeCompare(c.epi, "pt-BR") || c.entregue.localeCompare(a.entregue));
}
const segCa = e => (e.ca ? h("span", {}, e.ca, e.caVencido ? h("small", { className: "segcavenc" }, " CA vencido na entrega") : "") : h("span", { className: "ffsemdata" }, "sem CA"));
const SEG_EP_TAB = [["Funcionário", e => h("b", {}, e.nome)], ["Função", e => segFuncao(e.nome)], ["EPI", e => e.epi], ["CA", segCa], ["Qtd.", e => String(e.quantidade), e => e.quantidade], ["Entregue", e => br(e.entregue)],
  ["Troca prevista", e => (e.troca ? br(e.troca) : "")], ["Prazo", e => (e.devolvido ? "devolvido em " + br(e.devolvido) : e.vigente ? (e.troca ? segPrazoTroca(e.dias) : "sem troca prevista") : "substituído"), e => (e.vigente && !e.devolvido ? e.dias : null)],
  ["Situação", e => segSelo(e.situacao)], ["Motivo", e => e.motivo]];
function segVerEpis() {
  const barra = segBarra(null, fbBotao("+ Entregar EPI", () => segJanelaEpi({}), ""));
  const muda = (k, v) => { segEp = { ...segEp, [k]: v }; segDesenhar(); };
  const epis = [...new Set(segEpis().map(e => e.epi))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const busca = h("input", { type: "search", id: "segepbusca", placeholder: "Buscar nome, EPI ou CA", value: segEp.busca, "aria-label": "Buscar" });
  busca.oninput = () => { segEp.busca = busca.value; $("#segeptab")?.replaceWith(segEpTabela()); };
  const chk = (k, t) => h("label", { className: "ffchk" }, h("input", { type: "checkbox", checked: segEp[k], onchange: e => muda(k, e.target.checked) }), " " + t);
  const filtros = h("div", { className: "cxfiltros fffiltros" },
    h("select", { "aria-label": "EPI", onchange: e => muda("epi", e.target.value) }, h("option", { value: "" }, "Todos os EPIs"), ...epis.map(x => h("option", { value: x, selected: segEp.epi === x }, x))),
    segSelSit(segEp.sit, v => muda("sit", v)), busca, chk("hist", "Mostrar devolvidos e substituídos"), chk("desl", "Mostrar desligados"));
  const semCa = segEpis().filter(e => e.vigente && e.situacao !== "DESLIGADO" && (!e.ca || e.caVencido)).length;
  return [barra, filtros, semCa ? h("p", { className: "dica segavisoca" }, `${fbPlural(semCa, "entrega em uso está", "entregas em uso estão")} sem CA ou com CA vencido na data da entrega. EPI com CA vencido só vale se foi comprado quando o CA ainda valia: guarde a nota fiscal.`) : "",
    segEpTabela(), h("p", { className: "dica" }, "A ficha de EPI de cada pessoa (para assinar) sai na ficha do funcionário, na aba Efetivo, ou pelo botão da janela da entrega.")];
}
const segEpTabela = () => { const l = segEpiFiltrados(); return h("div", { id: "segeptab" },
  h("p", { className: "dica ffconta" }, `${fbPlural(l.length, "entrega", "entregas")} de ${fbPlural(new Set(l.map(e => segNorm(e.nome))).size, "pessoa", "pessoas")} · toque para abrir`),
  segLista("segeplista", "segeplista", SEG_EP_TAB, l, segJanelaEpi, (segDados.epis || []).length ? "Nenhuma entrega com esses filtros." : "Nenhuma entrega de EPI lançada ainda. Toque em \"+ Entregar EPI\".")); };

function segJanelaEpi(e0) {
  const novo = !e0.id, e = { nome: "", epi: "", ca: "", caValidade: "", quantidade: 1, entregue: hoje, troca: "", devolvido: "", motivo: novo ? "Admissão" : "", obs: "", ...e0 };
  const inp = (v, a = {}) => h("input", { value: v ?? "", autocomplete: "off", ...a });
  const vida = n => SEG_EPI_SUG.find(x => segNorm(x[0]) === segNorm(n))?.[1] ?? "";
  const nome = inp(e.nome, { list: "segnomes", maxLength: 120 }), epi = inp(e.epi, { list: "segepisug", maxLength: 120 }), ca = inp(e.ca, { maxLength: 20, inputMode: "numeric", placeholder: "nº do CA" });
  const caVal = inp(e.caValidade, { type: "date" }), qtd = inp(e.quantidade, { type: "number", min: 1, max: 999, inputMode: "numeric" }), ent = inp(e.entregue, { type: "date" });
  const dias = inp(vida(e.epi), { type: "number", min: 0, max: 3650, inputMode: "numeric" }), troca = inp(e.troca, { type: "date" }), dev = inp(e.devolvido, { type: "date" });
  const mot = inp(e.motivo, { list: "segepmot", maxLength: 40 }), obs = inp(e.obs, { maxLength: 300, placeholder: "Ex.: tamanho, cor, marca" }), resumo = h("div", { className: "ffresumo", "aria-live": "polite" });
  const valor = () => ({ ...e, nome: nome.value.trim().replace(/\s+/g, " ").toUpperCase(), epi: epi.value.trim().replace(/\s+/g, " "), ca: ca.value.trim(), caValidade: caVal.value, quantidade: +qtd.value || 1,
    entregue: ent.value, troca: troca.value, devolvido: dev.value, motivo: mot.value.trim(), obs: obs.value.trim() });
  const pinta = () => { const v = valor(), d = v.troca ? segDias(hoje, v.troca) : null, f = segFuncao(v.nome);
    resumo.replaceChildren(segSelo(v.devolvido ? "HISTÓRICO" : segSituacao(d)), h("span", {}, v.devolvido ? "devolvido" : v.troca ? segPrazoTroca(d) : "sem troca prevista"),
      v.caValidade && v.entregue && v.caValidade < v.entregue ? h("span", { className: "segcavenc" }, "CA vencido na data da entrega") : "", h("span", {}, f ? "Função: " + f : v.nome.length > 2 ? "Fora do cadastro de Pessoas" : "")); };
  const recalc = () => { troca.value = ent.value && +dias.value > 0 ? segVence(ent.value, +dias.value) : ""; pinta(); };
  ent.oninput = recalc; dias.oninput = recalc; [nome, troca, dev, caVal].forEach(x => x.addEventListener("input", pinta));
  // ao escolher o EPI: troca prevista da lista e o último CA usado para esse EPI
  epi.oninput = () => { const ult = (segDados.epis || []).filter(x => segNorm(x.epi) === segNorm(epi.value) && x.ca).sort((a, b) => b.entregue.localeCompare(a.entregue))[0];
    if (ult && !ca.value) { ca.value = ult.ca; caVal.value = ult.caValidade || ""; }
    const v = vida(epi.value); if (v !== "") { dias.value = v; recalc(); } else pinta(); };
  const nomes = segDados.efetivo.filter(p => p.ativo).map(p => p.nome), sugs = [...new Set([...SEG_EPI_SUG.map(x => x[0]), ...(segDados.epis || []).map(x => x.epi)])];
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar"), outro = novo && segEdita() ? h("button", { type: "button", className: "sec" }, "Salvar e entregar outro") : "";
  const excluir = novo || !segEdita() ? "" : fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir a entrega de ${e.epi} para ${e.nome} em ${br(e.entregue)}? Isso não pode ser desfeito.`))) return;
    segGravar(erro, salvar, () => api("excluirSegEpi", e.id), "Entrega excluída.", fechar);
  });
  const trocar = novo || !segEdita() || e.devolvido ? "" : fbBotao("Trocar", () => { fechar(); segJanelaEpi({ nome: e.nome, epi: e.epi, ca: e.ca, caValidade: e.caValidade, quantidade: e.quantidade, motivo: "Troca por desgaste" }); }, "");
  const fechar = fbJanela(novo ? "Entregar EPI" : e.epi + " · " + e.nome, resumo,
    h("div", { className: "ffform" }, ffCampo("Funcionário", nome), ffCampo("EPI", epi, "escolha da lista ou escreva outro"), ffCampo("CA", ca, "Certificado de Aprovação · consulte em caepi.trabalho.gov.br"), ffCampo("Validade do CA", caVal),
      ffCampo("Quantidade", qtd), ffCampo("Data da entrega", ent), ffCampo("Trocar a cada (dias)", dias, "referência de mercado; 0 = sem troca prevista"), ffCampo("Troca prevista", troca, "calculada; pode mudar"),
      ffCampo("Motivo", mot), novo ? "" : ffCampo("Devolvido em", dev, "na troca ou no desligamento"), ffCampo("Observação", obs)),
    segDl("segnomes", nomes), segDl("segepisug", sugs), segDl("segepmot", SEG_EPI_MOTIVOS), e.por ? h("p", { className: "dica" }, `Última alteração: ${e.por}${e.em ? " em " + br(e.em.slice(0, 10)) : ""}`) : "", erro,
    h("div", { className: "barra fim" }, ...(segEdita() ? [salvar, outro, trocar, excluir] : []), e.nome ? fbBotao("Ficha de EPI", () => segFichaEpi(e.nome)) : "", fbBotao(segEdita() ? "Cancelar" : "Fechar", () => fechar())));
  segSoLeitura([nome, epi, ca, caVal, qtd, ent, dias, troca, dev, mot, obs]);
  const confere = () => {
    const v = valor();
    if (v.nome.length < 2 || v.epi.length < 2) return (erro.textContent = "Preencha o funcionário e o EPI."), null;
    if (!v.entregue) return (erro.textContent = "Informe a data da entrega."), null;
    if (v.entregue > hoje) return (erro.textContent = "A data da entrega está no futuro."), null;
    if (v.troca && v.troca < v.entregue) return (erro.textContent = "A troca prevista está antes da entrega."), null;
    if (v.devolvido && v.devolvido < v.entregue) return (erro.textContent = "A devolução está antes da entrega."), null;
    return v;
  };
  salvar.onclick = () => { const v = confere(); if (v) segGravar(erro, salvar, () => api("salvarSegEpi", v), novo ? "Entrega lançada." : "Entrega salva.", fechar); };
  // vários EPIs para a mesma pessoa (kit da admissão): grava e reabre com a pessoa, a data e o motivo
  if (outro) outro.onclick = async () => { const v = confere(); if (!v) return;
    await segGravar(erro, outro, () => api("salvarSegEpi", v), `${v.epi} entregue. Lance o próximo.`, fechar);
    if (!erro.textContent) segJanelaEpi({ nome: v.nome, entregue: v.entregue, motivo: v.motivo }); };
  if (novo && !e.troca) recalc(); else pinta();
}

// ficha de EPI para imprimir e assinar (NR-06: registro do fornecimento ao trabalhador)
function segFichaEpi(nome) {
  const p = segPessoa(nome) || { nome }, l = segEpis().filter(e => segNorm(e.nome) === segNorm(nome)).sort((a, b) => a.entregue.localeCompare(b.entregue));
  const x = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), m = segMes();
  segImprimir("fichaepi", "Ficha de EPI " + p.nome, "A4 portrait", "12mm", `*{box-sizing:border-box}body{margin:0;font:10px/1.35 Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:15px;margin:8px 0 2px;color:${m.cor}}
.dados{display:grid;grid-template-columns:2fr 1fr 1fr;gap:4px 12px;border:1px solid #bbb;padding:6px;margin:6px 0}.dados b{display:block;font-size:11px}
table{width:100%;border-collapse:collapse}th{background:${m.cor};color:#fff;text-align:left;padding:3px;font-size:9px}td{border:1px solid #bbb;padding:5px 3px;vertical-align:top}td.a{width:28%}tr{break-inside:avoid}
.termo{margin:8px 0;text-align:justify}.ass{display:flex;gap:30px;margin-top:28px}.ass div{flex:1;border-top:1px solid #111;text-align:center;padding-top:3px}`,
`<h1>Ficha de controle de entrega de EPI</h1>
<div class="dados"><div>Funcionário<b>${x(p.nome)}</b></div><div>Função<b>${x(p.funcao || "")}</b></div><div>Admissão<b>${p.admissao ? br(p.admissao) : ""}</b></div><div>Empresa<b>${x(p.empresa || "")}</b></div></div>
<p class="termo">Declaro que recebi os Equipamentos de Proteção Individual abaixo, gratuitamente, e que fui orientado sobre o uso correto, a guarda e a conservação. Comprometo-me a usá-los somente para a finalidade a que se destinam, a comunicar qualquer alteração que os torne impróprios e a devolvê-los na troca ou no desligamento (NR-06 e CLT, art. 158).</p>
<table><thead><tr><th>Data</th><th>EPI</th><th>CA</th><th>Qtd.</th><th>Motivo</th><th>Devolução</th><th>Assinatura do funcionário</th></tr></thead><tbody>
${l.map(e => `<tr><td>${br(e.entregue)}</td><td>${x(e.epi)}</td><td>${x(e.ca)}</td><td>${e.quantidade}</td><td>${x(e.motivo)}</td><td>${e.devolvido ? br(e.devolvido) : ""}</td><td class="a"></td></tr>`).join("")}
${'<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td class="a"></td></tr>'.repeat(l.length ? 4 : 14)}</tbody></table>
<div class="ass"><div>Assinatura do funcionário</div><div>Técnico de Segurança do Trabalho</div></div>
<p style="margin-top:10px;color:#555">Emitida em ${br(hoje)} · Controle Fábrica · ${x(VERSAO)}</p>`);
}
