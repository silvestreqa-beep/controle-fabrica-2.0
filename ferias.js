// ADMINISTRAÇÃO › FÉRIAS E BAIXADA: só as contas (a tela está em ferias-tela.js). Datas sempre como texto "AAAA-MM-DD".
// Férias: CLT arts. 129 a 145. Pagamento em dobro só quando passa do prazo de concessão (art. 137 e ADPF 501 do STF).
// Baixada (folga de campo) não está na CLT: a regra vem da convenção ou do acordo da empresa e é cadastrada na tela.
const FB_AVISO = 30, FB_PAGAR = 2; // dias antes do início: aviso por escrito (art. 135) e pagamento (art. 145)
const FB_MIN_MAIOR = 14, FB_MIN_PARTE = 5, FB_MAX_PARTES = 3; // art. 134 § 1º
const FB_URGENTE = 30, FB_EM_BREVE = 90, FB_BAIXADA_PERTO = 15, FB_EMENDA = 3; // emenda: fim de semana no meio não parte a ausência em duas
const FB_FIXOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];

const fbData = iso => new Date(iso + "T12:00:00Z");
const fbIso = d => d.toISOString().slice(0, 10);
const fbSoma = (iso, dias) => { const d = fbData(iso); d.setUTCDate(d.getUTCDate() + dias); return fbIso(d); };
const fbAnos = (iso, n) => { const d = fbData(iso); d.setUTCFullYear(d.getUTCFullYear() + n); return fbIso(d); };
const fbEntre = (a, b) => Math.round((fbData(b) - fbData(a)) / 864e5); // dias de a até b
const fbFim = a => fbSoma(a.inicio, a.dias - 1);
const fbCruza = (a, b) => a.inicio <= fbFim(b) && b.inicio <= fbFim(a);

function fbSextaSanta(ano) { // Páscoa pelo calendário gregoriano (Meeus)
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
  const k = (19 * a + b - d - g + 15) % 30, l = (32 + 2 * e + 2 * Math.floor(c / 4) - k - c % 4) % 7, m = Math.floor((a + 11 * k + 22 * l) / 451), n = k + l - 7 * m + 114;
  return fbSoma(`${ano}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String(n % 31 + 1).padStart(2, "0")}`, -2);
}
const fbFeriado = iso => FB_FIXOS.includes(iso.slice(5)) || iso === fbSextaSanta(Number(iso.slice(0, 4))); // só os nacionais
const fbDomingo = iso => fbData(iso).getUTCDay() === 0;
// art. 134 § 3º: não começa nos 2 dias antes de feriado ou domingo, nem no próprio dia. Devolve o motivo, ou "" se pode
function fbInicioRuim(iso) {
  for (const n of [0, 1, 2]) {
    const d = fbSoma(iso, n), que = fbDomingo(d) ? "domingo" : fbFeriado(d) ? "feriado nacional" : "";
    if (que) return n ? `cai ${n === 1 ? "na véspera" : "dois dias antes"} de ${que}` : `cai em ${que}`;
  }
  return "";
}
const fbInicioBom = (iso, passo = 1) => { let d = iso; while (fbInicioRuim(d)) d = fbSoma(d, passo); return d; };
const fbUtil = iso => { let d = iso; while (fbDomingo(d) || fbFeriado(d)) d = fbSoma(d, 1); return d; }; // volta ao trabalho: pula domingo e feriado nacional
const fbDireito = faltas => (faltas <= 5 ? 30 : faltas <= 14 ? 24 : faltas <= 23 ? 18 : faltas <= 32 ? 12 : 0); // art. 130

// dias do apontamento [{data, manha, tarde}] -> ausências seguidas [{inicio, dias}]
function fbSeguidos(datas) {
  return [...new Set(datas)].sort().reduce((r, d) => {
    const u = r[r.length - 1];
    return u && fbEntre(fbFim(u), d) <= FB_EMENDA ? [...r.slice(0, -1), { ...u, dias: fbEntre(u.inicio, d) + 1 }] : [...r, { inicio: d, dias: 1 }];
  }, []);
}

