// SEGURANÇA DO TRABALHO: agendar exames e treinamentos (uma ou várias pessoas), a lista do que está marcado e as datas no calendário.
// Não cria tabela: a data vai no campo "agendado" do registro que vale hoje, e a hora e o local no fim da observação ("Agenda: ...").
// Quem nunca fez o exame ou o treinamento ganha um registro sem data de realização, que vence no dia marcado.
const SEG_OBS_MAX = 300; // limite da coluna obs em supabase/seguranca.sql
const segA = typeof module !== "undefined" ? require("./seguranca.js") : { segNorm, segChave };
const segNota = obs => (/(?:^| · )Agenda: (.*)$/s.exec(obs || "") || [])[1] || "";
const segSemNota = obs => String(obs || "").replace(/(?:^| · )Agenda: .*$/s, "");
const segPoeNota = (obs, nota) => [segSemNota(obs), nota ? "Agenda: " + nota : ""].filter(Boolean).join(" · ");
// existe só por causa do agendamento (primeiro exame ou treinamento da pessoa)
const segSoAgenda = r => !r.realizado && !!r.agendado && r.vencimento === r.agendado && !!segNota(r.obs);

// o que gravar para cada pessoa: com id = muda só esses campos; sem id = registro novo
function segMontarAgenda({ tipo, item, nomes, data, texto }, regs) {
  return nomes.map(nome => {
    const chave = segA.segChave({ tipo, nome, item }), r = regs.find(x => x.vigente && segA.segChave(x) === chave);
    const nota = [tipo === "ASO" ? item : "", texto].filter(Boolean).join(", ");
    if (!r) return { tipo, nome, item, realizado: "", vencimento: data, agendado: data, obs: segPoeNota("", nota || "primeira vez") };
    const so = segSoAgenda(r), obs = segPoeNota(r.obs, nota || (so ? "primeira vez" : ""));
    if (obs.length > SEG_OBS_MAX) throw new Error(`A observação de ${r.nome} ficou grande demais. Escreva menos em "Hora e local".`);
    return { id: r.id, agendado: data, obs, ...(so ? { vencimento: data } : {}) };
  });
}
// o que está marcado e ainda não foi feito, junto por dia e por exame ou treinamento
function segAgenda(regs) {
  const grupos = new Map();
  for (const r of regs) {
    if (!r.agendado || !r.vigente || r.situacao === "DESLIGADO" || (r.realizado && r.agendado <= r.realizado)) continue;
    const k = [r.agendado, r.tipo, r.tipo === "ASO" ? "" : segA.segNorm(r.item)].join("|"), g = grupos.get(k) || { data: r.agendado, tipo: r.tipo, item: r.tipo === "ASO" ? "ASO (exame médico)" : r.item, regs: [] };
    grupos.set(k, { ...g, regs: [...g.regs, r].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) });
  }
  return [...grupos.values()].sort((a, b) => a.data.localeCompare(b.data) || a.tipo.localeCompare(b.tipo) || a.item.localeCompare(b.item, "pt-BR", { numeric: true }));
}
// o título vai para a impressão e para a agenda do celular: sem nomes, só quantas pessoas
const segAgendaCal = grupos => grupos.map(g => ({ data: g.data, titulo: `${g.item} · ${g.regs.length} ${g.regs.length === 1 ? "pessoa" : "pessoas"}`, nomes: g.regs.map(r => r.nome).join(", ") }));
if (typeof module !== "undefined") module.exports = { segNota, segPoeNota, segSoAgenda, segMontarAgenda, segAgenda, segAgendaCal };

// ---------------------------------------------------------------- TELA
// calendário: só para quem já vê a Segurança (exame é dado de saúde; o banco também não entrega aos outros)
const segNoCalendario = () => (moduloPermitido("seguranca") && segDados && !segDados.erro ? segAgendaCal(segAgenda(segRegs())) : []);

