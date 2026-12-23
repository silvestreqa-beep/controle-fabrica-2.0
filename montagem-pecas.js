// MONTAGEM · peças uma a uma e horas paradas.
// Cada unidade de uma peça (P3 PILAR nº 2) ganha marcas no RDO do dia: recebida, montada, solidarizada, acabamento, reprovada,
// reparada (consertada em campo), resolvida (liberada sem reparo) ou devolvida (voltou para a fábrica: as etapas recomeçam).
// As marcas ficam no próprio RDO (dados.pecas); a situação da unidade é a soma de todos os RDOs da obra, em ordem de data.
// Reforço ou inserido: precisa → em execução → concluído. Corre ao lado das etapas; a peça pode ser montada com ele pendente.
// O que precisa fica em p.reforco; as fotos do dia, em montagem_rdo_fotos com ocorrencia = p.refFoto.
// RDO antigo: peça sem "marcas" vale como "qtd" unidades montadas, nas primeiras ainda sem montagem.
const MP_ETAPAS = ["Recebida", "Montada", "Solidarizada", "Acabamento"];
const MP_PRECISA = "Precisa de reforço", MP_EXECUTA = "Reforço em execução", MP_CONCLUIU = "Reforço concluído";
const MP_REFORCO = [MP_PRECISA, MP_EXECUTA, MP_CONCLUIU]; // no mesmo dia vale só uma
const MP_MARCAS = [...MP_ETAPAS, "Reprovada", "Reparada", "Resolvida", "Devolvida", ...MP_REFORCO];
const MP_OK = ["Reparada", "Resolvida"]; // tiram a reprovação
const MP_MOTIVO = ["Reprovada", "Devolvida"]; // pedem motivo e viram ocorrência ligada à peça (fotos)
const MP_RESP = ["—", "Cliente", "Nossa empresa", "Terceiro", "Clima"];
const MP_LIMITE_LISTA = 300; // na janela de escolher: acima disso pede para buscar

const mpChave = (nome, etapa) => `${String(nome || "").trim().toUpperCase()}|${String(etapa || "").trim().toUpperCase()}`;
const mpUid = (nome, etapa, n) => `${mpChave(nome, etapa)}#${n}`;
const mpRot = p => (p.n ? `${p.nomePeca} nº ${p.n}` : p.nomePeca);

const mpRefMarca = p => (p.marcas || []).find(x => MP_REFORCO.includes(x)) || "";
const mpRefPendente = u => !!u.ref && u.ref.estado !== MP_CONCLUIU;
// situação do reforço da unidade depois do registro r; antes = a que ela tinha
function mpRefSeguinte(antes, estado, r) {
  const novo = !antes || (estado === MP_PRECISA && antes.estado === MP_CONCLUIU); // concluiu e precisou de novo
  return { estado, data: r.data, desde: novo ? r.data : antes.desde, texto: r.reforco || (novo ? "" : antes.texto),
    fotos: [...(antes ? antes.fotos : []), ...(r.refFoto ? [{ id: r.refFoto, estado, data: r.data }] : [])] };
}