// períodos desde "base": 12 meses trabalhando e depois 12 meses para tirar
function fbPeriodos(base, hoje, ferias, faltasDe) {
  const r = [];
  for (let k = 0; fbAnos(base, k) <= hoje; k++) {
    const ini = fbAnos(base, k), fim = fbSoma(fbAnos(base, k + 1), -1), limite = fbSoma(fbAnos(base, k + 2), -1);
    const partes = ferias.filter(f => f.periodo >= ini && f.periodo <= fim).sort((a, b) => a.inicio.localeCompare(b.inicio));
    const faltas = faltasDe(ini, fim), direito = fbDireito(faltas), usados = partes.reduce((s, f) => s + f.dias + f.abono, 0), saldo = Math.max(0, direito - usados);
    const ultimo = saldo ? fbInicioBom(fbSoma(limite, 1 - saldo), -1) : "";
    r.push({ ini, fim, limite, partes, faltas, direito, usados, saldo, ultimo, adquirido: fim < hoje });
  }
  return r;
}
function fbEstadoPeriodo(p, hoje) {
  if (!p.adquirido) return "ADQUIRINDO";
  if (!p.saldo) return "EM_DIA";
  if (p.limite < hoje) return "VENCIDA";
  const prazo = fbEntre(hoje, fbSoma(p.ultimo, -FB_AVISO)); // até quando dá para entregar o aviso
  return prazo <= FB_URGENTE ? "URGENTE" : prazo <= FB_EM_BREVE ? "PROGRAMAR" : "LIVRE";
}

function fbBaixada({ adm, extra, baixadas, regra, hoje }) {
  const cada = extra.baixadaCada || regra.cada, dias = extra.baixadaDias || regra.dias;
  if (!extra.baixada) return { tem: false };
  const feitas = baixadas.filter(b => b.inicio <= hoje).sort((a, b) => fbFim(b).localeCompare(fbFim(a))), ultima = feitas[0] || null;
  const marcada = baixadas.filter(b => b.inicio > hoje).sort((a, b) => a.inicio.localeCompare(b.inicio))[0] || null;
  const r = { tem: true, cada, dias, ultima, marcada, proxima: "" };
  if (!cada || !dias) return { ...r, estado: "SEM_REGRA" };
  if (!ultima && (!adm || fbEntre(adm, hoje) > cada)) return { ...r, estado: marcada ? "MARCADA" : "CONFERIR" };
  const proxima = fbSoma(ultima ? fbFim(ultima) : adm, cada), falta = fbEntre(hoje, proxima);
  return { ...r, proxima, estado: ultima && fbFim(ultima) >= hoje ? "FORA" : marcada ? "MARCADA" : falta < 0 ? "ATRASADA" : falta <= FB_BAIXADA_PERTO ? "PERTO" : "EM_DIA" };
}

const FB_ORDEM = ["VENCIDA", "URGENTE", "PROGRAMAR", "LIVRE", "EM_DIA", "ADQUIRINDO"];
// junta tudo de uma pessoa. dias: { ferias: [datas], baixada: [datas], faltas: [datas] } vindos do Apontamento
function fbPessoa({ pessoa, adm, extra = {}, ausencias, dias, regra, hoje }) {
  const ferias = ausencias.filter(a => a.tipo === "FERIAS"), registradas = ausencias.filter(a => a.tipo === "BAIXADA");
  const vistas = fbSeguidos(dias.baixada).filter(d => !registradas.some(b => fbCruza(b, d))).map(d => ({ ...d, vista: true }));
  const semRegistro = fbSeguidos(dias.ferias).filter(d => !ferias.some(f => fbCruza(f, d)));
  const contadas = (ini, fim) => dias.faltas.filter(d => d >= ini && d <= fim).length, manual = extra.faltas || {};
  const conferir = !!adm && !extra.contarDesde && fbAnos(adm, 1) <= hoje;
  const periodos = !adm ? [] : fbPeriodos(extra.contarDesde || adm, hoje, ferias, (i, f) => manual[i] ?? contadas(i, f)).map(p => ({ ...p, contadas: contadas(p.ini, p.fim), estado: fbEstadoPeriodo(p, hoje) }));
  const pior = [...periodos].sort((a, b) => FB_ORDEM.indexOf(a.estado) - FB_ORDEM.indexOf(b.estado) || a.ini.localeCompare(b.ini))[0] || null;
  const baixada = fbBaixada({ adm, extra, baixadas: [...registradas, ...vistas], regra, hoje });
  const todas = [...ausencias, ...vistas.map(v => ({ ...v, tipo: "BAIXADA" })), ...semRegistro.map(v => ({ ...v, tipo: "FERIAS", vista: true }))];
  return { ...pessoa, adm, extra, periodos, pior, baixada, semRegistro, ausencias: todas, fora: todas.find(a => a.inicio <= hoje && fbFim(a) >= hoje) || null,
    estado: !adm ? "SEM_DATA" : conferir ? "CONFERIR" : pior ? pior.estado : "ADQUIRINDO" };
}

