// MONTAGEM · RDO: etapas peças e paradas (com o resumo de horas por responsável, função e máquina). Carrega depois de montagem-rdo-etapas.js.
// As regras (marcas das peças, contas das paradas) são de montagem-pecas.js.
const RDO_MOTIVOS = [[RDO_CHUVA, "Chuva ou vento", "chuvona"], ["Frente não liberada / Aguardando cliente", "Local não liberado", "portao"], ["Atraso de Carreta / Peça", "Carreta ou peça atrasou", "caminhao"], [RDO_QUEBRA, "Guindaste ou máquina", "guindaste"],
  ["Interferência / Civil", "Obra civil atrapalhou", "cone"], ["Qualidade / Ajuste", "Peça com problema", "regua"], ["Segurança", "Segurança", "escudo"], ["Outros", "Outro motivo", "pontos"]];
const RDO_RESPS = [["Cliente", "Cliente"], ["Nossa empresa", "Nossa empresa"], ["Terceiro", "Terceiro"], ["Clima", "Clima"], ["—", "Não sei"]];
const RDO_RESP_SUGERIDA = { [RDO_CHUVA]: "Clima", "Frente não liberada / Aguardando cliente": "Cliente" };
const RDO_PAROU = [["p", "Pessoas", "gente"], ["m", "Máquinas", "guindaste"], ["pm", "Os dois", "dois"]];
const RDO_ACOES = { Recebida: ["Chegou na obra", "caminhao", "Que peças chegaram hoje?"], Montada: ["Montamos", "montar", "Que peças vocês montaram hoje?"], Solidarizada: ["Solidarizamos", "massa", "Que peças foram solidarizadas hoje?"], Acabamento: ["Fizemos acabamento", "rolo", "Que peças tiveram acabamento hoje?"] };
const RDO_MARCA = { Recebida: ["Chegou", "caminhao"], Montada: ["Montada", "montar"], Solidarizada: ["Solidarizada", "massa"], Acabamento: ["Acabamento", "rolo"], Reprovada: ["Reprovada", "alerta"], Reparada: ["Consertada aqui", "martelo"], Resolvida: ["Liberada sem conserto", "ok"], Devolvida: ["Voltou para a fábrica", "volta"],
  [MP_PRECISA]: ["Precisa de reforço", "reforco"], [MP_EXECUTA]: ["Reforço em execução", "martelo"], [MP_CONCLUIU]: ["Reforço concluído", "ok"] };
const RDO_REFORCO = [[MP_PRECISA, "Precisa", "reforco"], [MP_EXECUTA, "Em execução", "martelo"], [MP_CONCLUIU, "Concluído", "ok"]];
const RDO_REFORCOS = ["Reforço metálico", "Inserido"];
const RDO_FALHAS = ["Trinca", "Quebrada", "Medida errada", "Inserto errado", "Furo fora do lugar"];
const RDO_DESDE_SEMPRE = "2000-01-01";

// ---- peças ----
const rdoCatalogo = () => (mtRdoD.auto && mtRdoD.auto.catalogoPecas) || [];
const rdoProblema = p => !!p.marcas && mpTemMotivo(p);
const rdoUnidades = () => rdoCatalogo().flatMap(e => (e.unidades || []).map(u => ({ nomePeca: e.nomePeca, etapa: e.etapa, n: u.n, volUnit: e.volUnit || 0, idQual: e.idQual || "", u, uid: mpUid(e.nomePeca, e.etapa, u.n) })));
const rdoRefHoje = x => mpRefMarca(mtRdoD.pecas.find(p => p.uid === x.uid) || {}) || (x.u.ref ? x.u.ref.estado : ""); // a marca de hoje vale mais que a dos outros dias
const rdoRefEspera = x => [MP_PRECISA, MP_EXECUTA].includes(rdoRefHoje(x));
function rdoMarcarPecas(lista, mc, motivo) {
  const r = mtRdoD;
  mpAplicar(r, lista.map(({ nomePeca, etapa, n, volUnit, idQual }) => ({ nomePeca, etapa, n, volUnit, idQual })), mc);
  if (motivo) lista.forEach(x => { const p = r.pecas.find(y => y.uid === x.uid); if (p) { p.motivo = motivo; mpOcDaPeca(r, p); } });
}
function rdoTelaPecas() {
  const r = mtRdoD, hojeTem = new Set(r.pecas.map(p => p.uid)), esperando = rdoLer() ? [] : rdoUnidades().filter(x => x.u.rep && !hojeTem.has(x.uid)), refs = rdoLer() ? [] : rdoUnidades().filter(rdoRefEspera);
  const cartao = (p, i) => rdoLinha({ icone: "peca", titulo: mpRot(p) || "Peça sem nome", ruim: rdoProblema(p), abrir: () => rdoFichaPeca(i),
    texto: [p.etapa && "Etapa " + p.etapa, p.marcas ? [p.motivo, mpRefMarca(p) && p.reforco].filter(Boolean).join(" · ") : `${p.qtd || 0} un. · ${p.status || "Montada"} (modelo antigo)`, p.obs].filter(Boolean).join(" · "),
    etqs: (p.marcas || []).map(m => rdoEtq(RDO_MARCA[m] ? RDO_MARCA[m][0] : m, MP_MOTIVO.includes(m) ? "ruim" : [MP_PRECISA, MP_EXECUTA].includes(m) ? "am" : "ok")) });
  return [rdoH("div", { className: "rdo-ops rdo-edita" }, MP_ETAPAS.map(e => rdoBt("rdo-op alto", RDO_ACOES[e][0], () => rdoEscolherPecas(e), RDO_ACOES[e][1]))),
    rdoBt("rdo-bt ruim cheio rdo-edita", "Peça com problema", () => rdoEscolherPecas("Reprovada"), "alerta", { style: "margin:8px 0 8px" }),
    rdoBt("rdo-bt s cheio rdo-edita", "Reforço ou inserido", () => rdoEscolherReforco(), "reforco", { style: "margin:0 0 12px" }),
    ...esperando.map(x => rdoFaixa(`${x.nomePeca} nº ${x.n} está reprovada`, `${x.u.rep.motivo || "Sem motivo"} (${br(x.u.rep.data)})`, rdoBt("rdo-bt s", "Resolver", () => rdoResolverPeca(x)))),
    refs.length > 0 && rdoFaixa(rdoPlural(refs.length, "peça com reforço pendente", "peças com reforço pendente"), rdoTextoReforcos(refs), rdoBt("rdo-bt s", "Marcar", () => rdoEscolherReforco(refs.some(x => rdoRefHoje(x) === MP_PRECISA) ? MP_EXECUTA : MP_CONCLUIU))),
    rdoSub(r.pecas.length ? `Lançadas hoje: ${r.pecas.length}` : "Lançadas hoje"), r.pecas.length ? rdoH("div", { className: "rdo-cartoes" }, r.pecas.map(cartao)) : rdoNota("Nenhuma ainda.")];
}
const rdoCamposMotivo = (o, re) => [rdoSub("Qual é o problema?"), rdoSugestoes(RDO_FALHAS, o, "motivo", re), rdoCampo("Outro problema", o, "motivo")];

