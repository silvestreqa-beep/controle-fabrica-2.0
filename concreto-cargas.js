// CONCRETO › RECEBIDO: cada nota (caminhão) com traço, frete e uma ou mais aplicações, cada uma com seu centro de custo.
// Valores (R$/m³, total, economia do frete nosso) só para quem vê os preços do Financeiro.
// Contas puras no começo (testadas em concreto-cargas.teste.js); tela no fim. Banco: supabase/concreto_cargas.sql.

const CC_FRETE = { NOSSO: "Nosso (motorista, caminhão e diesel nossos)", FORNECEDOR: "Do fornecedor" };
// antes desta data os caminhões vieram da planilha, sem o caminhão da Frota (igual a supabase/concreto_cargas.sql)
const CC_INICIO = "2026-12-18";
const ccChave = c => c.data + "|" + c.fornecedorId + "|" + c.nota;
// linhas da mesma nota viram um caminhão
function ccNotas(cargas) {
  const m = new Map();
  for (const c of cargas) { const k = ccChave(c); if (!m.has(k)) m.set(k, { chave: k, data: c.data, nota: c.nota, fornecedorId: c.fornecedorId, produto: c.produto, codigo: c.codigo, frete: c.frete, veiculoId: c.veiculoId || "", placa: c.placa || "", motorista: c.motorista || "", linhas: [] }); m.get(k).linhas.push(c); }
  return [...m.values()].map(n => ({ ...n, volume: Math.round(n.linhas.reduce((s, l) => s + l.volume, 0) * 1000) / 1000, travada: n.linhas.some(l => l.boletimId) }))
    .sort((a, b) => (a.data === b.data ? a.nota.localeCompare(b.nota, "pt-BR", { numeric: true }) : a.data < b.data ? 1 : -1));
}
// m³ por campo (aplicação, traço...), maior primeiro
function ccSomar(cargas, campo) {
  const m = {};
  for (const c of cargas) m[c[campo]] = (m[c[campo]] || 0) + c.volume;
  return Object.entries(m).map(([nome, volume]) => ({ nome, volume: Math.round(volume * 1000) / 1000 })).sort((a, b) => b.volume - a.volume);
}
// para o gráfico do mês: cada linha vira um lançamento {DATA, VOLUME}, igual aos lançamentos antigos do total do dia
const ccParaDia = cargas => cargas.map(c => ({ ID: "cc" + c.id, DATA: c.data, VOLUME: c.volume }));

// resistência a partir do código do traço: "40B0" → "40 MPa"
const ccFck = cod => { const m = /^(\d+)\s*B/i.exec(String(cod || "")); return m ? m[1] + " MPa" : cod || "-"; };
// preço do traço no dia: o reajuste mais recente com vigência até a data (precos: [{fornecedorId, produto, preco, vigencia}])
function ccPrecoNaData(precos, fornecedorId, produto, data) {
  let melhor = null;
  for (const p of precos) if (p.fornecedorId === fornecedorId && p.produto === produto && p.vigencia <= data && (!melhor || p.vigencia > melhor.vigencia)) melhor = p;
  return melhor ? melhor.preco : null;
}
// valor cobrado (preço da tabela = com o caminhão do fornecedor) e valor real: frete nosso desconta descFrete por m³
function ccValores(volume, precoM3, frete, descFrete) {
  if (precoM3 == null) return null;
  const desc = frete === "NOSSO" ? descFrete || 0 : 0, r2 = v => Math.round(v * 100) / 100;
  return { precoM3, total: r2(precoM3 * volume), realM3: r2(precoM3 - desc), totalReal: r2((precoM3 - desc) * volume), economia: r2(desc * volume) };
}
if (typeof document !== "undefined" && document.getElementById("ccmes")) document.getElementById("ccmes").onchange = () => abrirRecebido();
if (typeof module !== "undefined") module.exports = { ccNotas, ccSomar, ccParaDia, ccFck, ccPrecoNaData, ccValores };

