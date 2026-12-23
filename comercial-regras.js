// COMERCIAL: regras puras da proposta (kick-off por setor, conta do valor unitário, numeração 2.1 / 2.1.1 da impressão).
// Roda no navegador e no Node (comercial-regras.teste.js).

const CM_SETORES = { COMERCIAL: "Comercial", FINANCEIRO: "Financeiro", ENGENHARIA: "Engenharia", PLANEJAMENTO: "Planejamento", QUALIDADE: "Qualidade",
  FABRICA: "Fábrica", LOGISTICA: "Logística", MONTAGEM: "Montagem", SEGURANCA: "Segurança do Trabalho" };
// mesmo mapa da função kickoff_setor_de (supabase/comercial_obras.sql)
const CM_SETOR_DO_PERFIL = { ENGENHARIA: "ENGENHARIA", QUALIDADE: "QUALIDADE", PLANEJAMENTO: "PLANEJAMENTO", FROTAS: "LOGISTICA", MONTAGEM: "MONTAGEM", ENC_MONTAGEM: "MONTAGEM", PCP: "PLANEJAMENTO", COORD_PCP: "PLANEJAMENTO",
  COORDENADOR: "FABRICA", ENCARREGADO: "FABRICA", FINANCEIRO: "FINANCEIRO", ADMINISTRATIVO: "FINANCEIRO", COORD_ADM: "FINANCEIRO", SEGURANCA: "SEGURANCA", COMERCIAL: "COMERCIAL" };
const CM_FATURAMENTO = { NOTA_ENTREGA: "Nota de venda a cada carga fabricada e entregue", NOTA_FABRICACAO: "Nota de venda ao fabricar",
  ETAPAS: "Medição por etapas (fabricação, entrega, montagem)", MENSAL: "Medição mensal" };

// SERVIÇOS DO CONTRATO: gravados como textos em com_propostas.escopo_base: "Montagem", "Produção: Armação" (sub-etapa), "Cliente fornece: Aço".
const CM_PRODUCAO = "Produção e Concreto";
const CM_SERVICOS = ["Projeto", "Locação", "Transporte", CM_PRODUCAO, "Montagem"];
const CM_SUBETAPAS = ["Corte e dobra", "Armação", "Instalação de inseridos", "Forma", "Concreto", "Acabamento"];
const CM_EXTRAS = ["Formas Especiais", "ART / DataBook"];
const CM_MATERIAIS = ["Concreto", "Aço"];
const CM_SUB = "Produção: ", CM_CLI = "Cliente fornece: ";
const cmSubs = CM_SUBETAPAS.map(s => CM_SUB + s);

// "Fabricação" das propostas antigas = Produção e Concreto; sem sub-etapa marcada = todas
function cmEscopoLer(lista) {
  const l = [...new Set((Array.isArray(lista) ? lista : []).map(x => String(x || "").trim()).filter(Boolean).map(x => (x === "Fabricação" ? CM_PRODUCAO : x)))];
  if (l.some(x => x.startsWith(CM_SUB)) && !l.includes(CM_PRODUCAO)) l.push(CM_PRODUCAO);
  return l.includes(CM_PRODUCAO) && !l.some(x => x.startsWith(CM_SUB)) ? [...l, ...cmSubs] : l;
}
function cmEscopoMarcar(lista, item, ligar) {
  const l = cmEscopoLer(lista);
  if (ligar) return cmEscopoLer([...l, item]);
  const sem = l.filter(x => x !== item && !(item === CM_PRODUCAO && x.startsWith(CM_SUB)));
  return item.startsWith(CM_SUB) && !sem.some(x => x.startsWith(CM_SUB)) ? sem.filter(x => x !== CM_PRODUCAO) : sem; // sem nenhuma sub-etapa não há produção
}
const cmTemServico = (lista, servico) => cmEscopoLer(lista).includes(servico);
const cmTemAlgumServico = lista => CM_SERVICOS.some(s => cmTemServico(lista, s));
// só os serviços e itens extras (filtro e resumo), na ordem da lista
function cmEscopoServicos(lista) {
  const l = cmEscopoLer(lista).filter(x => !x.startsWith(CM_SUB) && !x.startsWith(CM_CLI)), ordem = [...CM_SERVICOS, ...CM_EXTRAS];
  return [...ordem.filter(x => l.includes(x)), ...l.filter(x => !ordem.includes(x))];
}
// textos para mostrar: a produção parcial diz quais sub-etapas; o material do cliente vai no fim
function cmEscopoResumo(lista) {
  const l = cmEscopoLer(lista), subs = CM_SUBETAPAS.filter(s => l.includes(CM_SUB + s)), mat = l.filter(x => x.startsWith(CM_CLI)).map(x => x.slice(CM_CLI.length).toLowerCase());
  return [...cmEscopoServicos(l).map(x => (x === CM_PRODUCAO && subs.length < CM_SUBETAPAS.length ? x + " (só " + subs.join(", ").toLowerCase() + ")" : x)),
    ...(mat.length ? [CM_CLI + mat.join(", ")] : [])];
}

