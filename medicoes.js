// MEDIÇÕES E PLEITOS das obras: aba igual no Comercial, Engenharia, Montagem, Planejamento e Logística.
// Medição: boletim por etapa (fabricação, entrega, montagem, marco ou extra) com glosa, retenção e desconto do adiantamento.
// Pleito: pedido de valor ou prazo fora do contrato, com o prazo para notificar o cliente e os dias de RDO que servem de prova.
// Lançam: ADMIN (Comercial) e ENGENHARIA; os outros só consultam. Banco: supabase/medicoes.sql. Janelas: medicoes-janelas.js.

const MED_TIPOS = { FABRICACAO: "Fabricação", ENTREGA: "Entrega na obra", MONTAGEM: "Montagem", MARCO: "Marco / etapa", EXTRA: "Serviço extra" };
const MED_STATUS = { RASCUNHO: "Rascunho", ENVIADA: "Enviada ao cliente", APROVADA: "Aprovada", FATURADA: "Faturada (NF emitida)", PAGA: "Paga", CANCELADA: "Cancelada" };
const PLE_MOTIVOS = { PROJETO: "Mudança de projeto", FRENTE: "Frente de obra ou fundação não liberada", GUINDASTE: "Guindaste ou equipe parada", MOBILIZACAO: "Mobilização extra",
  EXTRA: "Serviço extra", INSUMOS: "Alta de aço, cimento ou insumos", CHUVA: "Chuva fora do normal", OUTRO: "Outro" };
const PLE_STATUS = { ELABORACAO: "Em elaboração", ENVIADO: "Enviado ao cliente", NEGOCIACAO: "Em negociação", APROVADO: "Aprovado", PARCIAL: "Aprovado em parte", RECUSADO: "Recusado" };
const MED_SETOR = { COMERCIAL: "Comercial", ENGENHARIA: "Engenharia" };
const MED_CONTA = ["ENVIADA", "APROVADA", "FATURADA", "PAGA"]; // o que já entra como medido
const PLE_ABERTO = ["ELABORACAO", "ENVIADO", "NEGOCIACAO"];
const PLE_GANHO = ["APROVADO", "PARCIAL"];
const MED_SEM_RESPOSTA = 15; // dias de medição enviada sem aprovação até virar alerta
const MED_AVISO_NOTIF = 5; // dias antes do prazo de notificar o cliente de um pleito
const MED_ETAPA = { FABRICACAO: ["produzido", "pctFab"], ENTREGA: ["enviado", "pctEnt"], MONTAGEM: ["montado", "pctMont"] };

