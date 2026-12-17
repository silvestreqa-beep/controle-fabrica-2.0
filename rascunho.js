// RASCUNHO (campo sem internet): Apontamento do dia e RDO da Montagem preenchidos sem entrar no app.
// Ficam só neste aparelho. Depois que alguém entra com internet, revisa e envia: o rascunho vai para a fila do offline.js,
// que confere com o servidor e pergunta o que fazer se alguém já lançou o mesmo dia.
// Dados básicos (pessoas ativas, situações, obras e atividades) ficam guardados no aparelho sempre que há internet,
// de qualquer usuário, para o rascunho ter a lista mesmo sem login.
const RASC_BASE = "cf2:rasc:base", RASC_KEY = "cf2:rascunhos";

// ---- dados básicos no aparelho ----
function rascGuardarBase(cad) {
  if (!cad || !Array.isArray(cad.pessoas)) return;
  const base = {
    em: new Date().toISOString(),
    pessoas: cad.pessoas.filter(p => p.NOME && p.ATIVO !== "NÃO").map(({ NOME, EQUIPE, "FUNÇÃO": FUNCAO, "CLASSIFICAÇÃO": CLASSIF, EMPRESA, TC }) => ({ NOME, EQUIPE, "FUNÇÃO": FUNCAO, "CLASSIFICAÇÃO": CLASSIF, EMPRESA, TC })),
    situacoes: (cad.situacoes || []).map(s => ({ "SITUAÇÃO": s["SITUAÇÃO"], COR: s.COR || "" })).filter(s => s["SITUAÇÃO"]),
    obras: (cad.obras || []).filter(o => o.ATIVA !== "NÃO").map(o => ({ "ABREVIAÇÃO": o["ABREVIAÇÃO"], NOME: o.NOME, ETAPAS: o.ETAPAS, ATIVA: o.ATIVA })),
    atividades: (cad.atividades || []).filter(a => a.ATIVA !== "NÃO"),
  };
  try { localStorage.setItem(RASC_BASE, JSON.stringify(base)); } catch (e) { /* aparelho cheio: fica a cópia anterior */ }
}
const rascBase = () => { try { return JSON.parse(localStorage.getItem(RASC_BASE) || "null"); } catch (e) { return null; } };
const rascLista = () => { try { return JSON.parse(localStorage.getItem(RASC_KEY) || "[]"); } catch (e) { return []; } };
const rascGravarLista = l => { localStorage.setItem(RASC_KEY, JSON.stringify(l)); rascBotao(); };
const rascId = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const rascLinhas = t => String(t || "").split("\n").map(s => s.trim()).filter(Boolean);
const rascPreenchidas = r => Object.entries(r.linhas || {}).filter(([, v]) => v["MANHÃ"] || v.TARDE);
const rascPlural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
// [título, detalhe] para as listas de rascunhos
function rascResumo(r) {
  if (r.tipo === "rdo") return [`RDO ${r.obra || "(obra a escolher)"} · ${br(r.data)}`, rascPlural(rascLinhas(r.atividades).length, "atividade", "atividades")];
  return [`Apontamento · ${br(r.data)}`, rascPlural(rascPreenchidas(r).length, "pessoa apontada", "pessoas apontadas")];
}
const rascItem = (r, quando, ...botoes) => { const [t, det] = rascResumo(r); return h("li", {}, h("span", {}, h("b", {}, t), h("small", {}, `${det} · ${quando} ${r.autor} · ${offDataHora(r.em)}`)), ...botoes); };
function rascBotao() { // a contagem vai no texto de baixo: no botão ele quebrava em três linhas no celular
  const n = rascLista().length, dica = document.getElementById("brascdica");
  if (dica) dica.textContent = n ? `${rascPlural(n, "rascunho guardado", "rascunhos guardados")} neste celular, esperando alguém entrar com internet para enviar.` : "Sem sinal no campo? Preencha o apontamento ou o RDO sem entrar. Envia depois, quando alguém entrar com internet.";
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

// Tela de entrar: lista dos rascunhos e botões de novo.
function rascAbrir() {
  const lista = rascLista(), base = rascBase();
  const d = rascJanela("Rascunhos neste aparelho",
    h("p", { className: "dica" }, "Preencha sem internet e sem entrar. Fica guardado só neste celular. Para mandar ao servidor, alguém entra com internet e o app mostra os rascunhos para revisar e enviar."),
    h("p", { className: "dica" }, base ? `Lista de pessoas e obras deste aparelho: baixada em ${offDataHora(base.em)}.` : "Este aparelho ainda não tem a lista de pessoas e obras: ela é baixada quando alguém entra com internet. Dá para digitar os nomes."),
    ...(lista.length ? [h("ul", { className: "rasclista" }, ...lista.map(r => rascItem(r, "por", h("button", { type: "button", className: "sec", onclick: () => { d.close(); rascEditar(r); } }, "Abrir"))))] : [h("p", { className: "dica" }, "Nenhum rascunho guardado.")]),
    h("div", { className: "barra rascnovos" }, h("button", { type: "button", onclick: () => { d.close(); rascEditar({ tipo: "apont" }); } }, "Novo apontamento"),
      h("button", { type: "button", onclick: () => { d.close(); rascEditar({ tipo: "rdo" }); } }, "Novo RDO da Montagem")));
}
const rascEditar = r => (r.tipo === "rdo" ? rascRdo(r) : rascApont(r));
function rascSalvar(r) {
  const l = rascLista().filter(x => x.id !== r.id);
  rascGravarLista([...l, { ...r, em: new Date().toISOString() }]);
}
function rascExcluir(r) { rascGravarLista(rascLista().filter(x => x.id !== r.id)); }

// ---- rascunho do Apontamento ----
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
    const sel = turno => { // vazio mostra o nome do turno: no celular não há cabeçalho de coluna
      const s = rascSelect(sits, v[turno], turno === "MANHÃ" ? "Manhã…" : "Tarde…"), pinta = () => s.classList.toggle("rascvazio", !s.value);
      s.setAttribute("aria-label", turno + " de " + p.NOME); s.onchange = () => { v[turno] = s.value; pinta(); }; pinta(); return s;
    };
    return h("div", { className: "rascl" }, h("span", {}, h("b", {}, p.NOME), h("small", {}, [p["FUNÇÃO"], p.EQUIPE].filter(Boolean).join(" · "))), sel("MANHÃ"), sel("TARDE"));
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
    rascSalvar({ ...r, autor: autor.value.trim(), data: data.value, obra: obra.value, linhas: pre, extras: extras.filter(n => pre[n]) });
    d.close(); flutuar("Rascunho guardado neste aparelho", "Para enviar, entre com internet e revise.", "", null, 6000);
  };
  const d = rascJanela("Rascunho do apontamento",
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
  const obrasRdo = [...new Map((rascBase()?.obras || []).filter(o => o["ABREVIAÇÃO"]).map(o => [o["ABREVIAÇÃO"], o.NOME && o.NOME !== o["ABREVIAÇÃO"] ? o["ABREVIAÇÃO"] + " — " + o.NOME : o["ABREVIAÇÃO"]])).entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  const obra = obrasRdo.length ? rascSelect(obrasRdo, r.obra) : h("input", { value: r.obra, placeholder: "Abreviação da obra" });
  const resp = h("input", { value: r.responsavel }), cm = rascSelect(climas, r.climaManha), ct = rascSelect(climas, r.climaTarde);
  const area = (v, ph) => h("textarea", { rows: 3, placeholder: ph, value: v });
  const ativ = area(r.atividades, "Uma atividade por linha"), ocor = area(r.ocorrencias, "Uma ocorrência por linha"), pend = area(r.pendencias, "Uma pendência por linha"), obs = area(r.observacoesGerais, "");
  const erro = h("p", { className: "lgerro", role: "alert" });
  const salvar = () => {
    if (autor.value.trim().split(/\s+/).length < 2) return (erro.textContent = "Escreva seu nome e sobrenome: quem revisar precisa saber quem preencheu.");
    if (!data.value || !obra.value.trim()) return (erro.textContent = "Escolha a data e a obra.");
    rascSalvar({ ...r, autor: autor.value.trim(), data: data.value, obra: obra.value.trim().toUpperCase(), responsavel: resp.value.trim() || autor.value.trim(),
      climaManha: cm.value, climaTarde: ct.value, atividades: ativ.value, ocorrencias: ocor.value, pendencias: pend.value, observacoesGerais: obs.value });
    d.close(); flutuar("Rascunho guardado neste aparelho", "Para enviar, entre com internet e revise.", "", null, 6000);
  };
  const d = rascJanela("Rascunho do RDO da Montagem",
    h("div", { className: "rasccampos" }, rascCampo("Seu nome e sobrenome *", autor, "cheio"), rascCampo("Obra *", obra, "cheio"), rascCampo("Data *", data), rascCampo("Responsável", resp),
      rascCampo("Clima de manhã", cm), rascCampo("Clima à tarde", ct)),
    rascCampo("Atividades do dia", ativ), rascCampo("Ocorrências e dificuldades", ocor), rascCampo("Pendências", pend), rascCampo("Observações gerais", obs),
    h("p", { className: "dica" }, "Equipe, peças montadas, equipamentos e fotos são lançados depois, no RDO completo, já com internet."),
    rascRodape(erro, salvar, orig.id && (() => { rascExcluir(r); d.close(); })));
  rascSemPerder(d);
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
  const cadAgora = await api("getCadastros"), porNome = Object.fromEntries(cadAgora.pessoas.filter(p => p.ATIVO !== "NÃO").map(p => [p.NOME, p]));
  const fora = rascPreenchidas(r).filter(([n]) => !porNome[n]).map(([n]) => n);
  if (fora.length && !(await confirmar(`Estes nomes não estão no cadastro de pessoas ativas e não vão ser enviados: ${fora.join(", ")}. Cadastre e lance à mão depois. Enviar os outros?`))) return false;
  const linhas = rascPreenchidas(r).filter(([n]) => porNome[n]).map(([n, v]) => {
    const p = porNome[n], ob = t => (v[t] ? r.obra : "");
    return { NOME: n, EQUIPE: p.EQUIPE, "FUNÇÃO": p["FUNÇÃO"], "CLASSIFICAÇÃO": p["CLASSIFICAÇÃO"], EMPRESA: p.EMPRESA, TC: p.TC,
      "MANHÃ": v["MANHÃ"], "OBRA MANHÃ": ob("MANHÃ"), "ATIVIDADE MANHÃ": "", TARDE: v.TARDE, "OBRA TARDE": ob("TARDE"), "ATIVIDADE TARDE": "", "OBSERVAÇÃO": "" };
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
    pessoas: [], pecas: [], equipamentos: [],
    atividades: rascLinhas(r.atividades).map(descricao => ({ frente: "", descricao, responsavel: "", status: "C" })),
    ocorrencias: rascLinhas(r.ocorrencias).map(descricao => ({ id: lgOcId(), tipo: "Outros", descricao, acao: "", impactoHoras: 0 })),
    pendencias: rascLinhas(r.pendencias).map(atividade => ({ atividade, responsavel: "", prazo: "", prioridade: "média" })),
    fotos: { enviados: false, naoSeAplica: false, pendentes: false },
    observacoesGerais: [r.observacoesGerais.trim(), `(Rascunho preenchido sem internet por ${r.autor} em ${offDataHora(r.em)}.)`].filter(Boolean).join("\n"), fiscalizacaoCliente: "",
  };
  rascParaFila("salvarMontagemRDO", r.data + "|" + r.obra, item => { item.base = null; item.local = { ...body, data: r.data, obra: r.obra }; }); // base nula: RDO que já existe pede escolha
  return true;
}
function rascRevisar() {
  const lista = rascLista();
  if (!lista.length) return;
  const d = rascJanela("Rascunhos feitos sem internet neste aparelho",
    h("p", { className: "dica" }, "Confira e envie. Se alguém já lançou o mesmo dia (ou o mesmo RDO), o app pergunta qual fica. O envio vai no seu login."),
    h("ul", { className: "rasclista" }, ...lista.map(r => {
      const li = rascItem(r, "preenchido por",
        h("button", { type: "button", className: "sec", onclick: () => { d.close(); rascEditar(r); } }, "Abrir"),
        h("button", { type: "button", onclick: async e => {
          e.target.disabled = true;
          try { if (await (r.tipo === "rdo" ? rascEnviarRdo(r) : rascEnviarApont(r))) { rascExcluir(r); li.remove(); await offEnviar(); } }
          catch (x) { /* api() já mostrou o erro; o rascunho continua guardado */ }
          e.target.disabled = false;
          if (!rascLista().length) d.close();
        } }, "Enviar"));
      return li;
    })),
    h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: () => d.close() }, "Revisar depois")));
}
// Chamado por mostrarApp: atualiza os dados básicos do aparelho e avisa dos rascunhos.
function rascAoEntrar() {
  if (visitante()) return;
  if (navigator.onLine) window.sbApi("getCadastros").then(rascGuardarBase).catch(() => {}); // sem rede: fica a cópia anterior
  const n = rascLista().length;
  if (n) flutuar(`📝 ${rascPlural(n, "rascunho feito", "rascunhos feitos")} sem internet neste aparelho`, "Revise e envie para o servidor.", "Revisar", rascRevisar, 60000);
}
document.getElementById("brasc").onclick = rascAbrir; rascBotao(); // roda antes do script principal: sem $()
