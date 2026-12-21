// MONTAGEM · RDO: etapas tempo, equipe, máquinas, serviços, amanhã e fotos.
// Listas: [valor gravado (não muda), como aparece na tela, ícone].
const RDO_CLIMAS = [["Tempo bom", "Tempo bom", "sol"], ["Nublado", "Nublado", "nuvem"], ["Chuva leve", "Chuva leve", "chuva"], ["Chuva forte", "Chuva forte", "chuvona"]];
const RDO_FALTOU = "Falta / Chuva", RDO_SEM_HE = "—", RDO_PASSO_HE = 0.25, RDO_LISTA_MAX = 60;
const RDO_TURNOS = [["Integral", "Dia todo", "ok"], ["Manhã", "Só de manhã", "relogio"], ["Tarde", "Só de tarde", "relogio"], [RDO_FALTOU, "Não trabalhou", "x"]];
const RDO_TIPOS_HE = [["50%", "50%"], ["100%", "100%"], ["Noturna", "Noturna"]];
const RDO_ST_EQ = [["Operando", "Trabalhou", "ok"], ["Stand-by / Aguardando", "Ficou esperando", "relogio"], ["Parado / Quebra", "Quebrou", "quebrou"], ["Chuva", "Parou por chuva", "chuva"]];
const RDO_ORIGENS = [["Frota Própria", "É nossa"], ["Locado / Terceiro", "Alugada"]];
const RDO_CHUVA = "Clima / Chuva / Vento", RDO_QUEBRA = "Equipamento / Guindaste";
const RDO_PAROU_MAQ = { "Parado / Quebra": RDO_QUEBRA, Chuva: RDO_CHUVA };
const RDO_ST_AT = [["C", "Terminou", "ok"], ["A", "Em andamento", "relogio"], ["P", "Não fez", "x"]];
const RDO_PRIOR = [["baixa", "Baixa"], ["média", "Média"], ["alta", "Alta"], ["urgente", "Urgente"]];
const RDO_SERVICOS = ["Montagem de pilares", "Montagem de vigas", "Montagem de lajes", "Montagem de painéis", "Solidarização", "Acabamento", "Descarga de peças", "Limpeza"];
const RDO_AMANHA = ["Continuar a montagem", "Receber carreta", "Solidarizar peças", "Fazer acabamento", "Pedir material", "Cliente liberar o local"];
const RDO_MAQS = [["Guindaste Telescópico", "guindaste"], ["Caminhão Munck", "caminhao"], ["Plataforma Elevatória (PTA)", "plataforma"], ["Gerador de Energia", "gerador"], ["Carreta Extensiva / Prancha", "caminhao"]];

const rdoHorario = () => { const m = /(\d{1,2}:\d{2}).*?(\d{1,2}:\d{2})/.exec(mtRdoD.horarioPadrao || ""); return m ? [m[1].padStart(5, "0"), m[2].padStart(5, "0")] : null; };
const rdoPadrao = () => rdoHorario() || ["07:00", "17:00"];
const rdoVieram = () => mtRdoD.pessoas.filter(p => !mpFaltou(p));
const rdoNomes = () => [...new Set(rdoVieram().map(p => String(p.nome || "").trim()).filter(Boolean))];
const rdoNomeMaq = e => e.nome || "Máquina sem nome";
const rdoPessoaNova = p => { const [a, b] = rdoPadrao(); return { nome: p.nome, funcao: p.funcao || "", equipe: p.equipe || "", origemApont: false, turno: "Integral", horaInicio: a, horaFim: b, horasExtra: 0, tipoHE: RDO_SEM_HE, atividade: "", obs: "" }; };
const rdoMaquinaNova = x => ({ veiculoId: "", nome: "", origem: "Frota Própria", operador: "", inicio: "07:00", fim: "17:00", horasTrab: 0, trabAuto: true, horasParadas: 0, status: "Operando", obs: "", ...x });
const rdoCadastro = nome => (mtCtx?.pessoas || []).find(p => rdoIgual(p.NOME, nome)); // pessoa do cadastro com esse nome