// ---- tela ----
let ccCargas = {}, ccCatalogo = null, ccFalta = false, ccObras = null, ccFrota = null, ccFin = null; // ccCargas: "aaaa-mm" -> lista; ccObras: [{ab, nome, etapas, ativa}]
const ccVePreco = () => admin() || financeiro() || administrativo(); // os mesmos que leem fin_precos no banco
const ccPode = () => admin() || coordenador() || encarregado();
const ccFornNome = id => (ccCatalogo || []).find(x => x.fornecedorId === id)?.fornecedor || "Fornecedor " + id;
const ccFim = mes => { const [a, m] = mes.split("-").map(Number); return mes + "-" + String(new Date(a, m, 0).getDate()).padStart(2, "0"); };
async function ccCarregar(mes, forcar) {
  if (!ccCatalogo || forcar) ccCatalogo = await api("getCatalogoConcreto");
  if (!ccFrota || forcar) ccFrota = await api("getFrotaConcreto").catch(() => ({ veiculos: [], motoristas: [] }));
  if (!ccObras) ccObras = await api("getObras").then(r => r.linhas.filter(o => o["ABREVIAÇÃO"]).map(o => ({ ab: String(o["ABREVIAÇÃO"]).toUpperCase(), nome: o.NOME || "", ativa: o.ATIVA !== "NÃO",
    etapas: Array.isArray(o.ETAPAS) ? o.ETAPAS : String(o.ETAPAS || "").split(";").map(e => e.trim()).filter(Boolean) }))).catch(() => []);
  if (ccVePreco() && (!ccFin || forcar)) ccFin = await api("getFinanceiro").catch(() => null);
  if (!ccCargas[mes] || forcar) { const r = await api("getCargasConcreto", mes + "-01", ccFim(mes)); ccFalta = r.faltaTabela; ccCargas[mes] = r.cargas; }
  return ccCargas[mes];
}

