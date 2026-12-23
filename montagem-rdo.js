// MONTAGEM · RDO de campo: a lista de blocos do dia, a navegação entre as etapas e a conferência com assinatura.
// O RDO aberto é mtRdoD (index.html); abrir, salvar, copiar e imprimir também ficam lá.
let rdoEtapa = "", rdoVistos = new Set(), rdoSalvoEm = "", rdoComToque = false;
const rdoLargo = matchMedia("(min-width:1000px)");
const rdoLer = () => soVer() || !mtRdoD || mtSoConsulta(mtRdoD.obra);
const RDO_CONTEUDO = ["frente", "empresa", "responsavel", "climaManha", "climaTarde", "horarioPadrao", "pessoas", "pecas", "equipamentos", "atividades", "ocorrencias", "pendencias", "fotos", "observacoesGerais", "semParada"];

// ---- estado ----
// RDO que acabou de chegar (aberto): começa a contar o que já foi visto
function rdoComecar(r) {
  rdoVistos = new Set(r.existe ? RDO_BLOCOS.map(b => b.id) : []); rdoSalvoEm = ""; rdoPreparar(r);
}
// _digitada: hora parada escrita direto na máquina (RDO antigo) continua valendo enquanto ela não entrar numa parada. Não é gravada.
function rdoPreparar(r) {
  const emParada = new Set(r.ocorrencias.flatMap(o => (o.maquinas || []).map(mpChaveMaq)));
  r.equipamentos.forEach(e => { if (!emParada.has(mpChaveMaq(e))) e._digitada = e.horasParadas; });
}
function rdoAcertarMaquinas(r) {
  const { maq } = mpApropriar(r);
  r.equipamentos.forEach(e => { e.horasParadas = rdoNaParada(e) ? Math.round((maq[mpChaveMaq(e)] || 0) / 60 * 100) / 100 : e._digitada ?? 0; if (e.trabAuto) e.horasTrab = mpHorasMaquina(e); });
}
function rdoMudou() {
  mtRdoSujo = true; if (rdoComToque) { $("#flutuante").replaceChildren(); rdoComToque = false; } // um Desfazer antigo apagaria o que veio depois
  if (!history.state?.rdo) history.pushState({ rdo: "lista" }, "");
}
const rdoAvisa = t => flutuar(t, "", "", null, 5000);
function rdoComDesfazer(txt, fn) {
  const r = mtRdoD, antes = rdoClone(Object.fromEntries(RDO_CONTEUDO.map(k => [k, r[k]])));
  fn(); rdoMudou(); mtRdoDesenhar();
  flutuar(txt, "", "Desfazer", () => { if (mtRdoD !== r) return; rdoComToque = false; Object.assign(r, antes); rdoMudou(); mtRdoDesenhar(); }, 8000); rdoComToque = true;
}
const rdoTotais = r => { const ap = mpApropriar(r); return { ...mtRdoResumo(r), lista: r.pessoas.length, ap, heMin: rdoSoma(r.pessoas, p => mpMin(p.horasExtra)) }; };

