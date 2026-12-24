// Apontamento Diário: sinais da pessoa (preso, afastado, férias, baixada e bandeirinha de atenção) e barra de rolagem horizontal sempre à vista.
const PS_FORA = /(^|[^A-ZÀ-Ü])(PRES[OA]|AFASTAD[OA]|F[ÉE]RIAS|BAIXAD[OA])(?![A-ZÀ-Ü])/i;
const PS_NEUTRA = /^(FIM DE SEMANA|FERIADO|FOLGA)$/i; // não diz nada sobre a pessoa: quem está de férias continua de férias no domingo
const PS_CATEGORIAS = ["AFASTADO", "FÉRIAS"];
const PS_DIAS = 10; // até quantos dias atrás vale a última situação lançada

const psFora = (sit, situacoes = []) => PS_FORA.test(sit || "") || PS_CATEGORIAS.includes((situacoes.find(s => s["SITUAÇÃO"] === sit) || {}).CATEGORIA);
const psInforma = sit => !!sit && !PS_NEUTRA.test(sit);
// lançado no próprio dia manda; sem lançamento (ou só fim de semana/feriado), vale a última situação conhecida
function psSituacao(tarde, manha, ultima, situacoes) {
  const doDia = [tarde, manha].find(psInforma);
  if (doDia) return psFora(doDia, situacoes) ? { sit: doDia } : null;
  return ultima && psFora(ultima.sit, situacoes) ? ultima : null;
}
// linhas: [{ nome, data, manha, tarde }] da mais nova para a mais antiga
function psUltimas(linhas) {
  const r = {};
  linhas.forEach(l => { const sit = [l.tarde, l.manha].find(psInforma); if (sit && !r[l.nome]) r[l.nome] = { sit, data: l.data }; });
  return r;
}

// separa o prefixo "OBRA EXTERNA" do texto livre da observação
const partesObs = v => { const m = /^OBRA EXTERNA(?:\s*—\s*)?/i.exec(v); return m ? [true, v.slice(m[0].length)] : [false, v]; };

// Falta abonada só pode ser salva com a justificativa na observação (regra do usuário, 24/12/2026).
const PS_ABONADA = "FALTA ABONADA";
const psAbonada = r => [r["MANHÃ"], r.TARDE].includes(PS_ABONADA);
// a observação padrão do cadastro e a marca de obra externa entram sozinhas: não valem como justificativa
function psSemJustificativa(r, padrao) {
  const livre = v => partesObs(String(v || ""))[1].trim(), obs = livre(r["OBSERVAÇÃO"]);
  return psAbonada(r) && (!/\p{L}{3}/u.test(obs) || obs === livre(padrao));
}

let psAtencao = null; // nome -> { motivo, por, em }; null = quem está logado não usa bandeiras (ou o SQL ainda não foi rodado)
let psDoDia = {}, psDeHoje = {}; // última situação antes do dia do Apontamento / até hoje, para os cartões de Equipes

async function psCarregar(data, incluiODia) {
  try {
    const r = await offApi("getSinaisPessoas", [data, PS_DIAS], () => window.sbApi("getSinaisPessoas", data, PS_DIAS)); // com cópia no aparelho e prazo sem internet
    psAtencao = r.atencao;
    return psUltimas(incluiODia ? r.linhas : r.linhas.filter(l => l.data < data));
  } catch (e) { flutuar("Não foi possível carregar férias, afastados e bandeiras.", "Verifique a internet e toque em Recarregar."); return {}; }
}

function psEtiqueta(s) {
  const e = h("span", { className: "pssit" }, s.sit + (s.data ? " · " + br(s.data).slice(0, 5) : ""));
  if (s.data) e.title = "Última situação lançada, em " + br(s.data);
  pintar(e, s.sit); return e;
}
function psBandeira(nome) {
  if (!psAtencao) return "";
  const a = psAtencao[nome], rot = a ? "Atenção com " + nome + ": " + a.motivo : "Colocar bandeira de atenção em " + nome;
  return h("button", { type: "button", className: "psband" + (a ? " on" : ""), title: rot, ariaLabel: rot, onclick: () => psAbrir(nome) }, "⚑");
}
// computador: botão direito em cima da pessoa; no toque fica a bandeirinha, que também atende o teclado
function psBotaoDireito(el, nome) {
  if (!psAtencao) return;
  el.title = "Botão direito: bandeira de atenção";
  el.oncontextmenu = e => { if (e.target.closest("select, input, .eqalca")) return; e.preventDefault(); if (!document.querySelector(".psdlg")) psAbrir(nome); };
}
const psMotivo = nome => (psAtencao && psAtencao[nome] ? [h("div", { className: "psmot" }, psAtencao[nome].motivo)] : []);

function psLinha(r) { // linha do Apontamento
  const s = psSituacao(r.TARDE, r["MANHÃ"], psDoDia[r.NOME], cad.situacoes);
  psBotaoDireito(r._tr.cells[0], r.NOME);
  r._band.replaceChildren(psBandeira(r.NOME)); r._situ.replaceChildren(...(s ? [psEtiqueta(s)] : []));
}
function psRedesenhar() { linhas.forEach(psLinha); if (!$("#equipes").hidden) desenharEquipes(); }

