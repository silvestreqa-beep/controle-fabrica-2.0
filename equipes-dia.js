// EQUIPES EM DATA PASSADA: monta o quadro com a equipe gravada em cada apontamento. Só consulta, nunca grava.
const ED_DIAS = 10; // até quantos dias antes da data vale o último apontamento da pessoa (fim de semana, feriado, dia sem lançar)
// linhas: apontamentos da data para trás, do mais novo para o mais antigo -> uma linha por pessoa. Quem já estava desligado antes da data não entra.
function edQuadro(linhas, data) {
  const vistos = new Set();
  return linhas.filter(l => l.NOME && !vistos.has(l.NOME) && vistos.add(l.NOME))
    .filter(l => l.DATA === data || ![l["MANHÃ"], l.TARDE].includes("DESLIGADO"))
    .sort((a, b) => a.NOME.localeCompare(b.NOME, "pt-BR"));
}
let edDia = "", edLinhas = null; // edLinhas null = quadro de hoje (editável)
const edPassado = () => edLinhas !== null;
const edTabela = () => ({ cabecalho: ["NOME", "FUNÇÃO", "CLASSIFICAÇÃO", "EMPRESA", "TC", "EQUIPE"], linhas: edLinhas });
function edHoje() { edDia = ""; edLinhas = null; $("#eqdata").value = hoje; $("#eqdata").max = hoje; edBotoes(); }
function edBotoes() {
  const p = edPassado();
  ["#eqnova", "#eqdesfazer", "#eqsalvar"].forEach(i => { $(i).hidden = p; });
  $("#eqhoje").hidden = !p;
  $("#eqdica").textContent = p ? "Equipes de " + br(edDia) + ", só para consulta. Cada pessoa aparece na equipe do apontamento desse dia; sem apontamento no dia, vale o último de até " + ED_DIAS + " dias antes, com a data no cartão."
    : "A equipe nova vale para os próximos apontamentos; dias já lançados mantêm a equipe da época.";
}
async function edMudar(data) {
  if (!data || data > hoje) { $("#eqdata").value = edDia || hoje; return aviso("Escolha uma data até hoje.", true); }
  if (data === (edDia || hoje)) return;
  if (eqPend()) {
    if (!(await confirmar("Há alterações não salvas em Equipes. Descartar?"))) { $("#eqdata").value = hoje; return; }
    eqZerar();
  }
  if (data === hoje) { edHoje(); return abrirEquipes(); }
  let linhas;
  try { linhas = await api("getEquipesDia", data, ED_DIAS); } catch (x) { $("#eqdata").value = edDia || hoje; return; } // api() já avisou
  $("#eqdata").value = edDia = data; edLinhas = edQuadro(linhas, data); edBotoes(); desenharEquipes();
}
function edCartao(p, q) {
  const doDia = p.DATA === edDia, sits = [...new Set([p["MANHÃ"], p.TARDE].filter(Boolean))];
  return h("div", { className: "eqcard", hidden: !!q && !p.NOME.toLowerCase().includes(q) }, h("div", { className: "eqinfo" }, h("div", { className: "eqtopo" }, h("b", {}, p.NOME)),
    ...(doDia ? sits.map(sit => psEtiqueta({ sit })) : [h("small", { className: "dica" }, "Último apontamento: " + br(p.DATA))]),
    h("div", {}, p["FUNÇÃO"] || "", " ", ...(p.TC ? [h("span", { className: "eqtc" }, p.TC)] : []))));
}
function edDesenhar() {
  const q = $("#eqbusca").value.trim().toLowerCase(), nomes = [...new Set(edLinhas.map(p => p.EQUIPE))].sort((a, b) => !a - !b || a.localeCompare(b, "pt-BR"));
  $("#eqquadro").replaceChildren(...(nomes.length ? nomes.map(e => { const ps = edLinhas.filter(p => p.EQUIPE === e); return h("div", { className: "eqcol" }, h("h3", {}, (e || "Sem equipe") + " (" + ps.length + ")"), ...ps.map(p => edCartao(p, q))); })
    : [h("p", { className: "dica" }, "Nenhum apontamento lançado em " + br(edDia) + " nem nos " + ED_DIAS + " dias antes.")]));
}