// ---- PAINEL: o que está marcado ----
const segAgAberto = new Map(); // o que a pessoa abriu ou fechou continua assim quando a tela atualiza
function segBlocoAgenda() {
  const grupos = segAgenda(segRegs()), semana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const pessoa = r => h("li", {}, h("div", { className: "ffquem" }, h("b", {}, r.nome), h("small", {}, [segFuncao(r.nome), segNota(r.obs)].filter(Boolean).join(" · "))),
    segEdita() ? h("div", { className: "segagbts" }, fbBotao("Feito", () => segAgendaFeito(r), ""), fbBotao("Mudar data", () => segAgendar({ tipo: r.tipo, item: segItemMarcado(r), nomes: [r.nome], data: r.agendado, texto: segTextoMarcado(r) })), fbBotao("Desmarcar", () => segDesmarcar(r))) : "");
  const chave = g => [g.data, g.item].join("|"), grupo = g => h("details", { className: "segag" + (g.data < hoje ? " atrasado" : ""), open: segAgAberto.get(chave(g)) ?? (g.data <= hoje || g.regs.length === 1), ontoggle: e => segAgAberto.set(chave(g), e.target.open) },
    h("summary", {}, h("b", {}, `${semana[new Date(g.data + "T12:00:00Z").getUTCDay()]} ${br(g.data)}`), h("span", {}, `${g.item} · ${fbPlural(g.regs.length, "pessoa", "pessoas")}`),
      g.data < hoje ? h("small", { className: "ffproblema" }, "A data passou: marque Feito ou mude a data") : g.data === hoje ? h("small", { className: "segagenda" }, "É hoje") : ""),
    h("ul", { className: "segagl" }, ...g.regs.map(pessoa)));
  return ffBloco("Exames e treinamentos marcados", segEdita() ? fbBotao("+ Agendar", () => segAgendar({}), "") : "",
    ...(grupos.length ? grupos.map(grupo) : [h("p", { className: "dica" }, "Nada marcado. As datas marcadas aparecem aqui e no calendário.")]));
}
// a nota do ASO começa pelo tipo do exame ("PERIÓDICO, 08:00, clínica")
const segItemMarcado = r => (r.tipo === "ASO" ? SEG_EXAMES.find(x => segNota(r.obs).startsWith(x)) || "PERIÓDICO" : r.item);
const segTextoMarcado = r => { const n = segNota(r.obs), x = r.tipo === "ASO" && SEG_EXAMES.find(e => n.startsWith(e)); return n === "primeira vez" ? "" : x ? n.slice(x.length).replace(/^, /, "") : n; };

// abre a janela de lançar já preenchida; quem salva é o técnico, depois de conferir
function segAgendaFeito(r) {
  const item = segItemMarcado(r), realizado = r.agendado > hoje ? hoje : r.agendado, dias = segValidade(r.tipo, item);
  if (!segSoAgenda(r)) return segJanela({ tipo: r.tipo, nome: r.nome, item, realizado });
  segJanela({ ...r, item, realizado, vencimento: dias ? segVence(realizado, dias) : "", agendado: "", obs: segPoeNota(r.obs, "") });
}
async function segDesmarcar(r) {
  const so = segSoAgenda(r);
  if (!(await confirmar(`Desmarcar ${r.tipo === "ASO" ? "o exame" : "o treinamento " + r.item} de ${r.nome}, em ${br(r.agendado)}?${so ? " É a primeira vez dessa pessoa, então o lançamento sai da lista." : " O último lançamento dela continua."}`))) return;
  try { await (so ? api("excluirSegRegistro", r.id) : api("salvarSegAgenda", [{ id: r.id, agendado: "", obs: segPoeNota(r.obs, "") }])); } catch (x) { return aviso(x.message || String(x), true); }
  segDados = null; await segCarregar(); aviso("Desmarcado.");
}