// tarefas de partida da obra, cada uma com o setor que cuida dela; só entra o que o escopo pede
function cmKickoffPadrao({ fab = true, transp = true, mont = false, adiPct = 0 } = {}) {
  return [
    ["COMERCIAL", "Contrato / OC assinado"],
    ["FINANCEIRO", "Dados de faturamento do cliente conferidos (CNPJ, forma de cobrança)"],
    ...(adiPct > 0 ? [["FINANCEIRO", "Adiantamento de " + String(adiPct).replace(".", ",") + "% recebido"]] : []),
    ["ENGENHARIA", "Projetos executivos recebidos"],
    ["ENGENHARIA", "ART emitida"],
    ["PLANEJAMENTO", "Cronograma definido com o cliente"],
    ...(fab ? [["QUALIDADE", "Carta traço e materiais liberados"], ["FABRICA", "Formas e programação da fábrica preparadas"]] : []),
    ...(transp ? [["LOGISTICA", "Transporte programado (carretas e acesso à obra)"]] : []),
    ...(mont ? [["MONTAGEM", "Equipe e equipamentos de montagem definidos"], ["SEGURANCA", "Documentos de segurança e integração na obra"]] : []),
  ];
}

// quantidade × valor unitário contra o valor total: tolera o arredondamento do unitário (meio centavo por unidade)
function cmConferirUnitario(qtd, vu, total) {
  const q = Number(qtd), v = Number(vu), t = Number(total);
  if (!(q > 0) || !(v > 0)) return null;
  const calc = Math.round(q * v * 100) / 100;
  if (!(t > 0)) return { calc, dif: 0, ok: true };
  const dif = Math.round((t - calc) * 100) / 100;
  return { calc, dif, ok: Math.abs(dif) <= q * 0.005 + 0.01 };
}

// ITENS DE PREÇO [{d, q, u, p}]: SOMA (quantidade × preço), USO (preço sem quantidade: cobrado conforme o uso) ou INCLUSO (sem preço). O banco faz a mesma conta (com_itens_total)
const cmItemTipo = i => (Number(i.p) > 0 ? (Number(i.q) > 0 ? "SOMA" : "USO") : "INCLUSO");
const cmItemValor = i => Math.round(Number((Number(i.q) * Number(i.p) * 100).toPrecision(14))) / 100; // toPrecision: 1.005 × 100 não vira 100.49999
function cmItensTotal(itens, desconto) {
  const cent = v => Math.round(Number(v || 0) * 100), soma = itens.filter(i => cmItemTipo(i) === "SOMA").reduce((s, i) => s + cent(cmItemValor(i)), 0);
  return { soma: soma / 100, desconto: cent(desconto) / 100, total: (soma - cent(desconto)) / 100, abertos: itens.filter(i => cmItemTipo(i) === "USO") };
}

// próximo número de proposta: sequência-ano+sigla (ex.: 0153-26ABC). Segue a maior sequência do ano; no primeiro do ano, a maior de todas.
// A sigla é a da última proposta da mesma empresa; sem nenhuma, a primeira palavra do nome.
function cmProximaRef(propostas, empresa, ano) {
  const l = propostas.map(p => ({ emp: p.EMPRESA, m: /^(\d{1,6})-(\d{2})(.*)$/.exec(String(p.REF || "").trim()) })).filter(x => x.m)
    .map(x => ({ emp: x.emp, n: Number(x.m[1]), ano: x.m[2], sigla: x.m[3].trim() })).sort((a, b) => b.ano - a.ano || b.n - a.n);
  const doAno = l.filter(x => x.ano === ano), n = Math.max(0, ...(doAno.length ? doAno : l).map(x => x.n)) + 1;
  const sigla = l.find(x => x.emp === empresa && x.sigla)?.sigla || String(empresa).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim().split(/[^A-Z0-9]+/)[0];
  return String(n).padStart(4, "0") + "-" + ano + sigla;
}

