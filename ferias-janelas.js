// ADMINISTRAÇÃO › FÉRIAS E BAIXADA: ficha da pessoa e janelas de marcar, conferir e corrigir. Usa ferias.js (contas) e ferias-tela.js (painel).
function fbJanela(titulo, ...corpo) {
  const d = h("dialog", { className: "pergunta fbdlg" }, h("b", { className: "fbtit" }, titulo), ...corpo), fechar = () => { d.close(); d.remove(); };
  d.setAttribute("aria-label", titulo); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return fechar;
}
// grava e recarrega do servidor; o erro aparece dentro da janela, que continua aberta
async function fbGravar(erro, botao, fn, ok, fechar) {
  botao.disabled = true; erro.textContent = "";
  try { await fn(); } catch (x) { erro.textContent = x.message; botao.disabled = false; return; }
  fechar(); await fbAbrir(); aviso(ok);
}
const fbErro = () => h("div", { className: "lgerro", role: "alert" });
const fbExtra = (p, muda) => ({ contarDesde: "", faltas: {}, baixada: false, baixadaCada: null, baixadaDias: null, ...(fbDados.extras[p.nome] || {}), ...muda, nome: p.nome });
async function fbCarimbo(a, campo) {
  try { await api("marcarFerias", a.id, campo, hoje); await fbAbrir(); aviso(campo === "aviso_em" ? "Aviso marcado como entregue hoje." : "Pagamento marcado hoje."); } catch (x) { aviso(x.message, true); }
}

// ---- FICHA ----
function fbFicha(p) {
  const trocar = fn => () => { fechar(); fn(); }, conf = p.estado === "CONFERIR";
  const apagar = async a => {
    if (!(await confirmar(`Excluir o registro de ${a.tipo === "FERIAS" ? "férias" : "baixada"} de ${br(a.inicio)}? Não dá para desfazer.`))) return;
    try { await api("excluirAusencia", a.id); fechar(); await fbAbrir(); aviso("Registro excluído."); } catch (x) { aviso(x.message, true); }
  };
  const fechar = fbJanela(p.nome, h("p", { className: "dica" }, [p.funcao, p.equipe, p.adm ? "admissão em " + br(p.adm) : ""].filter(Boolean).join(" · ")),
    h("p", { className: "fbfrase " + FB_COR[p.estado] }, fbSelo(p.estado), " ", fbFrase(p)),
    ...(p.estado === "SEM_DATA" ? [fbBotao("Preencher a admissão", trocar(() => fbIrAdmissao(p)), "")] : []), ...(conf ? [fbBotao("Dizer quais férias já foram tiradas", trocar(() => fbConferirAntigas(p)), "")] : []),
    ...(conf ? [] : [...p.periodos].reverse().map(q => fbFichaPeriodo(p, q, trocar, apagar))),
    ...(conf || !p.adm ? [] : [h("p", {}, fbBotao("Férias antigas ou contagem errada? Ajustar", trocar(() => fbConferirAntigas(p)), "cxlink"))]),
    fbFichaBaixada(p, trocar, apagar), h("div", { className: "barra" }, fbBotao("Fechar", () => fechar())));
}
function fbFichaParte(a, apagar) {
  const marca = a.vista ? "veio do Apontamento" : a.tipo === "BAIXADA" ? "" : (a.avisoEm ? "aviso em " + br(a.avisoEm) : "aviso não marcado") + " · " + (a.pagoEm ? "pago em " + br(a.pagoEm) : "pagamento não marcado");
  return h("li", {}, h("span", {}, `${br(a.inicio)} a ${br(fbFim(a))} · ${fbPlural(a.dias, "dia", "dias")}${a.abono ? " + " + a.abono + " vendidos" : ""}`, h("small", {}, marca)), ...(a.vista ? [] : [fbBotao("Excluir", () => apagar(a))]));
}
function fbFichaPeriodo(p, q, trocar, apagar) {
  return h("section", { className: "fbper " + FB_COR[q.estado] }, h("div", { className: "fbpertit" }, h("b", {}, `Trabalho de ${br(q.ini)} a ${br(q.fim)}`), fbSelo(q.estado)),
    h("p", {}, q.adquirido ? `Direito a ${q.direito} dias. Tirar entre ${br(fbSoma(q.fim, 1))} e ${br(q.limite)}.` : `Ainda juntando tempo: completa em ${br(q.fim)}.`), ...(q.adquirido ? [fbProgresso(q)] : []),
    h("p", {}, `${fbPlural(q.faltas, "falta", "faltas")} sem justificativa `, fbBotao("Corrigir", trocar(() => fbCorrigirFaltas(p, q)), "cxlink")),
    ...(q.partes.length ? [h("ul", { className: "fbpartes" }, ...q.partes.map(a => fbFichaParte(a, apagar)))] : []),
    ...(q.saldo && q.adquirido ? [fbBotao(q.partes.length ? "Marcar o restante" : "Marcar férias", trocar(() => fbMarcarFerias(p, q)), "")] : []));
}
function fbProgresso(q) {
  const i = h("i"); i.style.width = (q.direito ? Math.min(100, q.usados / q.direito * 100) : 100) + "%";
  return h("div", { className: "fbprog" }, h("div", {}, i), h("small", {}, q.direito ? `${q.usados} de ${q.direito} dias usados` : "Sem direito neste período (mais de 32 faltas)"));
}
function fbFichaBaixada(p, trocar, apagar) {
  const b = p.baixada, lista = p.ausencias.filter(a => a.tipo === "BAIXADA").sort((x, y) => y.inicio.localeCompare(x.inicio));
  const texto = !b.tem ? "Esta pessoa não está marcada como tendo direito a baixada." : b.estado === "SEM_REGRA" ? "Falta definir de quantos em quantos dias."
    : `A cada ${b.cada} dias, ${fbPlural(b.dias, "dia", "dias")} em casa.` + (b.proxima ? ` Próxima: ${br(b.proxima)}.` : " Informe a última para calcular a próxima.");
  return h("section", { className: "fbper neutro" }, h("div", { className: "fbpertit" }, h("b", {}, "Baixada"), ...(b.tem ? [fbSelo(b.estado)] : [])), h("p", {}, texto),
    ...(lista.length ? [h("ul", { className: "fbpartes" }, ...lista.map(a => fbFichaParte(a, apagar)))] : []),
    h("div", { className: "barra" }, ...(b.tem ? [fbBotao("Marcar ou informar baixada", trocar(() => fbMarcarBaixada(p)), "")] : []), fbBotao(b.tem ? "Alterar direito" : "Tem direito a baixada", trocar(() => fbDireitoBaixada(p)))));
}