// "P1 nº 2: Inserido · P4 nº 1: em execução · e mais 3"
function rdoTextoReforcos(refs) {
  const de = x => (mtRdoD.pecas.find(p => p.uid === x.uid) || {}).reforco || (x.u.ref && x.u.ref.texto) || "";
  const t = refs.slice(0, 3).map(x => `${x.nomePeca} nº ${x.n}: ${[rdoRot(RDO_REFORCO, rdoRefHoje(x)).toLowerCase(), de(x)].filter(Boolean).join(", ")}`);
  return [...t, refs.length > 3 && `e mais ${refs.length - 3}`].filter(Boolean).join(" · ");
}
// várias peças de uma vez: primeiro a situação, depois os números
function rdoEscolherReforco(estado = MP_PRECISA) {
  const r = mtRdoD, tudo = rdoUnidades(); let q = "";
  const SERVE = { [MP_PRECISA]: x => !rdoRefEspera(x), [MP_EXECUTA]: x => rdoRefHoje(x) === MP_PRECISA, [MP_CONCLUIU]: rdoRefEspera };
  rdoFicha({ titulo: "Reforço ou inserido", obj: { estado, uids: [], fora: "", reforco: "" }, okTxt: "Registrar",
    valida: o => (!o.uids.length && !o.fora.trim() ? "Toque no número das peças." : o.estado === MP_PRECISA && !o.reforco.trim() && "Diga o que a peça precisa."),
    guardar: o => {
      const nome = o.fora.trim().toUpperCase(), l = [...tudo.filter(x => o.uids.includes(x.uid)), ...(nome ? [{ nomePeca: nome, etapa: "", n: 1, volUnit: 0, idQual: "", uid: mpUid(nome, "", 1) }] : [])];
      rdoMarcarPecas(l, o.estado);
      l.forEach(x => { const p = r.pecas.find(y => y.uid === x.uid); p.reforco = o.reforco.trim() || p.reforco || (x.u && x.u.ref && x.u.ref.texto) || ""; });
      rdoAvisa(`${rdoPlural(l.length, "peça marcada", "peças marcadas")}. Salve o RDO e toque na peça para pôr a foto.`);
    },
    corpo: (o, re) => {
      const sel = new Set(o.uids), caixa = h("div"), alterna = (uids, por) => { o.uids = por ? [...new Set([...o.uids, ...uids])] : o.uids.filter(x => !uids.includes(x)); re(); };
      const pinta = () => {
        const l = tudo.filter(x => sel.has(x.uid) || (SERVE[o.estado](x) && (!q || `${x.nomePeca} ${x.n}`.toUpperCase().includes(q))));
        caixa.replaceChildren(...(!l.length && !q && tudo.length ? [rdoNota(o.estado === MP_EXECUTA ? "Nenhuma peça esperando reforço." : o.estado === MP_CONCLUIU ? "Nenhuma peça com reforço pendente." : "Todas as peças já têm reforço pendente.")] : rdoGradePecas(l, tudo, true, sel, alterna)));
      };
      pinta();
      return [rdoSub("Como está?"), rdoOps(o, "estado", RDO_REFORCO, re, { n: 3, depois: () => { o.uids = []; } }), ...(o.estado === MP_PRECISA ? rdoCamposReforco(o, re) : []), rdoSub("Quais peças?"), tudo.length > 0 && rdoBusca("Buscar peça", q, v => { q = v; pinta(); }), caixa,
        o.uids.length > 0 && rdoSub(rdoPlural(o.uids.length, "peça escolhida", "peças escolhidas")),
        rdoMais("Peça que não está na lista", rdoCampo("Nome da peça", o, "fora", { maxLength: 80 }))];
    } });
}
const rdoCamposReforco = (o, re) => [rdoSub("O que a peça precisa?"), rdoSugestoes(RDO_REFORCOS, o, "reforco", re), rdoCampo("Complete ou escreva", o, "reforco", { placeholder: "Ex.: chapa no consolo" })];

