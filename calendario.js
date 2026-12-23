// CALENDÁRIO DA EMPRESA: feriados nacionais (calculados aqui), feriados da cidade/estado, pontes, eventos, datas da Segurança e aniversários.
// Obras: assinatura de contrato, início e kick-off das propostas aprovadas no Comercial (lá é que se mudam), e as datas de Medições e pleitos.
// Todos os usuários veem (menos visitante); ADMIN e ADMINISTRATIVO cadastram (o servidor confere: supabase/calendario.sql).

// ---- CONTAS (sem tela; testadas fora do navegador) ----
const CAL_TIPOS = {
  NACIONAL: ["Feriado nacional", "calnac"], FERIADO: ["Feriado da cidade", "calfer"], PONTE: ["Ponte ou folga", "calponte"],
  EVENTO: ["Evento da empresa", "calev"], OBRA: ["Obras (contrato, início, kick-off, medições e pleitos)", "calobra"], SEGURANCA: ["Segurança do Trabalho", "calseg"], PRAZO: ["Data importante", "calprazo"], ANIVERSARIO: ["Aniversários", "calani"]
};
const CAL_GRAVAVEIS = ["EVENTO", "FERIADO", "PONTE", "SEGURANCA", "PRAZO"];
const CAL_ORDEM = Object.keys(CAL_TIPOS);
const CAL_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const CAL_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const calIso = (a, m, d) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const calSoma = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const calDiasEntre = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const calFimMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate(); // m de 1 a 12
const calSemana = iso => new Date(iso + "T12:00:00Z").getUTCDay();
// mesma data em outro ano (29/02 vira 28/02 nos anos comuns)
const calNoAno = (iso, a) => { const m = +iso.slice(5, 7), d = +iso.slice(8, 10); return calIso(a, m, Math.min(d, calFimMes(a, m))); };

// domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
function calPascoa(a) {
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), i = Math.floor((c - g + 1) / 3);
  const j = (19 * b + c - e - i + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - j - l) % 7;
  const n = Math.floor((b + 11 * j + 22 * m) / 451), mes = Math.floor((j + m - 7 * n + 114) / 31), dia = ((j + m - 7 * n + 114) % 31) + 1;
  return calIso(a, mes, dia);
}
// FERIADOS DA CIDADE da fábrica (padrão do calendário). Fonte: Câmara Municipal de Mário Campos, Portaria nº 11/2026, que consolida os feriados.
// [mês, dia, nome, lei, desde o ano, só serviço público]. Outra cidade: troque esta lista. Corpus Christi lá é só ponto facultativo (já vem dos nacionais).
const CAL_CIDADE = "Mário Campos - MG";
const CAL_MUNICIPAIS = [[1, 20, "São Sebastião", "Lei Municipal 523/2014", 2014], [10, 28, "Dia do Servidor Público", "Lei Complementar 03/2002", 2002, true],
  [12, 8, "Nossa Senhora da Conceição", "Lei Municipal 292/2005", 2005], [12, 21, "Dia do Município (aniversário de Mário Campos)", "Lei Orgânica", 1997]];
const calMunicipais = a => CAL_MUNICIPAIS.filter(x => a >= x[4]).map(([m, d, titulo, lei, , publico]) =>
  ({ data: calIso(a, m, d), titulo, tipo: "FERIADO", lei, cidade: true, facultativo: !!publico, publico: !!publico }));
