// ADMINISTRAÇÃO › FÉRIAS E BAIXADA: painel, calendário, pessoas e regras. As contas e as regras da lei estão em ferias.js; as janelas, em ferias-janelas.js.
let fbDados = null, fbGente = [], fbVista = "folha", fbFiltro = "", fbMes = "", fbReq = 0;
const FB_MESES = 6, FB_TC = "CLT"; // diarista e terceirizado: as férias são com o empregador deles
const FB_ROTULO = { VENCIDA: "Férias vencidas", URGENTE: "Marcar agora", PROGRAMAR: "Programar", LIVRE: "Tem férias, sem pressa", EM_DIA: "Em dia", ADQUIRINDO: "Juntando tempo", CONFERIR: "Falta conferir", SEM_DATA: "Sem admissão",
  ATRASADA: "Atrasada", PERTO: "Chegando", MARCADA: "Marcada", FORA: "Em casa", SEM_REGRA: "Falta a regra" };
const FB_COR = { VENCIDA: "ruim", URGENTE: "ruim", ATRASADA: "ruim", PROGRAMAR: "atento", PERTO: "atento", CONFERIR: "azul", SEM_DATA: "azul", SEM_REGRA: "azul", LIVRE: "bom", EM_DIA: "bom", MARCADA: "bom", FORA: "bom", ADQUIRINDO: "neutro" };
const FB_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const FB_MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fbSelo = e => h("span", { className: "fbselo " + FB_COR[e] }, FB_ROTULO[e]);
const fbDiaSem = d => FB_SEMANA[fbData(d).getUTCDay()] + ", " + br(d);
const fbPlural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
const fbBotao = (texto, fn, cls = "sec") => h("button", { type: "button", className: cls, onclick: fn }, texto);

const fbCategoria = s => (cad.situacoes.find(x => x["SITUAÇÃO"] === s) || {}).CATEGORIA;
const fbEhBaixada = s => /^BAIXAD/i.test(s || "");

async function fbAbrir() {
  const req = ++fbReq; $("#fbaviso").hidden = true; ffDados = null; fbMes = fbMes || hoje.slice(0, 7);
  document.querySelectorAll("#fbabas button").forEach(b => { b.onclick = () => { fbVista = b.dataset.v; fbDesenhar(); }; });
  if (!fbDados) $("#fbcorpo").replaceChildren(h("p", { className: "dica" }, "Carregando…"));
  try {
    if (!cad) { cad = await api("getCadastros"); preencher(); }
    const interessam = cad.situacoes.filter(s => ["FÉRIAS", "FALTA"].includes(s.CATEGORIA) || fbEhBaixada(s["SITUAÇÃO"])).map(s => s["SITUAÇÃO"]);
    const d = await api("getFerias", interessam);
    if (req !== fbReq) return;
    fbDados = d; fbMontar(); fbDesenhar();
  } catch (x) {
    if (req !== fbReq) return;
    fbDados = null; fbGente = []; $("#fbnums").replaceChildren(); $("#fbcorpo").replaceChildren(); $("#fbaviso").textContent = x.message; $("#fbaviso").hidden = false;
  }
}

function fbMontar() {
  const dias = {}, regs = {}, vazio = () => ({ ferias: [], baixada: [], faltas: [] });
  fbDados.dias.forEach(d => {
    const p = dias[d.nome] = dias[d.nome] || vazio(), t = [d.manha, d.tarde].filter(Boolean);
    if (t.some(s => fbCategoria(s) === "FÉRIAS")) p.ferias.push(d.data);
    if (t.some(fbEhBaixada)) p.baixada.push(d.data);
    if (t.length && t.every(s => fbCategoria(s) === "FALTA")) p.faltas.push(d.data); // meio período de falta não conta como falta do dia
  });
  fbDados.registros.forEach(r => (regs[r.nome] = regs[r.nome] || []).push(r));
  fbGente = fbDados.pessoas.filter(p => p.ativo && p.tc === FB_TC).map(p => fbPessoa({ pessoa: p, adm: fbDados.admissao[p.nome] || "", extra: fbDados.extras[p.nome],
    ausencias: regs[p.nome] || [], dias: dias[p.nome] || vazio(), regra: egRegraBaixada(p.empresa, fbDados.regra), hoje }));
}