// aba RECEBIDO: caminhões do mês escolhido
async function abrirRecebido() {
  const mes = $("#ccmes").value || ($("#ccmes").value = $("#kmes").value || hoje.slice(0, 7));
  try { await ccCarregar(mes); } catch (x) { aviso(x.message, true); }
  $("#ccrec").replaceChildren(ccSecao(mes));
}
function ccSecao(mes) {
  const cargas = ccCargas[mes] || [], notas = ccNotas(cargas), m3 = v => fmtM3(v, 2) + " m³";
  const cab = h("div", { className: "fn" }, h("h3", {}, "Concreto recebido no mês"), h("span", { className: "dica" }, notas.length ? `${notas.length} nota(s) · ${m3(cargas.reduce((s, c) => s + c.volume, 0))}` : ""));
  if (ccFalta) return h("div", {}, cab, h("p", { className: "dica" }, "Caminhões ainda não ativados no servidor (supabase/concreto_cargas.sql)."));
  const barra = ccPode() ? h("div", { className: "barra" }, h("button", { type: "button", onclick: () => ccJanela(null) }, "+ Caminhão"),
    ccCatalogo && !ccCatalogo.length ? h("span", { className: "dica" }, "Nenhum fornecedor de concreto com traços. O Financeiro cadastra em Financeiro › Fornecedores.") : "") : "";
  const blocos = (t, lista) => lista.length ? h("div", { className: "ccsoma" }, h("b", {}, t), ...lista.map(x => h("span", {}, x.nome + " ", h("b", {}, m3(x.volume))))) : "";
  if (!notas.length) return h("div", { className: "ccsec" }, cab, barra, h("p", { className: "dica" }, "Nenhum caminhão lançado neste mês."));
  // uma linha por aplicação, na ordem da planilha (data e nota)
  const vp = ccVePreco() && ccFin, desc = id => (vp && ccFin.fornecedores.find(f => f.id === id)?.descFreteM3) || 0;
  const linhas = notas.slice().sort((a, b) => a.data === b.data ? a.nota.localeCompare(b.nota, "pt-BR", { numeric: true }) : a.data < b.data ? -1 : 1).flatMap(n => n.linhas.map((l, i) => ({ n, l, primeira: i === 0,
    v: vp ? ccValores(l.volume, ccPrecoNaData(ccFin.precos, n.fornecedorId, n.produto, n.data), n.frete, desc(n.fornecedorId)) : null })));
  const soma = k => linhas.reduce((s, x) => s + (x.v ? x.v[k] : 0), 0), semPreco = vp && linhas.some(x => !x.v);
  const colsV = vp ? ["Valor R$/m³", "Total", "Valor real R$/m³", "Total real"] : [];
  const lote = ccPode() || financeiro(), marcas = [];
  const cols = [...(lote ? [""] : []), "Data", "Nota", "FCK", "Aplicação", "Centro de custo", "m³", ...colsV, "Frete"], num = t => t === "m³" || colsV.includes(t);
  // centro de custo em lote: marca as linhas, escolhe o centro e aplica
  const nMarcadas = h("span", { className: "dica" }), centroLote = ccSelectCentro("");
  const contar = () => { const q = marcas.filter(c => c.checked).length; nMarcadas.textContent = q ? q + " linha(s) marcada(s)" : "Marque as linhas na tabela"; todas.checked = q === marcas.length; };
  const marca = (n, l) => { const c = h("input", { type: "checkbox", "aria-label": `Marcar ${n.nota} · ${l.aplicacao}`, onchange: contar }); c._id = l.id; c._travada = n.travada; marcas.push(c);
    return h("td", { className: "ccmarca", onclick: e => e.stopPropagation() }, c); };
  const todas = h("input", { type: "checkbox", "aria-label": "Marcar todas", onchange: () => { marcas.forEach(c => (c.checked = todas.checked)); contar(); } });
  const semCentro = h("button", { type: "button", className: "sec", onclick: () => { marcas.forEach(c => (c.checked = !linhas.find(x => x.l.id === c._id).l.centroCusto)); contar(); } }, "Marcar as sem centro");
  const aplicar = h("button", { type: "button", onclick: async () => {
    const ids = marcas.filter(c => c.checked && (!c._travada || financeiro())).map(c => c._id);
    if (!ids.length) return aviso("Marque ao menos uma linha (as que já estão num boletim só o Financeiro altera).", true);
    if (!centroLote.value && !(await confirmar(`Tirar o centro de custo de ${ids.length} linha(s)?`))) return;
    aplicar.disabled = true;
    try { await api("centroCustoConcreto", ids, centroLote.value); } catch (x) { aplicar.disabled = false; return; }
    aviso(`Centro de custo aplicado em ${ids.length} linha(s).`); delete ccCargas[mes]; abrirRecebido();
  } }, "Aplicar às marcadas");
  const barraLote = lote ? h("div", { className: "barra cclote" }, h("b", {}, "Centro de custo em lote:"), centroLote, aplicar, semCentro, nMarcadas) : "";
  const tabela = h("div", { className: "rolagem" }, h("table", { className: "medtab cctab" },
    h("thead", {}, h("tr", {}, ...cols.map((t, i) => h("th", { className: lote && i === 0 ? "ccmarca" : num(t) ? "num" : "" }, lote && i === 0 ? todas : t)))),
    h("tbody", {}, ...linhas.map(({ n, l, v, primeira }) => medLinha(() => ccJanela(n), ...(lote ? [marca(n, l)] : []), br(n.data), primeira ? h("b", {}, n.nota) : h("span", { className: "dica" }, n.nota),
      h("span", { title: n.produto }, ccFck(n.codigo)), l.aplicacao, l.centroCusto ? l.centroCusto : h("span", { className: "dica" }, "sem centro"),
      h("td", { className: "num" }, fmtM3(l.volume, 3)),
      ...(vp ? (v ? [brl(v.precoM3), brl(v.total), brl(v.realM3), brl(v.totalReal)] : ["sem preço", "", "", ""]).map(x => h("td", { className: "num" }, x)) : []),
      h("span", {}, n.frete === "NOSSO" ? "Nosso" + (n.placa ? " · " + n.placa : "") : "Fornecedor", n.travada ? " " : "", n.travada ? medSelo("no boletim", "pago") : "")))),
    h("tfoot", {}, h("tr", {}, h("td", { colSpan: lote ? 6 : 5 }, "Total do mês"), h("td", { className: "num" }, fmtM3(cargas.reduce((s, c) => s + c.volume, 0), 3)),
      ...(vp ? [h("td"), h("td", { className: "num" }, brl(soma("total"))), h("td"), h("td", { className: "num" }, brl(soma("totalReal")))] : []), h("td")))));
  const economia = vp ? h("div", { className: "ccsoma ccvalores" },
    h("span", {}, "Com o caminhão do fornecedor ", h("b", {}, brl(soma("total")))), h("span", {}, "Com o nosso caminhão ", h("b", {}, brl(soma("totalReal")))),
    h("span", {}, "Economia ", h("b", {}, brl(soma("economia")))), semPreco ? h("span", { className: "lgerro" }, "Há traço sem preço na data: cadastre em Financeiro › Fornecedores.") : "") : "";
  if (lote) contar();
  return h("div", { className: "ccsec" }, cab, barra, economia, blocos("Por centro de custo:", ccSomar(cargas.map(c => ({ ...c, centroCusto: c.centroCusto || "SEM CENTRO" })), "centroCusto")),
    blocos("Por traço:", ccSomar(cargas, "produto")), barraLote, tabela);
}