// grade de números de uma peça (ou das peças que só têm uma unidade)
function rdoGrupoPecas(nome, sub, l, unicas, sel, alterna) {
  const us = l.map(x => x.uid), cheio = us.every(u => sel.has(u));
  const botao = x => rdoH("button", { type: "button", className: "rdo-num" + (x.u.rep ? " rep" : rdoRefEspera(x) ? " ref" : ""), "aria-pressed": sel.has(x.uid), "aria-label": `${x.nomePeca} número ${x.n}${x.etapa ? ", etapa " + x.etapa : ""}${x.u.rep ? ", reprovada" : ""}${rdoRefEspera(x) ? ", " + rdoRefHoje(x).toLowerCase() : ""}`, onclick: () => alterna([x.uid], !sel.has(x.uid)) }, unicas ? x.nomePeca : "nº " + x.n, x.u.rep && h("small", {}, "reprovada"), rdoRefEspera(x) && h("small", {}, "reforço"));
  return rdoH("section", { className: "rdo-grupo" }, h("div", { className: "rdo-gcab" }, h("span", {}, h("b", {}, nome), h("small", {}, sub)), rdoBt("rdo-chip", cheio ? "Nenhuma" : "Todas", () => alterna(us, !cheio), null, { "aria-label": `${cheio ? "Desmarcar" : "Marcar"} todas: ${nome}` })),
    rdoH("div", { className: "rdo-nums" + (unicas ? " largos" : "") }, l.map(botao)));
}
function rdoGradePecas(l, tudo, todas, sel, alterna) {
  const chave = x => mpChave(x.nomePeca, x.etapa), total = new Map(), gs = new Map(), corte = l.slice(0, MP_LIMITE_LISTA), conta = n => (todas ? rdoPlural(n, "peça", "peças") : (n > 1 ? "faltam " : "falta ") + n);
  tudo.forEach(x => total.set(chave(x), (total.get(chave(x)) || 0) + 1));
  corte.forEach(x => { if (!gs.has(chave(x))) gs.set(chave(x), []); gs.get(chave(x)).push(x); });
  const unicas = [...gs].filter(([k]) => total.get(k) === 1).flatMap(([, v]) => v);
  return [...(l.length > corte.length ? [rdoNota(`Mostrando ${corte.length} de ${l.length} peças. Busque pelo nome.`)] : []), ...(unicas.length ? [rdoGrupoPecas("Peças únicas", conta(unicas.length), unicas, true, sel, alterna)] : []),
    ...[...gs].filter(([k]) => total.get(k) > 1).map(([, v]) => rdoGrupoPecas(v[0].nomePeca, [v[0].etapa && "Etapa " + v[0].etapa, conta(v.length)].filter(Boolean).join(" · "), v, false, sel, alterna)),
    ...(gs.size ? [] : [rdoNota(!tudo.length ? "Esta obra não tem peças cadastradas. Escreva o nome." : todas ? "Nenhuma peça com esse nome." : "Nenhuma peça aqui. Toque em “Mostrar todas”.")])];
}
function rdoEscolherPecas(mc) {
  const r = mtRdoD, problema = mc === "Reprovada", tudo = rdoUnidades(), etapas = [...new Set(tudo.map(x => x.etapa).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })); let q = "", et = "", todas = problema;
  const hojeTem = new Map(r.pecas.map(p => [p.uid, p.marcas || []])), marcada = (x, m) => !!x.u.m[m] || (hojeTem.get(x.uid) || []).includes(m);
  const usaChegada = tudo.some(x => marcada(x, "Recebida")); // obra que não marca a chegada: mostra tudo o que falta montar
  const aparece = x => todas || (!marcada(x, mc) && (mc !== "Montada" || !usaChegada || marcada(x, "Recebida")));
  rdoFicha({ titulo: problema ? "Qual peça tem problema?" : RDO_ACOES[mc][2], obj: { uids: [], fora: "", tipo: "Reprovada", motivo: "" }, okTxt: problema ? "Registrar" : `Marcar: ${RDO_MARCA[mc][0].toLowerCase()}`,
    valida: o => (!o.uids.length && !o.fora.trim() ? "Toque no número das peças." : problema && !o.motivo.trim() && "Diga qual é o problema."),
    guardar: o => {
      const nome = o.fora.trim().toUpperCase(), l = [...tudo.filter(x => o.uids.includes(x.uid)), ...(nome ? [{ nomePeca: nome, etapa: "", n: 1, volUnit: 0, idQual: "", uid: mpUid(nome, "", 1) }] : [])];
      rdoMarcarPecas(l, problema ? o.tipo : mc, problema ? o.motivo.trim() : ""); rdoAvisa(rdoPlural(l.length, "peça lançada", "peças lançadas") + ".");
    },
    corpo: (o, re) => {
      const sel = new Set(o.uids), caixa = h("div"), alterna = (uids, por) => { o.uids = por ? [...new Set([...o.uids, ...uids])] : o.uids.filter(x => !uids.includes(x)); re(); };
      const pinta = () => caixa.replaceChildren(...rdoGradePecas(tudo.filter(x => sel.has(x.uid) || (aparece(x) && (!et || x.etapa === et) && (!q || `${x.nomePeca} ${x.n}`.toUpperCase().includes(q)))), tudo, todas, sel, alterna));
      pinta();
      const filtroEtapa = etapas.length > 4 ? rdoH("select", { className: "rdo-local", "aria-label": "Etapa", onchange: ev => { et = ev.target.value; pinta(); } }, h("option", { value: "" }, "Todas as etapas"), etapas.map(e => h("option", { value: e, selected: et === e }, "Etapa " + e))) : etapas.map(e => rdoChip("Etapa " + e, et === e, () => { et = et === e ? "" : e; re(); }));
      const fora = rdoCampo("Nome da peça", o, "fora", { maxLength: 80 });
      return [...(tudo.length ? [rdoBusca("Buscar peça", q, v => { q = v; pinta(); }), rdoH("div", { className: "rdo-chips" }, filtroEtapa, !problema && rdoChip("Mostrar todas", todas, () => { todas = !todas; re(); }))] : []), caixa,
        ...(problema ? [rdoSub("O que vai acontecer com ela?"), rdoOps(o, "tipo", [["Reprovada", "Fica na obra, reprovada", "alerta"], ["Devolvida", "Volta para a fábrica", "volta"]], re, { cls: "ruim" }), ...rdoCamposMotivo(o, re)] : []),
        o.uids.length > 0 && rdoSub(rdoPlural(o.uids.length, "peça escolhida", "peças escolhidas")), tudo.length ? rdoMais("Peça que não está na lista", fora) : fora];
    } });
}
function rdoResolverPeca(x) {
  rdoFicha({ titulo: `${x.nomePeca} nº ${x.n}: o que foi feito?`, obj: { mc: "Reparada" }, corpo: (o, re) => [rdoOps(o, "mc", ["Reparada", "Resolvida", "Devolvida"].map(m => [m, ...RDO_MARCA[m]]), re, { n: 1, cls: "lado" })],
    guardar: o => rdoMarcarPecas([x], o.mc, o.mc === "Devolvida" ? x.u.rep.motivo || "Reprovada na obra" : "") });
}
function rdoFichaPeca(i) {
  const r = mtRdoD, p = r.pecas[i], nome = mpRot(p) || "Peça sem nome", u = p.uid && mpMapaUnidades(rdoCatalogo()).get(p.uid)?.u;
  const nFotos = ((r.fotosOcorrencias || {})[p.refFoto] || []).length;
  const remover = async () => (!nFotos || await confirmar(`${nome} tem ${rdoPlural(nFotos, "foto", "fotos")} de reforço neste dia. Se tirar a peça, elas deixam de aparecer. Tirar mesmo assim?`)) && rdoComDesfazer(`${nome} saiu do dia.`, () => { if (p.marcas) mpTirarOc(r, p); r.pecas.splice(i, 1); });
  if (!p.marcas) return rdoFicha({ titulo: nome, obj: p, remover, guardar: o => { r.pecas[i] = o; }, corpo: o => [rdoNota(`Lançada no modelo antigo: ${p.qtd || 0} un. · ${p.status || "Montada"}${p.etapa ? " · Etapa " + p.etapa : ""}.`), rdoCampo("Observação", o, "obs")] });
  const marcas = (o, re) => MP_MARCAS.filter(m => !MP_REFORCO.includes(m) && (!MP_OK.includes(m) || (u && u.rep) || o.marcas.some(x => MP_OK.includes(x)))).map(m => {
    const on = o.marcas.includes(m);
    return rdoBt("rdo-op lado " + (MP_MOTIVO.includes(m) ? "ruim" : "pront"), RDO_MARCA[m][0], () => { o.marcas = on ? o.marcas.filter(x => x !== m) : mpJuntar(o.marcas, m); re(); }, RDO_MARCA[m][1], { "aria-pressed": on });
  });
  // situação do reforço no dia, o que precisa e as fotos (só depois de salvar o RDO, como nas paradas)
  const fotos = p.refFoto && r.salvas.has(p.refFoto) ? mtOcFotos(r, { id: p.refFoto }, rdoLer()) : null;
  const reforco = (o, re) => {
    const est = mpRefMarca(o), toca = m => { o.marcas = est === m ? o.marcas.filter(x => x !== m) : mpJuntar(o.marcas, m); if (!o.reforco && u && u.ref) o.reforco = u.ref.texto; re(); };
    return [rdoSub("Reforço ou inserido"), rdoH("div", { className: "rdo-ops", style: "--n:3", role: "group", "aria-label": "Reforço ou inserido" }, RDO_REFORCO.map(([m, t, ic]) => rdoBt("rdo-op", t, () => toca(m), ic, { "aria-pressed": est === m }))),
      ...(est ? [...rdoCamposReforco(o, re), fotos || rdoNota("Para pôr a foto: guarde, salve o RDO e abra a peça de novo.")] : [])];
  };
  rdoFicha({ titulo: nome, obj: p, remover, valida: o => (mpTemMotivo(o) && !String(o.motivo || "").trim() ? "Diga qual é o problema da peça." : mpRefMarca(o) === MP_PRECISA && !String(o.reforco || "").trim() && "Diga o que a peça precisa."),
    guardar: o => { mpAcertar(o); r.pecas[i] = o; if (mpTemMotivo(o)) mpOcDaPeca(r, o); else mpTirarOc(r, o); },
    corpo: (o, re) => [rdoNota(u ? (mpAntes(u) ? "Antes de hoje: " + mpAntes(u) : "Nada antes de hoje.") : "Fora da lista de peças da obra."), rdoH("div", { className: "rdo-ops" }, marcas(o, re)), ...(mpTemMotivo(o) ? rdoCamposMotivo(o, re) : []), ...reforco(o, re), rdoCampo("Observação", o, "obs")] });
}