// ---- tempo ----
function rdoTelaTempo(re) {
  const r = mtRdoD, choveu = [r.climaManha, r.climaTarde].includes("Chuva forte") && !r.ocorrencias.some(o => o.tipo === RDO_CHUVA), m = () => { rdoMudou(); rdoVistos.add("tempo"); re(); };
  return [rdoSub("De manhã"), rdoOps(r, "climaManha", RDO_CLIMAS, m, { cls: "alto" }), rdoSub("De tarde"), rdoOps(r, "climaTarde", RDO_CLIMAS, m, { cls: "alto" }),
    choveu && h("div", { style: "margin-top:14px" }, rdoFaixa("Choveu forte.", "O serviço parou?", rdoBt("rdo-bt pare", "Registrar parada", () => rdoFichaParada({ tipo: RDO_CHUVA, responsavel: "Clima" }))))];
}

// ---- equipe ----
const rdoTurno = p => (mpFaltou(p) ? "Não trabalhou hoje" : [`${p.horaInicio || "?"} às ${p.horaFim || "?"}`, p.turno && p.turno !== "Integral" && rdoRot(RDO_TURNOS, p.turno).toLowerCase(), p.funcao, p.atividade].filter(Boolean).join(" · "));
const rdoTipoHE = p => (!p.tipoHE || p.tipoHE === RDO_SEM_HE ? "50%" : p.tipoHE);
const rdoTiraDasParadas = nome => mtRdoD.ocorrencias.forEach(o => { if (Array.isArray(o.pessoasNomes)) o.pessoasNomes = o.pessoasNomes.filter(n => !rdoIgual(n, nome)); });
function rdoTrocaFalta(p) {
  const f = mpFaltou(p);
  rdoComDesfazer(`${p.nome} ${f ? "veio" : "faltou"}.`, () => { if (f) p.turno = "Integral"; else { Object.assign(p, { turno: RDO_FALTOU, horasExtra: 0, tipoHE: RDO_SEM_HE }); rdoTiraDasParadas(p.nome); } });
}
function rdoImportaExternos(soMesma) {
  const [a, b] = rdoPadrao(), ja = mtRdoD.pessoas.length;
  rdoComDesfazer("Equipe do Apontamento incluída.", () => { mtImportarExternos(mtRdoD, soMesma); mtRdoD.pessoas.slice(ja).forEach(p => Object.assign(p, { horaInicio: a, horaFim: b })); });
}
function rdoTelaEquipe() {
  const r = mtRdoD, falta = ((r.auto && r.auto.externosDia) || []).filter(e => !r.pessoas.some(p => rdoIgual(p.nome, e.nome))), daObra = falta.filter(e => e.mesmaObra), outros = falta.length - daObra.length;
  if (!r.pessoas.length) {
    return [rdoVazio("gente", "Ninguém na lista ainda", rdoLer() ? "" : "Escolha um jeito de começar:"), rdoH("div", { className: "rdo-cartoes rdo-edita", style: "margin-top:12px" },
      rdoBt("rdo-bt cheio", "Igual ao dia anterior", mtRdoCopiar, "repete"), daObra.length > 0 && rdoBt("rdo-bt s cheio", `Do Apontamento, nesta obra (${daObra.length})`, () => rdoImportaExternos(true), "gente"),
      outros > 0 && rdoBt("rdo-bt s cheio", `Todos em Obra Externa hoje (${falta.length})`, () => rdoImportaExternos(false), "gente"), rdoBt("rdo-bt s cheio", "Escolher da lista", rdoEscolherPessoas, "mais"))];
  }
  const hp = rdoHorario();
  return [rdoFaixa(hp ? `${hp[0]} às ${hp[1]}` : r.horarioPadrao || "Sem horário", "Horário de hoje", rdoBt("rdo-bt s rdo-edita", "Mudar", rdoFichaHorario), ""),
    daObra.length > 0 && rdoFaixa(`Falta ${daObra.slice(0, 4).map(p => p.nome).join(", ")}${daObra.length > 4 ? ` e mais ${daObra.length - 4}` : ""}`, "Está no Apontamento de hoje, nesta obra", rdoBt("rdo-bt s", "Incluir", () => rdoImportaExternos(true))),
    outros > 0 && rdoFaixa(`${rdoPlural(outros, "pessoa", "pessoas")} em Obra Externa`, "No Apontamento de hoje, sem esta obra marcada", rdoBt("rdo-bt s", daObra.length ? "Incluir todos" : "Incluir", () => rdoImportaExternos(false)), "rdo-edita"),
    rdoH("p", { className: "rdo-nota rdo-edita" }, "Faltou alguém? Toque em ", h("b", {}, "Veio"), ". Para mudar horário, toque no nome."),
    rdoH("div", { className: "rdo-cartoes" }, r.pessoas.map((p, i) => {
      const f = mpFaltou(p), nome = p.nome || "Sem nome";
      return rdoLinha({ titulo: nome, texto: rdoTurno(p), abrir: () => rdoFichaPessoa(i), etqs: [p.horasExtra > 0 && rdoEtq(`+${mpTempo(mpMin(p.horasExtra))} extra · ${rdoTipoHE(p)}`), p.obs && rdoEtq(p.obs)],
        antes: rdoBt("rdo-veio" + (f ? " nao" : ""), f ? "Faltou" : "Veio", () => rdoTrocaFalta(p), f ? "x" : "ok", { "aria-label": `${nome}: ${f ? "faltou" : "veio"}. Toque para trocar` }) });
    })),
    rdoH("div", { className: "rdo-dupla rdo-edita", style: "margin-top:12px" }, rdoBt("rdo-bt", "Hora extra", rdoFichaHoraExtra, "relogiomais", { disabled: !rdoVieram().length }), rdoBt("rdo-bt s", "Pessoa", rdoEscolherPessoas, "mais"))];
}
function rdoFichaHorario() {
  const [a, b] = rdoPadrao(), r = mtRdoD;
  rdoFicha({ titulo: "Horário de hoje", obj: { a, b }, valida: o => (!o.a || !o.b) && "Preencha os dois horários.",
    corpo: o => [h("div", { className: "rdo-dupla" }, rdoCampo("Começou", o, "a", { type: "time" }), rdoCampo("Terminou", o, "b", { type: "time" })), rdoNota("Muda para todos que estão no horário padrão.")],
    guardar: o => { r.pessoas.forEach(p => { if (p.horaInicio === a && p.horaFim === b) Object.assign(p, { horaInicio: o.a, horaFim: o.b }); }); r.horarioPadrao = `${o.a} - ${o.b}`; } });
}
function rdoValoresHE(o, re) {
  const poe = v => { o.horasExtra = v; o.tipoHE = !v ? RDO_SEM_HE : rdoTipoHE(o); re(); }, tem = Number(o.horasExtra) || 0;
  return [h("div", { className: "rdo-ops", style: "--n:4;margin-bottom:10px" }, ...[1, 2, 3, 4].map(n => rdoBt("rdo-op", n + "h", () => poe(n), null, { "aria-pressed": tem === n }))), rdoPassador("hora extra", tem, RDO_PASSO_HE, poe),
    tem > 0 && h("div", { style: "margin-top:10px" }, rdoOps({ tipo: rdoTipoHE(o) }, "tipo", RDO_TIPOS_HE, re, { n: 3, depois: v => { o.tipoHE = v; } }))];
}
function rdoFichaHoraExtra() {
  const gente = rdoNomes();
  rdoFicha({ titulo: "Hora extra para vários", obj: { horasExtra: 0, tipoHE: RDO_SEM_HE, quem: gente }, okTxt: "Aplicar", valida: o => (!o.horasExtra ? "Escolha quantas horas." : !o.quem.length && "Escolha quem fez hora extra."),
    corpo: (o, re) => [rdoSub("Quantas horas cada um?"), ...rdoValoresHE(o, re), rdoSub("Quem fez?"), rdoVarios(gente.map(n => [n, n]), o, "quem", re, "Todos")],
    guardar: o => rdoVieram().forEach(p => { if (o.quem.includes(String(p.nome || "").trim())) Object.assign(p, { horasExtra: o.horasExtra, tipoHE: o.tipoHE }); }) });
}
function rdoFichaPessoa(i) {
  const r = mtRdoD, p = r.pessoas[i], nome = p.nome || "Sem nome";
  rdoFicha({ titulo: nome, obj: p, remover: () => rdoComDesfazer(`${nome} saiu da lista.`, () => { r.pessoas.splice(i, 1); rdoTiraDasParadas(p.nome); }),
    valida: o => !String(o.nome || "").trim() && "Escreva o nome.",
    guardar: o => {
      r.pessoas[i] = o;
      if (mpFaltou(o)) rdoTiraDasParadas(p.nome);
      else if (o.nome !== p.nome) r.ocorrencias.forEach(x => { if (Array.isArray(x.pessoasNomes)) x.pessoasNomes = x.pessoasNomes.map(n => (rdoIgual(n, p.nome) ? o.nome : n)); });
    },
    corpo: (o, re) => [rdoOps(o, "turno", RDO_TURNOS, re, { cls: "lado", depois: v => { if (v === RDO_FALTOU) Object.assign(o, { horasExtra: 0, tipoHE: RDO_SEM_HE }); } }),
      ...(mpFaltou(o) ? [] : [h("div", { className: "rdo-dupla" }, rdoCampo("Entrou", o, "horaInicio", { type: "time" }), rdoCampo("Saiu", o, "horaFim", { type: "time" })), rdoSub("Hora extra"), ...rdoValoresHE(o, re),
        rdoSub("O que fez?"), rdoSugestoes(RDO_SERVICOS.slice(0, 6), o, "atividade", re), rdoCampo("Outro serviço ou frente", o, "atividade")]),
      rdoCampo("Observação", o, "obs"),
      rdoMais("Nome e função", rdoCampo("Nome", o, "nome", { list: "mt_pes_dl" }, () => { const c = rdoCadastro(o.nome); if (c) { Object.assign(o, { funcao: c["FUNÇÃO"] || o.funcao, equipe: c.EQUIPE || o.equipe }); re(); } }), rdoCampo("Função", o, "funcao"))] });
}
function rdoEscolherPessoas() {
  const r = mtRdoD, livres = (mtCtx?.pessoas || []).filter(p => !r.pessoas.some(x => rdoIgual(x.nome, p.NOME))).sort((a, b) => b.EXTERNA - a.EXTERNA); let q = "";
  rdoFicha({ titulo: "Quem mais veio?", obj: { nomes: [], fora: "", funcao: "" }, okTxt: "Incluir na equipe",
    valida: o => (!o.nomes.length && !o.fora.trim() ? "Toque em pelo menos um nome." : o.fora.trim() && r.pessoas.some(p => rdoIgual(p.nome, o.fora)) && `${o.fora.trim()} já está na equipe.`),
    guardar: o => {
      const c = o.fora.trim() && rdoCadastro(o.fora);
      r.pessoas.push(...livres.filter(p => o.nomes.includes(p.NOME)).map(p => rdoPessoaNova({ nome: p.NOME, funcao: p["FUNÇÃO"], equipe: p.EQUIPE })));
      if (o.fora.trim() && !(c && o.nomes.includes(c.NOME))) r.pessoas.push(rdoPessoaNova(c ? { nome: c.NOME, funcao: o.funcao.trim() || c["FUNÇÃO"], equipe: c.EQUIPE } : { nome: o.fora.trim(), funcao: o.funcao.trim() }));
    },
    corpo: (o, re) => {
      const lista = h("div", { className: "rdo-cartoes", style: "margin-top:12px" }), on = p => o.nomes.includes(p.NOME), max = RDO_LISTA_MAX + o.nomes.length;
      const pinta = () => {
        const l = livres.filter(p => on(p) || `${p.NOME} ${p["FUNÇÃO"]}`.toUpperCase().includes(q));
        lista.replaceChildren(...l.slice(0, max).map(p => rdoBt("rdo-op lado", [p.NOME, p["FUNÇÃO"]].filter(Boolean).join(" · "), () => { o.nomes = rdoAlternar(o.nomes, p.NOME); re(); }, on(p) ? "ok" : "mais", { "aria-pressed": on(p) })),
          ...(l.length > max ? [rdoNota(`Mostrando ${max} de ${l.length}. Busque pelo nome.`)] : l.length ? [] : [rdoNota("Ninguém com esse nome. Use “Não está na lista”.")]));
      };
      pinta();
      return [rdoBusca("Buscar nome", q, v => { q = v; pinta(); }), rdoMais("Não está na lista", rdoCampo("Nome", o, "fora"), rdoCampo("Função", o, "funcao")), lista];
    } });
}