// ---- blocos do dia ----
const RDO_BLOCOS = [
  { id: "tempo", nome: "Tempo", icone: "sol", visto: true, pergunta: "Como estava o tempo?", tela: re => rdoTelaTempo(re), tem: () => false, texto: r => (r.climaManha === r.climaTarde ? `${r.climaManha} o dia todo` : `${r.climaManha}, depois ${String(r.climaTarde || "").toLowerCase()}`) },
  { id: "equipe", nome: "Equipe", icone: "gente", obrig: true, pergunta: "Quem veio hoje?", tela: () => rdoTelaEquipe(), tem: r => r.pessoas.length > 0, texto: (r, t) => { const f = t.lista - t.pessoas; return t.lista ? [rdoPlural(t.pessoas, "veio", "vieram"), f && rdoPlural(f, "faltou", "faltaram"), t.heMin && mpTempo(t.heMin) + " extra"].filter(Boolean).join(" · ") : "Quem veio hoje?"; } },
  { id: "maquinas", nome: "Máquinas", icone: "guindaste", pergunta: "Que máquinas trabalharam?", tela: () => rdoTelaMaquinas(), tem: r => r.equipamentos.length > 0, texto: r => r.equipamentos.map(rdoNomeMaq).join(", ") || (rdoVistos.has("maquinas") ? "Nenhuma hoje" : "Guindaste, munck…") },
  { id: "pecas", nome: "Peças", icone: "peca", pergunta: "O que foi feito com as peças?", tela: () => rdoTelaPecas(), tem: r => r.pecas.length > 0, texto: r => rdoTextoPecas(r) },
  { id: "paradas", nome: "Paradas", icone: "pare", visto: true, pergunta: "Parou gente ou máquina?", tela: () => rdoTelaParadas(), tem: r => r.ocorrencias.length > 0,
    texto: (r, t) => (rdoAberta() ? "Parado desde " + rdoAberta().inicio : t.ocor ? [t.ap.hh && mpTempo(t.ap.hh) + " de gente", t.ap.hm && mpTempo(t.ap.hm) + " de máquina"].filter(Boolean).join(" · ") || rdoPlural(t.ocor, "problema registrado", "problemas registrados") : r.semParada ? "Nada parou" : r.existe ? "Nenhuma anotada" : "O serviço parou?") },
  { id: "servicos", nome: "Serviços feitos", icone: "martelo", pergunta: "O que a equipe fez?", tela: () => rdoTelaServicos(), tem: r => r.atividades.length > 0, texto: r => r.atividades.map(a => a.descricao || a.frente).join(", ") || (rdoVistos.has("servicos") ? "Nenhum hoje" : "O que a equipe fez") },
  { id: "amanha", nome: "Para amanhã", icone: "amanha", livre: true, pergunta: "O que fica para amanhã?", tela: () => rdoTelaAmanha(), tem: r => r.pendencias.length > 0, texto: r => r.pendencias.map(p => p.atividade || p.responsavel).join(", ") || "O que falta fazer" },
  { id: "fotos", nome: "Fotos", icone: "foto", livre: true, pergunta: "Fotos do dia", tela: re => rdoTelaFotos(re), tem: r => rdoNFotos(r) > 0 || Object.values(r.fotos).some(Boolean), texto: r => { const n = rdoNFotos(r); return n ? rdoPlural(n, "foto", "fotos") : r.fotos.enviados ? "Enviadas no grupo" : r.fotos.pendentes ? "Falta mandar" : r.fotos.naoSeAplica ? "Hoje não precisa" : `Até ${MF_MAX} fotos`; } },
];
const rdoNFotos = r => (r.fotosOcorrencias[MF_OC] || []).length;
function rdoTextoPecas(r) {
  const c = (e, um, v) => { const n = r.pecas.filter(p => (p.marcas || []).includes(e)).length; return n && rdoPlural(n, um, v); }, ruins = r.pecas.filter(rdoProblema).length, antigas = rdoSoma(r.pecas.filter(p => !p.marcas), p => p.qtd);
  return [c("Recebida", "chegou", "chegaram"), c("Montada", "montada", "montadas"), c("Solidarizada", "solidarizada", "solidarizadas"), c("Acabamento", "com acabamento", "com acabamento"), ruins && ruins + " com problema", (n => n && n + " com reforço")(r.pecas.filter(mpRefMarca).length), antigas && rdoPlural(antigas, "montada", "montadas")].filter(Boolean).join(" · ")
    || (r.pecas.length ? rdoPlural(r.pecas.length, "peça", "peças") : rdoVistos.has("pecas") ? "Nenhuma hoje" : "O que chegou e montou");
}
function rdoSituacao(b) {
  const r = mtRdoD;
  if (b.id === "paradas" && rdoAberta()) return ["ruim", "Parado", null];
  if (b.tem(r)) return ["ok", "Pronto", "ok"];
  if (b.id === "paradas") return r.semParada ? ["ok", "Pronto", "ok"] : r.existe ? ["", "Nada hoje", null] : ["falta", "Falta", null];
  if (rdoVistos.has(b.id) && !b.obrig) return b.visto ? ["ok", "Pronto", "ok"] : ["", "Nada hoje", null];
  return b.livre ? ["", "Se quiser", null] : ["falta", b.id === "tempo" ? "Confira" : "Falta", null];
}
const rdoFaltando = () => RDO_BLOCOS.filter(b => ["falta", "ruim"].includes(rdoSituacao(b)[0]));
const rdoSinal = b => { const [c, t, i] = rdoSituacao(b); return rdoH("span", { className: "rdo-sit " + c }, i && rdoIco(i), t); };