// confere um pedido de férias. Devolve { erros, avisos, datas }; o que já aconteceu é registrado mesmo fora da regra (vira aviso)
function fbConferir({ inicio, dias, abono = 0 }, periodo, outras, hoje) {
  const erros = [], avisos = [], passado = inicio <= hoje, regra = t => (passado ? avisos : erros).push(t), fim = fbSoma(inicio, dias - 1);
  const partes = [...periodo.partes.map(p => p.dias), dias], resta = periodo.saldo - dias - abono, maior = Math.max(...partes), vendidos = abono + periodo.partes.reduce((s, p) => s + p.abono, 0);
  if (resta < 0) erros.push(`Passa do saldo: ainda há ${periodo.saldo} dia(s) neste período.`);
  if (outras.some(o => fbCruza(o, { inicio, dias }))) erros.push("Já existe férias ou baixada registrada nessas datas.");
  if (vendidos > Math.floor(periodo.direito / 3)) erros.push(`Só é permitido vender até ${Math.floor(periodo.direito / 3)} dias (um terço).`);
  if (partes.length > FB_MAX_PARTES) regra("As férias podem ser divididas em no máximo 3 partes.");
  if (dias < FB_MIN_PARTE) regra("Nenhuma parte pode ter menos de 5 dias.");
  if (resta === 0 && partes.length > 1 && maior < FB_MIN_MAIOR) regra("Uma das partes precisa ter pelo menos 14 dias.");
  if (resta > 0) {
    if (partes.length >= FB_MAX_PARTES) regra(`Sobrariam ${resta} dia(s) e não há mais partes para usar.`);
    else if (resta < FB_MIN_PARTE) regra(`Sobrariam ${resta} dia(s), e nenhuma parte pode ter menos de 5.`);
    else if (maior < FB_MIN_MAIOR && resta < FB_MIN_MAIOR) regra("Uma das partes precisa ter pelo menos 14 dias, e o que sobra não chega a isso.");
    else avisos.push(`Ainda vão sobrar ${resta} dia(s) para tirar até ${fbBr(periodo.limite)}. Dividir as férias precisa do acordo do funcionário.`);
  }
  if (inicio <= periodo.fim) avisos.push("Começa antes de completar os 12 meses de trabalho deste período.");
  const dobro = Math.min(dias, Math.max(0, fbEntre(periodo.limite, fim)));
  if (dobro) avisos.push(`${dobro} dia(s) caem depois do prazo (${fbBr(periodo.limite)}) e devem ser pagos em dobro.`);
  const ruim = fbInicioRuim(inicio); if (ruim) regra(`O começo ${ruim}: a lei não permite.`);
  const avisar = fbSoma(inicio, -FB_AVISO), pagar = fbSoma(inicio, -FB_PAGAR);
  if (!passado && avisar < hoje) avisos.push("Faltam menos de 30 dias: a lei pede aviso por escrito com 30 dias de antecedência.");
  if (abono && hoje > fbSoma(periodo.fim, -15)) avisos.push("O prazo para o funcionário pedir a venda de dias já passou (15 dias antes de completar os 12 meses). Agora depende de a empresa aceitar.");
  return { erros, avisos, datas: { fim, volta: fbUtil(fbSoma(fim, 1)), avisar, pagar }, sugestao: ruim && !passado ? fbInicioBom(inicio) : "" };
}
const fbBr = iso => iso.split("-").reverse().join("/");

