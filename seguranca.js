// MÓDULO SEGURANÇA DO TRABALHO: ASOs e treinamentos (juntos ou separados), documentos com validade (PGR, PCMSO...) e o efetivo.
// Contas puras no começo (rodam no Node), telas depois. Janelas, impressão e exportação em seguranca-janela.js; banco em supabase/seguranca.sql.
const SEG_URGENTE = 15, SEG_ALERTA = 30; // como na planilha do técnico: alerta de 15 dias e de 1 mês
const SEG_ASO_DIAS = 365;
const SEG_EXAMES = ["ADMISSIONAL", "PERIÓDICO", "MUDANÇA DE FUNÇÃO", "RETORNO AO TRABALHO", "DEMISSIONAL"];
// treinamentos da planilha, com a validade (dias) que ela usa para calcular a reciclagem
const SEG_TREINOS = [["NR-01 · Ordem de Serviço", 7300], ["NR-05 · CIPA", 365], ["NR-06 · EPI", 730], ["NR-07 e NR-09 · PCMSO e riscos ambientais", 365],
  ["NR-10 · Eletricidade", 730], ["NR-11 · Movimentação de cargas", 730], ["NR-11 · Cartão do operador", 365], ["NR-12 · Máquinas e ferramentas manuais", 365], ["NR-12 · Operação de PTA", 365],
  ["NR-17 · Ergonomia", 365], ["NR-20 · Inflamáveis (básico)", 1095], ["NR-18 · Construção civil", 730], ["NR-23 · Proteção contra incêndios", 365], ["NR-25 · Resíduos industriais", 365],
  ["NR-26 · Sinalização de segurança", 365], ["NR-33 · Espaço confinado", 365], ["NR-34 · Trabalho a quente", 730], ["NR-35 · Trabalho em altura", 730]];
const SEG_DOCS = ["PGR · Programa de Gerenciamento de Riscos", "PCMSO · Programa de Controle Médico de Saúde Ocupacional", "LTCAT · Laudo Técnico das Condições Ambientais",
  "Laudo de insalubridade", "Laudo de periculosidade", "AET · Análise Ergonômica do Trabalho", "PCA · Programa de Conservação Auditiva", "PPR · Programa de Proteção Respiratória",
  "AVCB · Auto de Vistoria do Corpo de Bombeiros", "CIPA · mandato", "Plano de atendimento a emergências", "Prontuário das instalações elétricas (NR-10)"];
// o que a norma diz de cada treinamento e exame (pesquisa de 12/2026, NRs vigentes); aparece na janela para conferir a validade
const SEG_NR_INFO = {
  "NR-01": "Antes de começar na função. Reciclar se mudar o risco, houver acidente grave ou afastamento acima de 180 dias (NR-01, 1.7.1.2.3).",
  "NR-05": "CIPA: 20 h no grau de risco 4 (pré-moldados). Vale pelo mandato de 1 ano.",
  "NR-06": "A norma não fixa carga horária nem prazo; na prática, na integração e quando muda o EPI.",
  "NR-10": "Básico 40 h; reciclagem a cada 2 anos, ou ao trocar de função ou ficar mais de 3 meses afastado.",
  "NR-11": "A norma não fixa prazo do curso; o cartão do operador vence todo ano, com exame de saúde (11.1.6).",
  "NR-12": "A norma não fixa prazo; reciclar quando mudar a máquina ou o método. O PGR define a periodicidade.",
  "NR-18": "Básico 4 h; reciclagem a cada 2 anos (4 h). Plataforma elevatória (PTA): 4 h, reciclagem a cada 2 anos.",
  "NR-20": "Básico: reciclagem a cada 3 anos (4 h).",
  "NR-23": "Brigada: reciclagem anual, conforme a IT do Corpo de Bombeiros do estado.",
  "NR-33": "Trabalhador e vigia 16 h, supervisor 40 h; reciclagem anual de 8 h.",
  "NR-34": "Norma do setor naval: reciclagem anual de 4 h. Na fábrica vale só como referência.",
  "NR-35": "8 h presencial; reciclagem a cada 2 anos (8 h), ou após afastamento acima de 180 dias.",
  "ADMISSIONAL": "Antes de começar a trabalhar (NR-07).",
  "PERIÓDICO": "Anual para quem está exposto a riscos do PGR; a cada 2 anos para os demais (NR-07, 7.5.8). A regra por idade acabou.",
  "MUDANÇA DE FUNÇÃO": "A NR-07 chama de mudança de riscos: fazer antes da mudança (7.5.10).",
  "RETORNO AO TRABALHO": "Obrigatório antes de voltar, após 30 dias ou mais de afastamento por doença ou acidente (7.5.9).",
  "DEMISSIONAL": "Até 10 dias após o fim do contrato. Dispensado se o último exame clínico tem menos de 90 dias (grau de risco 4, 7.5.11).",
};
const segInfo = (tipo, item) => SEG_NR_INFO[tipo === "ASO" ? segNorm(item).replace("PERIODICO", "PERIÓDICO").replace("MUDANCA DE FUNCAO", "MUDANÇA DE FUNÇÃO") : (String(item).match(/NR-\d+/) || [""])[0]] || "";
// validade sugerida dos documentos (dias) e de onde vem
const SEG_DOC_INFO = { PGR: [730, "NR-01: revisar a cada 2 anos ou quando mudar o processo, o risco, ou houver acidente."], PCMSO: [365, "NR-07: relatório analítico anual."],
  CIPA: [365, "NR-05: mandato de 1 ano."], AVCB: [1095, "SP: 3 anos para indústria; MG: 5 anos. Confira a regra do seu estado."],
  LTCAT: [null, "Sem validade fixa: atualizar quando mudar o ambiente, as máquinas ou os EPCs."], "Laudo de insalubridade": [null, "Sem validade fixa: atualizar quando mudar o ambiente ou o processo."],
  "Laudo de periculosidade": [null, "Sem validade fixa: atualizar quando mudar o ambiente ou o processo."], "Prontuário das instalações elétricas": [null, "NR-10: obrigatório acima de 75 kW; manter sempre atualizado."] };
