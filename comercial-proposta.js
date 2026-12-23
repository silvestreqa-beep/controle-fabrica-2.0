// COMERCIAL: preenchimento da proposta em blocos com explicação, textos que acompanham os campos e imagens nos tópicos.
// Usa CM_CAMPOS, cmCampo, cmSecoes... (index.html) e mfReduzir, mfOk (montagem-fotos.js).

const CM_OBRIGATORIOS = ["EMPRESA", "CLIENTE", "OBRA", "REF", "REV"]; // na ordem da tela
// x: elementos fixos da janela que entram no fim do bloco; f: bloco que começa fechado
const CM_GRUPOS = [
  { t: "Quem e qual obra", d: "Comece por aqui. Os campos com * são obrigatórios.", c: ["ADITIVO_DE", "EMPRESA", "CLIENTE", "OBRA", "RESPONSAVEL"] },
  { t: "Número e validade", d: "Identificam a proposta no papel e na lista.", c: ["REF", "REV", "DATA_EMISSAO", "VALIDADE_DIAS"] },
  { t: "O que será feito", d: "Marque o que está sendo vendido e, se precisar, complete com uma frase.", c: ["TIPO_SERVICO"], x: ["cmescopobox"] },
  { t: "Preço e pagamento", d: "Preencha só um jeito: por m³ (volume e valor do m³), por peça (quantidade e valor unitário), preço fechado (só o valor total) ou vários itens, cada um com seu preço.",
    c: ["VOLUME_M3", "VALOR_M3", "QUANTIDADE", "UNIDADE", "VALOR_UNITARIO", "VALOR_TOTAL", "FORMA_FATURAMENTO", "ADIANTAMENTO_PCT"], x: ["cmunitinfo", "cmitensbox"] },
  { t: "Prazos", d: "Use a data prevista, se já souber, ou os dias depois do contrato.", c: ["PREVISAO_INICIO", "PRAZO_INICIO_DIAS", "PRAZO_FABRICACAO_DIAS"], x: ["cmprazoinfo"] },
  { t: "Anotações e cabeçalho (opcional)", d: "Quase sempre pode ficar em branco.", c: ["OBS", "LOCAL_EMISSAO", "CABECALHO"], f: true },
];
// chave: [exemplo dentro do campo, explicação embaixo]
const CM_AJUDA = {
  ADITIVO_DE: ["", "Serviço a mais numa obra que já está em andamento? Escolha a obra: o valor entra como aditivo dela."],
  EMPRESA: ["", "A empresa do grupo que assina e fatura."],
  CLIENTE: ["", "Quem vai receber e assinar a proposta."],
  OBRA: ["Ex.: Galpão industrial, Contagem/MG", "O nome da obra e a cidade, como devem sair no papel."],
  RESPONSAVEL: ["Ex.: nome do vendedor", "Quem da nossa equipe cuida desta proposta."],
  REF: ["Ex.: 0153-26ABC", "É o número da proposta: sequência, ano e sigla da empresa. O programa sugere o próximo quando você escolhe a empresa; pode mudar."],
  REV: ["00", "Proposta nova é 00. Quando o cliente pede alteração, o programa cria a 01, 02…"],
  DATA_EMISSAO: ["", "A data que sai impressa."],
  VALIDADE_DIAS: ["Ex.: 30", "Por quantos dias o preço vale."],
  TIPO_SERVICO: ["Ex.: Fabricação e transporte de lajes e vigas", "Uma frase que resume a venda. Sai no tópico Objeto."],
  VOLUME_M3: ["Ex.: 120", "Total de concreto das peças."],
  VALOR_M3: ["Ex.: 2500", "Preço de cada m³."],
  QUANTIDADE: ["Ex.: 40", "Quantas peças ou módulos."],
  UNIDADE: ["Ex.: peça", "O nome do que está sendo contado."],
  VALOR_UNITARIO: ["Ex.: 1800", "Preço de cada unidade."],
  VALOR_TOTAL: ["Em branco, o programa calcula", "Preencha só se o preço for fechado ou se quiser conferir a conta."],
  FORMA_FATURAMENTO: ["", "Quando a nota ou a medição é emitida."],
  ADIANTAMENTO_PCT: ["Ex.: 20", "Quanto o cliente paga antes de começar, em %."],
  PREVISAO_INICIO: ["", "Dia em que a fabricação deve começar."],
  PRAZO_INICIO_DIAS: ["Ex.: 30", "Dias entre a assinatura e a primeira entrega."],
  PRAZO_FABRICACAO_DIAS: ["Ex.: 90", "Quantos dias corridos dura o serviço."],
  OBS: ["", "Só a nossa equipe vê. Não sai na impressão."],
  LOCAL_EMISSAO: ["Ex.: Mário Campos – MG", "Cidade que sai ao lado da data."],
  CABECALHO: ["", "Em branco, usa os dados do cadastro da empresa. Uma linha por item."],
};