// ---- números do topo: cada um filtra a lista de pessoas ----
const FB_NUMEROS = [["VENCIDA", "Férias vencidas", "pagar em dobro", p => p.estado === "VENCIDA"], ["URGENTE", "Marcar férias agora", "prazo do aviso acabando", p => p.estado === "URGENTE"],
  ["PROGRAMAR", "Programar férias", "próximos 4 meses", p => p.estado === "PROGRAMAR"], ["BAIXADA", "Baixada atrasada", "ou chegando", p => ["ATRASADA", "PERTO"].includes(p.baixada.estado)],
  ["FORA", "Fora hoje", "férias ou baixada", p => !!p.fora], ["CONFERIR", "Falta conferir", "férias antigas", p => ["CONFERIR", "SEM_DATA"].includes(p.estado)]];
function fbNumeros() {
  $("#fbnums").replaceChildren(...FB_NUMEROS.map(([id, titulo, sub, teste]) => {
    const n = fbGente.filter(teste).length, on = fbVista === "pessoas" && fbFiltro === id, cor = FB_COR[id] || "neutro";
    const abrir = () => { fbFiltro = on ? "" : id; fbVista = "pessoas"; fbDesenhar(); };
    const b = h("button", { type: "button", className: `fbnum ${id === "BAIXADA" ? "atento" : id === "FORA" ? "neutro" : cor}${n ? "" : " zero"}${on ? " on" : ""}`, onclick: abrir }, h("b", {}, String(n)), h("span", {}, titulo), h("small", {}, sub));
    b.setAttribute("aria-pressed", on); return b;
  }));
}
function fbDesenhar() {
  if (!fbDados) return;
  fbNumeros(); $("#fbnums").hidden = fbVista === "folha"; // os números de cima são do cálculo pela admissão
  document.querySelectorAll("#fbabas button").forEach(b => { b.classList.toggle("sec", b.dataset.v !== fbVista); b.setAttribute("aria-pressed", b.dataset.v === fbVista); });
  const ver = { folha: ffVer, fazer: fbVerFazer, calendario: fbVerCalendario, pessoas: fbVerPessoas, regras: fbVerRegras }[fbVista];
  $("#fbcorpo").replaceChildren(...ver());
}

