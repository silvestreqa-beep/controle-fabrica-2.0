// MONTAGEM · peças uma a uma e horas paradas.
// Cada unidade de uma peça (P3 PILAR nº 2) ganha marcas no RDO do dia: recebida, montada, solidarizada, acabamento, reprovada,
// reparada (consertada em campo), resolvida (liberada sem reparo) ou devolvida (voltou para a fábrica: as etapas recomeçam).
// As marcas ficam no próprio RDO (dados.pecas); a situação da unidade é a soma de todos os RDOs da obra, em ordem de data.
// RDO antigo: peça sem "marcas" vale como "qtd" unidades montadas, nas primeiras ainda sem montagem.
const MP_ETAPAS = ["Recebida", "Montada", "Solidarizada", "Acabamento"];
const MP_MARCAS = [...MP_ETAPAS, "Reprovada", "Reparada", "Resolvida", "Devolvida"];
const MP_OK = ["Reparada", "Resolvida"]; // tiram a reprovação
const MP_MOTIVO = ["Reprovada", "Devolvida"]; // pedem motivo e viram ocorrência ligada à peça (fotos)
const MP_RESP = ["—", "Cliente", "Nossa empresa", "Terceiro", "Clima"];
const MP_LIMITE_LISTA = 300; // na janela de escolher: acima disso pede para buscar

const mpChave = (nome, etapa) => `${String(nome || "").trim().toUpperCase()}|${String(etapa || "").trim().toUpperCase()}`;
const mpUid = (nome, etapa, n) => `${mpChave(nome, etapa)}#${n}`;
const mpRot = p => (p.n ? `${p.nomePeca} nº ${p.n}` : p.nomePeca);

// regs: [{data, n, marcas, qtd, motivo}] em ordem de data → unidades [{n, m:{Recebida: data…}, rep:{data, motivo}|null, dev:{data, motivo}|null, hist:[…]}]
function mpSituacao(total, regs) {
  const un = [];
  const pega = n => { while (un.length < n) un.push({ n: un.length + 1, m: {}, rep: null, dev: null, hist: [] }); return un[n - 1]; };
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
    }
    u.hist.push({ data: r.data, marcas: r.marcas, motivo: r.motivo || "" });
  }
  return un;
}
const mpContar = un => Object.fromEntries([...MP_ETAPAS.map(e => [e, un.filter(u => u.m[e]).length]), ["Reprovada", un.filter(u => u.rep).length], ["Devolvida", un.filter(u => u.dev).length]]);