// ---- paradas ----
const rdoAberta = () => mtRdoD.ocorrencias.find(mpAberta);
function rdoVoltou() {
  const r = mtRdoD, o = rdoAberta(), i = r.ocorrencias.indexOf(o), a = rdoAgora(), m = mpMinEntre(o.inicio, a);
  if (m == null || r.data !== hoje || !((o.pessoasNomes || []).length || (o.maquinas || []).length)) return rdoFichaParada(null, i); // menos de 1 minuto, outro dia ou sem dizer quem parou: completa à mão
  rdoComDesfazer(`Voltou às ${a}. Parado ${mpTempo(m)}.`, () => { o.fim = a; mpAcertarParada(o); });
}
async function rdoParouAgora() { // a hora é a do toque, mesmo que antes precise buscar a equipe
  const ini = mtRdoD.data === hoje ? { inicio: rdoAgora() } : null;
  if (!mtRdoD.pessoas.length && await confirmar("A equipe de hoje está vazia. Copiar a do dia anterior?")) await mtRdoCopiar();
  rdoFichaParada(ini);
}
function rdoAtalhoParada() {
  const o = rdoAberta();
  if (o) return h("div", { className: "rdo-parou aberta" }, rdoIco("pare"), h("span", {}, h("b", {}, `Parado desde ${o.inicio}`), h("small", {}, rdoRot(RDO_MOTIVOS, o.tipo))), rdoBt("rdo-bt volta rdo-edita", "Voltou", rdoVoltou, "vai"));
  return h("div", { className: "rdo-parou rdo-edita" }, rdoIco("pare"), h("span", {}, h("b", {}, "Parou?"), h("small", {}, "Gente ou máquina")), rdoBt("rdo-bt pare", mtRdoD.data === hoje ? "Parou agora" : "Registrar", rdoParouAgora));
}
// por: {responsável: {hh, hm}} em minutos; he: minutos de hora extra
const rdoCel = m => rdoH("td", {}, mpTempo(m), Math.round(m) % 60 > 0 && h("small", {}, mpDec(m)));
const rdoCols = (...ts) => h("thead", {}, h("tr", {}, ...ts.map(t => h("th", { scope: "col" }, t))));
function rdoTabelaHoras(por, he) {
  const linhas = [...new Set(["Cliente", ...RDO_RESPS.map(x => x[0]), ...Object.keys(por)])].filter(k => k === "Cliente" || (por[k] && (por[k].hh || por[k].hm))), vs = Object.values(por);
  return h("table", { className: "rdo-horas" }, rdoCols("Por causa de", "Homem parado", "Máquina parada"),
    h("tbody", {}, ...linhas.map(k => { const v = por[k] || { hh: 0, hm: 0 }; return h("tr", { className: k === "Cliente" ? "cli" : "" }, h("th", { scope: "row" }, k === "—" ? "Não informado" : k), rdoCel(v.hh), rdoCel(v.hm)); })),
    h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Total parado"), rdoCel(rdoSoma(vs, x => x.hh)), rdoCel(rdoSoma(vs, x => x.hm))), h("tr", {}, h("th", { scope: "row" }, "Hora extra"), rdoCel(he), h("td", {}, "–"))));
}
// quem: [{resp, maquina, nome, qtd, min}]: o que o Comercial usa para pôr preço
function rdoTabelaQuem(quem) {
  if (!quem.length) return null;
  const l = [...quem].sort((a, b) => a.maquina - b.maquina || b.min - a.min), resps = [...new Set([...RDO_RESPS.map(x => x[0]), ...l.map(x => x.resp)])].filter(k => l.some(x => x.resp === k));
  const linha = x => h("tr", {}, rdoH("th", { scope: "row" }, x.nome, x.maquina && h("small", {}, "máquina")), h("td", {}, String(x.qtd)), rdoCel(x.min));
  return h("div", {}, rdoSub("Por função e por máquina"), h("table", { className: "rdo-horas" }, rdoCols("Quem parou", "Quantos", "Total parado"),
    ...resps.map(k => h("tbody", {}, h("tr", { className: "resp" + (k === "Cliente" ? " cli" : "") }, h("th", { colSpan: 3, scope: "rowgroup" }, "Por causa de: " + (k === "—" ? "Não informado" : k))), ...l.filter(x => x.resp === k).map(linha)))));
}
function rdoHorasDoDia() {
  const a = mpApropriar(mtRdoD);
  return [rdoTabelaHoras(a.por, rdoSoma(mtRdoD.pessoas, p => mpMin(p.horasExtra))), rdoNota("Horas somadas: 1h de parada com 4 pessoas dá 4h de homem parado. O número menor é o mesmo tempo em decimal."),
    rdoTabelaQuem(a.quem.map(q => ({ resp: q.resp, maquina: q.tipo === "m", nome: q.nome, qtd: q.ids.length, min: q.min })))];
}
// acumulado da obra: só o que já foi salvo; busca no servidor ao abrir
let rdoAcum = { de: "", ate: "" };
function rdoAcumulado() {
  const obra = mtRdoD.obra, caixa = h("div"), mes = hoje.slice(0, 8) + "01", periodos = [["7 dias", lgSomaDia(hoje, -6)], ["Este mês", mes], ["Obra toda", RDO_DESDE_SEMPRE]];
  if (!rdoAcum.de) rdoAcum = { de: mes, ate: hoje };
  const troca = (de, ate) => { rdoAcum = { de, ate }; buscar(); };
  const dia = (t, v, fn) => h("label", { className: "rdo-campo" }, t, h("input", { type: "date", value: v === RDO_DESDE_SEMPRE ? "" : v, onchange: e => fn(e.target.value) }));
  const filtros = () => [h("div", { className: "rdo-chips" }, ...periodos.map(([t, de]) => rdoChip(t, rdoAcum.de === de && rdoAcum.ate === hoje, () => troca(de, hoje)))),
    h("div", { className: "rdo-dupla", style: "margin-bottom:12px" }, dia("De", rdoAcum.de, v => troca(v || RDO_DESDE_SEMPRE, rdoAcum.ate)), dia("Até", rdoAcum.ate, v => troca(rdoAcum.de, v || hoje)))];
  async function buscar() {
    const pedido = rdoAcum; caixa.replaceChildren(...filtros(), rdoNota("Somando…"));
    try {
      const d = await api("getMontagemApropriacao", pedido.de, pedido.ate, obra); if (pedido !== rdoAcum) return;
      const por = {}, chave = x => (x === "Não informado" ? "—" : x);
      d.paradas.forEach(x => { const g = (por[chave(x.responsavel)] ||= { hh: 0, hm: 0 }); g.hh += mpMin(x.hh); g.hm += mpMin(x.hm); });
      const cli = por.Cliente || { hh: 0, hm: 0 }, quem = rdoTabelaQuem(d.paradasQuem.map(x => ({ resp: chave(x.responsavel), maquina: x.tipo === "Máquina", nome: x.nome, qtd: x.qtd, min: mpMin(x.horas) })));
      caixa.replaceChildren(...filtros(), rdoFaixa(`Por causa do Cliente: ${mpTempo(cli.hh)} de homem parado e ${mpTempo(cli.hm)} de máquina parada`, rdoPlural(d.totalRdos, "RDO salvo no período", "RDOs salvos no período"), null, "am"),
        rdoTabelaHoras(por, rdoSoma(d.pessoas, p => mpMin(p.horasExtraTotal))), ...(quem ? [quem] : []));
    } catch (e) { if (pedido === rdoAcum) caixa.replaceChildren(...filtros(), rdoNota("Não deu para somar agora. Precisa de internet."), rdoBt("rdo-bt s", "Tentar de novo", buscar, "repete")); }
  }
  return h("details", { className: "rdo-mais", "data-ver": "1", ontoggle: e => { if (e.target.open && !caixa.firstChild) buscar(); } }, h("summary", {}, "Acumulado da obra"), caixa);
}
function rdoCartaoParada(o, i, ap) {
  const r = mtRdoD, x = ap.item[o.id || "#" + i] || { hh: 0, hm: 0 }, np = mpPessoas(o, r.pessoas.length), nm = (o.maquinas || []).length, m = mpMinEntre(o.inicio, o.fim) ?? (o.inicio ? 0 : mpMin(o.impactoHoras)), nf = (r.fotosOcorrencias[o.id] || []).length, nome = rdoRot(RDO_MOTIVOS, o.tipo);
  return rdoLinha({ icone: rdoIcn(RDO_MOTIVOS, o.tipo) || "alerta", titulo: nome, abrir: () => rdoFichaParada(null, i),
    texto: [(o.inicio || o.fim) && `${o.inicio || "?"} às ${o.fim || "…"}`, m > 0 && `${mpTempo(m)} no relógio`, np > 0 && (m > 0 || o.inicio) && rdoPlural(np, "pessoa", "pessoas"), nm > 0 && rdoPlural(nm, "máquina", "máquinas"), o.descricao !== nome && o.descricao, o.acao].filter(Boolean).join(" · "),
    etqs: [x.hh > 0 && rdoEtq(mpTempo(x.hh) + " de homem parado", "ruim"), x.hm > 0 && rdoEtq(mpTempo(x.hm) + " de máquina parada", "ruim"), (m * np > x.hh || (o.inicio && m * nm > x.hm)) && rdoEtq("sem repetir horário"),
      o.responsavel && o.responsavel !== "—" && rdoEtq(o.responsavel), nf > 0 && rdoEtq(rdoPlural(nf, "foto", "fotos"))] });
}
function rdoTelaParadas() {
  const r = mtRdoD, ehHoje = r.data === hoje;
  if (!r.ocorrencias.length) {
    return [h("div", { className: "rdo-ops rdo-edita" }, rdoBt("rdo-op alto pront", "Não parou", () => { if (!r.semParada) { r.semParada = true; rdoMudou(); } rdoIr("servicos"); }, "ok", { "aria-pressed": !!r.semParada }), rdoBt("rdo-op alto ruim", ehHoje ? "Parou agora" : "Sim, parou", rdoParouAgora, "pare")),
      ehHoje && rdoBt("rdo-bt s cheio rdo-edita", "Parou mais cedo", () => rdoFichaParada(), "relogio", { style: "margin-top:8px" }), rdoNota(rdoLer() ? (r.semParada ? "Nada parou neste dia." : "Nenhuma parada anotada.") : "Chuva, espera do cliente, carreta atrasada, máquina quebrada ou outro problema."), rdoAcumulado()];
  }
  const ap = mpApropriar(r);
  return [rdoAberta() && rdoAtalhoParada(), h("div", { className: "rdo-cartoes" }, ...r.ocorrencias.map((o, i) => rdoCartaoParada(o, i, ap))),
    rdoH("div", { className: "rdo-dupla rdo-edita", style: "margin-top:12px" }, !rdoAberta() && ehHoje && rdoBt("rdo-bt pare", "Parou agora", rdoParouAgora, "pare"), rdoBt("rdo-bt s", "Outra parada", () => rdoFichaParada(), "mais")),
    rdoSub("Horas do dia"), ...rdoHorasDoDia(), rdoAcumulado()];
}

// ---- ficha da parada ----
// ini: valores de uma parada nova; i: qual editar; que: "p" pessoas, "m" máquinas, "pm" os dois
function rdoFichaParada(ini, i = -1, que = "") {
  const r = mtRdoD, nova = i < 0, velha = nova ? { id: lgOcId(), tipo: "", descricao: "", responsavel: "—", acao: "", inicio: "", fim: "", impactoHoras: 0, pessoasParadas: 0, ...ini } : r.ocorrencias[i];
  const nomes = rdoNomes(), semLista = nova || !velha.inicio, qtd = mpPessoas(velha, r.pessoas.length);
  const ps = velha.pessoasNomes?.length ? velha.pessoasNomes : semLista ? nomes : [], ms = velha.maquinas?.length ? velha.maquinas : semLista ? r.equipamentos : [];
  const maqs = new Map([...(velha.maquinas || []), ...r.equipamentos].map(e => [mpChaveMaq(e), { veiculoId: e.veiculoId || "", nome: e.nome || "" }])), gente = [...new Set([...nomes, ...ps])], opsMaq = [...maqs].map(([k, m]) => [k, rdoNomeMaq(m)]);
  const daPeca = r.pecas.some(p => p.ocId && p.ocId === velha.id), antiga = !nova && !velha.inicio && velha.impactoHoras > 0, soNumero = !nova && !!velha.inicio && !Array.isArray(velha.pessoasNomes) && qtd > 0; // RDO antigo com a quantidade, sem os nomes
  const semNinguem = !nova && !!velha.fim && !soNumero && !ps.length && !ms.length, outras = r.ocorrencias.filter(x => x !== velha && mpMinEntre(x.inicio, x.fim) != null), tem = (o, x) => o._que.includes(x); let trocar = !velha.tipo;
  const fotos = !nova && r.salvas.has(velha.id) ? mtOcFotos(r, velha, rdoLer()) : null;
  const quemRepete = o => {
    const cruza = outras.filter(y => mpRelogio(y.inicio) < mpRelogio(o.fim) && mpRelogio(o.inicio) < mpRelogio(y.fim));
    return [...new Set(cruza.flatMap(y => [...(tem(o, "p") ? o.pessoasNomes.filter(n => (y.pessoasNomes || []).some(z => rdoIgual(z, n))) : []), ...(tem(o, "m") ? (y.maquinas || []).filter(m => o._maq.includes(mpChaveMaq(m))).map(rdoNomeMaq) : [])]))];
  };
  const calcula = (o, conta) => {
    const x = mpMinEntre(o.inicio, o.fim), np = o.pessoasNomes.length || (soNumero ? qtd : 0), rep = x == null ? [] : quemRepete(o), frase = (n, um, v, q) => h("p", {}, `${mpTempo(x)} parado × ${rdoPlural(n, um, v)} =`, h("b", {}, `${mpTempo(x * n)} de ${q}`));
    const titulo = x != null ? `${mpTempo(x)} no relógio` : o.inicio && !o.fim ? `Parado desde ${o.inicio}` : o.inicio || o.fim ? "Confira os horários" : antiga ? `${mpTempo(mpMin(velha.impactoHoras))} digitadas no RDO antigo` : "Sem horário: fica só o registro";
    conta.replaceChildren(rdoH("div", { className: "rdo-conta", role: "status" }, h("b", {}, titulo), x != null && tem(o, "p") && frase(np, "pessoa", "pessoas", "homem parado"), x != null && tem(o, "m") && frase(o._maq.length, "máquina", "máquinas", "máquina parada")),
      ...(rep.length ? [h("div", { style: "margin-top:8px" }, rdoFaixa("Já paradas nesse horário: " + rep.join(", "), "No total do dia, o tempo repetido conta uma vez só.", null, "am"))] : []));
  };
  const valida = o => {
    if (!o.tipo) return "Escolha o motivo.";
    if (o.fim && !o.inicio) return "Falta a hora em que parou.";
    if (o.inicio && !o.fim && r.ocorrencias.some(x => x !== velha && mpAberta(x))) return "Já tem uma parada aberta. Preencha a hora em que voltou.";
    if (o.inicio && !o.fim && r.data !== hoje && !mpAberta(velha)) return "Falta a hora em que voltou.";
    if (o.fim && mpMinEntre(o.inicio, o.fim) == null) return "A volta precisa ser depois da parada.";
    return o.fim && !semNinguem && ((tem(o, "p") && !o.pessoasNomes.length && !soNumero) || (tem(o, "m") && !o._maq.length)) && "Marque quem parou: pessoas, máquinas ou os dois.";
  };
  const guardar = ({ _maq, _que, ...o }) => {
    if (o.inicio) {
      if (!_que.includes("p")) o.pessoasNomes = []; else if (soNumero && !o.pessoasNomes.length) delete o.pessoasNomes;
      o.maquinas = _que.includes("m") ? _maq.map(k => maqs.get(k)) : []; if (!o.maquinas.length && !velha.maquinas) delete o.maquinas;
      if (!o.fim) o.impactoHoras = 0;
    } else if (nova || velha.inicio) Object.assign(o, { pessoasNomes: [], maquinas: [], impactoHoras: 0 });
    else for (const k of ["pessoasNomes", "maquinas"]) { if (velha[k]) o[k] = velha[k]; else delete o[k]; } // RDO antigo sem horário: guarda o que foi digitado
    mpAcertarParada(o); if (!mpTemConteudo(o)) o.descricao = rdoRot(RDO_MOTIVOS, o.tipo); // o servidor joga fora ocorrência vazia
    if (nova) r.ocorrencias.push(o); else r.ocorrencias[i] = o;
  };
  const corpo = (o, re) => {
    if (trocar) return [h("div", { className: "rdo-ops" }, ...RDO_MOTIVOS.map(([v, t, ic]) => rdoBt("rdo-op alto", t, () => { o.tipo = v; if (o.responsavel === "—" && RDO_RESP_SUGERIDA[v]) o.responsavel = RDO_RESP_SUGERIDA[v]; trocar = false; re(); }, ic, { "aria-pressed": o.tipo === v })))];
    const conta = h("div"), hora = (t, k) => rdoH("div", {}, rdoCampo(t, o, k, { type: "time" }, () => calcula(o, conta)), r.data === hoje && !rdoLer() && rdoBt("rdo-chip", "Agora", () => { o[k] = rdoAgora(); re(); }, "relogio", { style: "margin-top:6px", "aria-label": t + ": agora" }));
    calcula(o, conta);
    return [rdoFaixa(rdoRot(RDO_MOTIVOS, o.tipo), "Motivo", !daPeca && rdoBt("rdo-bt s rdo-edita", "Trocar", () => { trocar = true; re(); }), ""),
      rdoSub("Por causa de quem?"), h("div", { className: "rdo-chips" }, ...RDO_RESPS.map(([v, t]) => rdoChip(t, o.responsavel === v, () => { o.responsavel = v; re(); }))),
      rdoSub("De que horas até que horas?"), h("div", { className: "rdo-dupla" }, hora("Parou", "inicio"), hora("Voltou", "fim")),
      rdoSub("O que parou?"), rdoOps(o, "_que", RDO_PAROU, re, { n: 3, cls: "alto" }),
      ...(tem(o, "p") ? [rdoSub("Quem parou?"), soNumero && rdoNota(`O RDO antigo só tem a quantidade: ${qtd}. Marque os nomes se souber.`), gente.length ? rdoVarios(gente.map(n => [n, n]), o, "pessoasNomes", re, "Todos") : rdoNota("Lance a equipe primeiro, no bloco Equipe.")] : []),
      ...(tem(o, "m") ? [rdoSub("Quais máquinas?"), opsMaq.length ? rdoVarios(opsMaq, o, "_maq", re, "Todas") : rdoNota("Lance a máquina primeiro, no bloco Máquinas.")] : []), conta,
      rdoMais("Detalhes e fotos (se quiser)", rdoCampo("O que aconteceu", o, "descricao"), rdoCampo("O que foi feito", o, "acao"), rdoSub("Fotos"), fotos || rdoNota(rdoLer() ? "Sem fotos." : "Para pôr foto: guarde a parada, salve o RDO e abra a parada de novo."))];
  };
  rdoFicha({ titulo: nova ? "O que parou o serviço?" : "Parada", okTxt: "Guardar parada", valida, guardar, corpo, remover: nova || daPeca ? null : () => rdoComDesfazer("Parada tirada do RDO.", () => r.ocorrencias.splice(i, 1)),
    obj: { ...velha, inicio: velha.inicio || "", fim: velha.fim || "", responsavel: velha.responsavel || "—", pessoasNomes: ps, _maq: ms.map(mpChaveMaq), _que: que || (ps.length && ms.length ? "pm" : ms.length && !soNumero ? "m" : "p") } });
}