// ---- MARCAR FÉRIAS: confere a lei enquanto a pessoa escolhe ----
function fbAtalhos(q, usar) { // jeitos comuns de tirar o saldo
  const vender = Math.floor(q.direito / 3) - q.partes.reduce((s, a) => s + a.abono, 0), r = [[`Tudo: ${q.saldo} dias`, q.saldo, 0]];
  if (vender > 0 && q.saldo - vender >= FB_MIN_MAIOR) r.push([`${q.saldo - vender} dias + vender ${vender}`, q.saldo - vender, vender]);
  if (q.saldo >= 2 * FB_MIN_MAIOR) r.push([`Dividir: ${Math.ceil(q.saldo / 2)} dias agora`, Math.ceil(q.saldo / 2), 0]);
  return r.map(([t, d, v]) => fbBotao(t, () => usar(d, v)));
}
function fbResultado(p, q, pedido, usarData) { // [elementos, pode salvar]
  const r = fbConferir(pedido, q, p.ausencias.filter(a => !a.vista), hoje), passou = pedido.inicio <= hoje;
  const juntos = p.equipe ? fbGente.filter(x => x.nome !== p.nome && x.equipe === p.equipe && x.ausencias.some(a => fbCruza(a, pedido))).map(x => x.nome) : [];
  const avisos = juntos.length ? [...r.avisos, `Da equipe ${p.equipe} também ${juntos.length === 1 ? "estará" : "estarão"} fora: ${juntos.join(", ")}.`] : r.avisos;
  const datas = [["Começa", pedido.inicio], ["Termina", r.datas.fim], ["Volta a partir de", r.datas.volta], ...(passou ? [] : [["Entregar aviso até", r.datas.avisar], ["Pagar até", r.datas.pagar]])];
  return [[h("dl", {}, ...datas.flatMap(([t, d]) => [h("dt", {}, t), h("dd", {}, fbDiaSem(d))])), ...r.erros.map(t => h("p", { className: "ruim" }, "✗ " + t)),
    ...(r.sugestao ? [fbBotao("Usar " + fbDiaSem(r.sugestao), () => usarData(r.sugestao))] : []), ...avisos.map(t => h("p", { className: "atento" }, "! " + t)),
    ...(r.erros.length || avisos.length ? [] : [h("p", { className: "bom" }, "✓ Dentro das regras da CLT.")])], !r.erros.length];
}
function fbMarcarFerias(p, q, visto) {
  if (p.estado === "CONFERIR" || !q) return fbConferirAntigas(p);
  const abertos = p.periodos.filter(x => x.saldo), sel = h("select", {}, ...abertos.map(x => h("option", { value: x.ini }, `${br(x.ini)} a ${br(x.fim)} (${x.saldo} dias)`))); sel.value = q.ini;
  const atual = () => abertos.find(x => x.ini === sel.value) || q;
  const inicio = h("input", { type: "date", required: true, value: visto ? visto.inicio : fbInicioBom(fbSoma(hoje, FB_AVISO + 1)) });
  const dias = h("input", { type: "number", min: 1, max: 30, required: true, value: visto ? Math.min(visto.dias, q.saldo) || 1 : q.saldo }), abono = h("input", { type: "number", min: 0, max: 10, value: 0 });
  const atalhos = h("div", { className: "fbatalhos" }), res = h("div", { className: "fbres", role: "status" }), erro = fbErro(), salvar = h("button", {}, visto ? "Registrar" : "Marcar férias");
  const conferir = () => {
    const n = Number(dias.value), v = Number(abono.value); salvar.disabled = true;
    atalhos.replaceChildren(...fbAtalhos(atual(), (d, x) => { dias.value = d; abono.value = x; conferir(); }));
    if (!inicio.value || !Number.isInteger(n) || n < 1 || !Number.isInteger(v) || v < 0) return res.replaceChildren(h("p", {}, "Preencha a data e os dias."));
    const [els, pode] = fbResultado(p, atual(), { inicio: inicio.value, dias: n, abono: v }, d => { inicio.value = d; conferir(); });
    res.replaceChildren(...els); salvar.disabled = !pode;
  };
  [inicio, dias, abono].forEach(e => { e.oninput = conferir; }); sel.onchange = () => { dias.value = atual().saldo; abono.value = 0; conferir(); };
  const f = h("form", {}, h("label", {}, "Referente ao trabalho de ", sel), h("div", { className: "lgcampos" }, h("label", {}, "Primeiro dia ", inicio), h("label", {}, "Dias de descanso ", dias), h("label", {}, "Dias vendidos ", abono)), atalhos, res, erro, h("div", { className: "barra fim" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => { e.preventDefault(); fbGravar(erro, salvar, () => api("registrarAusencia", { nome: p.nome, tipo: "FERIAS", inicio: inicio.value, dias: Number(dias.value), abono: Number(abono.value), periodo: atual().ini }), "Férias de " + p.nome + " registradas.", fechar); };
  const fechar = fbJanela("Férias de " + p.nome, ...(visto ? [h("p", { className: "dica" }, "Datas tiradas do Apontamento. Confira, porque as férias podem ter começado antes do primeiro lançamento.")] : []), f); conferir();
}

// ---- MARCAR BAIXADA ----
function fbMarcarBaixada(p) {
  const b = p.baixada, inf = b.estado === "CONFERIR", inicio = h("input", { type: "date", required: true, value: inf ? "" : b.proxima > hoje ? b.proxima : hoje }), dias = h("input", { type: "number", min: 1, max: 60, required: true, value: b.dias || "" });
  const erro = fbErro(), salvar = h("button", {}, "Salvar"), res = h("p", { className: "dica", role: "status" });
  const volta = () => { res.textContent = inicio.value && Number(dias.value) > 0 ? "Volta a partir de " + fbDiaSem(fbUtil(fbSoma(inicio.value, Number(dias.value)))) + "." : ""; }; inicio.oninput = dias.oninput = volta;
  const f = h("form", {}, h("p", { className: "dica" }, inf ? "Informe quando foi a última baixada, mesmo que já tenha passado." : "Pode ser uma data futura (programar) ou uma que já aconteceu."), h("div", { className: "lgcampos" }, h("label", {}, "Primeiro dia em casa ", inicio), h("label", {}, "Quantos dias ", dias)), res, erro, h("div", { className: "barra" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => {
    e.preventDefault(); const novo = { inicio: inicio.value, dias: Number(dias.value) };
    if (p.ausencias.some(a => !a.vista && fbCruza(a, novo))) { erro.textContent = "Já existe férias ou baixada registrada nessas datas."; return; }
    fbGravar(erro, salvar, () => api("registrarAusencia", { nome: p.nome, tipo: "BAIXADA", ...novo }), "Baixada de " + p.nome + " registrada.", fechar);
  };
  const fechar = fbJanela("Baixada de " + p.nome, f); volta();
}

// ---- FALTAS DO PERÍODO ----
function fbCorrigirFaltas(p, q) {
  const n = h("input", { type: "number", min: 0, max: 366, required: true, value: q.faltas }), erro = fbErro(), salvar = h("button", {}, "Salvar"), res = h("p", { role: "status" });
  const ver = () => { const d = fbDireito(Number(n.value)); res.textContent = d ? `Com ${fbPlural(Number(n.value), "falta", "faltas")}: direito a ${d} dias.` : "Com mais de 32 faltas a pessoa perde as férias deste período."; }; n.oninput = ver;
  const origem = `O Apontamento mostra ${fbPlural(q.contadas, "falta", "faltas")} neste período` + (fbDados.apontaDesde > q.ini ? `, mas ele só começou em ${br(fbDados.apontaDesde)}. Some as faltas anteriores.` : ".") + " Faltas abonadas não contam.";
  const f = h("form", {}, h("p", { className: "dica" }, origem), h("label", {}, "Faltas sem justificativa ", n), res, erro, h("div", { className: "barra" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => { e.preventDefault(); const x = fbExtra(p, {}); fbGravar(erro, salvar, () => api("salvarFeriasPessoas", [{ ...x, faltas: { ...x.faltas, [q.ini]: Number(n.value) } }]), "Faltas corrigidas.", fechar); };
  const fechar = fbJanela("Faltas de " + p.nome, h("p", {}, `Período de ${br(q.ini)} a ${br(q.fim)}`), f); ver();
}

// ---- FÉRIAS ANTIGAS: todas as pendentes de uma vez, ou uma pessoa só ----
function fbLinhaAntiga(p) {
  const ps = fbPeriodos(p.adm, hoje, [], () => 0), agora = ps[ps.length - 1], devidos = ps.filter(q => q.adquirido).reverse(), antes = p.extra.contarDesde || "";
  const sel = h("select", { ariaLabel: "Férias de " + p.nome }, h("option", { value: "" }, "Escolha…"), h("option", { value: agora.ini }, "Já tirou todas"),
    ...devidos.map((q, i) => h("option", { value: q.ini }, i ? `Deve ${i + 1} férias, desde ${br(q.ini)}` : `Deve só as últimas (${br(q.ini)} a ${br(q.fim)})`)), h("option", { value: "OUTRA" }, "Contar a partir de outra data…"));
  const outra = h("input", { type: "date", hidden: true, ariaLabel: "Contar a partir de", min: p.adm, max: hoje });
  if (antes) { const tem = [...sel.options].some(o => o.value === antes); sel.value = tem ? antes : "OUTRA"; outra.value = tem ? "" : antes; outra.hidden = tem; }
  sel.onchange = () => { outra.hidden = sel.value !== "OUTRA"; };
  return { p, valor: () => (sel.value === "OUTRA" ? outra.value : sel.value), el: h("li", {}, h("div", {}, h("b", {}, p.nome), h("small", {}, "admissão em " + br(p.adm))), h("div", {}, sel, outra)) };
}
function fbConferirAntigas(so) {
  const linhas = (so ? [so] : fbGente.filter(p => p.estado === "CONFERIR")).map(fbLinhaAntiga), erro = fbErro(), salvar = h("button", {}, "Salvar");
  const f = h("form", {}, h("p", {}, "Diga o que ainda falta tirar. Se a pessoa tirou só uma parte das últimas férias, escolha “Deve só as últimas” e depois registre na ficha dela a parte já tirada."), ...(so ? [] : [h("p", { className: "dica" }, "Pode salvar aos poucos: quem ficar sem resposta continua na lista.")]),
    h("ul", { className: "fbconf" }, ...linhas.map(l => l.el)), erro, h("div", { className: "barra fim" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => {
    e.preventDefault(); const feitas = linhas.filter(l => l.valor());
    if (!feitas.length) { erro.textContent = "Escolha a resposta de pelo menos uma pessoa."; return; }
    if (feitas.some(l => l.valor() > hoje || l.valor() < l.p.adm)) { erro.textContent = "A data precisa estar entre a admissão e hoje."; return; }
    fbGravar(erro, salvar, () => api("salvarFeriasPessoas", feitas.map(l => fbExtra(l.p, { contarDesde: l.valor() }))), fbPlural(feitas.length, "pessoa conferida.", "pessoas conferidas."), fechar);
  };
  const fechar = fbJanela(so ? "Férias antigas de " + so.nome : "Conferir férias antigas", f);
}

// ---- BAIXADA: regra da empresa e quem tem direito ----
function fbRegraBaixada() {
  const r = fbDados.regra, cada = h("input", { type: "number", min: 7, max: 365, required: true, value: r.cada || "", placeholder: "Ex.: 90" }), dias = h("input", { type: "number", min: 1, max: 60, required: true, value: r.dias || "", placeholder: "Ex.: 5" });
  const erro = fbErro(), salvar = h("button", {}, "Salvar"), usou = p => p.ausencias.some(a => a.tipo === "BAIXADA");
  const itens = fbGente.map(p => ({ p, c: h("input", { type: "checkbox", checked: p.baixada.tem || (!r.cada && usou(p)) }) })); // na primeira vez, sugere quem já teve baixada lançada
  const els = itens.map(i => h("label", {}, i.c, h("span", {}, i.p.nome, ...(usou(i.p) ? [h("small", {}, "já teve baixada")] : []))));
  const busca = h("input", { type: "search", placeholder: "Buscar nome", ariaLabel: "Buscar nome", autocomplete: "off" }); busca.oninput = () => els.forEach((e, i) => { e.hidden = !semAcento(itens[i].p.nome).includes(semAcento(busca.value.trim())); });
  const f = h("form", {}, h("p", { className: "dica" }, "Copie da convenção coletiva ou do acordo da empresa. Se a empresa tem regra própria em Cadastro › Empresas do grupo, vale a dela. Quem tem um combinado diferente pode ser ajustado na ficha."), h("div", { className: "lgcampos" }, h("label", {}, "A cada quantos dias ", cada), h("label", {}, "Quantos dias em casa ", dias)),
    h("b", {}, "Quem tem direito"), busca, h("div", { className: "fbquem" }, ...els), erro, h("div", { className: "barra fim" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => {
    e.preventDefault(); const mudou = itens.filter(i => i.c.checked !== i.p.baixada.tem).map(i => fbExtra(i.p, { baixada: i.c.checked }));
    fbGravar(erro, salvar, async () => { await api("salvarFeriasRegra", Number(cada.value), Number(dias.value)); if (mudou.length) await api("salvarFeriasPessoas", mudou); }, "Regra da baixada salva.", fechar);
  };
  const fechar = fbJanela("Regra da baixada", f);
}
function fbDireitoBaixada(p) {
  const x = fbExtra(p, {}), r = egRegraBaixada(p.empresa, fbDados.regra), erro = fbErro(), salvar = h("button", {}, "Salvar"), tem = h("input", { type: "checkbox", checked: true });
  const cada = h("input", { type: "number", min: 7, max: 365, value: x.baixadaCada || "", placeholder: r.cada ? "geral: " + r.cada : "" }), dias = h("input", { type: "number", min: 1, max: 60, value: x.baixadaDias || "", placeholder: r.dias ? "geral: " + r.dias : "" });
  const f = h("form", {}, h("div", { className: "lgcampos" }, h("label", { className: "chk cheio" }, tem, "Tem direito a baixada"), h("label", {}, "A cada quantos dias ", cada), h("label", {}, "Quantos dias em casa ", dias)), h("p", { className: "dica" }, "Deixe os números em branco para seguir a regra geral."), erro, h("div", { className: "barra" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => { e.preventDefault(); fbGravar(erro, salvar, () => api("salvarFeriasPessoas", [{ ...x, baixada: tem.checked, baixadaCada: Number(cada.value) || null, baixadaDias: Number(dias.value) || null }]), "Direito a baixada salvo.", fechar); };
  const fechar = fbJanela("Baixada de " + p.nome, f);
}

// ---- histórico que ficou com o nome antigo de alguém renomeado no cadastro ----
function fbPassar(de) {
  const sel = h("select", { required: true, ariaLabel: "Nome atual" }, h("option", { value: "" }, "Escolha o nome atual…"), ...fbDados.pessoas.map(p => h("option", { value: p.nome }, p.nome))), erro = fbErro(), salvar = h("button", {}, "Passar histórico");
  const f = h("form", {}, h("label", {}, `O histórico de ${de} pertence a `, sel), erro, h("div", { className: "barra" }, salvar, fbBotao("Cancelar", () => fechar())));
  f.onsubmit = e => {
    e.preventDefault(); const antigo = fbDados.extras[de], novo = sel.value;
    fbGravar(erro, salvar, async () => { if (antigo && !fbDados.extras[novo]) await api("salvarFeriasPessoas", [{ ...antigo, nome: novo }]); await api("passarFerias", de, novo); }, "Histórico passado para " + novo + ".", fechar);
  };
  const fechar = fbJanela("Histórico sem pessoa", f);
}