let cmRefSugerida = "";
function cmSugerirRef() {
  const ref = $("#cmcampos [data-c='REF']"), emp = $("#cmcampos [data-c='EMPRESA']").value;
  if (cmAtual || !emp || (ref.value && ref.value !== cmRefSugerida)) return; // proposta salva ou número digitado: não mexe
  ref.value = cmRefSugerida = cmProximaRef(cmDados.propostas, emp, hoje.slice(2, 4));
}

// Desenha os blocos com os valores de "base" e guarda os textos que esses campos geram
function cmDesenharCampos(base) {
  const campo = c => { const d = CM_CAMPOS.propostas.find(x => x[0] === c); return cmCampo(d, base[c], CM_AJUDA[c]); };
  $("#cmcampos").replaceChildren(...CM_GRUPOS.map((g, i) => h("details", { className: "cmpasso", open: !g.f },
    h("summary", {}, (i + 1) + ". " + g.t), h("p", { className: "dica" }, g.d),
    h("div", { className: "lgcampos" }, ...g.c.map(campo)), ...(g.x || []).map(id => document.getElementById(id)))));
  cmRdo = { obra: base.ADITIVO_DE || "", dias: base.RDO_DIAS || [] };
  cmItens = (base.ITENS || []).map(i => ({ ...i })); cmItensDesenhar(base.DESCONTO);
  $("#cmcampos [data-c='ADITIVO_DE']").addEventListener("change", e => { cmAditivoEscolhido(e.target.value); if (cmRdo.dias.length) cmItensDesenhar(cmItensDesconto() || ""); });
  $("#cmcampos [data-c='EMPRESA']").addEventListener("change", cmSugerirRef);
  cmDesenharEscopoBox(base.ESCOPO_BASE);
  cmAtualizarPrazoInfo(); cmAtualizarUnitInfo();
  cmTextosAuto = cmSecoesPadrao(cmValoresTela());
}
function cmValoresTela() {
  const c = cmLerCampos($("#cmcampos")), v = { ...c, ESCOPO_BASE: cmEscopoSel, ITENS: cmItens, RDO_DIAS: cmRdoDias(c.ADITIVO_DE) };
  return cmItens.length ? { ...v, ...Object.fromEntries(CM_PRECO_UNICO.map(c => [c, ""])), VALOR_TOTAL: cmItensTotal(cmItens, v.DESCONTO).total || "" } : { ...v, DESCONTO: "" };
}

// Diz o que falta e leva até o campo. "" = pode salvar
function cmFaltando() {
  const vazios = CM_OBRIGATORIOS.map(c => $("#cmcampos [data-c='" + c + "']")).filter(el => !el.value.trim());
  if (!vazios.length) return cmItensFaltando();
  vazios[0].closest("details").open = true; vazios[0].focus();
  return "Falta preencher: " + vazios.map(el => CM_CAMPOS.propostas.find(x => x[0] === el.dataset.c)[1].replace(" *", "")).join(", ") + ".";
}