// ---- máquinas ----
const rdoVeiculo = id => (mtCtx?.veiculos || []).find(v => v.ID === id)?.NOME || id || "Máquina";
function rdoIconeMaq(e) {
  const t = `${(mtCtx?.veiculos || []).find(v => v.ID === e.veiculoId)?.CATEGORIA || ""} ${e.nome || ""}`;
  return /guindaste/i.test(t) ? "guindaste" : /plataforma|\bpta\b/i.test(t) ? "plataforma" : /gerador/i.test(t) ? "gerador" : /munck|caminh|carreta|cavalo|prancha|ve[ií]culo|carro/i.test(t) ? "caminhao" : "guindaste";
}
const rdoNaParada = e => mtRdoD.ocorrencias.some(o => (o.maquinas || []).some(m => mpChaveMaq(m) === mpChaveMaq(e)));
function rdoTelaMaquinas() {
  const r = mtRdoD, eq = r.equipamentos, tem = f => eq.some(e => e.veiculoId === f.veiculoId || rdoIgual(e.nome, rdoVeiculo(f.veiculoId)));
  const log = ((r.auto && r.auto.frotaDia) || []).filter(f => !tem(f)), semHora = eq.filter(e => e.status && e.status !== "Operando" && !(Number(e.horasParadas) > 0) && !rdoNaParada(e));
  const cartao = (e, i) => rdoLinha({ icone: rdoIconeMaq(e), titulo: rdoNomeMaq(e), ruim: e.status === "Parado / Quebra", abrir: () => rdoFichaMaquina(i),
    texto: [(e.inicio || e.fim) && `${e.inicio || "?"} às ${e.fim || "?"}`, e.origem && rdoRot(RDO_ORIGENS, e.origem).toLowerCase(), e.operador, e.obs].filter(Boolean).join(" · "),
    etqs: [e.status && rdoEtq(rdoRot(RDO_ST_EQ, e.status), e.status === "Operando" ? "ok" : "ruim"), e.horasTrab > 0 && rdoEtq(mpTempo(mpMin(e.horasTrab)) + " trabalhando"), e.horasParadas > 0 && rdoEtq(mpTempo(mpMin(e.horasParadas)) + " parada", "ruim")] });
  return [log.length > 0 && rdoFaixa(log.map(f => rdoVeiculo(f.veiculoId)).join(", "), "A Logística mandou para esta obra", rdoBt("rdo-bt s", "Incluir", () => rdoComDesfazer("Máquina incluída.", () => mtImportarFrota(r)))),
    ...semHora.map(e => rdoFaixa(`${rdoNomeMaq(e)}: ${rdoRot(RDO_ST_EQ, e.status).toLowerCase()}`, "Quanto tempo ficou parada?", rdoBt("rdo-bt pare", "Registrar", () => rdoFichaParada({ tipo: RDO_PAROU_MAQ[e.status] || "", responsavel: RDO_RESP_SUGERIDA[RDO_PAROU_MAQ[e.status]] || "—", maquinas: [{ veiculoId: e.veiculoId || "", nome: e.nome || "" }] }, -1, "m")))),
    eq.length ? rdoH("div", { className: "rdo-cartoes" }, eq.map(cartao)) : rdoVazio("guindaste", "Nenhuma máquina hoje", rdoLer() ? "" : "Se usou alguma, toque nela."),
    rdoSub("Incluir máquina", "rdo-edita"), rdoH("div", { className: "rdo-ops rdo-edita" }, (mtCtx?.veiculos || []).length > 0 && rdoBt("rdo-op lado", "Da nossa frota", rdoEscolherFrota, "caminhao"),
      RDO_MAQS.filter(m => !eq.some(e => rdoIgual(e.nome, m[0]))).map(([nome, ic]) => rdoBt("rdo-op lado", nome, () => rdoFichaMaquina(-1, rdoMaquinaNova({ nome, origem: "Locado / Terceiro" })), ic)),
      rdoBt("rdo-op lado", "Outra máquina", () => rdoFichaMaquina(-1, rdoMaquinaNova({ origem: "Locado / Terceiro" })), "mais"))];
}
function rdoEscolherFrota() {
  const livres = mtCtx.veiculos.filter(v => !mtRdoD.equipamentos.some(e => e.veiculoId === v.ID || rdoIgual(e.nome, v.NOME))), lista = h("div", { className: "rdo-cartoes", style: "margin-top:12px" }); let q = "", d = null;
  const botao = v => rdoBt("rdo-op lado", v.NOME, () => { d.close(); rdoFichaMaquina(-1, rdoMaquinaNova({ veiculoId: v.ID, nome: v.NOME })); }, rdoIconeMaq({ veiculoId: v.ID }));
  const pinta = () => { const l = livres.filter(v => `${v.NOME} ${v.CATEGORIA}`.toUpperCase().includes(q)); lista.replaceChildren(...(l.length ? l.slice(0, RDO_LISTA_MAX).map(botao) : [rdoNota("Nenhuma com esse nome.")]), ...(l.length > RDO_LISTA_MAX ? [rdoNota(`Mostrando ${RDO_LISTA_MAX} de ${l.length}. Busque pelo nome.`)] : [])); };
  pinta(); d = rdoJanela("Qual máquina?", () => [rdoBusca("Buscar por nome ou placa", q, v => { q = v; pinta(); }), lista]);
}
function rdoFichaMaquina(i, nova) {
  const r = mtRdoD, e = nova || r.equipamentos[i], nome = rdoNomeMaq(e), k = mpChaveMaq(e);
  rdoFicha({ titulo: nova && !e.nome ? "Outra máquina" : nome, obj: e, okTxt: nova ? "Incluir" : "Guardar",
    remover: nova ? null : () => rdoComDesfazer(`${nome} saiu da lista.`, () => { r.equipamentos.splice(i, 1); r.ocorrencias.forEach(o => { if (o.maquinas) o.maquinas = o.maquinas.filter(m => mpChaveMaq(m) !== k); }); }),
    valida: o => (!String(o.nome || "").trim() && !o.veiculoId ? "Escreva o nome da máquina." : (nova || mpChaveMaq(o) !== k) && r.equipamentos.some((x, j) => j !== i && mpChaveMaq(x) === mpChaveMaq(o)) && "Essa máquina já está na lista."),
    guardar: o => {
      if (nova) return r.equipamentos.push(o);
      r.equipamentos[i] = o; r.ocorrencias.forEach(x => (x.maquinas || []).forEach(m => { if (mpChaveMaq(m) === k) Object.assign(m, { veiculoId: o.veiculoId || "", nome: o.nome }); }));
    },
    corpo: (o, re) => {
      const trab = h("div"), pinta = () => {
        if (o.trabAuto) o.horasTrab = mpHorasMaquina(o);
        trab.replaceChildren(rdoPassador("horas trabalhando", Number(o.horasTrab) || 0, 0.5, v => { o.trabAuto = false; o.horasTrab = v; pinta(); }),
          rdoNota(o.trabAuto ? (o.status && o.status !== "Operando" && !(Number(o.horasParadas) > 0) ? "Lance quanto tempo ela ficou parada para o programa calcular." : "Calculado: da chegada até a saída, menos o tempo parado.") : "Digitado à mão."),
          ...(o.trabAuto || rdoLer() ? [] : [rdoBt("rdo-chip", "Calcular sozinho", () => { o.trabAuto = true; pinta(); }, "relogio")]));
      };
      pinta();
      return [rdoCampo("Nome ou placa", o, "nome", { placeholder: "Ex.: guindaste 70 t", list: "mt_veic_dl" }, () => { o.veiculoId = (mtCtx?.veiculos || []).find(v => rdoIgual(v.NOME, o.nome))?.ID || ""; }),
      rdoSub("Como foi o dia dela?"), rdoOps(o, "status", RDO_ST_EQ, re, { cls: "lado" }),
      h("div", { className: "rdo-dupla" }, rdoCampo("Chegou", o, "inicio", { type: "time" }, pinta), rdoCampo("Saiu", o, "fim", { type: "time" }, pinta)), rdoSub("Horas trabalhando"), trab,
      rdoH("div", { className: "rdo-faixa", style: "margin-top:16px" }, rdoIco("pare"), h("span", {}, h("b", {}, `${mpTempo(mpMin(o.horasParadas))} parada`), rdoNaParada(e) || !(Number(o.horasParadas) > 0) ? "Vem do bloco Paradas" : "Digitado no RDO antigo")),
      rdoSub("Quem operou?"), rdoSugestoes(rdoNomes(), o, "operador", re), rdoCampo("Outro operador", o, "operador", { list: "mt_pes_dl" }), rdoSub("De quem é?"), rdoOps(o, "origem", RDO_ORIGENS, re), rdoCampo("Observação", o, "obs")];
    } });
}