const segDocInfo = d => Object.entries(SEG_DOC_INFO).find(([k]) => segNorm(d).startsWith(segNorm(k)))?.[1] || null;
const SEG_SIT = ["VENCIDO", "VENCE EM 15 DIAS", "VENCE EM 30 DIAS", "VENCE EM BREVE", "SEM VENCIMENTO", "EM DIA", "DESLIGADO", "HISTÓRICO", "AGENDADO"]; // AGENDADO: nunca fez, só está marcado
const SEG_ALERTAS = SEG_SIT.slice(0, 4); // "vence em breve": controle com aviso de mais de 30 dias
const SEG_COR = { VENCIDO: "ruim", "VENCE EM 15 DIAS": "ruim", "VENCE EM 30 DIAS": "atento", "VENCE EM BREVE": "atento", "SEM VENCIMENTO": "azul", "EM DIA": "bom", DESLIGADO: "neutro", "HISTÓRICO": "neutro", AGENDADO: "azul" };

const segNorm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const segDias = (de, ate) => Math.round((Date.parse(ate + "T12:00:00Z") - Date.parse(de + "T12:00:00Z")) / 864e5);
const segSoma = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
// validade em anos inteiros (365, 730...) vence no mesmo dia do ano; o resto conta em dias
const segVence = (d, dias) => { if (dias % 365) return segSoma(d, dias); const [a, m, x] = d.split("-").map(Number), v = new Date(Date.UTC(a + dias / 365, m - 1, x)); if (v.getUTCDate() !== x) v.setUTCDate(0); return v.toISOString().slice(0, 10); };
const segValidade = (tipo, item) => (tipo === "ASO" ? SEG_ASO_DIAS : (SEG_TREINOS.find(t => segNorm(t[0]) === segNorm(item)) || [])[1] || null);
const segSituacao = dias => (dias == null ? "SEM VENCIMENTO" : dias < 0 ? "VENCIDO" : dias <= SEG_URGENTE ? "VENCE EM 15 DIAS" : dias <= SEG_ALERTA ? "VENCE EM 30 DIAS" : "EM DIA");
// o ASO é um por pessoa (o próximo periódico conta do último exame, de qualquer tipo); o treinamento é um por pessoa e assunto
const segChave = r => (r.tipo === "ASO" ? "ASO|" + segNorm(r.nome) : "TR|" + segNorm(r.nome) + "|" + segNorm(r.item));
function segUltimos(lista, chave, data) {
  const ult = new Map();
  for (const r of lista) { const k = chave(r), a = ult.get(k); if (!a || (data(r) || "") > (data(a) || "") || ((data(r) || "") === (data(a) || "") && r.id > a.id)) ult.set(k, r); }
  return ult;
}
// nota do agendamento dentro da observação ("Agenda: PERIÓDICO, 08:00"); vai até o próximo " · " ou o fim da linha
const SEG_NOTA = /(?:^| · |\n)Agenda: ([^\n]*?)(?= · |\n|$)/;
const segNota = obs => (SEG_NOTA.exec(obs || "") || [])[1] || "";
const segSemNota = obs => String(obs || "").replace(SEG_NOTA, "").replace(/^(?: · |\n)/, "");
const segPoeNota = (obs, nota) => [segSemNota(obs), nota ? "Agenda: " + nota.replace(/ · /g, ", ") : ""].filter(Boolean).join(" · ");
// existe só por causa do agendamento: a pessoa ainda não fez (primeiro exame ou treinamento)
const segSoAgenda = r => !r.realizado && !!r.agendado && r.vencimento === r.agendado && !!segNota(r.obs);
// editar pela janela comum um registro que só estava marcado: sem a data de realização ele continua marcado, nunca vira "em dia"
function segAcertaAgenda(antes, v) {
  if (!segSoAgenda(antes)) return v;
  if (v.realizado) { const outra = v.agendado && v.agendado !== antes.agendado; // foi feito: a data marcada e a nota saem
    return { ...v, vencimento: v.vencimento === antes.vencimento ? "" : v.vencimento, agendado: outra ? v.agendado : "", obs: outra ? v.obs : segPoeNota(v.obs, "") }; }
  if (!v.agendado) throw new Error("Para tirar a data, use Desmarcar no Painel. Se já foi feito, preencha a data de realização.");
  const obs = segNota(v.obs) ? v.obs : segPoeNota(v.obs, v.tipo === "ASO" ? v.item : "primeira vez");
  if (obs.length > 300) throw new Error("A observação ficou grande demais. Escreva menos.");
  return { ...v, vencimento: v.agendado, obs };
}
// só o mais recente de cada chave vale; os anteriores ficam como histórico. Quem foi desligado não gera alerta.
function segCalc(registros, efetivo, hoje) {
  const desl = new Set(efetivo.filter(p => !p.ativo).map(p => segNorm(p.nome))), ult = segUltimos(registros, segChave, r => r.realizado || (segSoAgenda(r) ? "" : r.vencimento)); // o que foi feito vale mais que o só marcado
  return registros.map(r => {
    const dias = r.vencimento ? segDias(hoje, r.vencimento) : null;
    const situacao = ult.get(segChave(r)) !== r ? "HISTÓRICO" : desl.has(segNorm(r.nome)) ? "DESLIGADO" : segSoAgenda(r) && dias >= 0 ? "AGENDADO" : segSituacao(dias);
    return { ...r, dias, situacao, vigente: situacao !== "HISTÓRICO" };
  });
}
function segDocCalc(docs, hoje) {
  const ch = d => segNorm(d.documento) + "|" + segNorm(d.empresa), ult = segUltimos(docs, ch, d => d.emissao || d.validade);
  return docs.map(d => { const dias = d.validade ? segDias(hoje, d.validade) : null, situacao = ult.get(ch(d)) !== d ? "HISTÓRICO" : segSituacao(dias); return { ...d, dias, situacao, vigente: situacao !== "HISTÓRICO" }; });
}
// título curto da coluna do quadro: o código da NR; se dois treinamentos têm o mesmo código, junta a 1ª palavra do nome
const segRotulo = (c, cols) => { if (c === "ASO") return "ASO"; const [cod, nome = ""] = c.split(" · "); return cols.filter(x => x.split(" · ")[0] === cod).length > 1 ? cod + " " + (nome.split(" ").find(p => p.length > 2 && !/^(de|da|do|e)$/i.test(p)) || nome) : cod; };
const SEG_CURTO = { VENCIDO: "vencido", "VENCE EM 15 DIAS": "até 15 dias", "VENCE EM 30 DIAS": "até 30 dias", DESLIGADO: "desligado", AGENDADO: "agendado" };
const segConta = l => Object.fromEntries(SEG_SIT.map(s => [s, l.filter(r => r.situacao === s).length]));
function segIdade(nasc, hoje) {
  if (!nasc) return null;
  const [a, m, d] = nasc.split("-").map(Number), [ha, hm, hd] = hoje.split("-").map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

// Calendário das cores da saúde: cada mês uma causa. O módulo pega a cor do mês sozinho.
// [campanha, cor de destaque (texto branco >= 4,5:1), tom claro, cor do laço, causa, ideia para o DDS]
const SEG_MESES = [
  ["Janeiro Branco", "#334155", "#f1f5f9", "#ffffff", "Saúde mental e emocional", "Fale sobre estresse, sono e onde pedir ajuda. Cansaço e cabeça cheia aumentam o risco de acidente."],
  ["Fevereiro Roxo e Laranja", "#6b21a8", "#f3e8ff", "#9333ea", "Roxo: Alzheimer, lúpus e fibromialgia. Laranja: leucemia e doação de medula óssea", "O cadastro de doador de medula é feito no hemocentro, com uma coleta simples de sangue."],
  ["Março Lilás", "#6d28d9", "#f5f3ff", "#a78bfa", "Prevenção do câncer do colo do útero", "Incentive o exame preventivo e a vacina contra o HPV nas famílias da equipe."],
  ["Abril Verde", "#15803d", "#dcfce7", "#22c55e", "Segurança e saúde no trabalho. 28 de abril: dia em memória das vítimas de acidentes de trabalho", "É o mês da nossa área: revise EPIs, ordens de serviço e treinamentos vencidos, e faça um DDS especial no dia 28."],
  ["Maio Amarelo", "#854d0e", "#fef9c3", "#facc15", "Segurança no trânsito", "Cinto, velocidade e celular. Confira a CNH e os treinamentos de quem dirige ou opera veículos da empresa."],
  ["Junho Vermelho", "#b91c1c", "#fee2e2", "#ef4444", "Doação de sangue", "Organize uma ida ao hemocentro. Quem doa sangue pode faltar 1 dia a cada 12 meses sem desconto (CLT, art. 473)."],
  ["Julho Amarelo", "#854d0e", "#fef9c3", "#facc15", "Luta contra as hepatites virais", "Lembre a vacina contra a hepatite B e o teste rápido gratuito no posto de saúde."],
  ["Agosto Dourado e Lilás", "#92400e", "#fef3c7", "#eab308", "Dourado: aleitamento materno. Lilás: fim da violência contra a mulher", "Fale sobre respeito no trabalho e sobre os canais de denúncia (Ligue 180)."],
  ["Setembro Amarelo", "#854d0e", "#fef9c3", "#facc15", "Prevenção do suicídio e valorização da vida", "Fale com a equipe sobre pedir ajuda. O CVV atende de graça, 24 horas, pelo telefone 188."],
  ["Outubro Rosa", "#be185d", "#fce7f3", "#f472b6", "Prevenção do câncer de mama", "Incentive o autoexame e a mamografia, e leve o assunto para as famílias da equipe."],
  ["Novembro Azul", "#1d4ed8", "#dbeafe", "#3b82f6", "Saúde do homem e prevenção do câncer de próstata", "Incentive consulta e exames de rotina, a partir dos 50 anos (45 com caso na família)."],
  ["Dezembro Vermelho e Laranja", "#b91c1c", "#fee2e2", "#ef4444", "Vermelho: prevenção do HIV/Aids e outras ISTs. Laranja: câncer de pele", "Trabalho ao sol: protetor solar, manga longa e chapéu com proteção na nuca. Lembre o teste rápido de HIV no posto."],
];
const segMes = (data = new Date()) => { const [nome, cor, claro, laco, causa, dds] = SEG_MESES[data.getMonth()]; return { nome, cor, claro, laco, causa, dds }; };

// ---- leitura da planilha do técnico (abas EXAMES e TREINAMENTOS, salva como .xlsx) ----
// nomes: os do cadastro; o nome cortado com "..." vira o do cadastro que começa igual (só se houver um)
// e o nome com 1 ou 2 letras de diferença (JUNIO/JUNIOR) vira o do cadastro, se só um for tão parecido
const segLev = (a, b) => { const m = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = m[0]; m[0] = i; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = Math.min(m[j] + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return m[b.length]; };
function segCasarNome(n, nomes) {
  const corte = /\.\.\.\s*$/.test(n), k = segNorm(n.replace(/\.\.\.\s*$/, "")), so = l => (l.length === 1 ? l[0] : null);
  const sem = s => segNorm(s).replace(/\b(DE|DA|DO|DAS|DOS|E)\b/g, " ").replace(/\s+/g, " ").trim();
  const achou = corte ? so(nomes.filter(x => segNorm(x).startsWith(k))) || so(nomes.filter(x => segNorm(x).startsWith(k.replace(/\s\S*$/, "") + " ")))
    : so(nomes.filter(x => segNorm(x) === k)) || so(nomes.filter(x => segLev(sem(x), sem(k)) <= 2)) || so(nomes.filter(x => segNorm(x).startsWith(k + " ")));
  return achou || n.replace(/\.\.\.\s*$/, "").replace(/\s+/g, " ").trim().toUpperCase();
}
function segItemDaPlanilha(titulo) {
  const t = segNorm(titulo), m = t.match(/NR\s*-?\s*0?(\d+)/);
  if (/\bPTA\b/.test(t)) return "NR-12 · Operação de PTA";
  if (!m) return titulo.replace(/\s*\|\s*/g, " ").trim();
  const cod = "NR-" + m[1].padStart(2, "0");
  return (SEG_TREINOS.find(([x]) => x.startsWith(cod + " ")) || [titulo.trim()])[0];
}
const SEG_EXAME_PLAN = { "MUDANCA": "MUDANÇA DE FUNÇÃO", "MUDANCA DE FUNCAO": "MUDANÇA DE FUNÇÃO", "PERIODICO": "PERIÓDICO", "RETORNO": "RETORNO AO TRABALHO" };
function segLerPlanilha(abas, nomes, data) {
  const txt = v => String(v ?? "").replace(/\s+/g, " ").trim(), linhas = [], avisos = [];
  // vencimento: o da planilha, se for uma data depois da realização; senão a conta pela validade
  const venc = (feito, plan, dias) => { const p = data(plan); return p && p > feito ? p : dias ? segVence(feito, dias) : ""; };
  const cab = (a, rot) => a.linhas.findIndex(l => l.some(c => segNorm(c).startsWith(rot)));
  const ex = abas.find(a => /EXAME/i.test(a.nome)), tr = abas.find(a => /TREINA/i.test(a.nome));
  if (ex) {
    const i = cab(ex, "FUNCIONARIO"), h = ex.linhas[i] || [], col = rot => h.findIndex(c => segNorm(c).startsWith(rot));
    const cN = col("FUNCIONARIO"), cT = col("TIPO"), cD = col("DATA"), cV = col("VALIDADE"), cP = col("PROXIMO");
    for (const l of ex.linhas.slice(i + 1)) {
      const nome = txt(l[cN]), feito = data(l[cD]); if (!nome || !feito) continue;
      const tipo = segNorm(l[cT]), func = segNorm(l[cN + 1]);
      linhas.push({ tipo: "ASO", nome: segCasarNome(nome, nomes), item: SEG_EXAME_PLAN[tipo] || txt(l[cT]).toUpperCase() || "PERIÓDICO", realizado: feito, vencimento: venc(feito, l[cP], +l[cV] || SEG_ASO_DIAS), agendado: "",
        obs: [/AFASTADO/.test(func) && "Afastado (planilha)", /PROCESSO TRABALHISTA/.test(func) && "Processo trabalhista (planilha)"].filter(Boolean).join("; ") });
    }
  }
  if (tr) {
    const i = cab(tr, "FUNCIONARIO"), h = tr.linhas[i] || [], cN = h.findIndex(c => segNorm(c).startsWith("FUNCIONARIO"));
    const iv = tr.linhas.findIndex(l => l.some(c => segNorm(c).startsWith("VALIDADE")));
    const blocos = h.map((c, j) => (segNorm(c).startsWith("DATA DO ULTIMO") ? j : -1)).filter(j => j >= 0).map(j => {
      const titulo = [0, 1, 2].map(r => txt(tr.linhas[r]?.[j])).filter(Boolean).join(" | ");
      return { j, item: segItemDaPlanilha(titulo), dias: +(tr.linhas[iv + 1]?.[j]) || null };
    });
    for (const l of tr.linhas.slice(i + 1)) {
      const nome = txt(l[cN]); if (!nome) continue;
      for (const b of blocos) {
        const feito = data(l[b.j]); if (!feito) continue;
        const v = venc(feito, l[b.j + 1], b.dias || segValidade("TREINAMENTO", b.item));
        if (data(l[b.j + 1]) && data(l[b.j + 1]) !== v) avisos.push(`${nome} · ${b.item}: vencimento da planilha ${data(l[b.j + 1])} não serve, usei ${v}`);
        linhas.push({ tipo: "TREINAMENTO", nome: segCasarNome(nome, nomes), item: b.item, realizado: feito, vencimento: v, agendado: "", obs: "" });
      }
    }
  }
  return { linhas, avisos, abas: [ex && ex.nome, tr && tr.nome].filter(Boolean) };
}
// o que já está no programa (mesmo tipo, pessoa, exame/treinamento e data) não entra de novo
const segChaveImp = r => [r.tipo, segNorm(r.nome), segNorm(r.item), r.realizado].join("|");

if (typeof module !== "undefined") module.exports = { segAcertaAgenda, segNota, segPoeNota, segSoAgenda, segChave, segInfo, segDocInfo, segUltimos, segSituacao, SEG_URGENTE, SEG_ALERTA, SEG_SIT, SEG_ALERTAS, segLerPlanilha, segChaveImp, segCasarNome, segCalc, segDocCalc, segConta, segIdade, segValidade, segSoma, segVence, segRotulo, segDias, segNorm, segMes, SEG_MESES, SEG_TREINOS };

// ---------------------------------------------------------------- TELA ----------------------------------------------------------------
var segDados = null, segCarregando = false, segAba = "segpainel", segModo = "lista";
var segF = { tipo: "", sit: "", item: "", busca: "", hist: false, desl: false };
var segEf = { sit: "ATIVOS", empresa: "", busca: "" };
const segEdita = () => admin() || seguranca();
const segSelo = s => h("span", { className: "fbselo " + (SEG_COR[s] || "neutro") }, s);
const segPrazo = d => (d == null ? "sem vencimento" : d < 0 ? `venceu há ${-d} ${-d === 1 ? "dia" : "dias"}` : d === 0 ? "vence hoje" : `vence em ${d} ${d === 1 ? "dia" : "dias"}`);
const segRegs = () => (segDados ? segCalc(segDados.registros, segDados.efetivo, hoje) : []);
const segDocs = () => (segDados ? segDocCalc(segDados.documentos, hoje) : []);
const segPessoa = nome => segDados?.efetivo.find(p => segNorm(p.nome) === segNorm(nome));
const segFuncao = nome => segPessoa(nome)?.funcao || "";

// laço da campanha do mês (desenho simples, na cor do mês)
const segLaco = cor => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 40 56"); s.setAttribute("aria-hidden", "true"); s.classList.add("seglaco");
  s.innerHTML = `<path d="M20 30 C8 16 8 4 20 4 C32 4 32 16 20 30 L33 52 L26 54 L20 40 L14 54 L7 52 Z" fill="${cor}" stroke="#1f2933" stroke-width="2.5" stroke-linejoin="round"/><path d="M15 10 C17 7 23 7 25 10" stroke="#ffffff99" stroke-width="2" fill="none" stroke-linecap="round"/>`; return s; };
// a cor do módulo acompanha o mês (cartão da tela inicial e tema dentro do módulo)
function segAplicarMes() {
  const m = segMes(), c = document.querySelector('.modcard[data-modulo="seguranca"]');
  if (typeof MODCOR !== "undefined") MODCOR.seguranca = [m.cor, m.claro];
  if (c) { c.style.borderTopColor = m.cor; const p = c.querySelector(".segmes"); if (p) p.textContent = m.nome + " · " + m.causa.split(".")[0]; }
}

async function segCarregar() {
  if (segCarregando) return; segCarregando = true;
  try { segDados = await api("getSeguranca"); } catch (e) { segDados = { erro: e.message || String(e), registros: [], documentos: [], efetivo: [] }; }
  segCarregando = false; segDesenhar(); segMarcarCartao(); calPorSeguranca();
}
function segAbrir(id) { segAba = id; if (!segDados || segDados.erro) { $("#" + id).replaceChildren(h("p", { className: "dica" }, "Carregando a Segurança do Trabalho...")); segCarregar(); } else segDesenhar(); }
function segDesenhar() {
  const box = $("#" + segAba); if (!box || box.hidden) return;
  if (segDados?.erro) return box.replaceChildren(h("p", { className: "dica", role: "alert" }, segDados.erro), fbBotao("Tentar de novo", () => { segDados = null; segAbrir(segAba); }));
  const ver = { segpainel: segVerPainel, segdds: segVerDds, segreg: segVerRegistros, segdocs: segVerDocs, segctl: segVerControles, segepi: segVerEpis, segefe: segVerEfetivo }[segAba];
  box.replaceChildren(...ver().filter(Boolean));
}
// tela inicial: selo no cartão com o que vence em até 30 dias
async function segMarcarCartao() {
  const c = document.querySelector('.modcard[data-modulo="seguranca"]'); if (!c || c.hidden) return;
  if (!segDados) { try { segDados = await api("getSeguranca"); } catch (e) { return; } calPorSeguranca(); }
  if (segDados.erro) return;
  const n = [...segRegs(), ...segDocs(), ...segCtrls(), ...segEpis()].filter(r => SEG_ALERTAS.includes(r.situacao)).length;
  c.querySelector(".segaviso")?.remove();
  if (n) c.append(h("span", { className: "segaviso" }, n + (n === 1 ? " vencendo" : " vencendo ou vencidos")));
}
const segIrLista = f => { segF = { tipo: "", sit: "", item: "", busca: "", hist: false, desl: false, ...f }; segModo = "lista"; mostrar("segreg"); };

// ---- PAINEL ----
function segFaixaMes() {
  const m = segMes();
  return h("section", { className: "segmesfaixa", style: `--mc:${m.cor};--mf:${m.claro}` }, segLaco(m.laco),
    h("div", {}, h("b", {}, m.nome), h("p", {}, m.causa), h("details", { className: "segdds", open: matchMedia("(min-width: 701px)").matches }, h("summary", {}, "Ideia para o DDS"), h("p", {}, m.dds))));
}
function segVerPainel() {
  const regs = segRegs().filter(r => r.vigente), docs = segDocs().filter(d => d.vigente), c = segConta(regs), cd = segConta(docs);
  const ctls = segCtrls().filter(x => x.vigente), epis = segEpis().filter(x => x.vigente), alerta = l => l.filter(x => SEG_ALERTAS.includes(x.situacao)).length;
  const ativos = segDados.efetivo.filter(p => p.ativo);
  const num = (rot, v, cor, fn) => h("button", { type: "button", className: "fbnum " + (v ? cor : "neutro"), onclick: fn }, h("b", {}, String(v)), h("small", {}, rot));
  const faixa = h("div", { className: "fffaixa" },
    num("ASOs e treinamentos vencidos", c.VENCIDO, "ruim", () => segIrLista({ sit: "VENCIDO" })), num("ASOs e treinamentos vencem em até 15 dias", c["VENCE EM 15 DIAS"], "ruim", () => segIrLista({ sit: "VENCE EM 15 DIAS" })),
    num("ASOs e treinamentos vencem em até 30 dias", c["VENCE EM 30 DIAS"], "atento", () => segIrLista({ sit: "VENCE EM 30 DIAS" })),
    num("documentos vencidos ou a renovar em 30 dias", cd.VENCIDO + cd["VENCE EM 15 DIAS"] + cd["VENCE EM 30 DIAS"], "azul", () => mostrar("segdocs")),
    num("equipamentos vencidos ou no prazo de aviso", alerta(ctls), "azul", () => { segCt = { ...segCt, sit: "ALERTAS" }; mostrar("segctl"); }),
    num("EPIs com troca vencida ou próxima", alerta(epis.filter(e => e.situacao !== "DESLIGADO")), "atento", () => { segEp = { ...segEp, sit: "ALERTAS" }; mostrar("segepi"); }),
    h("p", { className: "fftotais" }, h("b", {}, fbPlural(regs.filter(r => r.tipo === "ASO" && r.situacao !== "DESLIGADO" && !segSoAgenda(r)).length, "ASO", "ASOs")), " e ",
      h("b", {}, fbPlural(regs.filter(r => r.tipo === "TREINAMENTO" && r.situacao !== "DESLIGADO" && !segSoAgenda(r)).length, "treinamento", "treinamentos")), ` em vigor · ${fbPlural(ativos.length, "pessoa ativa", "pessoas ativas")}`));
  return [segFaixaMes(), faixa, admin() ? segConviteTecnico() : null, segBlocoAgenda(), segBlocoAtencao(regs, docs, ctls, epis), segBlocoSemAso(regs), segBlocoItens(regs), segBlocoSemCadastro(regs)];
}
function segBlocoAtencao(regs, docs, ctls, epis) {
  const MAX = 15, l = [...regs, ...docs.map(d => ({ ...d, doc: true })), ...ctls.map(c => ({ ...c, ctl: true })), ...epis.map(e => ({ ...e, ep: true }))].filter(r => SEG_ALERTAS.includes(r.situacao)).sort((a, b) => a.dias - b.dias);
  const item = r => (r.ctl || r.ep ? segAtencaoItem(r) : h("li", { className: SEG_COR[r.situacao] },
    h("div", { className: "ffquem" }, h("b", {}, r.doc ? r.documento : r.nome), h("small", {}, r.doc ? "Documento" + (r.empresa ? " · " + r.empresa : "") : segFuncao(r.nome) || "sem função no cadastro")),
    h("div", { className: "ffprazo" }, segSelo(r.situacao), h("small", {}, `${r.doc ? "validade" : "vencimento"} ${br(r.doc ? r.validade : r.vencimento)} · ${segPrazo(r.dias)}`)),
    h("div", { className: "ffferias" }, h("span", {}, r.doc ? "Renovar o documento" : r.tipo === "ASO" ? "ASO · " + r.item : r.item),
      r.agendado ? h("small", { className: "segagenda" }, "Agendado para " + br(r.agendado)) : h("small", { className: "ffsemdata" }, "Sem data agendada"),
      segEdita() && !r.doc && !r.agendado ? fbBotao("Agendar", () => segAgendar({ tipo: r.tipo, item: r.tipo === "ASO" ? "PERIÓDICO" : r.item, nomes: [r.nome] })) : ""),
    segEdita() ? fbBotao(r.doc ? "Renovar" : "Lançar novo", () => (r.doc ? segJanelaDoc({ documento: r.documento, empresa: r.empresa, responsavel: r.responsavel }) : segJanela({ tipo: r.tipo, nome: r.nome, item: r.tipo === "ASO" ? "PERIÓDICO" : r.item })), "")
      : fbBotao("Ver", () => (r.doc ? segJanelaDoc(r) : segJanela(r)))));
  const corpo = l.length ? [h("ul", { className: "ffatencao" }, ...l.slice(0, MAX).map(item)), l.length > MAX ? fbBotao(`Ver todos os ${l.length}`, () => segIrLista({ sit: "ALERTAS" })) : ""]
    : [h("p", { className: "ffok" }, "Nenhum ASO, treinamento, documento, equipamento ou EPI vencendo.")];
  return h("section", { className: "ffbloco ffprincipal" }, h("div", { className: "fftit" }, h("h3", {}, "Precisa de atenção"),
    h("small", { className: "dica" }, `do mais atrasado ao mais distante · alertas de ${SEG_URGENTE} e de ${SEG_ALERTA} dias, como na planilha`)), ...corpo);
}
// atalho do administrador: link de cadastro para o Técnico de Segurança (o mesmo de Usuários › Convidar, já com o perfil SEGURANCA)
function segConviteTecnico() {
  const caixa = h("div", { className: "barra", hidden: true }), gerar = fbBotao("Gerar link de cadastro do Técnico de Segurança", async () => {
    gerar.disabled = true;
    try { const r = await api("criarConvite", "SEGURANCA"), link = linkDe("convite", r.token), campo = h("input", { className: "linkcampo", readOnly: true, value: link, "aria-label": "Link de cadastro" });
      caixa.replaceChildren(campo, fbBotao("Copiar", async () => { campo.select(); try { await navigator.clipboard.writeText(link); aviso("Link copiado."); } catch (e) { aviso("Copie o link selecionado (Ctrl+C)."); } }),
        fbBotao("Enviar pelo WhatsApp", () => open("https://wa.me/?text=" + encodeURIComponent("Link para criar sua conta de Técnico de Segurança no Controle Fábrica: " + link), "_blank", "noopener")));
      caixa.hidden = false; }
    finally { gerar.disabled = false; }
  }, "");
  return h("details", { className: "ffbloco ffsem" }, h("summary", {}, h("b", {}, "Cadastrar o Técnico de Segurança"), h("small", {}, " · só o administrador vê")),
    h("p", { className: "dica" }, "Gere o link e envie ao técnico: ele cria o usuário e a senha e entra só no módulo Segurança. O link vale uma vez, por 7 dias."), gerar, caixa);
}
// CLT ativos sem nenhum ASO lançado
function segBlocoSemAso(regs) {
  const marcado = n => regs.find(r => r.tipo === "ASO" && segSoAgenda(r) && segNorm(r.nome) === segNorm(n))?.agendado;
  const com = new Set(regs.filter(r => r.tipo === "ASO" && !segSoAgenda(r)).map(r => segNorm(r.nome)));
  const sem = segDados.efetivo.filter(p => p.ativo && p.tc === FB_TC && !com.has(segNorm(p.nome))).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  if (!sem.length) return null;
  return h("details", { className: "ffbloco ffsem" }, h("summary", {}, h("b", {}, `CLT ativos sem ASO lançado (${sem.length})`), h("small", {}, " · lance o último exame de cada um")),
    h("ul", { className: "ffpend" }, ...sem.map(p => h("li", {}, h("div", { className: "ffquem" }, h("b", {}, p.nome), h("small", {}, [p.funcao, p.empresa].filter(Boolean).join(" · "))),
      h("span", { className: "dica" }, marcado(p.nome) ? "exame marcado para " + br(marcado(p.nome)) : p.admissao ? "admissão " + br(p.admissao) : "sem admissão no cadastro"), segEdita() ? fbBotao("Lançar ASO", () => segJanela({ tipo: "ASO", nome: p.nome, item: "ADMISSIONAL", realizado: p.admissao || "" })) : ""))));
}
function segBlocoItens(regs) {
  const v = regs.filter(r => r.situacao !== "DESLIGADO" && r.situacao !== "AGENDADO"), itens = ["ASO", ...[...new Set(v.filter(r => r.tipo === "TREINAMENTO").map(r => r.item))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))];
  if (v.length === 0) return null;
  const de = i => v.filter(r => (i === "ASO" ? r.tipo === "ASO" : r.tipo === "TREINAMENTO" && r.item === i)), f = i => (i === "ASO" ? { tipo: "ASO" } : { tipo: "TREINAMENTO", item: i });
  const lin = i => { const l = de(i), c = segConta(l);
    return h("tr", { className: "ffclic", tabIndex: 0, onclick: () => segIrLista(f(i)), onkeydown: e => { if (e.key === "Enter") segIrLista(f(i)); } },
      h("td", {}, h("b", {}, i === "ASO" ? "ASO (exame médico)" : i)), ...[l.length, c["EM DIA"], c["VENCE EM 30 DIAS"], c["VENCE EM 15 DIAS"], c.VENCIDO].map(n => h("td", {}, ffTraco(n)))); };
  return ffBloco("Por exame e treinamento", h("small", { className: "dica" }, "toque na linha para ver as pessoas"), ffTab(["Exame / treinamento", "Pessoas", "Em dia", "Até 30 dias", "Até 15 dias", "Vencidos"], itens.map(lin)));
}
function segBlocoSemCadastro(regs) {
  const nomes = [...new Set(regs.filter(r => !segPessoa(r.nome)).map(r => r.nome))].sort();
  if (!nomes.length) return null;
  return h("details", { className: "ffbloco ffsem" }, h("summary", {}, h("b", {}, `Nomes que não estão no cadastro de Pessoas (${nomes.length})`), h("small", {}, " · os alertas continuam; confira a grafia ou cadastre a pessoa")),
    h("p", { className: "dica" }, nomes.join(" · ")));
}