// ---- JANELA: agendar ou mudar a data ----
function segAgendar(p0) {
  const p = { tipo: "ASO", item: "", nomes: [], data: "", texto: "", ...p0 }, fixo = !!p0.nomes?.length; // veio de uma pessoa: não mostra a lista toda
  const sel = new Set(p.nomes), regs = segRegs().filter(r => r.vigente), tipo = h("select", {}, ...[["ASO", "Exame (ASO)"], ["TREINAMENTO", "Treinamento"]].map(([v, t]) => h("option", { value: v, selected: v === p.tipo }, t)));
  const exame = h("select", {}, ...SEG_EXAMES.map(x => h("option", { selected: x === (p.tipo === "ASO" && p.item ? p.item : "PERIÓDICO") }, x)));
  const treino = h("input", { value: p.tipo === "TREINAMENTO" ? p.item : "", list: "segagitens", maxLength: 120, autocomplete: "off", placeholder: "Escolha da lista ou escreva" });
  const data = h("input", { type: "date", value: p.data, min: hoje }), texto = h("input", { value: p.texto, maxLength: 100, autocomplete: "off", placeholder: "Ex.: 08:00, clínica ou sala de treinamento" });
  const busca = h("input", { type: "search", placeholder: "Buscar nome ou função", "aria-label": "Buscar pessoa" }), conta = h("p", { className: "dica", "aria-live": "polite" }), lista = h("div", { className: "segagpes" });
  const cExame = ffCampo("Tipo do exame", exame), cTreino = ffCampo("Treinamento", treino);
  const item = () => (tipo.value === "ASO" ? exame.value : treino.value.trim().replace(/\s+/g, " "));
  const doItem = n => { const k = segChave({ tipo: tipo.value, nome: n, item: item() }); return regs.find(r => segChave(r) === k); };
  const situacao = r => (!r ? "sem registro" : segSoAgenda(r) ? "primeira vez" : r.dias == null ? "sem vencimento" : segPrazo(r.dias)) + (r?.agendado && !(r.realizado && r.agendado <= r.realizado) ? " · marcado para " + br(r.agendado) : "");
  const erro = fbErro(), contar = () => { erro.textContent = ""; conta.textContent = sel.size ? fbPlural(sel.size, "pessoa escolhida", "pessoas escolhidas") : "Escolha uma ou mais pessoas."; };
  const pinta = () => {
    cExame.hidden = tipo.value !== "ASO"; cTreino.hidden = !cExame.hidden;
    const b = segNorm(busca.value), pronto = item().length > 1;
    const todos = fixo ? p.nomes : [...new Set([...segDados.efetivo.filter(x => x.ativo).map(x => x.nome), ...sel])];
    // primeiro quem está mais perto de vencer, depois quem não tem registro, por fim quem não vence
    const linhas = todos.filter(n => !b || segNorm(n + " " + segFuncao(n)).includes(b)).map(n => ({ n, r: pronto ? doItem(n) : null })).map(x => ({ ...x, peso: x.r ? x.r.dias ?? 1e6 : SEG_ALERTA + 0.5 }))
      .sort((x, y) => x.peso - y.peso || x.n.localeCompare(y.n, "pt-BR"));
    lista.replaceChildren(...linhas.map(({ n, r }) => h("label", {}, h("input", { type: "checkbox", checked: sel.has(n), onchange: e => { e.target.checked ? sel.add(n) : sel.delete(n); contar(); } }),
      h("span", {}, h("b", {}, n), h("small", { className: r && SEG_ALERTAS.includes(r.situacao) ? "ffproblema" : "" }, [segFuncao(n), pronto ? situacao(r) : ""].filter(Boolean).join(" · "))))),
      ...(linhas.length ? [] : [h("p", { className: "dica" }, "Ninguém com esse nome.")]));
    contar();
  };
  tipo.onchange = exame.onchange = treino.oninput = busca.oninput = pinta;
  const itens = [...new Set([...SEG_TREINOS.map(t => t[0]), ...regs.filter(r => r.tipo === "TREINAMENTO").map(r => r.item)])];
  const salvar = h("button", { type: "button" }, p.data ? "Salvar a nova data" : "Agendar");
  const fechar = fbJanela(p.data ? "Mudar a data" : "Agendar exame ou treinamento",
    h("div", { className: "ffform" }, ffCampo("O que é", tipo), cExame, cTreino, ffCampo("Data", data), ffCampo("Hora e local", texto, "opcional")), segDl("segagitens", itens),
    h("h4", { className: "segfichatit" }, fixo ? "Para quem" : "Quem vai"), fixo ? "" : busca, conta, lista, erro, h("div", { className: "barra fim" }, salvar, fbBotao("Cancelar", () => fechar())));
  if (fixo) tipo.disabled = treino.disabled = true; // de uma pessoa: muda a data, não o assunto
  salvar.onclick = () => {
    if (item().length < 2) { erro.textContent = "Escolha o treinamento."; return; }
    if (!data.value) { erro.textContent = "Escolha a data."; return; }
    if (data.value < hoje) { erro.textContent = "A data já passou. Se já foi feito, use Lançar novo."; return; }
    if (!sel.size) { erro.textContent = "Escolha pelo menos uma pessoa."; return; }
    const pedido = { tipo: tipo.value, item: item(), nomes: [...sel], data: data.value, texto: texto.value.trim().replace(/\s+/g, " ") };
    // lê de novo antes de gravar: outra pessoa pode ter lançado o exame enquanto a janela estava aberta
    segGravar(erro, salvar, async () => { const d = await api("getSeguranca"); await api("salvarSegAgenda", segMontarAgenda(pedido, segCalc(d.registros, d.efetivo, hoje))); },
      `Marcado para ${br(pedido.data)}: ${fbPlural(sel.size, "pessoa", "pessoas")}.`, fechar);
  };
  pinta();
}