// regs: [{data, n, marcas, qtd, motivo, reforco, refFoto}] em ordem de data
// → unidades [{n, m:{Recebida: data…}, rep:{data, motivo}|null, dev:{data, motivo}|null, ref:{estado, data, desde, texto, fotos}|null, hist:[…]}]
function mpSituacao(total, regs) {
  const un = [];
  const pega = n => { while (un.length < n) un.push({ n: un.length + 1, m: {}, rep: null, dev: null, ref: null, hist: [] }); return un[n - 1]; };
  pega(total);
  for (const r of regs) {
    if (!Array.isArray(r.marcas)) { // RDO antigo: qtd montadas
      for (let i = 0; i < (Number(r.qtd) || 0); i++) {
        let u = un.find(x => !x.m.Montada); if (!u) u = pega(un.length + 1);
        u.m.Montada = r.data; u.hist.push({ data: r.data, marcas: ["Montada"] });
      }
      continue;
    }
    const u = pega(Number(r.n) || 1);
    for (const mc of MP_MARCAS.filter(x => r.marcas.includes(x))) { // devolvida por último: a peça sai no fim do dia
      if (mc === "Recebida" && u.dev) { u.dev = null; u.m = {}; } // voltou da fábrica: recomeça
      if (MP_ETAPAS.includes(mc)) u.m[mc] = u.m[mc] || r.data;
      else if (mc === "Reprovada") u.rep = { data: r.data, motivo: r.motivo || "" };
      else if (MP_OK.includes(mc)) u.rep = null;
      else if (mc === "Devolvida") { u.dev = { data: r.data, motivo: r.motivo || "" }; u.m = {}; u.rep = null; }
      else if (MP_REFORCO.includes(mc)) u.ref = mpRefSeguinte(u.ref, mc, r);
    }
    u.hist.push({ data: r.data, marcas: r.marcas, motivo: r.motivo || "" });
  }
  return un;
}
const mpContar = un => Object.fromEntries([...MP_ETAPAS.map(e => [e, un.filter(u => u.m[e]).length]), ["Reprovada", un.filter(u => u.rep).length], ["Devolvida", un.filter(u => u.dev).length],
  ...MP_REFORCO.map(e => [e, un.filter(u => u.ref && u.ref.estado === e).length])]);