// feriados nacionais (Lei 662/1949, 6.802/1980, 14.759/2023) e os pontos facultativos mais seguidos
function calNacionais(a) {
  const p = calPascoa(a), f = (data, titulo, facultativo) => ({ data, titulo, tipo: "NACIONAL", facultativo: !!facultativo });
  return [f(calIso(a, 1, 1), "Confraternização Universal"), f(calSoma(p, -48), "Carnaval", 1), f(calSoma(p, -47), "Carnaval", 1), f(calSoma(p, -2), "Sexta-feira Santa"),
    f(calIso(a, 4, 21), "Tiradentes"), f(calIso(a, 5, 1), "Dia do Trabalho"), f(calSoma(p, 60), "Corpus Christi", 1), f(calIso(a, 9, 7), "Independência do Brasil"),
    f(calIso(a, 10, 12), "Nossa Senhora Aparecida"), f(calIso(a, 11, 2), "Finados"), f(calIso(a, 11, 15), "Proclamação da República"),
    ...(a >= 2024 ? [f(calIso(a, 11, 20), "Dia Nacional de Zumbi e da Consciência Negra")] : []), f(calIso(a, 12, 25), "Natal")].sort((x, y) => (x.data < y.data ? -1 : 1));
}
// "14:00" ou "14:00 às 16:00"; vazio = dia inteiro
const calHora = ev => (ev?.horaIni ? ev.horaIni + (ev.horaFim ? " às " + ev.horaFim : "") : "");
// tudo o que cai entre "de" e "ate", um item por dia (evento de vários dias aparece em cada dia, com o período todo)
function calItens(d, de, ate) {
  const r = [], anos = []; for (let a = +de.slice(0, 4); a <= +ate.slice(0, 4); a++) anos.push(a);
  const poe = (data, x) => { if (data >= de && data <= ate) r.push({ data, ...x }); };
  for (const a of anos) [...calNacionais(a), ...calMunicipais(a)].forEach(x => poe(x.data, { ...x, ini: x.data, fim: x.data }));
  for (const ev of d.eventos || []) {
    const dur = ev.fim ? calDiasEntre(ev.inicio, ev.fim) : 0;
    const inicios = ev.anual ? [...anos, anos[0] - 1].map(a => calNoAno(ev.inicio, a)).filter(i => i >= ev.inicio) : [ev.inicio];
    for (const ini of inicios) {
      const fim = calSoma(ini, dur);
      if (fim < de || ini > ate) continue;
      for (let k = 0, dia = ini; k <= dur; k++, dia = calSoma(dia, 1)) poe(dia, { titulo: ev.titulo, tipo: ev.tipo, ev, ini, fim, parado: ev.parado });
    }
  }
  for (const x of d.obras || []) poe(x.data, { titulo: `${x.titulo} · ${x.obra}`, tipo: "OBRA", ini: x.data, fim: x.data, obra: x.obra, etapa: x.tipo });
  for (const x of d.seguranca || []) poe(x.data, { titulo: x.titulo, tipo: "SEGURANCA", ini: x.data, fim: x.data, nomes: x.nomes }); // exames e treinamentos marcados (seguranca-agenda.js)
  for (const a of anos) for (const x of d.aniversarios || []) if (x.mes >= 1 && x.mes <= 12) poe(calIso(a, x.mes, Math.min(x.dia, calFimMes(a, x.mes))), { titulo: x.nome, tipo: "ANIVERSARIO" });
  return r.sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : CAL_ORDEM.indexOf(x.tipo) - CAL_ORDEM.indexOf(y.tipo) || (x.ev?.horaIni || "99").localeCompare(y.ev?.horaIni || "99")));
}
// arquivo .ics (agenda do celular, Google Agenda, Outlook): dia inteiro, ou com hora marcada (hora local de quem abre) quando o evento tem horário; sem aniversários (são do cadastro, não vão para fora)
function calIcs(itens, agora) {
  const esc = s => String(s).replace(/\\/g, "\\\\").replace(/[,;]/g, m => "\\" + m).replace(/\n/g, "\\n"), dt = iso => iso.replace(/-/g, ""), hm = t => t.replace(":", "") + "00";
  const vistos = new Set(), ev = [];
  for (const x of itens) {
    if (x.tipo === "ANIVERSARIO") continue;
    const chave = `${x.tipo}|${x.titulo}|${x.ini}`; if (vistos.has(chave)) continue; vistos.add(chave);
    const desc = [CAL_TIPOS[x.tipo][0], x.facultativo ? "ponto facultativo" : "", x.parado ? "fábrica parada" : "", x.ev?.local || "", x.ev?.obs || ""].filter(Boolean).join(" · ");
    ev.push("BEGIN:VEVENT", `UID:${dt(x.ini)}-${ev.length}-${x.tipo.toLowerCase()}@controle-fabrica`, `DTSTAMP:${agora}`, ...(x.ev?.horaIni ? [`DTSTART:${dt(x.ini)}T${hm(x.ev.horaIni)}`, `DTEND:${dt(x.ev.horaFim ? x.fim : x.ini)}T${hm(x.ev.horaFim || calMaisUmaHora(x.ev.horaIni))}`] : [`DTSTART;VALUE=DATE:${dt(x.ini)}`, `DTEND;VALUE=DATE:${dt(calSoma(x.fim, 1))}`]),
      `SUMMARY:${esc(x.titulo)}`, `DESCRIPTION:${esc(desc)}`, "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Controle Fabrica//Calendario//PT-BR", "CALSCALE:GREGORIAN", ...ev, "END:VCALENDAR"].join("\r\n");
}
// sem hora de fim, a agenda recebe 1 hora de duração (até 23:59 no máximo)
const calMaisUmaHora = t => { const m = Math.min(+t.slice(0, 2) * 60 + +t.slice(3, 5) + 60, 23 * 60 + 59); return String(m / 60 | 0).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
if (typeof module !== "undefined") module.exports = { calHora, calMaisUmaHora, calMunicipais, calPascoa, calNacionais, calItens, calIcs, calNoAno, calSoma };

// ---------------------------------------------------------------- TELA
let calDados = null, calDono = null, calMes = null, calDia = null;
const calPode = () => admin() || administrativo(); // para dar a outro perfil, mude aqui e em cal_pode() no supabase/calendario.sql
const calFiltros = () => { try { return JSON.parse(localStorage.getItem("cal:filtros")) || {}; } catch (e) { return {}; } };
const calMostra = t => calFiltros()[t] !== false;

async function calCarregar(forcar) {
  if (calDados && calDono === eu && !forcar) return calDados;
  calDados = { ...(await window.sbApi("getCalendario")), seguranca: segNoCalendario() }; calDono = eu; return calDados;
}
// a Segurança mudou (ou acabou de carregar): atualiza as datas marcadas sem buscar o calendário de novo
function calPorSeguranca() { if (calDados && calDono === eu) { calDados = { ...calDados, seguranca: segNoCalendario() }; calPonto(); } }
// pontinho no botão quando há algo hoje ou amanhã (fora aniversários)
function calPonto() {
  const b = $("#bcal"), l = calDados ? calItens(calDados, hoje, calSoma(hoje, 1)).filter(x => x.tipo !== "ANIVERSARIO") : [];
  $("#calponto").hidden = !l.length;
  b.title = b.ariaLabel = l.length ? "Calendário · " + l.map(x => (x.data === hoje ? "hoje: " : "amanhã: ") + x.titulo).join(" · ") : "Calendário da empresa";
}
function calEntrar() {
  $("#bcal").hidden = !eu || visitante();
  if (calDono !== eu) { calDados = null; $("#calponto").hidden = true; }
  if (eu && !visitante()) { const dono = eu; calCarregar().then(() => { if (eu === dono) calPonto(); }).catch(() => {}); } // sem servidor ainda: o botão abre e explica
}

const calRotulo = x => [x.titulo, x.publico ? "(só serviço público)" : x.facultativo ? "(ponto facultativo)" : ""].filter(Boolean).join(" ");
// dia sem trabalho na fábrica: feriado de verdade (nacional ou da cidade) ou evento marcado "fábrica parada"
const calParado = x => ((x.tipo === "NACIONAL" || x.cidade) && !x.facultativo) || !!x.parado;
const calPeriodo = x => (x.fim && x.fim !== x.ini ? `de ${br(x.ini)} a ${br(x.fim)}` : "");
function calCelula(a, m, dia, itens) {
  const data = calIso(a, m, dia), meus = itens.filter(x => x.data === data && calMostra(x.tipo)), ani = meus.filter(x => x.tipo === "ANIVERSARIO"), outros = meus.filter(x => x.tipo !== "ANIVERSARIO");
  const folga = calSemana(data) === 0 || outros.some(calParado);
  return h("button", { type: "button", className: "caldia" + (data === hoje ? " calhoje" : "") + (data === calDia ? " calsel" : "") + (folga ? " calfolga" : ""), "aria-pressed": data === calDia,
    "aria-label": `${dia} de ${CAL_MESES[m - 1]}${outros.length ? ": " + outros.map(calRotulo).join(", ") : ""}${ani.length ? ", " + fbPlural(ani.length, "aniversário", "aniversários") : ""}`,
    onclick: () => { calDia = calDia === data ? null : data; calDesenhar(); } },
  h("span", { className: "calnum" }, String(dia)),
  ...outros.slice(0, 3).map(x => h("span", { className: "calchip " + CAL_TIPOS[x.tipo][1], title: [calHora(x.ev), calRotulo(x)].filter(Boolean).join(" · ") }, (x.ev?.horaIni && x.data === x.ini ? x.ev.horaIni + " " : "") + x.titulo)),
  outros.length > 3 ? h("small", { className: "calmais" }, "+" + (outros.length - 3)) : "",
  ani.length ? h("small", { className: "calbolo", title: fbPlural(ani.length, "aniversário", "aniversários") }, "🎂" + (ani.length > 1 ? ani.length : "")) : "");
}
// no mês, evento de vários dias aparece uma vez só: no dia em que começa (ou no dia 1, se começou no mês anterior)
function calLista(itens, inicio) {
  const vis = itens.filter(x => calMostra(x.tipo) && (calDia || x.tipo === "ANIVERSARIO" || x.data === x.ini || (x.data === inicio && x.ini < x.data)));
  if (!vis.length) return h("p", { className: "dica" }, calDia ? "Nada marcado neste dia." : "Nada marcado neste mês com os filtros escolhidos.");
  const ul = h("ul", { className: "callista" }), dias = [...new Set(vis.map(x => x.data))];
  for (const data of dias) {
    const doDia = vis.filter(x => x.data === data), ani = doDia.filter(x => x.tipo === "ANIVERSARIO");
    const quando = h("b", { className: "calquando" }, `${CAL_SEMANA[calSemana(data)]} ${br(data).slice(0, 5)}`);
    for (const x of doDia.filter(x => x.tipo !== "ANIVERSARIO")) {
      const det = [calHora(x.ev), calPeriodo(x), x.parado ? "fábrica parada" : "", x.publico ? "vale só para repartições públicas" : x.facultativo ? "ponto facultativo" : "", x.cidade ? CAL_CIDADE + " · " + x.lei : "", x.tipo === "OBRA" ? (["MEDICAO", "PLEITO"].includes(x.etapa) ? "de Medições e pleitos" : x.etapa === "ART" ? "de Engenharia › ART" : "do módulo Comercial") : "", x.nomes ? "marcado no módulo Segurança" : "", x.ev?.local || "", x.ev?.anual ? "todo ano" : ""].filter(Boolean).join(" · ");
      ul.append(h("li", { className: CAL_TIPOS[x.tipo][1] }, quando.cloneNode(true), h("div", { className: "calinfo" }, h("small", {}, CAL_TIPOS[x.tipo][0]), h("strong", {}, x.titulo), det ? h("small", {}, det) : "", x.nomes ? h("span", {}, x.nomes) : "", x.ev?.obs ? h("small", { className: "calobs" }, x.ev.obs) : ""),
        x.ev && calPode() ? fbBotao("Editar", () => calJanela(x.ev)) : ""));
    }
    if (ani.length) ul.append(h("li", { className: "calani" }, quando.cloneNode(true), h("div", { className: "calinfo" }, h("small", {}, "🎂 " + fbPlural(ani.length, "aniversário", "aniversários")), h("span", {}, ani.map(x => x.titulo).join(", ")))));
  }
  return ul;
}
function calFiltroChips() {
  return h("div", { className: "calfiltros", role: "group", "aria-label": "Mostrar no calendário" }, ...CAL_ORDEM.map(t => {
    const c = h("input", { type: "checkbox", checked: calMostra(t), onchange: () => { localStorage.setItem("cal:filtros", JSON.stringify({ ...calFiltros(), [t]: c.checked })); calDesenhar(); } });
    return h("label", { className: "calfiltro " + CAL_TIPOS[t][1] }, c, h("span", {}, CAL_TIPOS[t][0]));
  }));
}
function calDesenhar() {
  const d = $("#caldlg"); if (!d) return;
  const [a, m] = calMes, ini = calIso(a, m, 1), fim = calIso(a, m, calFimMes(a, m)), itens = calItens(calDados, ini, fim);
  const ir = n => () => { const x = new Date(Date.UTC(a, m - 1 + n, 1)); calMes = [x.getUTCFullYear(), x.getUTCMonth() + 1]; calDia = null; calDesenhar(); };
  const grade = h("div", { className: "calgrade" }, ...CAL_SEMANA.map(s => h("span", { className: "calsem", "aria-hidden": "true" }, s)));
  for (let i = 0; i < calSemana(ini); i++) grade.append(h("span", { className: "calvazio" }));
  for (let dia = 1; dia <= calFimMes(a, m); dia++) grade.append(calCelula(a, m, dia, itens));
  const mesSeg = typeof segMes === "function" ? segMes(new Date(a, m - 1, 15)) : null;
  $("#calcorpo").replaceChildren(
    h("div", { className: "calbarra" }, fbBotao("‹", ir(-1)), h("h3", { "aria-live": "polite" }, `${CAL_MESES[m - 1][0].toUpperCase() + CAL_MESES[m - 1].slice(1)} de ${a}`), fbBotao("›", ir(1)), fbBotao("Hoje", () => { calMes = [+hoje.slice(0, 4), +hoje.slice(5, 7)]; calDia = hoje; calDesenhar(); }),
      h("span", { className: "calesp" }), calPode() ? fbBotao("+ Novo evento", () => calJanela({ inicio: calDia || (hoje >= ini && hoje <= fim ? hoje : ini), tipo: "EVENTO" }), "") : "", calExportar(a, m)),
    mesSeg ? h("p", { className: "dica calcampanha" }, `${mesSeg.nome}: ${mesSeg.causa}`) : "",
    calFiltroChips(), grade,
    h("div", { className: "caltitlista" }, h("h4", {}, calDia ? `Dia ${br(calDia)}` : `Em ${CAL_MESES[m - 1]}`), calDia ? fbBotao("Ver o mês todo", () => { calDia = null; calDesenhar(); }) : ""),
    calLista(calDia ? calItens(calDados, calDia, calDia) : itens, ini));
  calPonto();
}
async function calAbrir() {
  let d = $("#caldlg");
  if (!d) {
    d = h("dialog", { id: "caldlg", className: "pergunta caldlg", "aria-label": "Calendário da empresa" }, h("div", { className: "calcab" }, h("b", { className: "fbtit" }, "Calendário da empresa"), fbBotao("Fechar", () => d.close())), h("div", { id: "calcorpo" }));
    document.body.append(d);
  }
  if (!d.open) d.showModal();
  if (!calMes) calMes = [+hoje.slice(0, 4), +hoje.slice(5, 7)];
  $("#calcorpo").replaceChildren(h("p", { className: "dica" }, "Carregando…"));
  try {
    await calCarregar();
    if (moduloPermitido("seguranca") && (!segDados || segDados.erro)) { try { segDados = await api("getSeguranca"); } catch (e) { /* sem a Segurança, o calendário abre com o resto */ } calPorSeguranca(); }
  } catch (e) { return $("#calcorpo").replaceChildren(h("p", { className: "lgerro", role: "alert" }, e.message || String(e))); }
  calDesenhar();
}

// ---- CADASTRAR / EDITAR ----
const CAL_SUGESTOES = ["Confraternização de fim de ano", "Férias coletivas", "SIPAT", "Reunião geral", "Inventário", "Auditoria", "Visita de cliente", "Aniversário da cidade", "Treinamento geral", "Campanha de vacinação", "Entrega de declaração / imposto"];
function calJanela(ev) {
  const v = { titulo: "", tipo: "EVENTO", inicio: hoje, fim: "", horaIni: "", horaFim: "", parado: false, anual: false, local: "", obs: "", ...ev };
  const tit = h("input", { value: v.titulo, maxLength: 120, required: true, list: "calsug" }), tipo = h("select", {}, ...CAL_GRAVAVEIS.map(t => h("option", { value: t, selected: t === v.tipo }, CAL_TIPOS[t][0])));
  const ini = h("input", { type: "date", value: v.inicio, required: true }), fim = h("input", { type: "date", value: v.fim || "" });
  const hIni = h("input", { type: "time", value: v.horaIni || "" }), hFim = h("input", { type: "time", value: v.horaFim || "" });
  const parado = h("input", { type: "checkbox", checked: v.parado }), anual = h("input", { type: "checkbox", checked: v.anual });
  const local = h("input", { value: v.local, maxLength: 80 }), obs = h("textarea", { value: v.obs, maxLength: 500, rows: 2 }), erro = fbErro();
  tipo.onchange = () => { if (["FERIADO", "PONTE"].includes(tipo.value)) parado.checked = true; };
  const salvar = fbBotao("Salvar", async () => {
    if (tit.value.trim().length < 2) return (erro.textContent = "Escreva o nome do evento.");
    if (!ini.value) return (erro.textContent = "Escolha o dia do evento.");
    if (fim.value && fim.value < ini.value) return (erro.textContent = "O fim não pode ser antes do início.");
    if (hFim.value && !hIni.value) return (erro.textContent = "Preencha a hora de início ou apague a hora de fim.");
    if (hFim.value && (!fim.value || fim.value === ini.value) && hFim.value < hIni.value) return (erro.textContent = "A hora de fim não pode ser antes da hora de início.");
    salvar.disabled = true; erro.textContent = "";
    try { await api("salvarEvento", { id: v.id, titulo: tit.value, tipo: tipo.value, inicio: ini.value, fim: fim.value, horaIni: hIni.value, horaFim: hFim.value, parado: parado.checked, anual: anual.checked, local: local.value, obs: obs.value }); }
    catch (x) { erro.textContent = x.message; salvar.disabled = false; return; }
    fechar(); await calCarregar(true); calMes = [+ini.value.slice(0, 4), +ini.value.slice(5, 7)]; calDia = ini.value; calDesenhar(); aviso("Evento salvo.");
  }, "");
  const excluir = v.id ? fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir "${v.titulo}" do calendário? Não dá para desfazer.`))) return;
    try { await api("excluirEvento", v.id); fechar(); await calCarregar(true); calDesenhar(); aviso("Evento excluído."); } catch (x) { erro.textContent = x.message; }
  }) : "";
  const fechar = fbJanela(v.id ? "Editar evento" : "Novo evento",
    h("datalist", { id: "calsug" }, ...CAL_SUGESTOES.map(s => h("option", { value: s }))),
    h("div", { className: "ffform" }, ffCampo("Nome do evento", tit), ffCampo("Tipo", tipo), ffCampo("Início", ini), ffCampo("Fim", fim, "vazio = um dia só"),
      ffCampo("Hora de início", hIni, "vazio = o dia todo"), ffCampo("Hora de fim", hFim, "opcional"),
      ffCampo("Local", local), ffCampo("Observação", obs)),
    h("label", { className: "calcheck" }, parado, " A fábrica não trabalha (folga, feriado ou ponte)"),
    h("label", { className: "calcheck" }, anual, " Repete todo ano no mesmo dia"),
    v.por ? h("p", { className: "dica" }, `Última alteração: ${v.por}`) : "", erro,
    h("div", { className: "barra" }, salvar, excluir, fbBotao("Cancelar", () => fechar())));
  tit.focus();
}

// ---- EXPORTAR E IMPRIMIR (o que está filtrado na tela) ----
function calExportar(a, m) {
  const sel = h("select", { "aria-label": "Exportar ou imprimir", className: "calexp" }, h("option", { value: "" }, "Exportar / imprimir…"),
    h("option", { value: "mes" }, "Imprimir o mês"), h("option", { value: "ano" }, `Imprimir o ano de ${a}`), h("option", { value: "xlsx" }, `Excel do ano de ${a}`), h("option", { value: "ics" }, `Agenda do celular (${a})`));
  sel.onchange = () => { const o = sel.value; sel.value = ""; if (o === "mes") calImprimirMes(a, m); if (o === "ano") calImprimirAno(a); if (o === "xlsx") calExcel(a); if (o === "ics") calAgenda(a); };
  return sel;
}
const calDoAno = a => calItens(calDados, calIso(a, 1, 1), calIso(a, 12, 31)).filter(x => calMostra(x.tipo));
const calUmaVez = l => l.filter(x => x.tipo === "ANIVERSARIO" || x.data === x.ini || (x.data.endsWith("-01-01") && x.ini < x.data));
function calExcel(a) {
  const l = calUmaVez(calDoAno(a));
  baixarXlsx([{ nome: "Calendário " + a, cabecalho: ["Data", "Dia da semana", "Até", "Horário", "Tipo", "Evento", "Fábrica parada", "Local", "Observação"],
    linhas: l.map(x => [br(x.data), CAL_SEMANA[calSemana(x.data)], x.fim && x.fim !== x.ini ? br(x.fim) : "", calHora(x.ev), CAL_TIPOS[x.tipo][0], calRotulo(x), calParado(x) ? "sim" : "", x.ev?.local || "", x.ev?.obs || ""]) }], `Calendario_${a}.xlsx`);
}
function calAgenda(a) {
  const agora = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const el = h("a", { href: URL.createObjectURL(new Blob([calIcs(calDoAno(a), agora)], { type: "text/calendar" })), download: `Calendario_${a}.ics` });
  document.body.append(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 10000);
  aviso("Arquivo da agenda baixado. Abra no celular ou importe no Google Agenda ou no Outlook. Aniversários não vão para fora do programa.");
}
const CAL_CSS = `body{font:12px Arial;color:#111;margin:0}h1{font-size:18px;margin:8px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #999;vertical-align:top;padding:3px}
th{background:#eee}td{height:80px}.n{font-weight:700}.f .n{color:#b91c1c}.c{display:block;font-size:10px;margin-top:2px;padding:1px 3px;border-radius:3px;background:#e5effa}.calnac,.calfer{background:#fde2e2}.calponte{background:#ffedd5}
.calseg{background:#fef3c7}.calprazo{background:#ede9fe}.calani{background:none;color:#555}.lista td{height:auto}.mes{break-inside:avoid;margin-bottom:8px}body[data-papel^="A5"] td{height:50px}body[data-papel^="A3"]{font-size:14px}`;
const calX = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function calImprimirMes(a, m) {
  const ini = calIso(a, m, 1), itens = calItens(calDados, ini, calIso(a, m, calFimMes(a, m))).filter(x => calMostra(x.tipo));
  let cel = Array(calSemana(ini)).fill("<td></td>");
  for (let d = 1; d <= calFimMes(a, m); d++) {
    const data = calIso(a, m, d), l = itens.filter(x => x.data === data), ani = l.filter(x => x.tipo === "ANIVERSARIO");
    const folga = calSemana(data) === 0 || l.some(calParado);
    cel.push(`<td class="${folga ? "f" : ""}"><span class="n">${d}</span>${l.filter(x => x.tipo !== "ANIVERSARIO").map(x => `<span class="c ${CAL_TIPOS[x.tipo][1]}">${x.ev?.horaIni && x.data === x.ini ? x.ev.horaIni + " " : ""}${calX(calRotulo(x))}</span>`).join("")}${ani.length ? `<span class="c calani">🎂 ${calX(ani.map(x => x.titulo.split(" ")[0]).join(", "))}</span>` : ""}</td>`);
  }
  while (cel.length % 7) cel.push("<td></td>");
  const linhas = []; for (let i = 0; i < cel.length; i += 7) linhas.push("<tr>" + cel.slice(i, i + 7).join("") + "</tr>");
  segImprimir("calmes", `Calendário ${CAL_MESES[m - 1]} ${a}`, "A4 landscape", "10mm", CAL_CSS, `<h1>Calendário da empresa · ${CAL_MESES[m - 1]} de ${a}</h1><table><tr>${CAL_SEMANA.map(s => `<th>${s}</th>`).join("")}</tr>${linhas.join("")}</table>`);
}
function calImprimirAno(a) {
  const l = calUmaVez(calDoAno(a)).filter(x => x.tipo !== "ANIVERSARIO" || calMostra("ANIVERSARIO"));
  const corpo = CAL_MESES.map((nome, i) => {
    const doMes = l.filter(x => +x.data.slice(5, 7) === i + 1); if (!doMes.length) return "";
    return `<div class="mes"><h1>${nome}</h1><table class="lista">${doMes.map(x => `<tr><td style="width:18%">${CAL_SEMANA[calSemana(x.data)]} ${br(x.data)}${x.fim && x.fim !== x.ini ? " a " + br(x.fim) : ""}${calHora(x.ev) ? "<br>" + calHora(x.ev) : ""}</td><td style="width:22%" class="${CAL_TIPOS[x.tipo][1]}">${CAL_TIPOS[x.tipo][0]}</td><td>${calX(calRotulo(x))}${x.parado ? " · fábrica parada" : ""}${x.ev?.local ? " · " + calX(x.ev.local) : ""}</td></tr>`).join("")}</table></div>`;
  }).join("");
  segImprimir("calano", `Calendário ${a}`, "A4 portrait", "12mm", CAL_CSS, `<h1>Calendário da empresa · ${a}</h1>${corpo || "<p>Nada marcado com os filtros escolhidos.</p>"}`);
}
