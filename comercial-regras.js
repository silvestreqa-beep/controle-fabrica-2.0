// COMERCIAL: regras puras da proposta (kick-off por setor, conta do valor unitário, numeração 2.1 / 2.1.1 da impressão).
// Roda no navegador e no Node (comercial-regras.teste.js).

const CM_SETORES = { COMERCIAL: "Comercial", FINANCEIRO: "Financeiro", ENGENHARIA: "Engenharia", PLANEJAMENTO: "Planejamento", QUALIDADE: "Qualidade",
  FABRICA: "Fábrica", LOGISTICA: "Logística", MONTAGEM: "Montagem", SEGURANCA: "Segurança do Trabalho" };
// mesmo mapa da função kickoff_setor_de (supabase/comercial_obras.sql)
const CM_SETOR_DO_PERFIL = { ENGENHARIA: "ENGENHARIA", QUALIDADE: "QUALIDADE", PLANEJAMENTO: "PLANEJAMENTO", FROTAS: "LOGISTICA", MONTAGEM: "MONTAGEM", ENC_MONTAGEM: "MONTAGEM", PCP: "PLANEJAMENTO", COORD_PCP: "PLANEJAMENTO",
  COORDENADOR: "FABRICA", ENCARREGADO: "FABRICA", FINANCEIRO: "FINANCEIRO", ADMINISTRATIVO: "FINANCEIRO", COORD_ADM: "FINANCEIRO", SEGURANCA: "SEGURANCA" };
const CM_FATURAMENTO = { NOTA_ENTREGA: "Nota de venda a cada carga fabricada e entregue", NOTA_FABRICACAO: "Nota de venda ao fabricar",
  ETAPAS: "Medição por etapas (fabricação, entrega, montagem)", MENSAL: "Medição mensal" };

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

if (typeof module !== "undefined") module.exports = { CM_SETORES, CM_SETOR_DO_PERFIL, CM_FATURAMENTO, cmKickoffPadrao, cmConferirUnitario, cmNumerarLista };