// ---- O QUE FAZER ----
const fbPasso = (titulo, texto, botao) => h("div", { className: "fbpasso" }, h("div", {}, h("b", {}, titulo), h("p", {}, texto)), botao);
function fbPrimeirosPassos(conferir) {
  const r = [];
  if (conferir.length) r.push(fbPasso("Comece por aqui: confira as férias antigas", `${fbPlural(conferir.length, "pessoa tem", "pessoas têm")} mais de um ano de casa, e o app não sabe quais férias já foram tiradas. Responda uma vez só e os prazos são calculados sozinhos.`, fbBotao("Conferir agora", () => fbConferirAntigas(), "")));
  if (!fbDados.regra.cada && !egLista.some(e => e.BAIXADA_CADA)) r.push(fbPasso("Diga qual é a regra da baixada", "A baixada não está na CLT. Vale o que diz a convenção coletiva ou o acordo da empresa: de quantos em quantos dias, quantos dias em casa e quem tem direito.", fbBotao("Definir a regra", fbRegraBaixada, "")));
  const sumidos = [...new Set(fbDados.registros.map(x => x.nome))].filter(n => !fbDados.pessoas.some(p => p.nome === n));
  return [...r, ...sumidos.map(n => fbPasso("Histórico sem pessoa: " + n, "Há férias ou baixadas com este nome, mas ele não está no cadastro. O nome foi corrigido?", fbBotao("Passar para o nome atual", () => fbPassar(n))))];
}
function fbVerFazer() {
  const conferir = fbGente.filter(p => p.estado === "CONFERIR"), tarefas = fbTarefas(fbGente, hoje), passos = fbPrimeirosPassos(conferir);
  if (!tarefas.length) return [...passos, h("p", { className: "fbvazio" }, conferir.length ? "Nada urgente entre as pessoas já conferidas." : "✓ Tudo em dia. Nenhuma férias ou baixada precisa de você agora.")];
  const grupos = [["Resolver já", "ruim", t => t.peso <= 2], ["Nas próximas semanas", "atento", t => t.peso > 2 && t.peso <= 4], ["Completar dados", "azul", t => t.peso > 4]];
  return [...passos, ...grupos.flatMap(([titulo, cor, teste]) => {
    const ts = tarefas.filter(teste);
    return ts.length ? [h("h3", { className: "fbgrupo " + cor }, `${titulo} (${ts.length})`), h("ul", { className: "fblista" }, ...ts.map(t => fbTarefa(t, cor)))] : [];
  })];
}
const fbPeriodoAberto = p => p.periodos.find(q => q.saldo && q.adquirido) || p.periodos.find(q => q.saldo) || p.periodos[p.periodos.length - 1];
function fbTarefa(t, cor) {
  const p = fbGente.find(x => x.nome === t.nome);
  const acoes = {
    FERIAS: ["Marcar férias", () => fbMarcarFerias(p, t.alvo)], REGISTRAR: ["Registrar", () => fbMarcarFerias(p, fbPeriodoAberto(p), t.alvo)],
    AVISO: ["Aviso entregue", () => fbCarimbo(t.alvo, "aviso_em")], PAGO: ["Já foi pago", () => fbCarimbo(t.alvo, "pago_em")],
    BAIXADA: [p.baixada.estado === "CONFERIR" ? "Informar" : "Marcar baixada", () => fbMarcarBaixada(p)], ADMISSAO: ["Abrir cadastro", () => fbIrAdmissao(p)],
  };
  const [rotulo, fn] = acoes[t.acao];
  return h("li", { className: cor }, h("div", {}, h("button", { type: "button", className: "fbnome", onclick: () => fbFicha(p) }, t.nome), h("small", {}, [p.funcao, p.equipe].filter(Boolean).join(" · ")),
    h("b", {}, t.titulo), h("p", {}, t.texto)), fbBotao(rotulo, fn));
}
async function fbIrAdmissao(p) { // o campo fica na aba Administração
  mostrar("administracao");
  for (let i = 0; i < 50 && !admDados; i++) await new Promise(r => setTimeout(r, 100));
  const alvo = admDados && admDados.pessoas.find(x => x.NOME === p.nome);
  if (alvo) { admEditar(alvo); $("#admadm").focus(); }
}