// CICLO DA PROPOSTA: a conferência é a proposta aceita que já tem o documento da revisão atual anexado
const CM_DOC_PROVA = { PROPOSTA: "Proposta assinada", CONTRATO: "Contrato", "PEDIDO / OC": "O.C. (ordem de compra)" };
const cmDocsProva = (p, docs) => docs.filter(d => CM_DOC_PROVA[d.TIPO] && d.ARQUIVO && d.REV === p.REV);
function cmEtapaDe(p, docs) {
  if (p.STATUS === "APROVADA") return "OBRA";
  if (p.STATUS !== "EM ABERTO") return "PERDIDA";
  return p.ETAPA === "ACEITA" && cmDocsProva(p, docs).length ? "CONFERENCIA" : p.ETAPA || "ELABORANDO";
}
// o que libera a obra (o aditivo dispensa serviços e kick-off: a obra já está em andamento); o banco confere os mesmos (com_ciclo_travas)
function cmConferencia(p, docs) {
  const provas = cmDocsProva(p, docs), total = Number(p.VALOR_TOTAL) || 0, igual = provas.find(d => Math.abs(Number(d.VALOR) - total) <= 0.01), d = igual || provas[0];
  const aberto = !total && (p.ITENS || []).some(i => cmItemTipo(i) === "USO"); // só preço conforme o uso: não há total para comparar
  return [
    { ok: !!d, txt: d ? CM_DOC_PROVA[d.TIPO] + (d.NUMERO ? " nº " + d.NUMERO : "") + ", com arquivo" : "", falta: "Anexar a proposta assinada, o contrato ou a O.C." },
    { ok: aberto ? !!d : !!igual, txt: aberto ? "Preço conforme o uso, sem total para comparar" : "Valor do documento igual ao da proposta", falta: d ? "O valor do documento é diferente do valor da proposta. Anexe o certo ou, se o preço mudou, registre como alteração." : "Conferir o valor do documento." },
    ...(p.ADITIVO_DE ? [{ ok: true, txt: "Aditivo da obra " + p.ADITIVO_DE + ": não precisa de novo kick-off", falta: "" }] : [
    { ok: cmTemAlgumServico(p.ESCOPO_BASE), txt: "Serviços do contrato marcados", falta: "Os serviços do contrato não foram marcados na proposta. Registre como alteração para marcar." },
    { ok: !!p.KICKOFF_EM, txt: "Data do kick-off marcada", falta: "Marcar a data do kick-off." }]),
  ];
}

// lista da seção n: cada linha vira n.1, n.2…; linha que começa com "-" é subitem do anterior (n.1.1, n.1.2…);
// linha que começa com ">" é parágrafo sem número (ex.: frase antes dos itens)
function cmNumerarLista(texto, n) {
  let item = 0, sub = 0;
  return String(texto || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    if (/^>/.test(l)) return { num: "", txt: l.replace(/^>\s*/, ""), sub: false, par: true };
    const ehSub = /^-\s*/.test(l) && item > 0;
    if (ehSub) sub++; else { item++; sub = 0; }
    return { num: n + "." + item + (ehSub ? "." + sub : ""), txt: l.replace(/^-\s*/, ""), sub: ehSub };
  });
}

if (typeof module !== "undefined") module.exports = { cmEscopoLer, cmEscopoMarcar, cmTemServico, cmTemAlgumServico, cmEscopoServicos, cmEscopoResumo, CM_SETORES, CM_SETOR_DO_PERFIL, CM_FATURAMENTO, cmKickoffPadrao, cmConferirUnitario, cmNumerarLista, cmProximaRef, cmItemTipo, cmItemValor, cmItensTotal, CM_DOC_PROVA, cmEtapaDe, cmConferencia };