function psAbrir(nome) {
  const a = psAtencao[nome];
  const campo = h("input", { value: a ? a.motivo : "", maxLength: 160, required: true, autocomplete: "off", placeholder: "Ex.: exame médico vence na sexta" });
  const erro = h("div", { className: "lgerro", role: "alert" });
  const salvar = h("button", {}, a ? "Salvar" : "Colocar bandeira"), tirar = h("button", { type: "button", className: "sec" }, "Tirar bandeira"), sair = h("button", { type: "button", className: "sec" }, "Cancelar");
  const f = h("form", {}, h("b", {}, "⚑ Atenção: " + nome), h("label", {}, "Motivo *", campo),
    h("p", { className: "dica" }, a ? "Colocada por " + a.por + " em " + br(a.em.slice(0, 10)) + "." : "Todos que usam o Apontamento veem a bandeira e o motivo."), erro,
    h("div", { className: "barra" }, salvar, ...(a ? [tirar] : []), sair));
  const d = h("dialog", { className: "pergunta psdlg" }, f);
  const fechar = () => { d.close(); d.remove(); };
  const gravar = async fn => {
    salvar.disabled = tirar.disabled = true; erro.textContent = "";
    try { await fn(); fechar(); psRedesenhar(); } catch (x) { erro.textContent = x.message; } finally { salvar.disabled = tirar.disabled = false; }
  };
  f.onsubmit = e => {
    e.preventDefault(); const motivo = campo.value.trim();
    if (motivo.length < 3) { erro.textContent = "Escreva o motivo."; return; }
    gravar(async () => { psAtencao = { ...psAtencao, [nome]: await api("salvarAtencao", nome, motivo) }; aviso("Bandeira de atenção em " + nome + "."); });
  };
  tirar.onclick = () => gravar(async () => { await api("excluirAtencao", nome); const { [nome]: _, ...resto } = psAtencao; psAtencao = resto; aviso("Bandeira tirada de " + nome + "."); });
  sair.onclick = fechar; d.onclose = () => d.remove();
  document.body.append(d); d.showModal(); campo.focus();
}

// ---- rolagem horizontal sempre visível ----
// A barra de verdade fica no fim da tabela ou do quadro. Enquanto esse fim está abaixo da tela, uma barra igual fica presa no rodapé da janela.
// Vale para toda lista larga do app, inclusive as montadas depois (abas, filtros): as caixas são procuradas de novo a cada mudança.
const PS_CAIXAS = "#app .rolagem, #eqquadro, #qlilista, #dsaida, #lrsaida";
function psLigarBarra() {
  const miolo = h("div"), barra = h("div", { id: "barrah", tabIndex: -1, ariaHidden: "true" }, miolo);
  let alvo = null, pedido = 0;
  // a lista cujo fim (com a barra de verdade) está abaixo da tela; a de cima ganha
  const achar = baixo => [...document.querySelectorAll(PS_CAIXAS)].find(c => {
    if (!c.offsetParent || c.scrollWidth <= c.clientWidth + 1 || getComputedStyle(c).overflowX === "visible") return false;
    const r = c.getBoundingClientRect(); return r.top < baixo - 80 && r.bottom > baixo;
  }) || null;
  const posicionar = () => {
    pedido = 0;
    // não fica atrás da faixa "Sem internet" nem da barra "Salvar" do Apontamento (as duas empilham no pé da tela)
    const baixo = innerHeight - [$("#offbarra"), $("#apsalvar.pendente")].reduce((t, el) => t + (el ? el.offsetHeight : 0), 0);
    alvo = achar(baixo);
    barra.classList.toggle("on", !!alvo); document.body.classList.toggle("combarrah", !!alvo);
    if (!alvo) return;
    const r = alvo.getBoundingClientRect();
    barra.style.bottom = innerHeight - baixo + "px"; barra.style.left = r.left + "px"; barra.style.width = r.width + "px";
    miolo.style.width = alvo.scrollWidth - alvo.clientWidth + barra.clientWidth + "px";
    barra.scrollLeft = alvo.scrollLeft;
  };
  const pedir = () => { if (!pedido) pedido = requestAnimationFrame(posicionar); };
  barra.onscroll = () => { if (alvo && Math.abs(alvo.scrollLeft - barra.scrollLeft) > 1) alvo.scrollLeft = barra.scrollLeft; };
  // rolagem de qualquer caixa (captura: scroll não sobe) e da página
  document.addEventListener("scroll", e => {
    if (e.target === alvo) { if (Math.abs(barra.scrollLeft - alvo.scrollLeft) > 1) barra.scrollLeft = alvo.scrollLeft; } else if (e.target !== barra) pedir();
  }, { capture: true, passive: true });
  addEventListener("resize", pedir);
  new MutationObserver(pedir).observe($("#app"), { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
  document.body.append(barra);
}
if (typeof module !== "undefined") module.exports = { psSemJustificativa };