// ---- CALENDÁRIO ----
const fbMesMais = (iso, n) => { const d = fbData(iso); d.setUTCMonth(d.getUTCMonth() + n); return fbIso(d); };
function fbVerCalendario() {
  const ini = fbMes + "-01", fim = fbSoma(fbMesMais(ini, FB_MESES), -1), total = fbEntre(ini, fim) + 1, pos = d => fbEntre(ini, d) / total * 100;
  const meses = Array.from({ length: FB_MESES }, (_, i) => fbMesMais(ini, i)), andar = n => { fbMes = fbMesMais(ini, n).slice(0, 7); fbDesenhar(); };
  const dentro = p => p.ausencias.filter(a => a.inicio <= fim && fbFim(a) >= ini), limite = p => (p.estado === "CONFERIR" ? null : p.periodos.find(q => q.adquirido && q.saldo && q.ultimo >= ini && q.ultimo <= fim));
  const gente = fbGente.filter(p => dentro(p).length || limite(p)).sort((a, b) => a.equipe.localeCompare(b.equipe, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
  const no = (tag, d, cls, titulo, ...k) => { const e = h(tag, { className: cls, title: titulo }, ...k); e.style.left = pos(d) + "%"; return e; };
  const faixa = (a, cls, titulo, texto) => {
    const e = h("span", { className: "fbbarra " + cls, title: titulo }, texto), de = Math.max(0, pos(a.inicio)), ate = Math.min(100, pos(fbSoma(fbFim(a), 1)));
    e.style.left = de + "%"; e.style.width = ate - de + "%"; return e;
  };
  const trilho = (...k) => h("div", { className: "fbtrilho" }, ...k);
  const ausencia = a => { const nome = a.tipo === "FERIAS" ? "Férias" : "Baixada"; return faixa(a, (a.tipo === "FERIAS" ? "fer" : "bax") + (a.vista ? " vista" : ""), `${nome} de ${br(a.inicio)} a ${br(fbFim(a))}${a.vista ? " (lançada no Apontamento)" : ""}`, String(a.dias)); };
  const linha = p => {
    const l = limite(p);
    return h("div", { className: "fblin" }, h("button", { type: "button", className: "fbnome", onclick: () => fbFicha(p) }, p.nome, h("small", {}, p.equipe)), trilho(...meses.slice(1).map(m => no("i", m, "fbmes", "")), ...dentro(p).map(ausencia),
      ...(l ? [no("i", l.ultimo, "fblimite", "Último dia para começar as férias: " + br(l.ultimo))] : []), ...(hoje >= ini && hoje <= fim ? [no("i", hoje, "fbhoje", "Hoje")] : [])));
  };
  const semanas = Array.from({ length: Math.ceil(total / 7) }, (_, i) => { const a = { inicio: fbSoma(ini, i * 7), dias: 7 }; return { ...a, n: gente.filter(p => dentro(p).some(x => fbCruza(x, a))).length }; }), pico = Math.max(1, ...semanas.map(s => s.n));
  const contagem = h("div", { className: "fblin fbcont" }, h("span", { className: "fbnome" }, "Quantos fora na semana"), trilho(...semanas.map(s => {
    const e = faixa(s, "sem", `${fbPlural(s.n, "pessoa", "pessoas")} na semana de ${br(s.inicio)}`, s.n ? String(s.n) : "");
    e.style.background = s.n ? `rgb(217 119 6 / ${0.2 + 0.4 * s.n / pico})` : "none"; return e;
  })));
  const cab = h("div", { className: "fblin fbcab" }, h("span", { className: "fbnome" }, "Pessoa"), trilho(...meses.map(m => no("span", m, "", "", FB_MES_CURTO[Number(m.slice(5, 7)) - 1] + "/" + m.slice(2, 4)))));
  const leg = (cls, t) => h("span", {}, h("i", { className: cls }), t);
  return [h("div", { className: "barra" }, fbBotao("‹ Anterior", () => andar(-3)), fbBotao("Hoje", () => { fbMes = hoje.slice(0, 7); fbDesenhar(); }), fbBotao("Próximo ›", () => andar(3))),
    h("p", { className: "fblegenda" }, leg("fer", "Férias"), leg("bax", "Baixada"), leg("vista", "Só no Apontamento"), leg("lim", "Último dia para começar as férias")),
    h("div", { className: "rolagem fbcal" }, cab, ...(gente.length ? [contagem, ...gente.map(linha)] : [h("p", { className: "fbvazio" }, "Nenhuma férias ou baixada nestes meses.")]))];
}

// ---- PESSOAS ----
function fbVerPessoas() {
  const campo = h("input", { type: "search", placeholder: "Buscar nome, função ou equipe", ariaLabel: "Buscar pessoa", autocomplete: "off" }), grade = h("div", { className: "fbgrade" }), cont = h("span", { className: "dica" });
  const sel = h("select", { ariaLabel: "Mostrar" }, h("option", { value: "" }, "Todas as pessoas"), ...FB_NUMEROS.map(([id, t]) => h("option", { value: id }, t)));
  const listar = () => {
    const q = semAcento(campo.value.trim()), teste = (FB_NUMEROS.find(n => n[0] === fbFiltro) || [])[3] || (() => true);
    const ps = fbGente.filter(p => teste(p) && (!q || semAcento([p.nome, p.funcao, p.equipe].join(" ")).includes(q)));
    cont.textContent = `${ps.length} de ${fbGente.length} pessoas CLT`;
    grade.replaceChildren(...(ps.length ? ps.map(fbCartao) : [h("p", { className: "fbvazio" }, "Ninguém nesta situação.")]));
  };
  sel.value = fbFiltro; campo.oninput = listar; sel.onchange = () => { fbFiltro = sel.value; fbDesenhar(); }; listar();
  return [h("div", { className: "barra" }, sel, campo, fbBotao("Regra da baixada", fbRegraBaixada), fbBotao("Excel", fbExcel), cont), grade];
}
// frase que resume a pessoa, para quem não conhece a lei
function fbFrase(p) {
  const q = p.pior;
  if (p.estado === "SEM_DATA") return "Preencha a data de admissão para calcular as férias.";
  if (p.estado === "CONFERIR") return "Trabalha aqui desde " + br(p.adm) + ". Falta dizer quais férias já foram tiradas.";
  if (p.estado === "VENCIDA") return `${q.saldo} dias passaram do prazo em ${br(q.limite)}. Devem ser pagos em dobro.`;
  if (["URGENTE", "PROGRAMAR", "LIVRE"].includes(p.estado)) return `Tem ${q.saldo} dias para tirar. Precisam começar até ${br(q.ultimo)}.`;
  const juntando = p.periodos.find(x => !x.adquirido); // o direito nasce no dia seguinte aos 12 meses
  return juntando ? `Nada pendente. Ganha novas férias em ${br(fbSoma(juntando.fim, 1))}.` : "Nada pendente.";
}
function fbCartao(p) {
  const b = p.baixada, prox = p.ausencias.filter(a => a.inicio > hoje).sort((x, y) => x.inicio.localeCompare(y.inicio))[0];
  return h("button", { type: "button", className: "fbcartao " + FB_COR[p.estado], onclick: () => fbFicha(p) }, h("b", {}, p.nome), h("small", {}, [p.funcao, p.equipe].filter(Boolean).join(" · ")),
    h("span", { className: "fbselos" }, fbSelo(p.estado), ...(p.fora ? [h("span", { className: "fbselo bom" }, (p.fora.tipo === "FERIAS" ? "De férias" : "De baixada") + " até " + br(fbFim(p.fora)).slice(0, 5))] : [])), h("span", {}, fbFrase(p)),
    ...(prox ? [h("span", {}, `${prox.tipo === "FERIAS" ? "Férias marcadas" : "Baixada marcada"} para ${br(prox.inicio)} (${fbPlural(prox.dias, "dia", "dias")}).`)] : []),
    ...(b.tem ? [h("span", { className: "fbbx" }, "Baixada: " + (b.proxima && !["FORA", "MARCADA"].includes(b.estado) ? "próxima em " + br(b.proxima) + " " : ""), fbSelo(b.estado))] : []));
}

// ---- REGRAS ----
function fbVerRegras() {
  const item = (t, ...x) => h("details", { className: "fbregra" }, h("summary", {}, t), ...x.map(y => (typeof y === "string" ? h("p", {}, y) : y)));
  const etapa = (t, s, cls) => h("div", { className: cls }, h("b", {}, t), h("span", {}, s)), r = fbDados.regra;
  const faltas = h("table", {}, h("tbody", {}, ...[["Até 5 faltas", "30 dias"], ["De 6 a 14", "24 dias"], ["De 15 a 23", "18 dias"], ["De 24 a 32", "12 dias"], ["Mais de 32", "perde as férias"]].map(l => h("tr", {}, ...l.map(c => h("td", {}, c))))));
  return [h("h3", {}, "Como funcionam as férias"),
    h("div", { className: "fbetapas" }, etapa("12 meses trabalhando", "A pessoa junta o direito às férias.", "a"), etapa("12 meses para tirar", "A empresa escolhe quando. É o prazo que este painel controla.", "b"), etapa("Passou do prazo", "Os dias que faltam são pagos em dobro.", "c")),
    item("Quantos dias a pessoa tem?", "Depende das faltas sem justificativa nos 12 meses de trabalho. Faltas abonadas não contam. (CLT, arts. 130 e 131)", faltas),
    item("Dá para dividir as férias?", "Sim, em até 3 partes, se o funcionário concordar. Uma delas com pelo menos 14 dias e as outras com pelo menos 5. (art. 134)"),
    item("Em que dia podem começar?", "Nunca nos 2 dias antes de domingo ou feriado. Na prática, não comece em sexta, sábado ou domingo. O app conhece os feriados nacionais; confira os da cidade e do estado. (art. 134, § 3º)"),
    item("O que entregar e quando pagar?", "Aviso por escrito 30 dias antes, com recibo assinado. Pagamento, com o adicional de 1/3, até 2 dias antes do início. (arts. 135 e 145)"),
    item("O funcionário pode vender dias?", "Sim, até um terço (10 dias de 30). Ele precisa pedir até 15 dias antes de completar os 12 meses. Depois disso, só se a empresa aceitar. (art. 143)"),
    item("Quando a pessoa perde as férias?", "Com mais de 32 faltas, mais de 30 dias de licença paga ou mais de 6 meses recebendo do INSS no mesmo período. Nos casos de licença e INSS, a contagem recomeça quando ela volta ao trabalho: ajuste na ficha, em “Férias antigas ou contagem errada?”. (arts. 130 e 133)"),
    item("E as férias coletivas?", "Têm regras próprias: até 2 períodos por ano, nenhum menor que 10 dias, com comunicado ao Ministério do Trabalho e ao sindicato 15 dias antes. O app não confere essas regras. (art. 139)"),
    h("h3", {}, "Como funciona a baixada"),
    h("p", {}, "É a folga para quem trabalha longe visitar a família. Não está na CLT: vale a convenção coletiva, o acordo ou o contrato. Costuma depender da distância e incluir a passagem. Aqui ela é controlada à parte e não desconta das férias."),
    fbPasso(r.cada ? `Regra cadastrada: a cada ${r.cada} dias, ${fbPlural(r.dias, "dia", "dias")} em casa` : "Regra ainda não cadastrada", `${fbPlural(fbGente.filter(p => p.baixada.tem).length, "pessoa tem", "pessoas têm")} direito a baixada.`, fbBotao(r.cada ? "Alterar" : "Definir a regra", fbRegraBaixada)),
    h("p", { className: "dica" }, "Este painel ajuda a não perder prazos. Antes de pagar ou de decidir um caso diferente, confirme com a contabilidade e com a convenção do sindicato. Regras conferidas no texto da CLT em 11/12/2026.")];
}

function fbExcel() {
  const cabecalho = ["NOME", "FUNÇÃO", "EQUIPE", "ADMISSÃO", "SITUAÇÃO DAS FÉRIAS", "PERÍODO DE TRABALHO", "DIREITO (DIAS)", "USADOS", "FALTAM", "TIRAR ATÉ", "ÚLTIMO DIA PARA COMEÇAR", "BAIXADA", "PRÓXIMA BAIXADA"], d = x => (x ? br(x) : "");
  const linhas = fbGente.flatMap(p => {
    const abertos = p.estado === "CONFERIR" ? [] : p.periodos.filter(q => q.adquirido && q.saldo);
    return (abertos.length ? abertos : [null]).map(q => ({ NOME: p.nome, "FUNÇÃO": p.funcao, EQUIPE: p.equipe, "ADMISSÃO": d(p.adm), "SITUAÇÃO DAS FÉRIAS": FB_ROTULO[q ? q.estado : p.estado],
      ...(q ? { "PERÍODO DE TRABALHO": br(q.ini) + " a " + br(q.fim), "DIREITO (DIAS)": q.direito, USADOS: q.usados, FALTAM: q.saldo, "TIRAR ATÉ": d(q.limite), "ÚLTIMO DIA PARA COMEÇAR": d(q.ultimo) } : {}),
      BAIXADA: p.baixada.tem ? FB_ROTULO[p.baixada.estado] : "", "PRÓXIMA BAIXADA": d(p.baixada.proxima) }));
  });
  baixarXlsx([tabelaXlsx("Ferias_e_baixada", { cabecalho, linhas })], `Ferias_e_baixada_${arquivoHoje()}.xlsx`); aviso("Planilha de férias e baixada exportada.");
}