// ---- serviços e amanhã ----
function rdoTelaServicos() {
  const r = mtRdoD, mont = r.pecas.filter(p => (p.marcas || []).includes("Montada")), nomes = [...new Set(mont.map(p => p.nomePeca))];
  const sug = !nomes.length ? "" : nomes.length <= 6 ? `Montagem de ${nomes.map(n => `${mont.filter(p => p.nomePeca === n).length} ${n}`).join(", ")}` : `Montagem de ${mont.length} peças`;
  const por = d => rdoComDesfazer("Serviço incluído.", () => r.atividades.push({ frente: r.frente || "", descricao: d, responsavel: r.responsavel || "", status: "C" })), tem = s => r.atividades.some(a => a.descricao === s);
  return [r.atividades.length ? rdoH("div", { className: "rdo-cartoes" }, r.atividades.map((a, i) => rdoLinha({ icone: rdoIcn(RDO_ST_AT, a.status) || "martelo", titulo: a.descricao || a.frente || "Sem descrição", texto: [a.descricao && a.frente, a.responsavel].filter(Boolean).join(" · "), etqs: [a.status && rdoEtq(rdoRot(RDO_ST_AT, a.status), a.status === "C" ? "ok" : "")], abrir: () => rdoFichaServico(i) }))) : rdoLer() && rdoNota("Nenhum serviço anotado."),
    rdoSub(r.atividades.length ? "Incluir mais" : "Toque no que foi feito", "rdo-edita"), rdoH("div", { className: "rdo-chips rdo-edita" }, sug && !tem(sug) && rdoIncluir(sug, () => por(sug)), RDO_SERVICOS.filter(s => !tem(s)).map(s => rdoIncluir(s, () => por(s))), rdoIncluir("Outro serviço", () => rdoFichaServico(-1)))];
}
function rdoFichaServico(i) {
  const r = mtRdoD, nova = i < 0, a = nova ? { frente: r.frente || "", descricao: "", responsavel: r.responsavel || "", status: "C" } : r.atividades[i];
  rdoFicha({ titulo: nova ? "Outro serviço" : "Serviço feito", obj: a, remover: nova ? null : () => rdoComDesfazer("Serviço tirado.", () => r.atividades.splice(i, 1)),
    valida: o => !String(o.descricao || "").trim() && (nova || !String(o.frente || "").trim()) && "Escreva o serviço.", guardar: o => { if (nova) r.atividades.push(o); else r.atividades[i] = o; },
    corpo: (o, re) => [rdoCampo("O que foi feito", o, "descricao"), rdoSub("Como está?"), rdoOps(o, "status", RDO_ST_AT, re, { n: 3 }), rdoCampo("Frente ou eixo", o, "frente"), rdoCampo("Responsável", o, "responsavel"), rdoSugestoes(rdoNomes(), o, "responsavel", re)] });
}
function rdoTelaAmanha() {
  const r = mtRdoD, nova = t => ({ atividade: t, responsavel: r.responsavel || "", prazo: lgSomaDia(r.data, 1), prioridade: "média" });
  return [r.pendencias.length ? rdoH("div", { className: "rdo-cartoes" }, r.pendencias.map((p, i) => rdoLinha({ icone: "amanha", titulo: p.atividade || "Sem descrição", texto: [p.responsavel, p.prazo && "até " + br(p.prazo)].filter(Boolean).join(" · "), etqs: [p.prioridade && rdoEtq("Prioridade " + p.prioridade, ["alta", "urgente"].includes(p.prioridade) ? "ruim" : "")], abrir: () => rdoFichaPendencia(i) }))) : rdoLer() && rdoNota("Nada anotado para o dia seguinte."),
    rdoSub(r.pendencias.length ? "Incluir mais" : "Toque no que falta fazer", "rdo-edita"), rdoH("div", { className: "rdo-chips rdo-edita" }, RDO_AMANHA.filter(s => !r.pendencias.some(p => p.atividade === s)).map(s => rdoIncluir(s, () => rdoComDesfazer("Pendência incluída.", () => r.pendencias.push(nova(s))))), rdoIncluir("Outra coisa", () => rdoFichaPendencia(-1, nova(""))))];
}
function rdoFichaPendencia(i, nova) {
  const r = mtRdoD;
  rdoFicha({ titulo: nova ? "Outra pendência" : "Pendência", obj: nova || r.pendencias[i], remover: nova ? null : () => rdoComDesfazer("Pendência tirada.", () => r.pendencias.splice(i, 1)),
    valida: o => !String(o.atividade || "").trim() && "Escreva o que falta fazer.", guardar: o => { if (nova) r.pendencias.push(o); else r.pendencias[i] = o; },
    corpo: (o, re) => [rdoCampo("O que falta fazer", o, "atividade"), rdoSub("Prioridade"), rdoOps(o, "prioridade", RDO_PRIOR, re), rdoCampo("Prazo", o, "prazo", { type: "date" }), rdoCampo("Responsável", o, "responsavel"), rdoSugestoes([...new Set([r.responsavel, ...rdoNomes()].filter(Boolean))], o, "responsavel", re)] });
}

// ---- fotos do dia (a grade e o envio são de montagem-fotos.js) ----
function rdoTelaFotos(re) {
  const r = mtRdoD, f = r.fotos, op = (k, t) => rdoBt("rdo-op", t, () => { f[k] = !f[k]; rdoMudou(); re(); }, null, { "aria-pressed": !!f[k] });
  const fotos = mfSecao(r, rdoLer(), x => mtRdoD === x);
  new MutationObserver(() => rdoAtualizaLado()).observe(fotos, { childList: true }); // foto enviada ou apagada: acerta a lista ao lado
  return [!r.existe && rdoFaixa("Salve o RDO para pôr fotos.", "A foto fica guardada junto do RDO.", rdoBt("rdo-bt", "Salvar", () => mtRdoSalvar(), "disquete")), (r.existe || rdoLer()) && fotos,
    rdoSub("Fotos no grupo da obra"), h("div", { className: "rdo-ops", style: "--n:3" }, op("enviados", "Já mandei"), op("pendentes", "Falta mandar"), op("naoSeAplica", "Hoje não precisa"))];
}
