// RASCUNHO (campo sem internet): Apontamento do dia e RDO da Montagem preenchidos sem entrar no app.
// Ficam só neste aparelho. Depois que alguém entra com internet, revisa e envia: o rascunho vai para a fila do offline.js,
// que confere com o servidor e pergunta o que fazer se alguém já lançou o mesmo dia.
// Dados básicos (pessoas ativas, situações, obras, atividades e peças das obras com montagem) ficam guardados no aparelho sempre que há internet,
// de qualquer usuário, para o rascunho ter a lista mesmo sem login.
const RASC_BASE = "cf2:rasc:base", RASC_KEY = "cf2:rascunhos", RASC_PECAS = "cf2:rasc:pecas";

// ---- dados básicos no aparelho ----
function rascGuardarBase(cad) {
  if (!cad || !Array.isArray(cad.pessoas)) return;
  const base = {
    em: new Date().toISOString(),
    pessoas: cad.pessoas.filter(p => p.NOME && p.ATIVO !== "NÃO").map(({ NOME, EQUIPE, "FUNÇÃO": FUNCAO, "CLASSIFICAÇÃO": CLASSIF, EMPRESA, TC }) => ({ NOME, EQUIPE, "FUNÇÃO": FUNCAO, "CLASSIFICAÇÃO": CLASSIF, EMPRESA, TC })),
    situacoes: (cad.situacoes || []).map(s => ({ "SITUAÇÃO": s["SITUAÇÃO"], COR: s.COR || "" })).filter(s => s["SITUAÇÃO"]),
    obras: (cad.obras || []).filter(o => o.ATIVA !== "NÃO").map(o => ({ "ABREVIAÇÃO": o["ABREVIAÇÃO"], NOME: o.NOME, ETAPAS: o.ETAPAS, ATIVA: o.ATIVA, TEM_MONTAGEM: !!o.TEM_MONTAGEM })),
    atividades: (cad.atividades || []).filter(a => a.ATIVA !== "NÃO"),
  };
  try { localStorage.setItem(RASC_BASE, JSON.stringify(base)); } catch (e) { /* aparelho cheio: fica a cópia anterior */ }
}
// Peças de cada obra com montagem, com a situação de cada unidade, para lançar no RDO sem internet.
async function rascGuardarPecas(cad) {
  const obras = [...new Set((cad?.obras || []).filter(o => o.TEM_MONTAGEM && o.ATIVA !== "NÃO" && o["ABREVIAÇÃO"]).map(o => o["ABREVIAÇÃO"]))];
  if (!obras.length) return;
  const res = await Promise.all(obras.map(o => window.sbApi("getMontagemPecas", o).then(x => [o, x.lista], () => null)));
  const ant = rascPecasBase()?.obras || {}, novas = { ...ant };
  for (const x of res.filter(Boolean)) novas[x[0]] = x[1].map(e => ({ nomePeca: e.nomePeca, etapa: e.etapa, volUnit: e.volUnit || 0, idQual: e.idQual || "", unidades: (e.unidades || []).map(({ n, m, rep }) => ({ n, m, rep })) }));
  try { localStorage.setItem(RASC_PECAS, JSON.stringify({ em: new Date().toISOString(), obras: novas })); } catch (e) { /* aparelho cheio: fica a cópia anterior */ }
}
const rascPecasBase = () => { try { return JSON.parse(localStorage.getItem(RASC_PECAS) || "null"); } catch (e) { return null; } };
const rascPecasDe = obra => rascPecasBase()?.obras?.[obra] || [];
const rascBase = () => { try { return JSON.parse(localStorage.getItem(RASC_BASE) || "null"); } catch (e) { return null; } };
const rascLista = () => { try { return JSON.parse(localStorage.getItem(RASC_KEY) || "[]"); } catch (e) { return []; } };
const rascGravarLista = l => { localStorage.setItem(RASC_KEY, JSON.stringify(l)); rascBotao(); };
const rascId = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const rascLinhas = t => String(t || "").split("\n").map(s => s.trim()).filter(Boolean);
const rascPreenchidas = r => Object.entries(r.linhas || {}).filter(([, v]) => v["MANHÃ"] || v.TARDE);
const rascPlural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
// Cada rascunho pertence ao seu módulo: na tela de entrar e na revisão eles aparecem separados.
const RASC_MODS = {
  apont: { modulo: "Apontamento Diário", oque: "Presença da equipe no dia", icone: "modulo-apontamento.png", novo: "Novo apontamento" },
  rdo: { modulo: "Montagem", oque: "RDO da Montagem", icone: "modulo-montagem.png", novo: "Novo RDO da Montagem" },
};
const rascDoTipo = tipo => rascLista().filter(r => (r.tipo || "apont") === tipo);
// [título, detalhe] para as listas de rascunhos
function rascResumo(r) {
  if (r.tipo === "rdo") {
    const horas = (r.paradas || []).reduce((s, o) => s + (Number(o.impactoHoras) || 0), 0);
    return [`${r.obra || "Obra a escolher"} · ${br(r.data)}`, [rascPlural(rascLinhas(r.atividades).length, "atividade", "atividades"), rascPlural((r.pecas || []).length, "peça", "peças"), ...(horas ? [mpNum(horas) + " h paradas"] : [])].join(" · ")];
  }
  return [`Dia ${br(r.data)}`, rascPlural(rascPreenchidas(r).length, "pessoa apontada", "pessoas apontadas")];
}
const rascItem = (r, quando, ...botoes) => { const [t, det] = rascResumo(r); return h("li", {}, h("span", {}, h("b", {}, t), h("small", {}, `${det} · ${quando} ${r.autor} · ${offDataHora(r.em)}`)), ...botoes); };
// Tela de entrar: um cartão por módulo, com a contagem de rascunhos guardados daquele módulo.
function rascBotao() {
  const caixa = document.getElementById("rascmods");
  if (!caixa) return;
  caixa.replaceChildren(...Object.entries(RASC_MODS).map(([tipo, m]) => {
    const n = rascDoTipo(tipo).length;
    return h("button", { type: "button", className: "rascmod", onclick: () => rascAbrir(tipo) }, h("img", { src: m.icone, alt: "" }),
      h("span", {}, h("b", {}, m.modulo), h("small", {}, m.oque)), ...(n ? [h("em", {}, rascPlural(n, "guardado", "guardados"))] : []));
  }));
}