// ---- navegação: o Voltar do celular volta da etapa para a lista e só sai do RDO depois de avisar ----
// Histórico: {rdo:"lista"} segura a saída; {rdo:"passo"} é a etapa aberta. Ligado ao popstate no index.html.
function rdoIr(id) {
  if (id === rdoEtapa) return mtRdoDesenhar();
  if (!id && history.state?.rdo === "passo") return history.back(); // o popstate desenha a lista
  if (id && !history.state?.rdo) history.pushState({ rdo: "lista" }, "");
  if (id && history.state.rdo === "lista") history.pushState({ rdo: "passo" }, "");
  rdoMostrar(id);
}
function rdoMostrar(id) {
  if (id && !["conferir", "paradas"].includes(id)) rdoVistos.add(id); // passou pelo bloco: conferido. Paradas exige resposta.
  rdoEtapa = id; mtRdoDesenhar();
  scrollTo(0, 0); if (id) $("#mtrdo .rdo-q")?.focus({ preventScroll: true });
}
async function rdoVoltar() {
  if (!$("#mtrdo").offsetParent) { rdoEtapa = ""; return history.back(); } // outra tela: as marcas do RDO não seguram a saída
  const d = [...document.querySelectorAll("dialog[open]")].at(-1);
  if (d) { history.pushState({ rdo: rdoEtapa ? "passo" : "lista" }, ""); return janelaFecharComoEsc(d); }
  if (rdoEtapa) return rdoMostrar("");
  if (history.state?.rdo) return;
  if (!mtRdoSujo) return history.back();
  if (await confirmar("Tem mudança que não foi salva. Sair sem salvar?")) { mtRdoSujo = false; trocarModulo("inicio"); } else history.pushState({ rdo: "lista" }, "");
}

// ---- conferir e assinar ----
function rdoTelaConferir() {
  const r = mtRdoD, ro = rdoLer(), t = rdoTotais(r), a = r.assinaturaCliente, aberta = rdoAberta(), falta = rdoFaltando(), cx = (v, n) => h("div", {}, h("b", {}, String(v)), n), digitou = () => { rdoMudou(); $("#mtrdo .rdo-salvo").replaceWith(rdoPilula()); };
  const resumo = `Confirmo o RDO da Montagem de ${r.obra}, ${br(r.data)}: ${rdoPlural(t.pessoas, "pessoa", "pessoas")}, ${rdoPlural(t.pecas, "peça montada", "peças montadas")}, ${mpTempo(t.ap.hh)} de homem parado e ${mpTempo(t.ap.hm)} de máquina parada.`;
  const ass = asBloco(a, { ro, mudou: digitou, resumo,
    assinar: async img => { Object.assign(a, { img, em: new Date().toISOString() }); r.asNova = true; if (await mtRdoSalvar()) rdoJanelaSalvo(); },
    apagar: () => { delete a.img; delete a.em; rdoMudou(); mtRdoDesenhar(); rdoAvisa("Assinatura apagada. Salve o RDO ou peça para o cliente assinar de novo."); } });
  if (aberta && !a.img && !ro) ass.querySelectorAll("button").forEach(b => { b.disabled = true; });
  return [aberta && rdoAtalhoParada(), h("div", { className: "rdo-numeros" }, cx(t.pessoas, "vieram"), cx(mpTempo(t.heMin), "hora extra"), cx(t.equip, "máquinas"), cx(t.pecas, "montadas"), cx(fmtM3(t.volume, 2), "m³ montados"), cx(t.ocor, "ocorrências"), cx(mpTempo(t.ap.par), "parado no relógio"), cx(mpTempo(t.ap.hh), "homem parado"), cx(mpTempo(t.ap.hm), "máquina parada")),
    falta.length > 0 && !ro && rdoFaixa("Ainda falta: " + falta.map(b => b.nome.toLowerCase()).join(", "), "Dá para salvar assim e completar depois.", null),
    h("ul", { className: "rdo-resumo rdo-cel" }, ...RDO_BLOCOS.map(b => h("li", {}, h("button", { type: "button", className: "rdo-item", "data-ver": "1", onclick: () => rdoIr(b.id) }, rdoIco(b.icone), h("span", {}, h("b", {}, b.nome), h("small", {}, b.texto(r, t))), rdoSinal(b))))),
    ...(t.ap.hh || t.ap.hm ? [rdoSub("Horas paradas do dia"), ...rdoHorasDoDia()] : []),
    h("label", { className: "rdo-campo" }, "Observação do dia (se quiser)", h("textarea", { maxLength: 500, value: r.observacoesGerais || "", oninput: e => { r.observacoesGerais = e.target.value; digitou(); } })),
    rdoSub("Assinatura do cliente"), aberta && !a.img && !ro && rdoFaixa("Para assinar, falta fechar a parada.", `Ela começou às ${aberta.inicio} e está sem a hora da volta. Toque em Voltou.`, null), ass];
}
function rdoJanelaSalvo() {
  const r = mtRdoD, d = rdoJanela("RDO salvo", () => [rdoVazio("ok", `${r.obra} · ${br(r.data)}`, r.assinaturaCliente.img ? "Assinado por " + r.assinaturaCliente.nome : offTexto("Tudo guardado."))],
    [rdoBt("rdo-bt s", "Imprimir", mtRdoImprimir, "imprimir"), rdoBt("rdo-bt", "Fechar", () => { d.close(); rdoIr(""); })]);
}