// ---- ASOs E TREINAMENTOS ----
function segFiltrados() {
  const b = segNorm(segF.busca);
  return segRegs().filter(r => (segF.hist || r.vigente) && (segF.desl || r.situacao !== "DESLIGADO") && (!segF.tipo || r.tipo === segF.tipo) && (!segF.item || r.item === segF.item)
    && (!segF.sit || (segF.sit === "ALERTAS" ? SEG_ALERTAS.includes(r.situacao) : r.situacao === segF.sit)) && (!b || segNorm([r.nome, r.item, r.obs, segFuncao(r.nome)].join(" ")).includes(b)))
    .sort((a, c) => a.nome.localeCompare(c.nome, "pt-BR") || (a.tipo === c.tipo ? 0 : a.tipo === "ASO" ? -1 : 1) || a.item.localeCompare(c.item, "pt-BR", { numeric: true }) || (c.realizado || "").localeCompare(a.realizado || ""));
}
function segBarra(modos, ...acoes) {
  const exportar = h("details", { className: "ffmenu" }, h("summary", { className: "sec" }, "Exportar"),
    h("div", { className: "ffmenucx" }, fbBotao("Imprimir (A4)", () => segExportar("imprimir")), fbBotao("Excel (.xlsx)", () => segExportar("xlsx")), fbBotao("CSV (outros programas)", () => segExportar("csv"))));
  exportar.addEventListener("click", e => { if (e.target.closest(".ffmenucx button")) exportar.open = false; });
  return h("div", { className: "ffbarra" }, modos || h("span"), h("div", { className: "ffacoes" }, ...(segEdita() ? acoes : []), exportar));
}
function segVerRegistros() {
  const modos = h("div", { className: "ffseg", role: "group", "aria-label": "Ver como" }, ...[["lista", "Lista"], ["quadro", "Quadro por pessoa"]].map(([v, t]) =>
    h("button", { type: "button", className: v === segModo ? "" : "sec", "aria-pressed": v === segModo, onclick: () => { segModo = v; segDesenhar(); } }, t)));
  const barra = segBarra(modos, fbBotao("+ Agendar", () => segAgendar({ tipo: segF.tipo || "ASO", item: segF.item }), ""), fbBotao("+ Novo ASO", () => segJanela({ tipo: "ASO" }), ""), fbBotao("+ Novo treinamento", () => segJanela({ tipo: "TREINAMENTO" }), ""), fbBotao("Lista de presença", segListaPresenca), fbBotao("Importar planilha", segImportar));
  const muda = (k, v) => { segF = { ...segF, [k]: v, ...(k === "tipo" && v === "ASO" ? { item: "" } : {}) }; segDesenhar(); };
  const chips = h("div", { className: "ffchips", role: "group", "aria-label": "Mostrar" }, ...[["", "ASOs e treinamentos"], ["ASO", "Só ASOs"], ["TREINAMENTO", "Só treinamentos"]].map(([v, t]) =>
    h("button", { type: "button", className: segF.tipo === v ? "" : "sec", "aria-pressed": segF.tipo === v, onclick: () => muda("tipo", v) }, t)));
  const itens = [...new Set(segRegs().filter(r => r.tipo === "TREINAMENTO").map(r => r.item))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const sel = (k, rot, ops) => h("select", { "aria-label": rot, onchange: e => muda(k, e.target.value) }, ...ops.map(([v, t]) => h("option", { value: v, selected: segF[k] === v }, t)));
  const busca = h("input", { type: "search", id: "segbusca", placeholder: "Buscar nome, função ou observação", value: segF.busca, "aria-label": "Buscar" });
  busca.oninput = () => { segF.busca = busca.value; const t = $("#segtabela"); if (t) t.replaceWith(segModo === "quadro" ? segQuadro() : segTabela()); };
  const chk = (k, t) => h("label", { className: "ffchk" }, h("input", { type: "checkbox", checked: segF[k], onchange: e => muda(k, e.target.checked) }), " " + t);
  const filtros = h("div", { className: "cxfiltros fffiltros" },
    sel("sit", "Situação", [["", "Todas as situações"], ["ALERTAS", "Só vencidos e vencendo"], ...SEG_SIT.filter(s => s !== "HISTÓRICO").map(s => [s, s.charAt(0) + s.slice(1).toLowerCase()])]),
    segF.tipo === "ASO" ? "" : sel("item", "Treinamento", [["", "Todos os treinamentos"], ...itens.map(i => [i, i])]),
    busca, chk("hist", "Mostrar exames e treinamentos antigos"), chk("desl", "Mostrar desligados"));
  return [barra, chips, filtros, segModo === "quadro" ? segQuadro() : segTabela()];
}
const SEG_TAB = [["Tipo", r => (r.tipo === "ASO" ? "ASO" : "Treinamento")], ["Funcionário", r => h("b", {}, r.nome)], ["Função", r => segFuncao(r.nome)], ["Exame / treinamento", r => r.item],
  ["Realizado", r => (r.realizado ? br(r.realizado) : "")], ["Vencimento", r => (r.vencimento && !segSoAgenda(r) ? br(r.vencimento) : "")], ["Prazo", r => (r.situacao === "AGENDADO" ? "a fazer" : r.vigente && r.situacao !== "DESLIGADO" ? segPrazo(r.dias) : ""), r => (r.vigente && r.situacao !== "DESLIGADO" ? r.dias : null)],
  ["Situação", r => segSelo(r.situacao)], ["Agendado", r => (r.agendado ? br(r.agendado) : "")], ["Observação", r => r.obs]];
function segTabela() {
  const l = segFiltrados();
  return h("div", { id: "segtabela" }, h("p", { className: "dica ffconta" }, `${fbPlural(l.length, "registro", "registros")} de ${fbPlural(new Set(l.map(r => segNorm(r.nome))).size, "pessoa", "pessoas")} · toque na linha para ${segEdita() ? "editar" : "ver"} · toque no título da coluna para ordenar`),
    segLista("segreglista", "seglista", SEG_TAB, l, segJanela, segDados.registros.length ? "Nenhum registro com esses filtros." : "Nenhum ASO ou treinamento lançado ainda."));
}
// o quadro da planilha: uma linha por pessoa, uma coluna por exame/treinamento, a data de vencimento na cor da situação
function segQuadro() {
  const l = segFiltrados().filter(r => r.vigente), pessoas = [...new Set(l.map(r => r.nome))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const cols = [...(segF.tipo !== "TREINAMENTO" && !segF.item ? ["ASO"] : []), ...[...new Set(l.filter(r => r.tipo === "TREINAMENTO").map(r => r.item))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))];
  if (!pessoas.length || !cols.length) return h("div", { id: "segtabela", className: "fbvazio" }, "Nada para mostrar com esses filtros.");
  const acha = (n, c) => l.find(r => r.nome === n && (c === "ASO" ? r.tipo === "ASO" : r.tipo === "TREINAMENTO" && r.item === c));
  const cel = (n, c) => { const r = acha(n, c);
    if (!r) return h("td", { className: "segvazio" }, segEdita() ? h("button", { type: "button", className: "lnk", "aria-label": `Lançar ${c} de ${n}`, onclick: () => segJanela({ tipo: c === "ASO" ? "ASO" : "TREINAMENTO", nome: n, item: c === "ASO" ? "PERIÓDICO" : c }) }, "+") : "");
    return h("td", { className: "segcel " + SEG_COR[r.situacao], tabIndex: 0, title: `${c}: ${r.situacao.toLowerCase()}`, onclick: () => segJanela(r), onkeydown: e => { if (e.key === "Enter") segJanela(r); } },
      h("span", {}, r.vencimento ? br(r.vencimento) : "sem data"), SEG_CURTO[r.situacao] ? h("small", {}, SEG_CURTO[r.situacao]) : ""); };
  const rot = c => segRotulo(c, cols);
  return h("div", { id: "segtabela" }, h("p", { className: "dica ffconta" }, "Data de vencimento de cada um, com a situação escrita embaixo quando precisa de atenção · toque na casa para abrir"),
    h("div", { className: "rolagem fftab segquadro" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Funcionário"), ...cols.map(c => h("th", { scope: "col", title: c }, rot(c))))),
      h("tbody", {}, ...pessoas.map(n => h("tr", {}, h("th", { scope: "row" }, h("b", {}, n), h("small", {}, segFuncao(n))), ...cols.map(c => cel(n, c))))))));
}

// ---- DOCUMENTOS ----
const SEG_DOC_TAB = [["Documento", d => h("b", {}, d.documento)], ["Empresa", d => d.empresa], ["Emissão", d => (d.emissao ? br(d.emissao) : "")], ["Validade", d => (d.validade ? br(d.validade) : "")],
  ["Prazo", d => (d.vigente ? segPrazo(d.dias) : "substituído"), d => (d.vigente ? d.dias : null)], ["Situação", d => segSelo(d.situacao)], ["Responsável", d => d.responsavel], ["Observação", d => d.obs]];
const segDocsTela = () => segDocs().filter(d => d.vigente || segF.hist).sort((a, b) => (a.dias ?? 1e9) - (b.dias ?? 1e9) || a.documento.localeCompare(b.documento, "pt-BR"));
function segVerDocs() {
  const l = segDocsTela();
  const barra = segBarra(null, fbBotao("+ Novo documento", () => segJanelaDoc({}), ""));
  if (!segDados.documentos.length) return [barra, h("div", { className: "fbvazio" }, h("b", {}, "Nenhum documento cadastrado ainda."),
    h("p", {}, "Cadastre os documentos com validade para receber o alerta antes de vencer." + (segEdita() ? " Toque num dos mais comuns para começar:" : "")),
    segEdita() ? h("div", { className: "ffchips segsug" }, ...SEG_DOCS.map(d => fbBotao(d.split(" · ")[0], () => segJanelaDoc({ documento: d })))) : "")];
  return [barra, h("label", { className: "ffchk" }, h("input", { type: "checkbox", checked: segF.hist, onchange: e => { segF.hist = e.target.checked; segDesenhar(); } }), " Mostrar versões antigas"),
    segLista("segdoclista", "segdoclista", SEG_DOC_TAB, l, segJanelaDoc, "Nenhum documento."),
    h("p", { className: "dica" }, "Renovou um documento? Cadastre a versão nova (o botão Renovar já copia o nome): a anterior vira histórico.")];
}

// ---- EFETIVO ----
function segEfetivoFiltrado() {
  const b = segNorm(segEf.busca);
  return segDados.efetivo.filter(p => (segEf.sit === "TODOS" || (segEf.sit === "ATIVOS") === p.ativo) && (!segEf.empresa || p.empresa === segEf.empresa) && (!b || segNorm([p.nome, p.funcao, p.equipe].join(" ")).includes(b)));
}
function segVerEfetivo() {
  const regs = segRegs().filter(r => r.vigente), empresas = [...new Set(segDados.efetivo.map(p => p.empresa).filter(Boolean))].sort();
  const muda = (k, v) => { segEf = { ...segEf, [k]: v }; segDesenhar(); };
  const chips = h("div", { className: "ffchips", role: "group", "aria-label": "Situação" }, ...[["ATIVOS", "Ativos"], ["DESLIGADOS", "Desligados"], ["TODOS", "Todos"]].map(([v, t]) =>
    h("button", { type: "button", className: segEf.sit === v ? "" : "sec", "aria-pressed": segEf.sit === v, onclick: () => muda("sit", v) }, t)));
  const busca = h("input", { type: "search", id: "segefbusca", placeholder: "Buscar nome, função ou equipe", value: segEf.busca, "aria-label": "Buscar" });
  busca.oninput = () => { segEf.busca = busca.value; const t = $("#segeftab"); if (t) t.replaceWith(segEfTabela(regs)); };
  const filtros = h("div", { className: "cxfiltros fffiltros" }, h("select", { "aria-label": "Empresa", onchange: e => muda("empresa", e.target.value) },
    h("option", { value: "" }, "Todas as empresas"), ...empresas.map(e => h("option", { value: e, selected: segEf.empresa === e }, e))), busca);
  return [segBarra(null), chips, filtros, segEfTabela(regs), h("p", { className: "dica" }, "Nome, função, admissão e desligamento vêm do Apontamento e da Administração; corrija por lá.")];
}
function segEfCols(regs) {
  const de = n => regs.filter(r => segNorm(r.nome) === segNorm(n));
  return [["Funcionário", p => h("b", {}, p.nome)], ["Função", p => p.funcao], ["Empresa", p => p.empresa], ["Contrato", p => p.tc], ["Nascimento", p => (p.nascimento ? br(p.nascimento) : "")],
    ["Idade", p => { const i = segIdade(p.nascimento, hoje); return i == null ? "" : i + " anos"; }, p => segIdade(p.nascimento, hoje)], ["Admissão", p => (p.admissao ? br(p.admissao) : "")], ["Situação", p => (p.ativo ? "Ativo" : "Desligado" + (p.desligadoEm ? " em " + br(p.desligadoEm) : ""))],
    ["ASO", p => { const a = de(p.nome).find(r => r.tipo === "ASO"); return a ? segSelo(a.situacao) : p.ativo ? h("span", { className: "ffsemdata" }, "sem ASO") : ""; }],
    ["Treinamentos", p => { const t = de(p.nome).filter(r => r.tipo === "TREINAMENTO" && !segSoAgenda(r)), al = t.filter(r => SEG_ALERTAS.includes(r.situacao)).length; return t.length ? `${t.length} em vigor${al ? ` · ${al} vencendo` : ""}` : ""; }]];
}
function segEfTabela(regs) {
  const l = segEfetivoFiltrado().map(p => ({ ...p, vigente: p.ativo })); // vigente: desligado aparece apagado
  return h("div", { id: "segeftab" }, h("p", { className: "dica ffconta" }, fbPlural(l.length, "pessoa", "pessoas") + " · toque para ver os exames, treinamentos e EPIs"),
    segLista("segeflista", "segeflista", segEfCols(regs), l, p => segFicha(p.nome), "Ninguém com esses filtros."));
}