function ccSelectCentro(atual) {
  const opt = x => h("option", { value: x }, x), obras = ccObras || [];
  const grupo = o => h("optgroup", { label: o.ab }, opt(o.ab), ...o.etapas.map(e => opt(o.ab + " — " + e)));
  const s = h("select", { "aria-label": "Centro de custo" }, h("option", { value: "" }, "— centro de custo —"), ...obras.filter(o => o.ativa).map(grupo),
    ...(obras.some(o => !o.ativa) ? [h("optgroup", { label: "Obras encerradas" }, ...obras.filter(o => !o.ativa).flatMap(o => [o.ab, ...o.etapas.map(e => o.ab + " — " + e)]).map(opt))] : []));
  if (atual && ![...s.options].some(o => o.value === atual)) s.options[0].after(opt(atual)); // centro que saiu da lista
  s.value = atual || ""; return s;
}
// n: caminhão a editar (de ccNotas) ou null
function ccJanela(n) {
  const fr = ccFrota || { veiculos: [], motoristas: [] };
  const forns = [...new Map((ccCatalogo || []).map(x => [x.fornecedorId, x.fornecedor])).entries()];
  if (!forns.length) return aviso("Nenhum fornecedor de concreto com traços cadastrados. Peça ao Financeiro para cadastrar em Financeiro › Fornecedores.", true);
  if (n && n.travada && !financeiro()) return aviso("Este caminhão já está num boletim do Financeiro. Peça ao Financeiro para corrigir.", true);
  const ult = JSON.parse(localStorage.getItem("cf2:ccUlt") || "{}");
  const el = {
    data: h("input", { type: "date", value: n ? n.data : hoje, max: hoje }),
    forn: h("select", {}, ...forns.map(([id, nome]) => h("option", { value: id, selected: id === (n ? n.fornecedorId : ult.forn) }, nome))),
    nota: h("input", { maxLength: 30, inputMode: "numeric", value: n ? n.nota : "", placeholder: "Ex.: 4854", autocomplete: "off" }),
    traco: h("select", {}), frete: medSel(CC_FRETE, n ? n.frete : ult.frete || "NOSSO"), obs: h("input", { maxLength: 300, value: n ? n.linhas[0].obs : "" }),
    veic: h("select", {}, h("option", { value: "" }, "Escolha o caminhão"), ...fr.veiculos.map(v => h("option", { value: v.id, selected: v.id === (n ? n.veiculoId : ult.veic) }, [v.placa, v.nome].filter(Boolean).join(" · ")))),
    mot: h("input", { list: "ccmots", maxLength: 80, value: n ? n.motorista : "", placeholder: "Opcional", autocomplete: "off" }),
  };
  // caminhão antigo que saiu da Frota continua aparecendo na nota já lançada
  if (n && n.veiculoId && !fr.veiculos.some(v => v.id === n.veiculoId)) el.veic.append(h("option", { value: n.veiculoId, selected: true }, n.placa || "Caminhão fora da Frota"));
  const nosso = h("div", { className: "egcampos" }, finCampo("Caminhão (Frota)", el.veic, 1), finCampo("Motorista", el.mot),
    fr.veiculos.length ? "" : h("p", { className: "dica lgerro" }, "Nenhum caminhão ativo na Frota. Peça à Logística para cadastrar em Logística › Veículos."));
  const mostrarNosso = () => (nosso.hidden = el.frete.value !== "NOSSO");
  el.frete.addEventListener("change", mostrarNosso); mostrarNosso();
  const todas = Object.values(ccCargas).flat(), recentes = [...new Set(todas.map(c => c.aplicacao))];
  const motoristas = h("datalist", { id: "ccmots" }, ...fr.motoristas.map(v => h("option", { value: v })));
  const sugestoes = h("datalist", { id: "ccaplics" }, ...[...new Set([...recentes, ...(ccObras || []).filter(o => o.ativa).map(o => o.ab)])].sort((a, b) => a.localeCompare(b, "pt-BR")).map(v => h("option", { value: v })));
  const tracos = () => {
    const lista = ccCatalogo.filter(x => x.fornecedorId === Number(el.forn.value)), atual = n && Number(el.forn.value) === n.fornecedorId ? n.produto : ult.traco;
    el.traco.replaceChildren(...lista.map(x => h("option", { value: x.produto, selected: x.produto === atual }, (x.codigo ? x.codigo + " · " : "") + x.produto)));
  };
  el.forn.onchange = tracos; tracos();
  const linhas = h("div", { className: "ccaplics" }), total = h("p", { className: "dica" }), erro = h("div", { className: "lgerro", role: "alert" });
  const removidos = [];
  const somar = () => { const t = [...linhas.children].reduce((s, d) => s + (medNum(d._vol.value) || 0), 0); total.textContent = "Total da nota: " + fmtM3(t, 3) + " m³"; };
  const addLinha = l => {
    const ap = h("input", { list: "ccaplics", maxLength: 80, placeholder: "Obra ou uso", value: l ? l.aplicacao : "", "aria-label": "Aplicação", autocomplete: "off" });
    const vol = h("input", { inputMode: "decimal", placeholder: "m³", value: l ? String(l.volume).replace(".", ",") : "", "aria-label": "Volume em m³" });
    const cc = ccSelectCentro(l ? l.centroCusto : "");
    const d = h("div", { className: "ccaplic" }, ap, vol, cc, h("button", { type: "button", className: "sec", "aria-label": "Tirar esta aplicação", onclick: () => { if (linhas.children.length > 1) { if (l) removidos.push(l.id); d.remove(); somar(); } } }, "×"));
    Object.assign(d, { _ap: ap, _vol: vol, _cc: cc, _id: l ? l.id : null }); linhas.append(d); return d;
  };
  (n ? n.linhas : [null]).forEach(addLinha);
  const salvar = async outra => {
    const linhasOk = [...linhas.children].map(d => ({ id: d._id, aplicacao: d._ap.value, volume: medNum(d._vol.value), centroCusto: d._cc.value }));
    const ruim = !el.data.value ? [el.data, "Escolha a data."] : !el.nota.value.trim() ? [el.nota, "Digite o número da nota."] : !el.traco.value ? [el.traco, "Escolha o traço."] : el.frete.value === "NOSSO" && !el.veic.value && el.data.value >= CC_INICIO ? [el.veic, "Frete nosso: escolha o caminhão da Frota."]
      : linhasOk.findIndex(l => l.aplicacao.trim().length < 2) >= 0 ? [linhas.children[linhasOk.findIndex(l => l.aplicacao.trim().length < 2)]._ap, "Diga onde o concreto foi aplicado."]
      : linhasOk.findIndex(l => !(l.volume > 0 && l.volume <= 30)) >= 0 ? [linhas.children[linhasOk.findIndex(l => !(l.volume > 0 && l.volume <= 30))]._vol, "Volume de 0,001 a 30 m³, ex.: 7,5."] : null;
    if (ruim) { erro.textContent = ruim[1]; ruim[0].focus(); return; }
    const fid = Number(el.forn.value), notaTxt = el.nota.value.trim().toUpperCase(), mes = el.data.value.slice(0, 7);
    const repetida = (ccCargas[mes] || []).some(c => c.fornecedorId === fid && c.nota === notaTxt && !(n && n.linhas.some(l => l.id === c.id)));
    if (repetida && !(await confirmar(`A nota ${notaTxt} deste fornecedor já foi lançada neste mês. Lançar de novo mesmo assim?`))) return;
    const cat = ccCatalogo.find(x => x.fornecedorId === fid && x.produto === el.traco.value);
    const base = { data: el.data.value, fornecedorId: fid, nota: notaTxt, produto: el.traco.value, codigo: cat?.codigo || "", frete: el.frete.value, obs: el.obs.value,
      veiculoId: el.veic.value, placa: el.veic.value ? (fr.veiculos.find(v => v.id === el.veic.value)?.placa || n?.placa || "") : "", motorista: el.mot.value };
    bts.forEach(b => (b.disabled = true));
    try { await api("salvarNotaConcreto", { linhas: linhasOk.map(l => ({ ...base, ...l })), removidos }); } catch (x) { bts.forEach(b => (b.disabled = false)); erro.textContent = x.message || String(x); return; }
    localStorage.setItem("cf2:ccUlt", JSON.stringify({ forn: fid, frete: el.frete.value, traco: el.traco.value, veic: el.veic.value }));
    dlg.close(); aviso(`Nota ${notaTxt} salva.`);
    if (n && n.data.slice(0, 7) !== mes) delete ccCargas[n.data.slice(0, 7)];
    delete ccCargas[mes]; $("#ccmes").value = mes; await abrirRecebido();
    if (outra) ccJanela(null);
  };
  const bts = [h("button", { type: "button", onclick: () => salvar(false) }, "Salvar"), ...(n ? [] : [h("button", { type: "button", className: "sec", onclick: () => salvar(true) }, "Salvar e lançar outra nota")])];
  const excluir = n ? h("button", { type: "button", className: "sec", onclick: async () => {
    if (!(await confirmar(`Excluir a nota ${n.nota} (${fmtM3(n.volume, 2)} m³)? Não dá para desfazer.`))) return;
    try { await api("excluirNotaConcreto", n.linhas.map(l => l.id)); } catch (x) { return; }
    dlg.close(); aviso("Nota excluída."); delete ccCargas[n.data.slice(0, 7)]; abrirRecebido();
  } }, "Excluir nota") : "";
  const f = h("div", { className: "egform" },
    h("div", { className: "egcampos" }, finCampo("Data", el.data, 1), finCampo("Fornecedor", el.forn, 1), finCampo("Nº da nota", el.nota, 1), finCampo("Traço", el.traco, 1), finCampo("Frete", el.frete, 1)), nosso,
    h("fieldset", { className: "egbloco" }, h("legend", {}, "Onde foi aplicado"), h("p", { className: "dica" }, "O mesmo caminhão pode ter ido para mais de um lugar: uma linha para cada. O centro de custo pode ficar para depois."), linhas,
      h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: () => { addLinha(null)._ap.focus(); } }, "+ Aplicação")), total),
    h("div", { className: "egcampos" }, finCampo("Observação", el.obs)),
    erro, h("div", { className: "barra fim" }, ...bts, h("button", { type: "button", className: "sec", onclick: () => dlg.close() }, "Cancelar"), excluir));
  f.oninput = () => { erro.textContent = ""; somar(); };
  const dlg = h("dialog", { className: "pergunta egdlg", onclose: () => dlg.remove() }, h("b", {}, n ? "Nota " + n.nota : "Novo caminhão de concreto"), sugestoes, motoristas, f);
  document.body.append(dlg); somar(); dlg.showModal(); el.nota.focus();
}