// ---- dados da obra e mais opções ----
function rdoFichaObra() {
  const r = mtRdoD, { frente, responsavel, empresa } = r;
  rdoFicha({ titulo: "Dados da obra", obj: { frente, responsavel, empresa }, guardar: o => Object.assign(r, o), corpo: o => {
    const emp = rdoCampo("Empresa / contratante", o, "empresa", { maxLength: 80 }); egComNomes(emp.querySelector("input"));
    return [rdoCampo("Frente ou local", o, "frente", { maxLength: 120, placeholder: "Ex.: Galpão B · Eixos 1 a 6" }), rdoCampo("Responsável", o, "responsavel", { maxLength: 120 }), emp];
  } });
}
function rdoMenu() {
  const it = (ic, t, fn) => rdoBt("rdo-bt s cheio", t, () => { d.close(); fn(); }, ic, { "data-ver": "1", style: "justify-content:flex-start;margin-bottom:8px" });
  const d = rdoJanela("Mais opções", () => [it("olho", "Ver como fica impresso", mtRdoVer), it("imprimir", "Imprimir ou gerar PDF", mtRdoImprimir), !rdoLer() && it("repete", "Copiar o dia anterior", mtRdoCopiar)]);
}

// ---- desenho da tela ----
const rdoPilula = () => h("span", { className: "rdo-salvo" + (mtRdoSujo ? " nao" : "") }, mtRdoSujo ? "Não salvo" : rdoSalvoEm ? "Salvo " + rdoSalvoEm : mtRdoD.existe ? "Salvo" : "Novo");
function rdoLado(t) {
  const r = mtRdoD, obrig = RDO_BLOCOS.filter(b => !b.livre), prontos = obrig.length - rdoFaltando().length;
  return [rdoH("button", { type: "button", className: "rdo-obra", "data-ver": "1", onclick: rdoFichaObra }, rdoIco("obra"), h("span", {}, h("b", {}, r.frente || "Frente ou local"), h("small", {}, [r.responsavel, r.empresa].filter(Boolean).join(" · ") || "Dados da obra")), rdoIco("dir")),
    !r.existe && !r.pessoas.length && rdoH("button", { type: "button", className: "rdo-ontem rdo-edita", onclick: mtRdoCopiar }, rdoIco("repete"), h("span", {}, h("b", {}, "Começar igual ao dia anterior"), h("small", {}, "Equipe, máquinas e pendências"))),
    rdoAtalhoParada(), h("div", { className: "rdo-andamento", style: `--p:${prontos / obrig.length * 100}%` }, `${prontos} de ${obrig.length} prontos`, h("i", { "aria-hidden": "true" })),
    h("ul", { className: "rdo-blocos" }, ...RDO_BLOCOS.map(b => h("li", {}, h("button", { type: "button", className: "rdo-bloco", "data-ver": "1", "aria-current": b.id === (rdoEtapa || (rdoLargo.matches ? "tempo" : "")), onclick: () => rdoIr(b.id) }, h("span", { className: "ic" }, rdoIco(b.icone)), h("span", { className: "t" }, h("b", {}, b.nome), h("small", {}, b.texto(r, t))), rdoSinal(b)))))];
}
function rdoAtualizaLado() {
  const l = $("#mtrdo .rdo-lado"); if (!l || !mtRdoD) return;
  l.replaceChildren(...rdoLado(rdoTotais(mtRdoD)).filter(Boolean)); if (rdoLer()) rdoTravar(l);
}
function mtRdoDesenhar() {
  const r = mtRdoD, tela = $("#mtrdo"); if (!r) return;
  rdoAcertarMaquinas(r);
  const t = rdoTotais(r), ro = rdoLer(), id = rdoEtapa || (rdoLargo.matches ? "tempo" : ""), i = RDO_BLOCOS.findIndex(b => b.id === id), b = RDO_BLOCOS[i], prox = RDO_BLOCOS[i + 1], dentro = rdoEtapa && !rdoLargo.matches, f = rdoFaltando()[0];
  tela.classList.toggle("rdo-em-passo", !!rdoEtapa); tela.classList.toggle("rdo-ro", ro);
  const seguir = (txt, destino) => rdoH("button", { type: "button", className: "rdo-bt vai", "data-ver": "1", onclick: () => rdoIr(destino) }, txt, rdoIco("dir"));
  const vai = id === "conferir" ? rdoBt("rdo-bt vai rdo-edita", "Salvar RDO", async () => { if (await mtRdoSalvar()) rdoJanelaSalvo(); }, "disquete") : id ? seguir(prox ? "Próximo: " + prox.nome : "Conferir", prox ? prox.id : "conferir")
    : f && !ro ? seguir(`${t.lista || rdoVistos.size ? "Continuar" : "Começar"}: ${f.nome}`, f.id) : seguir(ro ? "Ver o resumo" : "Conferir e assinar", "conferir");
  const topo = rdoH("div", { className: "rdo-topo" }, rdoEtapa && rdoBt("rdo-bic rdo-cel", "", () => rdoIr(""), "esq", { "data-ver": "1", "aria-label": "Voltar para a lista" }),
    h("div", {}, dentro ? (b ? b.nome : "Conferir") : "RDO de Montagem", h("small", {}, dentro ? (b ? `${i + 1} de ${RDO_BLOCOS.length}` : "Última etapa") + ` · ${br(r.data).slice(0, 5)} · ${r.obra}` : `${r.obra} · ${br(r.data)}`)), rdoPilula(), rdoBt("rdo-bic", "", rdoMenu, "pontos", { "data-ver": "1", "aria-label": "Mais opções" }));
  const corpo = $("#mtrdo_corpo");
  rdoComFoco(corpo, () => corpo.replaceChildren(topo, ...(ro ? [h("div", { className: "rdo-aviso" }, rdoIco("olho"), mtSoConsulta(r.obra) ? "Obra sem montagem no contrato: só para consulta." : "Você só pode ver este RDO.")] : []),
    h("div", { className: "rdo-casca" }, rdoH("div", { className: "rdo-lado", role: "navigation", "aria-label": "Partes do RDO" }, rdoLado(t)), rdoH("div", { className: "rdo-passo" }, id && h("h2", { className: "rdo-q", tabIndex: -1 }, b ? b.pergunta : "Confira antes de fechar"), id && (b ? b.tela(mtRdoDesenhar) : rdoTelaConferir()))),
    h("div", { className: "rdo-rodape" }, rdoH("div", {}, id !== "conferir" && rdoBt("rdo-bt s rdo-edita", "Salvar", () => mtRdoSalvar(), "disquete"), vai))));
  if (ro) rdoTravar(corpo);
}
function rdoSemNada(titulo, texto, botao) { // sem obra ou erro ao abrir
  $("#mtrdo").classList.remove("rdo-em-passo", "rdo-ro");
  $("#mtrdo_corpo").replaceChildren(rdoH("div", { className: "rdo-casca", style: "display:block" }, rdoVazio("obra", titulo, texto), botao));
}