// ---- janelas ----
function rascJanela(titulo, ...corpo) {
  const d = h("dialog", { className: "pergunta rascdlg", "aria-label": titulo }, h("h3", {}, titulo), ...corpo);
  d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return d;
}
const rascCampo = (rot, el, cls = "") => h("label", { className: "rasccampo " + cls }, rot, el);
// Erro e botões presos no pé da janela: a lista de pessoas é comprida e o Salvar fica sempre à mão.
const rascRodape = (erro, salvar, excluir) => h("div", { className: "rascrodape" }, erro, h("div", { className: "barra" }, h("button", { type: "button", onclick: salvar }, "Salvar rascunho"),
  ...(excluir ? [h("button", { type: "button", className: "sec", onclick: async () => { if (await confirmar("Excluir este rascunho? Não dá para desfazer.")) excluir(); } }, "Excluir")] : [])));
const rascSelect = (itens, valor, vazio = "") => { const s = h("select", {}, h("option", { value: "" }, vazio), ...itens.map(([v, t]) => h("option", { value: v }, t ?? v))); s.value = valor || ""; return s; };
const rascObras = valor => rascSelect(opcoesObras(rascBase()?.obras || []).map(o => [o.value, o.grupo ? o.grupo + " · " + o.text : o.text]), valor);
// Fechar sem salvar pergunta antes; o X e o Esc passam por aqui (cancel).
function rascSemPerder(d) { d.oncancel = async e => { e.preventDefault(); if (await confirmar("Sair sem salvar o rascunho? O que foi preenchido agora se perde.")) d.close(); }; }