// impedimentos com hora parada de uma lista de RDOs {data, obra, dados}
const mpPessoas = (oc, nRdo) => (oc.pessoasParadas == null || oc.pessoasParadas === "" ? nRdo : Number(oc.pessoasParadas) || 0);
const mpHH = (oc, nRdo) => Math.round((Number(oc.impactoHoras) || 0) * mpPessoas(oc, nRdo) * 100) / 100;
// Contas em minutos inteiros; a tela mostra "1h30" e o decimal como apoio.
const mpRelogio = s => { const x = /^(\d{1,2}):(\d{2})/.exec(String(s || "")); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
// minutos entre "HH:MM" e "HH:MM" do mesmo dia; null se faltar um dos dois ou o fim não vier depois do início
function mpMinEntre(ini, fim) { const a = mpRelogio(ini), b = mpRelogio(fim); return a == null || b == null || b <= a ? null : b - a; }
const mpHorasEntre = (ini, fim) => { const m = mpMinEntre(ini, fim); return m == null ? null : Math.round(m / 60 * 100) / 100; };
const mpMin = hs => Math.round((Number(hs) || 0) * 60); // horas gravadas → minutos
const mpTempo = min => { const m = Math.round(Number(min) || 0), H = Math.floor(m / 60), M = m % 60; return H && M ? `${H}h${String(M).padStart(2, "0")}` : H || !M ? `${H}h` : `${M}min`; };
const mpDec = min => `${mpNum(min / 60)} h`;
const mpAberta = o => mpRelogio(o.inicio) != null && !o.fim; // parada que ainda não terminou
const mpFaltou = p => p.turno === "Falta / Chuva"; // continua na lista, mas não conta como dia trabalhado
// parada com início, fim e pessoas escolhidas: horas e quantidade saem daí (RDO antigo fica com os números digitados)
function mpAcertarParada(o) {
  const hs = mpHorasEntre(o.inicio, o.fim);
  if (hs != null) o.impactoHoras = hs;
  if (Array.isArray(o.pessoasNomes)) o.pessoasParadas = o.pessoasNomes.length;
  return o;
}
// linha de ocorrência que vale salvar: parada só com horário, horas ou pessoas também conta (a descrição é opcional)
const mpTemConteudo = o => !!(o.descricao || o.acao || o.inicio || o.fim || Number(o.impactoHoras) > 0 || (o.pessoasNomes || []).length || (o.maquinas || []).length);
// horas trabalhadas da máquina: da chegada à saída (pode virar a noite), menos o tempo parado. Almoço não é descontado.
// Esperou, quebrou ou parou por chuva sem parada lançada: 0, porque não se sabe quanto trabalhou.
function mpHorasMaquina(e) {
  const a = mpRelogio(e.inicio), b = mpRelogio(e.fim), parada = mpMin(e.horasParadas);
  if (a == null || b == null || (e.status && e.status !== "Operando" && !parada)) return 0;
  return Math.round(Math.max(0, (b < a ? b + 1440 : b) - a - parada) / 60 * 100) / 100;
}
const mpChaveMaq = e => String(e.veiculoId || e.nome || "").trim().toUpperCase();
/* Minutos parados de um RDO sem contar em dobro: a mesma pessoa (ou máquina) em duas paradas no mesmo horário conta uma vez,
   na parada que começou primeiro. par = tempo de relógio; hh = soma das pessoas; hm = soma das máquinas.
   quem = por responsável + função (ou máquina): cada uma tem um custo. Parada antiga (sem horário) vale pelo número digitado. */
function mpApropriar(r) {
  const ate = {}, maq = {}, por = {}, item = {}, quem = {}, tot = { par: 0, hh: 0, hm: 0 }, pessoas = r.pessoas || [];
  const semNomes = "Função não informada", anonimos = n => Array.from({ length: n }, (_, i) => "?" + i);
  const funcaoDe = nome => String(pessoas.find(p => String(p.nome || "").trim().toUpperCase() === nome)?.funcao || "").trim() || "Sem função";
  const junta = (o, tipo, nome, ids, v) => {
    if (!v) return;
    const resp = o.responsavel || "—", g = (quem[[resp, tipo, nome.toUpperCase()].join("|")] ||= { resp, tipo, nome, ids: new Set(), min: 0 });
    ids.forEach(x => g.ids.add(x)); g.min += v;
  };
  const lista = (r.ocorrencias || []).map((o, i) => ({ o, id: o.id || "#" + i })).sort((x, y) => (mpRelogio(x.o.inicio) ?? 1e4) - (mpRelogio(y.o.inicio) ?? 1e4));
  for (const { o, id } of lista) {
    const a = mpRelogio(o.inicio), b = mpRelogio(o.fim), m = mpMinEntre(o.inicio, o.fim), x = { par: 0, hh: 0, hm: 0 }, np = mpPessoas(o, pessoas.length);
    const liquido = k => { const v = Math.max(0, b - Math.max(a, ate[k] ?? 0)); ate[k] = Math.max(ate[k] ?? 0, b); return v; };
    if (m != null) {
      x.par = liquido("dia");
      if (Array.isArray(o.pessoasNomes)) for (const n of o.pessoasNomes) { const k = String(n).trim().toUpperCase(), v = liquido("p:" + k); junta(o, "p", funcaoDe(k), [k], v); x.hh += v; }
      else { x.hh = m * np; junta(o, "p", semNomes, anonimos(np), x.hh); }
      for (const e of o.maquinas || []) { const k = mpChaveMaq(e), v = liquido("m:" + k); x.hm += v; maq[k] = (maq[k] || 0) + v; junta(o, "m", e.nome || "Máquina sem nome", [k], v); }
    } else if (!o.inicio) { x.par = mpMin(o.impactoHoras); x.hh = x.par * np; junta(o, "p", semNomes, anonimos(np), x.hh); }
    item[id] = x;
    const g = (por[o.responsavel || "—"] ||= { par: 0, hh: 0, hm: 0 });
    for (const k of ["par", "hh", "hm"]) { g[k] += x[k]; tot[k] += x[k]; }
  }
  return { ...tot, tot, por, item, maq, quem: Object.values(quem).map(g => ({ ...g, ids: [...g.ids] })) };
}
function mpParadas(rdos) {
  return rdos.flatMap(r => {
    const d = r.dados || {}, n = (d.pessoas || []).length, { item } = mpApropriar(d);
    return (d.ocorrencias || []).map((o, i) => [o, item[o.id || "#" + i]]).filter(([, x]) => x.par || x.hh || x.hm).map(([o, x]) => ({
      data: String(r.data).slice(0, 10), obra: r.obra, tipo: o.tipo || "Outros", responsavel: mpResp(o.responsavel),
      horas: x.par / 60, pessoas: mpPessoas(o, n), hh: x.hh / 60, hm: x.hm / 60, descricao: o.descricao || "",
    }));
  }).sort((a, b) => a.data.localeCompare(b.data));
}
const mpResp = v => (MP_RESP.includes(v) && v !== "—" ? v : "Não informado");
// horas paradas de vários RDOs por obra, responsável e função ou máquina
function mpParadasQuem(rdos) {
  const m = new Map();
  for (const r of rdos) for (const q of mpApropriar(r.dados || {}).quem) {
    const resp = mpResp(q.resp), k = [r.obra, resp, q.tipo, q.nome.toUpperCase()].join("|"), dia = q.ids.filter(x => !x.startsWith("?"));
    const g = m.get(k) || { obra: r.obra, responsavel: resp, tipo: q.tipo === "m" ? "Máquina" : "Função", nome: q.nome, ids: new Set(), semNome: 0, horas: 0 };
    dia.forEach(x => g.ids.add(x)); g.semNome = Math.max(g.semNome, q.ids.length - dia.length); g.horas += q.min / 60; m.set(k, g);
  }
  return [...m.values()].map(({ ids, semNome, ...g }) => ({ ...g, qtd: ids.size + semNome }))
    .sort((a, b) => a.obra.localeCompare(b.obra) || a.responsavel.localeCompare(b.responsavel) || a.tipo.localeCompare(b.tipo) || b.horas - a.horas);
}
const mpNum = v => String(Math.round((Number(v) || 0) * 100) / 100).replace(".", ",");

// ---- RDO: seção 2 (peças do dia) ----
// Acerta os campos que os relatórios antigos já somam: qtd = 1 se montada no dia.
function mpAcertar(p) {
  p.qtd = p.marcas.includes("Montada") ? 1 : 0;
  p.volTotal = Math.round(p.qtd * (Number(p.volUnit) || 0) * 1000) / 1000;
  p.status = p.marcas.join(" · ");
  if (mpRefMarca(p) && !p.refFoto) p.refFoto = lgOcId(); // onde entram as fotos do reforço deste dia
}
// Peça reprovada vira ocorrência de Qualidade ligada a ela: é onde vão as fotos.
function mpOcDaPeca(r, p) {
  const desc = `Peça ${mpRot(p)} ${p.marcas.includes("Devolvida") ? "devolvida à fábrica" : "reprovada"}${p.motivo ? ": " + p.motivo : ""}`;
  const oc = p.ocId && r.ocorrencias.find(o => o.id === p.ocId);
  if (oc) { oc.descricao = desc; return; }
  const nova = { id: lgOcId(), tipo: "Qualidade / Ajuste", descricao: desc, acao: "", responsavel: "—", impactoHoras: 0, pessoasParadas: 0 };
  r.ocorrencias.push(nova); p.ocId = nova.id;
}
function mpTirarOc(r, p) { // só a que ainda não foi salva: a salva pode ter fotos
  if (p.ocId && !(r.salvas && r.salvas.has(p.ocId))) r.ocorrencias = r.ocorrencias.filter(o => o.id !== p.ocId);
  if (!r.ocorrencias.some(o => o.id === p.ocId)) delete p.ocId;
}
// unidades da obra (dias anteriores) por uid, para mostrar o que já aconteceu com cada uma
function mpMapaUnidades(cat) {
  const m = new Map();
  for (const e of cat) (e.unidades || []).forEach(u => m.set(mpUid(e.nomePeca, e.etapa, u.n), { e, u }));
  return m;
}
const mpAntes = u => [...MP_ETAPAS.filter(e => u.m[e]).map(e => `${e} ${br(u.m[e])}`), ...(u.rep ? [`Reprovada ${br(u.rep.data)}`] : []), ...(u.dev ? [`Devolvida ${br(u.dev.data)}`] : []), ...(u.ref ? [`${u.ref.estado} ${br(u.ref.data)}${u.ref.texto ? ` (${u.ref.texto})` : ""}`] : [])].join(" · ");
const mpTemMotivo = p => MP_MOTIVO.some(x => p.marcas.includes(x));
// junta a marca mc às do dia: reprovada e reparada/resolvida se excluem, reparada e resolvida também, e do reforço fica só a última
const mpJuntar = (marcas, mc) => MP_MARCAS.filter(x => x === mc || (marcas.includes(x) && !(mc === "Reprovada" && MP_OK.includes(x)) && !(MP_OK.includes(mc) && (x === "Reprovada" || MP_OK.includes(x))) && !(MP_REFORCO.includes(mc) && MP_REFORCO.includes(x))));

// corpo da seção 2. mudou(): marca o RDO como alterado; redesenhar(): desenha o RDO todo de novo (ocorrências ligadas mudaram).
function mpSecaoPecas(r, ro, cat, mudou, redesenhar) {
  const mapa = mpMapaUnidades(cat);
  const tot = cat.reduce((s, e) => s + (e.unidades || []).length, 0);
  const info = h("p", { className: "dica" }, cat.length
    ? `${r.obra}: ${tot} peças cadastradas na Qualidade/Planejamento. Use "+ Lançar peças" para marcar o que aconteceu hoje com cada uma.`
    : `Nenhuma peça cadastrada na Qualidade/Planejamento para ${r.obra}. Dá para lançar uma peça fora da lista.`);
  if (ro) {
    if (!r.pecas.length) return [info, h("p", { className: "dica" }, "Nenhuma peça lançada neste dia.")];
    return [info, h("div", { className: "rolagem" }, h("table", { className: "lgreltab" },
      h("thead", {}, h("tr", {}, ...["Peça", "Etapa / Eixo", "Nº / Qtd", "Marcado no dia", "Motivo / Obs."].map(t => h("th", {}, t)))),
      h("tbody", {}, ...r.pecas.map(p => h("tr", {}, ...[p.nomePeca, p.etapa || "—", p.n ? "nº " + p.n : `${p.qtd || 0} un.`, p.marcas ? p.marcas.join(" · ") : p.status, [p.motivo, p.reforco, p.obs].filter(Boolean).join(" · ")]
        .map((v, i) => { const c = h("td", {}, v); c.setAttribute("data-r", ["Peça", "Etapa", "Nº", "Marcado", "Obs."][i]); return c; }))))))];
  }
  const lista = h("div", { className: "mplista" });
  const desenha = () => lista.replaceChildren(...(r.pecas.length ? r.pecas.map((p, i) => mpLinha(r, p, i, mapa, mudou, redesenhar, desenha)) : [h("p", { className: "dica" }, "Nenhuma peça lançada hoje.")]));
  desenha();
  return [info, lista];
}
function mpLinha(r, p, i, mapa, mudou, redesenhar, desenha) {
  const antes = p.uid && mapa.get(p.uid);
  if (!p.marcas) { // RDO antigo aberto para editar: fica como estava
    return h("div", { className: "mppeca" }, h("div", { className: "mptit" }, h("b", {}, p.nomePeca), h("small", {}, `${p.etapa || "—"} · ${p.qtd || 0} un. · ${p.status || "Montada"} (lançada no modelo antigo)`)),
      h("button", { type: "button", className: "sec mptira", "aria-label": "Tirar " + p.nomePeca, onclick: () => { r.pecas.splice(i, 1); mudou(); desenha(); } }, "×"));
  }
  const podeResolver = (antes && antes.u.rep) || MP_OK.some(x => p.marcas.includes(x));
  const chips = h("div", { className: "mpchips", role: "group", "aria-label": "O que aconteceu hoje com " + mpRot(p) },
    ...MP_MARCAS.filter(mc => !MP_OK.includes(mc) || podeResolver).map(mc => h("button", {
      type: "button", className: "mpchip" + (MP_MOTIVO.includes(mc) ? " ruim" : ""), "aria-pressed": String(p.marcas.includes(mc)), "data-mc": mc,
      onclick: () => {
        const tinha = p.marcas.includes(mc);
        p.marcas = tinha ? p.marcas.filter(x => x !== mc) : mpJuntar(p.marcas, mc);
        mpAcertar(p); mudou();
        if (MP_MOTIVO.includes(mc) || (MP_OK.includes(mc) && !tinha)) { if (mpTemMotivo(p)) mpOcDaPeca(r, p); else mpTirarOc(r, p); redesenhar(); return document.querySelector(`[aria-label="Motivo de ${mpRot(p)}"]`)?.focus(); }
        const nova = mpLinha(r, p, i, mapa, mudou, redesenhar, desenha); // só esta peça: o foco fica no botão tocado
        linha.replaceWith(nova); nova.querySelector(`[data-mc="${mc}"]`)?.focus();
      },
    }, mc)));
  const campo = (k, ph, rot) => { const e = h("input", { value: p[k] || "", maxLength: 200, placeholder: ph, "aria-label": rot + " de " + mpRot(p) }); e.oninput = () => { p[k] = e.value; mudou(); }; return e; };
  const motivo = mpTemMotivo(p) ? campo("motivo", `Motivo da ${p.marcas.includes("Devolvida") ? "devolução" : "reprovação"} (obrigatório)`, "Motivo") : null;
  if (motivo) motivo.onchange = () => { mpOcDaPeca(r, p); redesenhar(); };
  const linha = h("div", { className: "mppeca" + (mpTemMotivo(p) ? " reprovada" : "") },
    h("div", { className: "mptit" }, h("b", {}, mpRot(p)), h("small", {}, [p.etapa ? "Etapa " + p.etapa : "", antes ? (mpAntes(antes.u) ? "Antes: " + mpAntes(antes.u) : "Nada antes") : "Fora da lista"].filter(Boolean).join(" · "))),
    h("button", { type: "button", className: "sec mptira", "aria-label": "Tirar " + mpRot(p) + " do RDO", onclick: () => { mpTirarOc(r, p); r.pecas.splice(i, 1); mudou(); redesenhar(); } }, "×"),
    chips, ...(motivo ? [motivo] : []), ...(mpRefMarca(p) ? [campo("reforco", "O que a peça precisa (reforço ou inserido)", "Reforço")] : []), campo("obs", "Observação", "Observação"));
  return linha;
}

// ---- janela de escolher peças ----
function mpEscolher(r, cat, pronto) {
  const unidades = cat.flatMap(e => (e.unidades || []).map(u => ({ e, u, uid: mpUid(e.nomePeca, e.etapa, u.n) })));
  const hojeTem = new Set(r.pecas.map(p => p.uid).filter(Boolean));
  const escolhidas = new Set();
  const busca = h("input", { type: "search", placeholder: "Buscar peça (ex.: P12, viga)", "aria-label": "Buscar peça" });
  const etapas = [...new Set(cat.map(e => e.etapa).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const fEtapa = h("select", { "aria-label": "Etapa" }, h("option", { value: "" }, "Todas as etapas"), ...etapas.map(x => h("option", { value: x }, "Etapa " + x)));
  const FALTA = { "": "Todas", Recebida: "Falta receber", Montada: "Falta montar", Solidarizada: "Falta solidarizar", Acabamento: "Falta acabamento", rep: "Reprovadas", dev: "Devolvidas à fábrica" };
  const fSit = h("select", { "aria-label": "Situação" }, ...Object.entries(FALTA).map(([v, t]) => h("option", { value: v }, t)));
  const marca = h("select", { "aria-label": "Marcar as escolhidas como" }, ...MP_MARCAS.map(m => h("option", { value: m }, m)));
  marca.value = "Montada";
  const lista = h("ul", { className: "mpescolha" }), cont = h("small", { className: "dica" });
  const lancar = h("button", { type: "button" }, "Lançar");
  const atualiza = () => { lancar.textContent = escolhidas.size ? `Lançar ${escolhidas.size} como ${marca.value}` : "Escolha as peças"; lancar.disabled = !escolhidas.size; };
  const desenha = () => {
    const q = busca.value.trim().toUpperCase(), et = fEtapa.value, st = fSit.value;
    const ok = unidades.filter(x => (!q || `${x.e.nomePeca} ${x.u.n}`.toUpperCase().includes(q)) && (!et || x.e.etapa === et) && (!st || (st === "rep" ? x.u.rep : st === "dev" ? x.u.dev : !x.u.m[st])));
    cont.textContent = ok.length > MP_LIMITE_LISTA ? `${ok.length} peças: mostrando as ${MP_LIMITE_LISTA} primeiras. Use a busca ou os filtros.` : `${ok.length} peça(s)`;
    lista.replaceChildren(...ok.slice(0, MP_LIMITE_LISTA).map(x => {
      const cb = h("input", { type: "checkbox", checked: escolhidas.has(x.uid), onchange: () => { cb.checked ? escolhidas.add(x.uid) : escolhidas.delete(x.uid); atualiza(); } });
      return h("li", {}, h("label", {}, cb, h("span", {}, h("b", {}, `${x.e.nomePeca} nº ${x.u.n}`),
        h("small", {}, [x.e.etapa ? "Etapa " + x.e.etapa : "", mpAntes(x.u) || "Nada ainda", hojeTem.has(x.uid) ? "já está no RDO de hoje" : ""].filter(Boolean).join(" · ")))));
    }));
  };
  const todas = h("button", { type: "button", className: "sec", onclick: () => { lista.querySelectorAll("input[type=checkbox]").forEach(cb => { cb.checked = true; cb.onchange(); }); } }, "Marcar todas da lista");
  const fora = h("input", { maxLength: 80, placeholder: "Peça que não está na lista", "aria-label": "Peça que não está na lista" });
  const d = h("dialog", { className: "pergunta mpdlg", "aria-label": "Lançar peças" }, h("h3", {}, `Lançar peças · ${r.obra}`),
    h("div", { className: "mpfiltros" }, busca, fEtapa, fSit), h("div", { className: "barra" }, cont, todas), lista,
    h("div", { className: "mpfora" }, fora, h("button", { type: "button", className: "sec", onclick: () => {
      const nome = fora.value.trim().toUpperCase(); if (!nome) return fora.focus();
      mpAplicar(r, [{ nomePeca: nome, etapa: "", n: 1, volUnit: 0, idQual: "" }], marca.value); d.close(); pronto();
    } }, "Lançar esta")),
    h("div", { className: "mprodape" }, h("label", {}, "Marcar como ", marca), h("div", { className: "barra" }, lancar, h("button", { type: "button", className: "sec", onclick: () => d.close() }, "Cancelar"))));
  busca.oninput = desenha; fEtapa.onchange = desenha; fSit.onchange = desenha; marca.onchange = atualiza;
  lancar.onclick = () => {
    const sel = unidades.filter(x => escolhidas.has(x.uid)).map(x => ({ nomePeca: x.e.nomePeca, etapa: x.e.etapa, n: x.u.n, volUnit: x.e.volUnit || 0, idQual: x.e.idQual || "" }));
    mpAplicar(r, sel, marca.value); d.close(); pronto();
  };
  d.onclose = () => d.remove(); document.body.append(d); desenha(); atualiza(); d.showModal(); busca.focus();
}
// põe a marca nas peças do dia (junta com a linha que a peça já tem hoje)
function mpAplicar(r, pecas, mc) {
  for (const x of pecas) {
    const uid = mpUid(x.nomePeca, x.etapa, x.n);
    let p = r.pecas.find(y => y.uid === uid);
    if (!p) { p = { uid, ...x, marcas: [], motivo: "", obs: "" }; r.pecas.push(p); }
    if (!p.marcas.includes(mc)) p.marcas = mpJuntar(p.marcas, mc);
    mpAcertar(p);
    if (mpTemMotivo(p)) mpOcDaPeca(r, p); else mpTirarOc(r, p);
  }
}
const mpFaltaMotivo = r => r.pecas.filter(p => p.marcas && mpTemMotivo(p) && !String(p.motivo || "").trim());

// ---- aba Peças da obra: unidades de uma peça ----
function mpVerPeca(e, obra) {
  const cols = ["Nº", ...MP_ETAPAS, "Reprovada", "Devolvida"], comRef = (e.unidades || []).filter(u => u.ref);
  const fotos = comRef.flatMap(u => u.ref.fotos.map(f => ({ ...f, n: u.n }))), caixaFotos = h("div", { className: "ocfotos", role: "status" });
  const verFotos = async () => {
    let achadas; try { achadas = await api("getFotosReforco", obra, fotos.map(f => f.id)); } catch (x) { caixaFotos.textContent = "Não deu para buscar as fotos. Confira a internet e tente de novo."; return; }
    caixaFotos.replaceChildren(...(achadas.length ? fotos.flatMap(f => achadas.filter(a => a.ocorrencia === f.id).map(a => h("span", { className: "ocfoto" },
      h("img", { src: a.foto, alt: `${f.estado}, peça nº ${f.n} (toque para ampliar)`, onclick: () => lgFotoVer(a.foto) }), h("small", {}, `nº ${f.n} · ${f.estado} · ${br(f.data)}`)))) : ["Nenhuma foto de reforço nesta peça."]));
  };
  const d = h("dialog", { className: "pergunta mpdlg", "aria-label": e.nomePeca }, h("h3", { tabIndex: -1, autofocus: true }, e.nomePeca + (e.etapa ? " · Etapa " + e.etapa : "")), // sem isso o foco ia para a tabela e a janela abria rolada
    ...(comRef.length ? [h("ul", { className: "mprefs", "aria-label": "Reforço ou inserido" }, ...comRef.map(u => h("li", {}, h("b", {}, `nº ${u.n}: ${u.ref.estado}`), ` · ${br(u.ref.data)}${u.ref.texto ? " · " + u.ref.texto : ""}`))),
      ...(fotos.length ? [h("button", { type: "button", className: "sec", onclick: verFotos }, "Ver fotos do reforço")] : []), caixaFotos] : []),
    h("p", { className: "dica" }, `${(e.unidades || []).length} unidade(s). Data em que cada etapa foi marcada no RDO.`),
    h("div", { className: "rolagem" }, h("table", { className: "lgreltab" }, h("thead", {}, h("tr", {}, ...cols.map(t => h("th", {}, t)))),
      h("tbody", {}, ...(e.unidades || []).map(u => h("tr", { className: u.rep ? "mprep" : "" }, h("td", {}, "nº " + u.n),
        ...MP_ETAPAS.map(et => h("td", {}, u.m[et] ? br(u.m[et]) : "—")), ...[u.rep, u.dev].map(x => h("td", {}, x ? `${br(x.data)}${x.motivo ? " · " + x.motivo : ""}` : "—"))))))),
    h("div", { className: "barra" }, h("button", { type: "button", onclick: () => d.close() }, "Fechar")));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}

if (typeof module !== "undefined") module.exports = { mpSituacao, mpContar, mpParadas, mpHH, mpHorasMaquina, mpApropriar, mpParadasQuem, mpMinEntre, mpTempo, mpAberta, mpFaltou, mpUid, MP_ETAPAS, mpHorasEntre, mpAcertarParada, mpTemConteudo, mpRefPendente, mpJuntar };