// a lista "o que fazer": o mais grave primeiro
function fbTarefas(pessoas, hoje) {
  const t = [], add = (peso, prazo, p, titulo, texto, acao, alvo) => t.push({ peso, prazo, nome: p.nome, titulo, texto, acao, alvo });
  for (const p of pessoas) {
    if (p.estado === "SEM_DATA") add(5, "", p, "Falta a data de admissão", "Sem ela não dá para calcular as férias.", "ADMISSAO");
    if (p.estado !== "CONFERIR") for (const q of p.periodos.filter(q => ["VENCIDA", "URGENTE", "PROGRAMAR"].includes(q.estado))) {
      if (q.estado === "VENCIDA") add(1, q.limite, p, `Férias vencidas: ${q.saldo} dias`, `O prazo acabou em ${fbBr(q.limite)}. Estes dias devem ser pagos em dobro. Marque o quanto antes.`, "FERIAS", q);
      else if (q.estado === "URGENTE") add(2, q.ultimo, p, `Marcar ${q.saldo} dias de férias agora`, q.ultimo < hoje ? `Não cabem mais inteiras no prazo (${fbBr(q.limite)}): parte será paga em dobro.` : `Precisam começar até ${fbBr(q.ultimo)}. ` + (fbSoma(q.ultimo, -FB_AVISO) < hoje ? "O prazo do aviso de 30 dias já passou." : `O aviso tem que ser entregue até ${fbBr(fbSoma(q.ultimo, -FB_AVISO))}.`), "FERIAS", q);
      else add(4, q.ultimo, p, `Programar ${q.saldo} dias de férias`, `Precisam começar até ${fbBr(q.ultimo)}. Entregue o aviso até ${fbBr(fbSoma(q.ultimo, -FB_AVISO))}.`, "FERIAS", q);
    }
    for (const d of p.semRegistro) add(3, d.inicio, p, "Férias lançadas no Apontamento e não registradas aqui", `De ${fbBr(d.inicio)} a ${fbBr(fbFim(d))}. Registre para descontar do saldo.`, "REGISTRAR", d);
    for (const a of p.ausencias.filter(a => a.tipo === "FERIAS" && !a.vista && a.inicio > hoje)) {
      const avisar = fbSoma(a.inicio, -FB_AVISO), pagar = fbSoma(a.inicio, -FB_PAGAR);
      if (!a.avisoEm && fbEntre(hoje, avisar) <= 15) add(avisar < hoje ? 2 : 3, avisar, p, "Entregar o aviso de férias por escrito", `As férias começam em ${fbBr(a.inicio)}. ${avisar < hoje ? "O prazo era " : "Prazo: "}${fbBr(avisar)}. Guarde o recibo assinado.`, "AVISO", a);
      if (!a.pagoEm && fbEntre(hoje, pagar) <= 10) add(2, pagar, p, "Pagar as férias", `Pagamento com o adicional de 1/3 até ${fbBr(pagar)}. As férias começam em ${fbBr(a.inicio)}.`, "PAGO", a);
    }
    const b = p.baixada;
    if (b.estado === "ATRASADA") add(2, b.proxima, p, "Baixada atrasada", `Deveria ter ido em ${fbBr(b.proxima)} (${fbEntre(b.proxima, hoje)} dia(s) de atraso).`, "BAIXADA");
    if (b.estado === "PERTO") add(4, b.proxima, p, "Baixada chegando", `Programe para ${fbBr(b.proxima)}: ${b.dias} dia(s) em casa.`, "BAIXADA");
    if (b.estado === "CONFERIR") add(5, "", p, "Informe a última baixada", "Com essa data o app calcula a próxima.", "BAIXADA");
  }
  return t.sort((a, b) => a.peso - b.peso || a.prazo.localeCompare(b.prazo) || a.nome.localeCompare(b.nome, "pt-BR"));
}