// Rascunhos de um módulo. Sem nenhum guardado, já abre um novo.
function rascAbrir(tipo) {
  const m = RASC_MODS[tipo], lista = rascDoTipo(tipo), base = rascBase();
  if (!lista.length) return rascEditar({ tipo });
  const d = rascJanela(`${m.modulo} · rascunhos`,
    h("p", { className: "dica" }, `${m.oque}, preenchido sem internet. Fica só neste celular até alguém entrar com internet e enviar.`),
    h("ul", { className: "rasclista" }, ...lista.map(r => rascItem(r, "por", h("button", { type: "button", className: "sec", onclick: () => { d.close(); rascEditar(r); } }, "Abrir")))),
    ...(base ? [] : [h("p", { className: "dica" }, "Este celular ainda não tem a lista de pessoas e obras: ela é baixada quando alguém entra com internet.")]),
    h("div", { className: "barra rascnovos" }, h("button", { type: "button", onclick: () => { d.close(); rascEditar({ tipo }); } }, m.novo)));
}
const rascEditar = r => (r.tipo === "rdo" ? rascRdo(r) : rascApont(r));
function rascSalvar(r) {
  const l = rascLista().filter(x => x.id !== r.id);
  rascGravarLista([...l, { ...r, em: new Date().toISOString() }]);
}
function rascExcluir(r) { rascGravarLista(rascLista().filter(x => x.id !== r.id)); }