// TEXTOS QUE ACOMPANHAM OS CAMPOS: tópico ainda igual ao texto automático (Objeto, Preço, Prazos...) muda junto com o campo; o que a pessoa editou não é tocado
let cmTextosAuto = [];
const cmTextoDe = s => JSON.stringify([s.t, s.k, s.v, s.c, s.l, s.sn]); // campo a campo: o banco devolve as chaves em outra ordem
function cmAcompanharCampos() {
  const novos = cmSecoesPadrao(cmValoresTela()), troca = new Map();
  cmTextosAuto.forEach((a, j) => { if (cmTextoDe(a) !== cmTextoDe(novos[j])) troca.set(cmTextoDe(a), novos[j]); });
  cmTextosAuto = novos;
  if (!troca.size) return;
  const mudou = [];
  cmSecoes = cmSecoes.map((s, i) => { const n = troca.get(cmTextoDe(s)); if (!n) return s; mudou.push(i); return { ...n, ...(s.img ? { img: s.img } : {}) }; });
  if (mudou.length) setTimeout(() => mudou.forEach(cmRedesenharSecao), 250); // depois do clique em andamento, para o botão não fugir do dedo
}
function cmRedesenharSecao(i) {
  const velho = $("#cmsecoes").querySelectorAll(".cmsec")[i];
  if (!velho || !cmSecoes[i]) return;
  const novo = cmSecaoEditor(cmSecoes[i], i), sel = "input,textarea,select,button", foco = [...velho.querySelectorAll(sel)].indexOf(document.activeElement);
  velho.replaceWith(novo);
  if (foco >= 0) novo.querySelectorAll(sel)[foco]?.focus({ preventScroll: true });
}

// IMAGENS NOS TÓPICOS: ficam dentro do próprio tópico, em img: [{ f: imagem reduzida, l: legenda }]
// shortcut: até 10 por proposta (~1,1 MB no banco, e cada revisão guarda uma cópia); se precisar de mais, passar para o armazenamento de arquivos
const CM_IMG_MAX = 10;
const cmImagensDe = s => (Array.isArray(s.img) ? s.img.filter(x => mfOk(x?.f)) : []);
function cmImagensEditor(s, i) {
  const imgs = cmImagensDe(s), trocar = nova => { cmAtualizarSecao(i, { img: nova.length ? nova : undefined }); cmRedesenharSecao(i); };
  return h("div", { className: "cmimgs" },
    ...imgs.map((x, j) => {
      const leg = h("input", { type: "text", value: x.l || "", maxLength: 160, placeholder: "Legenda (opcional)", "aria-label": "Legenda da imagem " + (j + 1) });
      leg.oninput = () => cmAtualizarSecao(i, { img: cmImagensDe(cmSecoes[i]).map((y, k) => (k === j ? { ...y, l: leg.value } : y)) });
      return h("figure", {}, h("img", { src: x.f, alt: x.l || "Imagem " + (j + 1) + " do tópico " + s.t }), leg,
        h("button", { type: "button", className: "sec", onclick: () => trocar(cmImagensDe(cmSecoes[i]).filter((_, k) => k !== j)) }, "Tirar imagem"));
    }),
    h("button", { type: "button", className: "sec", onclick: () => cmAnexarImagens(i) }, "📎 Anexar imagem"));
}
function cmAnexarImagens(i) {
  const inp = h("input", { type: "file", accept: "image/*", multiple: true }), alvo = cmSecoes[i];
  inp.onchange = async () => {
    const cabe = CM_IMG_MAX - cmSecoes.reduce((n, s) => n + cmImagensDe(s).length, 0), arqs = [...inp.files], novas = [], ruins = [];
    if (cabe <= 0) return aviso(`Esta proposta já tem ${CM_IMG_MAX} imagens, que é o máximo.`, true);
    aviso("Preparando a imagem...");
    for (const a of arqs.slice(0, cabe)) { try { novas.push({ f: await mfReduzir(a), l: "" }); } catch (e) { ruins.push(a.name); } }
    const k = cmSecoes.indexOf(alvo); // o tópico pode ter mudado de lugar enquanto a imagem era preparada
    if (k < 0) return aviso("O tópico mudou enquanto a imagem era preparada. Anexe de novo.", true);
    if (novas.length) { cmAtualizarSecao(k, { img: [...cmImagensDe(alvo), ...novas] }); cmRedesenharSecao(k); cmRegistrarPasso(); }
    const fora = arqs.length - Math.min(arqs.length, cabe);
    if (ruins.length || fora) aviso([ruins.length ? "Não deu para abrir: " + ruins.join(", ") + "." : "", fora ? `${fora} ficou(aram) de fora: o máximo é ${CM_IMG_MAX} por proposta.` : ""].filter(Boolean).join(" "), true);
    else aviso("Imagem anexada. Salve a proposta para guardar.");
  };
  inp.click();
}
const cmImagensHtml = s => cmImagensDe(s).map(x => "<figure><img src=\"" + x.f + "\" alt=\"\">" + (x.l ? "<figcaption>" + cmEsc(x.l) + "</figcaption>" : "") + "</figure>").join("");