// impedimentos com hora parada de uma lista de RDOs {data, obra, dados}
const mpPessoas = (oc, nRdo) => (oc.pessoasParadas == null || oc.pessoasParadas === "" ? nRdo : Number(oc.pessoasParadas) || 0);
const mpHH = (oc, nRdo) => Math.round((Number(oc.impactoHoras) || 0) * mpPessoas(oc, nRdo) * 100) / 100;
// tempo parado em horas entre "HH:MM" e "HH:MM" do mesmo dia; null se faltar um dos dois ou o fim não vier depois do início
function mpHorasEntre(ini, fim) {
  const min = s => { const x = /^(\d{1,2}):(\d{2})/.exec(String(s || "")); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
  const a = min(ini), b = min(fim);
  return a == null || b == null || b <= a ? null : Math.round((b - a) / 60 * 100) / 100;
}
// parada com início, fim e pessoas escolhidas: horas e quantidade saem daí (RDO antigo fica com os números digitados)
function mpAcertarParada(o) {
  const hs = mpHorasEntre(o.inicio, o.fim);
  if (hs != null) o.impactoHoras = hs;
  if (Array.isArray(o.pessoasNomes)) o.pessoasParadas = o.pessoasNomes.length;
  return o;
}
// linha de ocorrência que vale salvar: parada só com horário, horas ou pessoas também conta (a descrição é opcional)
const mpTemConteudo = o => !!(o.descricao || o.acao || o.inicio || o.fim || Number(o.impactoHoras) > 0 || (o.pessoasNomes || []).length);
function mpParadas(rdos) {
  return rdos.flatMap(r => {
    const d = r.dados || {}, n = (d.pessoas || []).length;
    return (d.ocorrencias || []).filter(o => Number(o.impactoHoras) > 0).map(o => ({
      data: String(r.data).slice(0, 10), obra: r.obra, tipo: o.tipo || "Outros", responsavel: MP_RESP.includes(o.responsavel) && o.responsavel !== "—" ? o.responsavel : "Não informado",
      horas: Number(o.impactoHoras) || 0, pessoas: mpPessoas(o, n), hh: mpHH(o, n), descricao: o.descricao || "",
    }));
  }).sort((a, b) => a.data.localeCompare(b.data));
}
const mpNum = v => String(Math.round((Number(v) || 0) * 100) / 100).replace(".", ",");

// ---- RDO: seção 2 (peças do dia) ----
// Acerta os campos que os relatórios antigos já somam: qtd = 1 se montada no dia.
function mpAcertar(p) {
  p.qtd = p.marcas.includes("Montada") ? 1 : 0;
  p.volTotal = Math.round(p.qtd * (Number(p.volUnit) || 0) * 1000) / 1000;
  p.status = p.marcas.join(" · ");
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
const mpAntes = u => [...MP_ETAPAS.filter(e => u.m[e]).map(e => `${e} ${br(u.m[e])}`), ...(u.rep ? [`Reprovada ${br(u.rep.data)}`] : []), ...(u.dev ? [`Devolvida ${br(u.dev.data)}`] : [])].join(" · ");
const mpTemMotivo = p => MP_MOTIVO.some(x => p.marcas.includes(x));
// junta a marca mc às do dia: reprovada e reparada/resolvida se excluem, e reparada e resolvida também
const mpJuntar = (marcas, mc) => MP_MARCAS.filter(x => x === mc || (marcas.includes(x) && !(mc === "Reprovada" && MP_OK.includes(x)) && !(MP_OK.includes(mc) && (x === "Reprovada" || MP_OK.includes(x)))));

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
      h("tbody", {}, ...r.pecas.map(p => h("tr", {}, ...[p.nomePeca, p.etapa || "—", p.n ? "nº " + p.n : `${p.qtd || 0} un.`, p.marcas ? p.marcas.join(" · ") : p.status, [p.motivo, p.obs].filter(Boolean).join(" · ")]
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
    chips, ...(motivo ? [motivo] : []), campo("obs", "Observação", "Observação"));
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
function mpVerPeca(e) {
  const cols = ["Nº", ...MP_ETAPAS, "Reprovada", "Devolvida"];
  const d = h("dialog", { className: "pergunta mpdlg", "aria-label": e.nomePeca }, h("h3", { tabIndex: -1, autofocus: true }, e.nomePeca + (e.etapa ? " · Etapa " + e.etapa : "")), // sem isso o foco ia para a tabela e a janela abria rolada
    h("p", { className: "dica" }, `${(e.unidades || []).length} unidade(s). Data em que cada etapa foi marcada no RDO.`),
    h("div", { className: "rolagem" }, h("table", { className: "lgreltab" }, h("thead", {}, h("tr", {}, ...cols.map(t => h("th", {}, t)))),
      h("tbody", {}, ...(e.unidades || []).map(u => h("tr", { className: u.rep ? "mprep" : "" }, h("td", {}, "nº " + u.n),
        ...MP_ETAPAS.map(et => h("td", {}, u.m[et] ? br(u.m[et]) : "—")), ...[u.rep, u.dev].map(x => h("td", {}, x ? `${br(x.data)}${x.motivo ? " · " + x.motivo : ""}` : "—"))))))),
    h("div", { className: "barra" }, h("button", { type: "button", onclick: () => d.close() }, "Fechar")));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}

if (typeof module !== "undefined") module.exports = { mpSituacao, mpContar, mpParadas, mpHH, mpUid, MP_ETAPAS, mpHorasEntre, mpAcertarParada, mpTemConteudo };