// ---- rascunho do Apontamento ----
const rascSemJust = linhas => Object.entries(linhas).filter(([, v]) => psSemJustificativa({ ...v, "OBSERVAÇÃO": v.OBS })).map(([n]) => n);
function rascApont(orig) {
  const base = rascBase(), r = { id: rascId(), data: hoje, autor: "", obra: "", linhas: {}, extras: [], ...orig, tipo: "apont" };
  const linhas = structuredClone(r.linhas), extras = [...(r.extras || [])];
  const sits = (base?.situacoes || []).map(s => [s["SITUAÇÃO"]]);
  const autor = h("input", { value: r.autor, maxLength: 60, autocomplete: "name" }), data = h("input", { type: "date", value: r.data }), obra = rascObras(r.obra);
  const equipes = [...new Set((base?.pessoas || []).map(p => p.EQUIPE).filter(Boolean))].sort();
  const fEquipe = rascSelect(equipes.map(e => [e])), busca = h("input", { type: "search", placeholder: "Buscar nome" }), corpo = h("div", { className: "rascpessoas" }), erro = h("p", { className: "lgerro", role: "alert" });
  const pessoas = () => [...(base?.pessoas || []), ...extras.map(n => ({ NOME: n, EQUIPE: "", "FUNÇÃO": "fora da lista deste aparelho" }))];
  const linha = p => {
    const v = (linhas[p.NOME] ||= { "MANHÃ": "", TARDE: "" });
    const just = h("input", { value: v.OBS || "", maxLength: 200, placeholder: "Justifique a falta abonada", ariaLabel: "Justificativa da falta abonada de " + p.NOME });
    const verJust = () => { just.hidden = !psAbonada(v); just.setAttribute("aria-invalid", String(psSemJustificativa({ ...v, "OBSERVAÇÃO": v.OBS }))); };
    just.oninput = () => { v.OBS = just.value; verJust(); }; verJust();
    const sel = turno => { // vazio mostra o nome do turno: no celular não há cabeçalho de coluna
      const s = rascSelect(sits, v[turno], turno === "MANHÃ" ? "Manhã…" : "Tarde…"), pinta = () => s.classList.toggle("rascvazio", !s.value);
      s.setAttribute("aria-label", turno + " de " + p.NOME); s.onchange = () => { v[turno] = s.value; pinta(); verJust(); }; pinta(); return s;
    };
    return h("div", { className: "rascl" }, h("span", {}, h("b", {}, p.NOME), h("small", {}, [p["FUNÇÃO"], p.EQUIPE].filter(Boolean).join(" · "))), sel("MANHÃ"), sel("TARDE"), just);
  };
  const desenhar = () => {
    const q = busca.value.trim().toUpperCase(), eq = fEquipe.value;
    const ps = pessoas().filter(p => (!eq || p.EQUIPE === eq) && (!q || p.NOME.toUpperCase().includes(q)));
    corpo.replaceChildren(h("div", { className: "rascl rasccab" }, h("span", {}, "Nome"), h("span", {}, "Manhã"), h("span", {}, "Tarde")), ...(ps.length ? ps.map(linha) : [h("p", { className: "dica" }, "Ninguém na lista. Acrescente os nomes abaixo.")]));
  };
  fEquipe.onchange = busca.oninput = desenhar;
  const novo = h("input", { placeholder: "Nome e sobrenome" });
  const acrescentar = () => { const n = novo.value.trim().toUpperCase().replace(/\s+/g, " "); if (!n) return; if (!pessoas().some(p => p.NOME === n)) extras.push(n); novo.value = ""; busca.value = n; desenhar(); };
  const todos = fn => () => { pessoas().forEach(p => fn(linhas[p.NOME] ||= { "MANHÃ": "", TARDE: "" })); desenhar(); };
  const salvar = () => {
    if (autor.value.trim().split(/\s+/).length < 2) return (erro.textContent = "Escreva seu nome e sobrenome: quem revisar precisa saber quem preencheu.");
    if (!data.value) return (erro.textContent = "Escolha a data.");
    const pre = Object.fromEntries(Object.entries(linhas).filter(([, v]) => v["MANHÃ"] || v.TARDE));
    if (!Object.keys(pre).length) return (erro.textContent = "Aponte pelo menos uma pessoa.");
    const semJust = rascSemJust(pre);
    if (semJust.length) return (erro.textContent = `Justifique a falta abonada de ${semJust.join(", ")}.`);
    rascSalvar({ ...r, autor: autor.value.trim(), data: data.value, obra: obra.value, linhas: pre, extras: extras.filter(n => pre[n]) });
    d.close(); flutuar("Rascunho guardado neste aparelho", "Para enviar, entre com internet e revise.", "", null, 6000);
  };
  const d = rascJanela("Apontamento Diário · rascunho",
    h("div", { className: "rasccampos" }, rascCampo("Seu nome e sobrenome *", autor, "cheio"), rascCampo("Data *", data), rascCampo("Obra do dia (para todos)", obra)),
    ...(sits.length ? [] : [h("p", { className: "lgerro" }, "Este aparelho ainda não tem a lista de situações (Presente, Falta...). Ela é baixada quando alguém entra com internet.")]),
    h("div", { className: "rasccampos" }, rascCampo("Equipe", fEquipe), rascCampo("Buscar", busca)),
    h("div", { className: "rascacoes" }, h("button", { type: "button", className: "sec", title: "Marca PRESENTE na manhã de quem está em branco", onclick: todos(v => { if (!v["MANHÃ"] && sits.some(([s]) => s === "PRESENTE")) v["MANHÃ"] = "PRESENTE"; }) }, "Presente nos vazios"),
      h("button", { type: "button", className: "sec", title: "Copia a manhã para a tarde de quem está com a tarde em branco", onclick: todos(v => { if (v["MANHÃ"] && !v.TARDE) v.TARDE = v["MANHÃ"]; }) }, "Copiar manhã → tarde")),
    corpo,
    h("div", { className: "rasccampos" }, rascCampo("Pessoa que não está na lista", novo), h("button", { type: "button", className: "sec", onclick: acrescentar }, "Acrescentar")),
    rascRodape(erro, salvar, orig.id && (() => { rascExcluir(r); d.close(); })));
  rascSemPerder(d); desenhar();
}