// ---- contas (em centavos: 0,1 + 0,2 em ponto flutuante não fecha) ----
const medCent = v => Math.round((Number(v) || 0) * 100);
const medSoma = (lista, f) => lista.reduce((s, x) => s + medCent(f(x)), 0) / 100;
const medDias = (de, ate) => Math.round((new Date(ate + "T12:00:00") - new Date(de + "T12:00:00")) / 864e5);
const medBr = iso => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "");
const medReal = n => (n == null ? "—" : (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const medM3 = n => (Number(n) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " m³";
// valor digitado em reais: "" fica vazio; 1.234,56 ou 1234,56; ponto como decimal é recusado (1.234 seria mil e duzentos?)
function medValor(txt) {
  const s = String(txt ?? "").replace(/^\s*R\$\s*|\s+/g, "");
  if (!s) return "";
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return null;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return v < 1e12 ? v : null;
}
const medTxtValor = n => (n == null || n === "" ? "" : Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// todas as obras que aparecem em algum lugar (proposta aprovada, contrato, medição ou pleito)
const medObras = d => [...new Set([...d.propostas, ...d.contratos, ...d.medicoes, ...d.pleitos].map(x => x.obra).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

function medResumo(obra, d) {
  const ctr = d.contratos.find(c => c.obra === obra) || {}, prop = d.propostas.find(p => p.obra === obra) || {};
  const meds = d.medicoes.filter(m => m.obra === obra), ples = d.pleitos.filter(p => p.obra === obra);
  const contam = meds.filter(m => MED_CONTA.includes(m.status)), abertos = ples.filter(p => PLE_ABERTO.includes(p.status));
  const contrato = ctr.valor ?? prop.valor ?? null, adts = prop.aditivos || [], aditivos = medSoma([...adts.map(a => a.valor || 0), ...ples.filter(p => PLE_GANHO.includes(p.status)).map(p => p.valorAprovado || 0)], v => v);
  const total = contrato == null && !aditivos ? null : (medCent(contrato) + medCent(aditivos)) / 100;
  const medido = medSoma(contam, m => m.bruto - m.glosa), amortizado = medSoma(contam, m => m.amortizacao);
  return {
    obra, cliente: prop.cliente || "", ctr, prop, medicoes: meds, pleitos: ples, contrato, adts, aditivos, total, medido,
    aMedir: total == null ? null : (medCent(total) - medCent(medido)) / 100, pctMedido: total ? Math.round((medido / total) * 1000) / 10 : null,
    recebido: medSoma(meds.filter(m => m.status === "PAGA"), m => m.liquido), retencao: medSoma(contam, m => ((m.bruto - m.glosa) * m.retencao) / 100),
    adiantamento: ctr.adiantamento || 0, aAmortizar: Math.max(0, (medCent(ctr.adiantamento) - medCent(amortizado)) / 100),
    pleiteado: medSoma(abertos, p => p.valorPleiteado), pleitosAbertos: abertos.length, valorM3: ctr.valorM3 ?? prop.valorM3 ?? null,
  };
}

// o que precisa de alguém: prazo de notificar pleito, medição sem resposta, pagamento atrasado e medido acima do contratado
function medAlertas(d, hoje) {
  const r = [];
  for (const p of d.pleitos) {
    if (p.status !== "ELABORACAO" || p.notificadoEm || !p.notificarAte) continue;
    const f = medDias(hoje, p.notificarAte);
    if (f < 0) r.push({ nivel: "ruim", obra: p.obra, texto: `Pleito "${p.titulo}": o prazo para notificar o cliente passou em ${medBr(p.notificarAte)}.`, pleito: p });
    else if (f <= MED_AVISO_NOTIF) r.push({ nivel: "alerta", obra: p.obra, texto: `Pleito "${p.titulo}": notificar o cliente até ${medBr(p.notificarAte)} (${f === 0 ? "vence hoje" : "faltam " + f + (f === 1 ? " dia" : " dias")}).`, pleito: p });
  }
  for (const m of d.medicoes) {
    if (m.status === "ENVIADA" && m.enviadaEm && medDias(m.enviadaEm, hoje) > MED_SEM_RESPOSTA)
      r.push({ nivel: "alerta", obra: m.obra, texto: `Medição nº ${m.numero} enviada em ${medBr(m.enviadaEm)}, há ${medDias(m.enviadaEm, hoje)} dias, e ainda sem aprovação do cliente.`, medicao: m });
    if (["APROVADA", "FATURADA"].includes(m.status) && m.pagPrevisto && m.pagPrevisto < hoje)
      r.push({ nivel: "ruim", obra: m.obra, texto: `Medição nº ${m.numero}: o pagamento estava previsto para ${medBr(m.pagPrevisto)} e ainda não foi marcado como pago.`, medicao: m });
  }
  for (const o of medObras(d)) {
    const s = medResumo(o, d);
    const porUso = s.adts.some(a => a.abertos.length);
    if (s.total != null && s.medido > s.total) r.push({ nivel: porUso ? "alerta" : "ruim", obra: o, texto: porUso ? `O medido passou do valor fechado em ${medReal(s.medido - s.total)}. A obra tem aditivo cobrado conforme o uso, sem total: confira se é isso.` : `O medido passou do contratado (com aditivos) em ${medReal(s.medido - s.total)}. Confira ou registre o aditivo.` });
    for (const p of s.pleitos.filter(x => PLE_GANHO.includes(x.status) && x.valorAprovado)) {
      const a = s.adts.find(x => medCent(x.valor) === medCent(p.valorAprovado));
      if (a) r.push({ nivel: "alerta", obra: o, texto: `O pleito "${p.titulo}" e o aditivo ${a.ref} têm o mesmo valor (${medReal(a.valor)}). Confira se a mesma cobrança não está somada duas vezes.`, pleito: p });
    }
  }
  return r.sort((a, b) => (a.nivel === b.nivel ? a.obra.localeCompare(b.obra, "pt-BR") : a.nivel === "ruim" ? -1 : 1));
}

// m³ produzido, enviado e montado da obra, a partir do catálogo de peças da Montagem (Qualidade + Planejamento + RDOs)
const medPecasM3 = lista => ({
  produzido: lista.reduce((s, p) => s + (p.qtdProd || 0) * (p.volUnit || 0), 0),
  enviado: lista.reduce((s, p) => s + (p.qtdEnviada || 0) * (p.volUnit || 0), 0),
  montado: lista.reduce((s, p) => s + (p.jaMontada || 0) * (p.volUnit || 0), 0),
});
// sugestão do valor da medição: acumulado da etapa × preço do m³ × % da etapa − o que já foi medido nessa etapa
function medSugerir(tipo, m3, s, idAtual) {
  const etapa = MED_ETAPA[tipo];
  if (!etapa || !m3) return null;
  const acumulado = m3[etapa[0]], pct = s.ctr[etapa[1]] || 0, vm3 = s.valorM3;
  const anteriores = s.medicoes.filter(m => m.tipo === tipo && m.status !== "CANCELADA" && m.id !== idAtual);
  const jaM3 = anteriores.reduce((t, m) => t + (m.m3 || 0), 0), jaValor = medSoma(anteriores, m => m.bruto);
  const m3Periodo = Math.max(0, Math.round((acumulado - jaM3) * 1000) / 1000);
  const valor = vm3 && pct ? Math.max(0, (medCent((acumulado * vm3 * pct) / 100) - medCent(jaValor)) / 100) : null;
  return { acumulado, m3Periodo, pct, vm3, jaValor, valor };
}
if (typeof module !== "undefined") module.exports = { medValor, medResumo, medAlertas, medPecasM3, medSugerir, medObras };

// ---- ABA ----
var medDados = null, medF = { obra: "" }, medCad = [], medPecas = {};
const medPode = () => admin() || engenharia() || comercial();

async function medAbrir() {
  const s = $("#obmed");
  if (!medDados) s.replaceChildren(h("p", { className: "dica" }, "Carregando medições e pleitos…"));
  try {
    const [d, ob] = await Promise.all([api("getMedicoes"), api("getObras").catch(() => null)  /* sempre: obra cadastrada depois tem que aparecer */]);
    medDados = d;
    if (ob) medCad = ob.linhas.filter(o => o.ATIVA !== "NÃO").map(o => ({ obra: String(o["ABREVIAÇÃO"] || "").toUpperCase(), nome: o.NOME || "" })).filter(o => o.obra);
  } catch (x) { s.replaceChildren(h("p", { className: "lgerro" }, x.message || String(x))); return; }
  medDesenhar();
}
const medNomeObra = o => { const c = medCad.find(x => x.obra === o); return c && c.nome ? o + " · " + c.nome : o; };

function medDesenhar() {
  const s = $("#obmed"), d = medDados;
  if (d.faltaTabela) return s.replaceChildren(h("p", { className: "lgerro" }, "Medições e pleitos ainda não ativados no servidor: rode supabase/medicoes.sql no Supabase."));
  const obras = [...new Set([...medObras(d), ...medCad.map(c => c.obra)])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (medF.obra && !obras.includes(medF.obra)) medF.obra = "";
  const sel = h("select", { "aria-label": "Obra", onchange: e => { medF.obra = e.target.value; medDesenhar(); } }, h("option", { value: "" }, "Todas as obras"),
    ...obras.map(o => h("option", { value: o, selected: o === medF.obra }, medNomeObra(o))));
  const acoes = medPode() ? [fbBotao("+ Medição", () => medJanelaMedicao({ obra: medF.obra }), ""), fbBotao("+ Pleito", () => medJanelaPleito({ obra: medF.obra }), "")] : [];
  if (medF.obra && medPode()) acoes.push(fbBotao("Dados do contrato", () => medJanelaContrato(medF.obra)));
  const alertas = medAlertas(d, hoje).filter(a => !medF.obra || a.obra === medF.obra);
  s.replaceChildren(
    h("div", { className: "barra" }, sel, ...acoes, fbBotao("Excel", medExcel)),
    h("p", { className: "dica" }, medPode() ? "Comercial e Engenharia lançam aqui; Montagem, Planejamento, Logística e Administração consultam." : "Só consulta. Quem lança é o Comercial ou a Engenharia."),
    alertas.length ? h("ul", { className: "medalertas" }, ...alertas.map(a => h("li", { className: a.nivel },
      h("button", { type: "button", onclick: () => (a.pleito ? medJanelaPleito(a.pleito) : a.medicao ? medJanelaMedicao(a.medicao) : ((medF.obra = a.obra), medDesenhar())) },
        h("b", {}, a.obra), " ", a.texto)))) : "",
    ...(medF.obra ? medVerObra(medF.obra) : [medVerTodas(obras)]));
}

function medVerTodas(obras) {
  const lin = obras.map(o => medResumo(o, medDados)).filter(r => r.total != null || r.medicoes.length || r.pleitos.length);
  if (!lin.length) return h("p", { className: "dica" }, medPode() ? "Nenhuma medição ou pleito ainda. Comece por + Medição ou + Pleito." : "Nenhuma medição ou pleito lançado ainda.");
  const tot = k => medSoma(lin, r => r[k] || 0);
  const cel = (v, cls = "num") => h("td", { className: cls }, v);
  return h("div", { className: "rolagem" }, h("table", { className: "medtab" },
    h("thead", {}, h("tr", {}, ...["Obra", "Contratado + aditivos", "Medido", "%", "A medir", "Recebido", "Retenção a receber", "Pleitos abertos"].map((t, i) => h("th", { className: i ? "num" : "" }, t)))),
    h("tbody", {}, ...lin.map(r => h("tr", { className: "clicavel", tabIndex: 0, onclick: () => { medF.obra = r.obra; medDesenhar(); }, onkeydown: e => { if (e.key === "Enter") e.currentTarget.click(); } },
      h("td", {}, h("b", {}, r.obra), r.cliente ? h("small", { className: "dica" }, " " + r.cliente) : ""), cel(medReal(r.total)), cel(medReal(r.medido)), cel(r.pctMedido == null ? "—" : r.pctMedido.toLocaleString("pt-BR") + "%"),
      cel(medReal(r.aMedir)), cel(medReal(r.recebido)), cel(medReal(r.retencao)), cel(r.pleitosAbertos ? `${r.pleitosAbertos} · ${medReal(r.pleiteado)}` : "—")))),
    h("tfoot", {}, h("tr", {}, h("td", {}, "Total"), cel(medReal(tot("total"))), cel(medReal(tot("medido"))), cel(""), cel(medReal(tot("aMedir"))), cel(medReal(tot("recebido"))), cel(medReal(tot("retencao"))), cel(medReal(tot("pleiteado")))))));
}

function medVerObra(obra) {
  const r = medResumo(obra, medDados), num = (rot, v, extra) => h("div", { className: "medcard" }, h("small", {}, rot), h("b", {}, v), extra ? h("small", {}, extra) : "");
  const fisico = h("p", { className: "dica medfisico" }, "Calculando o que já foi produzido, enviado e montado…");
  medCarregarPecas(obra).then(m3 => {
    if (!m3) { fisico.textContent = "Não deu para ler as peças da obra agora (Qualidade e RDO da Montagem)."; return; }
    const vol = r.prop.volume, pct = v => (vol ? ` (${Math.round((v / vol) * 100)}%)` : "");
    fisico.textContent = `Na obra até hoje: produzido ${medM3(m3.produzido)}${pct(m3.produzido)} · enviado ${medM3(m3.enviado)}${pct(m3.enviado)} · montado ${medM3(m3.montado)}${pct(m3.montado)}` +
      (vol ? ` de ${medM3(vol)} da proposta.` : ".") + (r.pctMedido != null ? ` Medido: ${r.pctMedido.toLocaleString("pt-BR")}% do valor.` : "");
  });
  return [
    h("div", { className: "barra" }, fbBotao("‹ Todas as obras", () => { medF.obra = ""; medDesenhar(); }), h("b", {}, medNomeObra(obra)), r.cliente ? h("span", { className: "dica" }, "Cliente: " + r.cliente) : ""),
    h("div", { className: "medcards" },
      num("Contratado", medReal(r.contrato), r.ctr.valor != null ? "dos Dados do contrato" : r.prop.valor != null ? "das propostas aprovadas" : "informe em Dados do contrato"),
      num("Aditivos", medReal(r.aditivos), "propostas de aditivo e pleitos aprovados"), num("Medido", medReal(r.medido), r.pctMedido == null ? "" : r.pctMedido.toLocaleString("pt-BR") + "% do total"),
      num("A medir", medReal(r.aMedir)), num("Recebido", medReal(r.recebido)), num("Retenção a receber", medReal(r.retencao), "volta no fim da obra"),
      num("Adiantamento a descontar", medReal(r.aAmortizar), r.adiantamento ? "de " + medReal(r.adiantamento) : ""), num("Pleitos abertos", medReal(r.pleiteado), r.pleitosAbertos + (r.pleitosAbertos === 1 ? " pleito" : " pleitos"))),
    fisico, medSugestaoPleito(obra, r.pleitos),
    ...(r.adts.length ? [h("h3", {}, "Contrato e aditivos"), medTabelaContrato(r)] : []),
    h("h3", {}, "Medições"), medTabelaMedicoes(r.medicoes),
    h("h3", {}, "Pleitos"), medTabelaPleitos(r.pleitos),
  ];
}
function medTabelaContrato(r) {
  const ganhos = r.pleitos.filter(p => PLE_GANHO.includes(p.status)), lin = (a, b, c, d) => h("tr", {}, h("td", {}, a), h("td", { className: "num" }, d), h("td", {}, b), h("td", {}, c));
  const valor = a => [...(a.valor ? [medReal(a.valor)] : []), ...a.abertos.map(x => medReal(x.p) + " por " + (x.u || "unidade"))].join(" + ") || "—";
  return h("div", { className: "rolagem" }, h("table", { className: "medtab" }, h("thead", {}, h("tr", {}, h("th", {}, "O que é"), h("th", { className: "num" }, "Valor"), h("th", {}, "Descrição"), h("th", {}, "Aceito em"))),
    h("tbody", {}, lin("Contrato original", r.contrato == null ? "Informe o valor em Dados do contrato" : "", "", medReal(r.contrato)), ...r.adts.map(a => lin("Aditivo " + a.ref, a.titulo, medBr(a.aceitaEm) || "—", valor(a))), ...ganhos.map(p => lin("Pleito" + (p.aditivo ? " · aditivo " + p.aditivo : ""), p.titulo, "", medReal(p.valorAprovado || 0)))),
    h("tfoot", {}, h("tr", {}, h("td", {}, r.contrato == null ? "Total sem o contrato original" : "Total"), h("td", { className: "num" }, medReal(r.total)), h("td", { colSpan: 2 })))));
}
// Horas paradas por responsabilidade do cliente nos RDOs da Montagem, em dias que ainda não estão em nenhum pleito da obra.
function medSugestaoPleito(obra, pleitos) {
  const box = h("div");
  api("getMontagemParadas", obra).then(par => {
    const usados = new Set(pleitos.flatMap(p => p.rdoDatas || []));
    const cli = par.filter(x => x.responsavel === "Cliente" && !usados.has(x.data));
    if (!cli.length) return;
    const horas = cli.reduce((s, x) => s + x.horas, 0), hh = cli.reduce((s, x) => s + x.hh, 0), dias = [...new Set(cli.map(x => x.data))];
    const n = v => mpNum(v);
    const txt = `RDOs da Montagem: ${n(horas)} h paradas e ${n(hh)} homem-hora por responsabilidade do cliente, em ${dias.length} dia(s) (${medBr(dias[0])} a ${medBr(dias[dias.length - 1])}), ainda sem pleito.`;
    const abrir = () => medJanelaPleito({ obra, titulo: `Equipe parada por responsabilidade do cliente (${n(horas)} h · ${n(hh)} homem-hora)`, motivo: "GUINDASTE", fatoEm: dias[0], rdoDatas: dias,
      descricao: cli.map(x => `${medBr(x.data)} · ${x.tipo} · ${n(x.horas)} h × ${x.pessoas} pessoa(s) = ${n(x.hh)} homem-hora${x.descricao ? " · " + x.descricao : ""}`).join("\n").slice(0, 2000),
      provas: "RDOs da Montagem dos dias ligados, com as ocorrências e fotos." });
    box.replaceChildren(h("div", { className: "medsugere" }, h("b", {}, "Sugestão de pleito"), h("span", {}, txt), ...(medPode() ? [fbBotao("Criar pleito com estas horas", abrir, "")] : [])));
  }).catch(() => {}); // sem a sugestão a tela continua igual
  return box;
}
async function medCarregarPecas(obra) {
  if (medPecas[obra]) return medPecas[obra];
  try { const p = await api("getMontagemPecas", obra); return (medPecas[obra] = medPecasM3(p.lista || [])); } catch { return null; }
}

const medSelo = (txt, cls) => h("span", { className: "medselo " + cls }, txt);
const MED_COR = { RASCUNHO: "neutro", ENVIADA: "alerta", APROVADA: "bom", FATURADA: "bom", PAGA: "pago", CANCELADA: "neutro", ELABORACAO: "neutro", ENVIADO: "alerta", NEGOCIACAO: "alerta", APROVADO: "pago", PARCIAL: "bom", RECUSADO: "ruim" };
function medLinha(abrir, ...cels) {
  return h("tr", { className: "clicavel", tabIndex: 0, onclick: abrir, onkeydown: e => { if (e.key === "Enter") abrir(); } }, ...cels.map(c => (c instanceof Node && c.tagName === "TD" ? c : h("td", {}, c))));
}
function medTabelaMedicoes(lista) {
  if (!lista.length) return h("p", { className: "dica" }, "Nenhuma medição nesta obra.");
  const n = v => h("td", { className: "num" }, v);
  return h("div", { className: "rolagem" }, h("table", { className: "medtab" },
    h("thead", {}, h("tr", {}, ...["Nº", "Tipo", "Lançada por", "Corte", "Bruto", "Glosa", "Líquido", "Situação", "NF", "Pagamento"].map((t, i) => h("th", { className: [4, 5, 6].includes(i) ? "num" : "" }, t)))),
    h("tbody", {}, ...lista.map(m => medLinha(() => medJanelaMedicao(m), h("b", {}, m.numero), MED_TIPOS[m.tipo], MED_SETOR[m.setor], medBr(m.corte), n(medReal(m.bruto)), n(m.glosa ? medReal(m.glosa) : "—"),
      n(medReal(m.liquido)), medSelo(MED_STATUS[m.status], MED_COR[m.status] + (m.status === "CANCELADA" ? " riscado" : "")), m.nf || "—", m.pagoEm ? "pago " + medBr(m.pagoEm) : m.pagPrevisto ? "previsto " + medBr(m.pagPrevisto) : "—")))));
}
function medTabelaPleitos(lista) {
  if (!lista.length) return h("p", { className: "dica" }, "Nenhum pleito nesta obra.");
  const n = v => h("td", { className: "num" }, v);
  return h("div", { className: "rolagem" }, h("table", { className: "medtab" },
    h("thead", {}, h("tr", {}, ...["Fato", "Pleito", "Motivo", "Cliente notificado", "Pedido", "Aprovado", "Situação", "Aditivo"].map((t, i) => h("th", { className: [4, 5].includes(i) ? "num" : "" }, t)))),
    h("tbody", {}, ...lista.map(p => medLinha(() => medJanelaPleito(p), medBr(p.fatoEm), h("b", {}, p.titulo), PLE_MOTIVOS[p.motivo],
      p.notificadoEm ? medBr(p.notificadoEm) : p.notificarAte ? "até " + medBr(p.notificarAte) : "—",
      n(medReal(p.valorPleiteado) + (p.diasPleiteados ? ` + ${p.diasPleiteados} d` : "")), n(p.valorAprovado == null ? "—" : medReal(p.valorAprovado) + (p.diasAprovados ? ` + ${p.diasAprovados} d` : "")),
      medSelo(PLE_STATUS[p.status], MED_COR[p.status]), p.aditivo || "—")))));
}

function medExcel() {
  const d = medDados; if (!d) return;
  const filtra = l => l.filter(x => !medF.obra || x.obra === medF.obra);
  const meds = filtra(d.medicoes), ples = filtra(d.pleitos);
  if (!meds.length && !ples.length) return aviso("Não há medições nem pleitos para exportar.", true);
  const obras = medF.obra ? [medF.obra] : medObras(d), res = obras.map(o => medResumo(o, d));
  const cabR = ["OBRA", "CLIENTE", "CONTRATADO", "ADITIVOS", "MEDIDO", "% MEDIDO", "A MEDIR", "RECEBIDO", "RETENÇÃO A RECEBER", "ADIANTAMENTO A DESCONTAR", "PLEITOS ABERTOS (R$)"];
  const cabM = ["OBRA", "Nº", "TIPO", "LANÇADA POR", "PERÍODO DE", "CORTE", "DESCRIÇÃO", "M³", "BRUTO", "GLOSA", "MOTIVO DA GLOSA", "RETENÇÃO %", "DESCONTO ADIANTAMENTO", "LÍQUIDO", "SITUAÇÃO", "ENVIADA EM", "APROVADA EM", "NF", "PAGAMENTO PREVISTO", "PAGA EM", "OBSERVAÇÃO"];
  const cabP = ["OBRA", "PLEITO", "MOTIVO", "LANÇADO POR", "FATO EM", "NOTIFICAR ATÉ", "NOTIFICADO EM", "VALOR PEDIDO", "DIAS PEDIDOS", "VALOR APROVADO", "DIAS APROVADOS", "SITUAÇÃO", "ADITIVO", "DIAS DE RDO", "DESCRIÇÃO", "PROVAS"];
  baixarXlsx([
    tabelaXlsx("Resumo", { cabecalho: cabR, linhas: res.map(r => ({ OBRA: r.obra, CLIENTE: r.cliente, CONTRATADO: r.contrato, ADITIVOS: r.aditivos, MEDIDO: r.medido, "% MEDIDO": r.pctMedido, "A MEDIR": r.aMedir,
      RECEBIDO: r.recebido, "RETENÇÃO A RECEBER": r.retencao, "ADIANTAMENTO A DESCONTAR": r.aAmortizar, "PLEITOS ABERTOS (R$)": r.pleiteado })) }),
    tabelaXlsx("Medições", { cabecalho: cabM, linhas: meds.map(m => ({ OBRA: m.obra, "Nº": m.numero, TIPO: MED_TIPOS[m.tipo], "LANÇADA POR": MED_SETOR[m.setor], "PERÍODO DE": medBr(m.periodoIni), CORTE: medBr(m.corte),
      "DESCRIÇÃO": m.descricao, "M³": m.m3, BRUTO: m.bruto, GLOSA: m.glosa, "MOTIVO DA GLOSA": m.glosaMotivo, "RETENÇÃO %": m.retencao, "DESCONTO ADIANTAMENTO": m.amortizacao, "LÍQUIDO": m.liquido,
      "SITUAÇÃO": MED_STATUS[m.status], "ENVIADA EM": medBr(m.enviadaEm), "APROVADA EM": medBr(m.aprovadaEm), NF: m.nf, "PAGAMENTO PREVISTO": medBr(m.pagPrevisto), "PAGA EM": medBr(m.pagoEm), "OBSERVAÇÃO": m.obs })) }),
    tabelaXlsx("Pleitos", { cabecalho: cabP, linhas: ples.map(p => ({ OBRA: p.obra, PLEITO: p.titulo, MOTIVO: PLE_MOTIVOS[p.motivo], "LANÇADO POR": MED_SETOR[p.setor], "FATO EM": medBr(p.fatoEm), "NOTIFICAR ATÉ": medBr(p.notificarAte),
      "NOTIFICADO EM": medBr(p.notificadoEm), "VALOR PEDIDO": p.valorPleiteado, "DIAS PEDIDOS": p.diasPleiteados, "VALOR APROVADO": p.valorAprovado, "DIAS APROVADOS": p.diasAprovados, "SITUAÇÃO": PLE_STATUS[p.status],
      ADITIVO: p.aditivo, "DIAS DE RDO": p.rdoDatas.map(medBr).join(", "), "DESCRIÇÃO": p.descricao, PROVAS: p.provas })) }),
  ], `Medicoes_e_pleitos_${medF.obra || "todas"}_${hoje}.xlsx`);
  aviso("Excel de medições e pleitos gerado.");
}