// ---- rascunho do RDO da Montagem ----
function rascRdo(orig) {
  const r = { id: rascId(), data: hoje, autor: "", obra: "", responsavel: "", climaManha: "Tempo bom", climaTarde: "Tempo bom", atividades: "", ocorrencias: "", pendencias: "", observacoesGerais: "", ...orig, tipo: "rdo" };
  const climas = ["Tempo bom", "Nublado", "Chuva leve", "Chuva forte"].map(c => [c]);
  const autor = h("input", { value: r.autor, maxLength: 60, autocomplete: "name" }), data = h("input", { type: "date", value: r.data });
  // o RDO é por obra inteira (sem etapa): só as abreviações
  const todas = rascBase()?.obras || [], comMont = todas.filter(o => o.TEM_MONTAGEM); // lista guardada antes desta versão não tem a marca: mostra todas
  const obrasRdo = [...new Map((todas.some(o => "TEM_MONTAGEM" in o) ? comMont : todas).filter(o => o["ABREVIAÇÃO"]).map(o => [o["ABREVIAÇÃO"], o.NOME && o.NOME !== o["ABREVIAÇÃO"] ? o["ABREVIAÇÃO"] + " — " + o.NOME : o["ABREVIAÇÃO"]])).entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  const obra = obrasRdo.length ? rascSelect(obrasRdo, r.obra) : h("input", { value: r.obra, placeholder: "Abreviação da obra" });
  const resp = h("input", { value: r.responsavel }), cm = rascSelect(climas, r.climaManha), ct = rascSelect(climas, r.climaTarde);
  const area = (v, ph) => h("textarea", { rows: 3, placeholder: ph, value: v });
  // peças e impedimentos: o mesmo formato do RDO completo (montagem-pecas.js); w faz o papel do RDO
  const w = { obra: r.obra, pecas: structuredClone(r.pecas || []), ocorrencias: structuredClone(r.paradas || []) };
  const secPecas = h("div"), secPar = h("div");
  const redesenhar = () => { rdoPecas(); rdoParadas(); };
  const rdoPecas = () => {
    w.obra = obra.value.trim().toUpperCase();
    if (!w.obra) return secPecas.replaceChildren(h("p", { className: "dica" }, "Escolha a obra para lançar as peças."));
    const cat = rascPecasDe(w.obra), pb = rascPecasBase();
    secPecas.replaceChildren(...(cat.length ? [h("p", { className: "dica" }, `Lista de peças guardada neste celular em ${offDataHora(pb.em)}. O que foi lançado depois disso não aparece em "Antes".`)]
      : [h("p", { className: "dica" }, "Este celular ainda não tem a lista de peças desta obra: ela é baixada quando alguém entra com internet. Dá para lançar uma peça fora da lista.")]),
    ...mpSecaoPecas(w, false, cat, () => {}, redesenhar).slice(1), h("button", { type: "button", className: "sec", onclick: () => mpEscolher(w, cat, redesenhar) }, "+ Lançar peças"));
  };
  const rdoParadas = () => {
    const tot = w.ocorrencias.reduce((s, o) => [s[0] + (Number(o.impactoHoras) || 0), s[1] + mpHH(o, 0)], [0, 0]);
    secPar.replaceChildren(...w.ocorrencias.map((o, i) => {
      const num = (k, rot, passo) => { const e = h("input", { type: "number", min: 0, step: passo, inputMode: "decimal", value: o[k] ?? "" }); e.oninput = () => { o[k] = e.value === "" ? "" : Number(e.value); hh.textContent = mpNum(mpHH(o, 0)); }; return rascCampo(rot, e); };
      const sel = (k, itens, rot) => { const e = rascSelect(itens.map(x => [x]), o[k]); e.onchange = () => { o[k] = e.value; }; return rascCampo(rot, e); };
      const desc = h("input", { value: o.descricao || "", maxLength: 200, placeholder: "O que aconteceu" }); desc.oninput = () => { o.descricao = desc.value; };
      const hh = h("b", {}, mpNum(mpHH(o, 0)));
      return h("div", { className: "mppeca" }, h("div", { className: "mptit" }, h("b", {}, "Impedimento " + (i + 1))),
        h("button", { type: "button", className: "sec mptira", "aria-label": `Tirar o impedimento ${i + 1}`, onclick: () => { w.ocorrencias = w.ocorrencias.filter(x => x !== o); w.pecas.forEach(p => { if (p.ocId === o.id) delete p.ocId; }); rdoParadas(); } }, "×"),
        h("div", { className: "rasccampos" }, sel("tipo", MT_TIPOS_OC, "Tipo"), sel("responsavel", MP_RESP, "Responsabilidade"), num("impactoHoras", "Horas paradas", 0.5), num("pessoasParadas", "Pessoas paradas", 1),
          h("span", { className: "rasccampo" }, "Homem-hora", hh), rascCampo("Descrição", desc, "cheio")));
    }), h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: () => { w.ocorrencias.push({ id: lgOcId(), tipo: "Frente não liberada / Aguardando cliente", responsavel: "Cliente", descricao: "", acao: "", impactoHoras: "", pessoasParadas: "" }); rdoParadas(); } }, "+ Impedimento"),
      ...(tot[0] ? [h("small", { className: "dica" }, `Total: ${mpNum(tot[0])} h paradas · ${mpNum(tot[1])} homem-hora`)] : [])));
  };
  let obraAntes = r.obra;
  obra.onchange = async () => {
    if (w.pecas.length && obra.value !== obraAntes && !(await confirmar("Trocar a obra tira as peças já lançadas neste rascunho. Trocar?"))) { obra.value = obraAntes; return; }
    if (obra.value !== obraAntes) { w.pecas.forEach(p => mpTirarOc(w, p)); w.pecas = []; }
    obraAntes = obra.value; redesenhar();
  };
  const ativ = area(r.atividades, "Uma atividade por linha"), ocor = area(r.ocorrencias, "Uma ocorrência por linha"), pend = area(r.pendencias, "Uma pendência por linha"), obs = area(r.observacoesGerais, "");
  const erro = h("p", { className: "lgerro", role: "alert" });
  const valores = () => ({ autor: autor.value.trim(), data: data.value, obra: obra.value.trim().toUpperCase(), responsavel: resp.value.trim() || autor.value.trim(),
    climaManha: cm.value, climaTarde: ct.value, atividades: ativ.value, ocorrencias: ocor.value, pendencias: pend.value, observacoesGerais: obs.value, pecas: w.pecas, paradas: w.ocorrencias });
  // assinatura do cliente: vale para o que estava preenchido quando ele assinou (ass.ref)
  const ass = structuredClone(r.assinaturaCliente || {}), secAss = h("div");
  const rdoAss = () => secAss.replaceChildren(asBloco(ass, {
    resumo: `Confirmo o RDO da Montagem de ${obra.value || "—"}, ${br(data.value)}: ${rascPlural(w.pecas.length, "peça", "peças")}, ${mpNum(w.ocorrencias.reduce((t, o) => t + (Number(o.impactoHoras) || 0), 0))} h paradas.`,
    assinar: img => { Object.assign(ass, { img, em: new Date().toISOString(), ref: asImpressao(valores()) }); rdoAss(); },
    apagar: () => { delete ass.img; delete ass.em; delete ass.ref; rdoAss(); } }));
  const salvar = async () => {
    if (autor.value.trim().split(/\s+/).length < 2) return (erro.textContent = "Escreva seu nome e sobrenome: quem revisar precisa saber quem preencheu.");
    if (!data.value || !obra.value.trim()) return (erro.textContent = "Escolha a data e a obra.");
    const semMotivo = mpFaltaMotivo(w);
    if (semMotivo.length) return (erro.textContent = `Diga o motivo da reprovação ou devolução de ${mpRot(semMotivo[0])}.`);
    if (w.ocorrencias.some(o => Number(o.impactoHoras) > 0 && (o.pessoasParadas === "" || o.pessoasParadas == null))) return (erro.textContent = "Diga quantas pessoas ficaram paradas em cada impedimento.");
    if (ass.img && ass.ref !== asImpressao(valores())) {
      if (!(await confirmar(`${ass.nome} já assinou. O RDO mudou depois disso: salvar apaga a assinatura, e ele precisa assinar de novo. Salvar?`))) return;
      delete ass.img; delete ass.em; delete ass.ref;
    }
    rascSalvar({ ...r, ...valores(), assinaturaCliente: ass });
    d.close(); flutuar("Rascunho guardado neste aparelho", "Para enviar, entre com internet e revise.", "", null, 6000);
  };
  const d = rascJanela("Montagem · RDO · rascunho",
    h("div", { className: "rasccampos" }, rascCampo("Seu nome e sobrenome *", autor, "cheio"), rascCampo("Obra *", obra, "cheio"), rascCampo("Data *", data), rascCampo("Responsável", resp),
      rascCampo("Clima de manhã", cm), rascCampo("Clima à tarde", ct)),
    h("h4", { className: "rascgrupo" }, "Peças do dia"), secPecas,
    h("h4", { className: "rascgrupo" }, "Impedimentos com hora parada"), h("p", { className: "dica" }, "Homem-hora = horas paradas × pessoas paradas. Soma na Apropriação e, se for do cliente, vira sugestão de pleito."), secPar,
    rascCampo("Atividades do dia", ativ), rascCampo("Outras ocorrências (sem hora parada)", ocor), rascCampo("Pendências", pend), rascCampo("Observações gerais", obs),
    h("h4", { className: "rascgrupo" }, "Assinatura do cliente"), h("p", { className: "dica" }, "Assine por último: se o RDO mudar depois, a assinatura é apagada."), secAss,
    h("p", { className: "dica" }, "Equipe, equipamentos e fotos são lançados depois, no RDO completo, já com internet."),
    rascRodape(erro, salvar, orig.id && (() => { rascExcluir(r); d.close(); })));
  rascSemPerder(d); redesenhar(); rdoAss();
}

// ---- depois de entrar: revisar e enviar ----
// Passa o rascunho para a fila do offline.js no nome de quem entrou; offEnviar confere com o servidor antes de gravar.
function rascParaFila(acao, chave, montar) {
  const fila = offFila();
  let item = fila.find(i => i.usuario === offUsuario() && i.acao === acao && i.chave === chave);
  if (!item) { item = { id: rascId(), usuario: offUsuario(), acao, chave }; fila.push(item); }
  montar(item); item.em = new Date().toISOString();
  offSalvarFila(fila);
}
async function rascEnviarApont(r) {
  const semJust = rascSemJust(r.linhas); // rascunho guardado antes desta regra
  if (semJust.length) { await confirmar(`Falta abonada sem justificativa: ${semJust.join(", ")}. Abra o rascunho e escreva o motivo antes de enviar.`); return false; }
  const cadAgora = await api("getCadastros"), porNome = Object.fromEntries(cadAgora.pessoas.filter(p => p.ATIVO !== "NÃO").map(p => [p.NOME, p]));
  const fora = rascPreenchidas(r).filter(([n]) => !porNome[n]).map(([n]) => n);
  if (fora.length && !(await confirmar(`Estes nomes não estão no cadastro de pessoas ativas e não vão ser enviados: ${fora.join(", ")}. Cadastre e lance à mão depois. Enviar os outros?`))) return false;
  const linhas = rascPreenchidas(r).filter(([n]) => porNome[n]).map(([n, v]) => {
    const p = porNome[n], ob = t => (v[t] ? r.obra : "");
    return { NOME: n, EQUIPE: p.EQUIPE, "FUNÇÃO": p["FUNÇÃO"], "CLASSIFICAÇÃO": p["CLASSIFICAÇÃO"], EMPRESA: p.EMPRESA, TC: p.TC,
      "MANHÃ": v["MANHÃ"], "OBRA MANHÃ": ob("MANHÃ"), "ATIVIDADE MANHÃ": "", TARDE: v.TARDE, "OBRA TARDE": ob("TARDE"), "ATIVIDADE TARDE": "", "OBSERVAÇÃO": psAbonada(v) ? v.OBS.trim() : "" };
  }); // só quem tem manhã ou tarde: linha vazia apagaria o que já está no servidor
  if (!linhas.length) return true;
  rascParaFila("salvarDia", r.data, item => { item.linhas ||= {}; linhas.forEach(l => { item.linhas[l.NOME] = { local: l, base: null }; }); }); // base nula: se o servidor já tiver algo, pergunta
  return true;
}
async function rascEnviarRdo(r) {
  const cadAgora = await api("getCadastros");
  if (!cadAgora.obras.some(o => o["ABREVIAÇÃO"] === r.obra && o.ATIVA !== "NÃO")) { await confirmar(`A obra "${r.obra}" não está no cadastro de obras ativas. Abra o rascunho e escolha a obra certa.`); return false; }
  const body = {
    id: "", frente: "", empresa: "RB PRÉ-FABRICADOS", responsavel: r.responsavel, climaManha: r.climaManha, climaTarde: r.climaTarde, horarioPadrao: "07:00 - 17:00", status: "ABERTO",
    pessoas: [], pecas: r.pecas || [], equipamentos: [],
    atividades: rascLinhas(r.atividades).map(descricao => ({ frente: "", descricao, responsavel: "", status: "C" })),
    ocorrencias: [...(r.paradas || []).map(o => ({ ...o, impactoHoras: Number(o.impactoHoras) || 0, pessoasParadas: Number(o.pessoasParadas) || 0 })),
      ...rascLinhas(r.ocorrencias).map(descricao => ({ id: lgOcId(), tipo: "Outros", descricao, acao: "", impactoHoras: 0 }))],
    pendencias: rascLinhas(r.pendencias).map(atividade => ({ atividade, responsavel: "", prazo: "", prioridade: "média" })),
    fotos: { enviados: false, naoSeAplica: false, pendentes: false },
    observacoesGerais: [r.observacoesGerais.trim(), `(Rascunho preenchido sem internet por ${r.autor} em ${offDataHora(r.em)}.)`].filter(Boolean).join("\n"),
    fiscalizacaoCliente: (r.assinaturaCliente || {}).nome || "", assinaturaCliente: (({ ref, ...a }) => a)(r.assinaturaCliente || {}),
  };
  rascParaFila("salvarMontagemRDO", r.data + "|" + r.obra, item => { item.base = null; item.local = { ...body, data: r.data, obra: r.obra }; }); // base nula: RDO que já existe pede escolha
  return true;
}
function rascRevisar() {
  const lista = rascLista();
  if (!lista.length) return;
  const d = rascJanela("Rascunhos feitos sem internet neste aparelho",
    h("p", { className: "dica" }, "Confira e envie. Se alguém já lançou o mesmo dia (ou o mesmo RDO), o app pergunta qual fica. O envio vai no seu login."),
    ...Object.entries(RASC_MODS).filter(([tipo]) => lista.some(r => (r.tipo || "apont") === tipo)).flatMap(([tipo, m]) => [h("h4", { className: "rascgrupo" }, h("img", { src: m.icone, alt: "" }), m.modulo + " · " + m.oque),
    h("ul", { className: "rasclista" }, ...lista.filter(r => (r.tipo || "apont") === tipo).map(r => {
      const li = rascItem(r, "preenchido por",
        h("button", { type: "button", className: "sec", onclick: () => { d.close(); rascEditar(r); } }, "Abrir"),
        h("button", { type: "button", onclick: async e => {
          e.target.disabled = true;
          try { if (await (r.tipo === "rdo" ? rascEnviarRdo(r) : rascEnviarApont(r))) { rascExcluir(r); const ul = li.parentElement; li.remove(); if (ul && !ul.children.length) { ul.previousElementSibling.remove(); ul.remove(); } await offEnviar(); } }
          catch (x) { /* api() já mostrou o erro; o rascunho continua guardado */ }
          e.target.disabled = false;
          if (!rascLista().length) d.close();
        } }, "Enviar"));
      return li;
    }))]),
    h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: () => d.close() }, "Revisar depois")));
}
// Chamado por mostrarApp: atualiza os dados básicos do aparelho e avisa dos rascunhos.
function rascAoEntrar() {
  if (visitante()) return;
  if (navigator.onLine) window.sbApi("getCadastros").then(cad => { rascGuardarBase(cad); return rascGuardarPecas(cad); }).catch(() => {}); // sem rede: fica a cópia anterior
  const n = rascLista().length;
  if (n) flutuar(`📝 ${rascPlural(n, "rascunho feito", "rascunhos feitos")} sem internet neste aparelho`, "Revise e envie para o servidor.", "Revisar", rascRevisar, 60000);
}
document.addEventListener("DOMContentLoaded", rascBotao); // este arquivo roda antes do script principal, que define h()
