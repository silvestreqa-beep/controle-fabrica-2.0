// FINANCEIRO › FORNECEDORES: cadastro, regras de retenção e tabela de preços com data de início (reajuste = preço novo com outra data).
// Contas puras no começo (testadas em financeiro.teste.js); tela no fim. Banco: supabase/financeiro.sql. Só ADMIN, FINANCEIRO e ADMINISTRATIVO.

const FIN_CATEGORIAS = { CONCRETO: "Concreto", MATERIAL: "Material", SERVICO: "Serviço", OUTRO: "Outro" };
const FIN_UNIDADES = { M3: "m³", UN: "unidade", KG: "kg", T: "tonelada", H: "hora", VB: "verba", MES: "mês" };

const finCent = v => Math.round((Number(v) || 0) * 100);
// preço que vale no dia: o de data de início mais recente até aquele dia
function finVigente(precos, fornecedorId, produto, dia) {
  return precos.filter(p => p.fornecedorId === fornecedorId && p.produto === produto && p.vigencia <= dia)
    .reduce((m, p) => (!m || p.vigencia > m.vigencia ? p : m), null);
}
// um item por produto: o preço de hoje, o anterior (para mostrar o reajuste) e um preço futuro já lançado
function finProdutos(precos, fornecedorId, dia) {
  const nomes = [...new Set(precos.filter(p => p.fornecedorId === fornecedorId).map(p => p.produto))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return nomes.map(produto => {
    const hist = precos.filter(p => p.fornecedorId === fornecedorId && p.produto === produto).sort((a, b) => (a.vigencia < b.vigencia ? -1 : 1));
    const atual = finVigente(precos, fornecedorId, produto, dia), i = atual ? hist.indexOf(atual) : -1;
    return { produto, atual, anterior: i > 0 ? hist[i - 1] : null, futuro: hist.find(p => p.vigencia > dia) || null, historico: hist, base: atual || hist[hist.length - 1] };
  });
}
const finVariacao = (de, para) => (de > 0 ? Math.round(((para - de) / de) * 1000) / 10 : null); // % com uma casa
// ISS retido: alíquota sobre a parte da nota que é base (ex.: 5% sobre 50% = dedução de material)
const finIss = (nota, f) => Math.round(finCent(nota) * f.issBasePct / 100 * f.issPct / 100) / 100;
const finInss = (nota, f) => Math.round(finCent(nota) * f.inssPct / 100) / 100;
// valor de uma linha de caminhão pela tabela: preço do dia menos o desconto quando o frete é nosso; null se não há preço
function finValorCarga(c, precos, f) {
  const p = finVigente(precos, f.id, c.produto, c.data);
  if (!p) return null;
  const unit = Math.max(0, finCent(p.preco) - (c.frete === "NOSSO" ? finCent(f.descFreteM3) : 0));
  return Math.round(unit * c.volume) / 100;
}
// soma do mês por fornecedor: m³, caminhões, valor e quantas linhas ficaram sem preço
function finMes(cargas, precos, f) {
  const meus = cargas.filter(c => c.fornecedorId === f.id), vals = meus.map(c => finValorCarga(c, precos, f));
  return { volume: Math.round(meus.reduce((s, c) => s + c.volume, 0) * 1000) / 1000, notas: new Set(meus.map(c => c.data + c.nota)).size,
    valor: vals.reduce((s, v) => s + finCent(v), 0) / 100, semPreco: vals.filter(v => v == null).length };
}
const finPct = n => (Number(n) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
function finRegras(f) {
  const r = [f.issPct ? `ISS ${finPct(f.issPct)} sobre ${f.issBasePct < 100 ? finPct(f.issBasePct) + " da nota" : "a nota toda"}` : "sem ISS retido", f.inssPct ? `INSS ${finPct(f.inssPct)}` : "sem INSS retido"];
  if (f.descFreteM3) r.push(`desconto de ${brl(f.descFreteM3)}/m³ quando o frete é nosso`);
  return r.join(" · ");
}

if (typeof module !== "undefined") module.exports = { finVigente, finProdutos, finVariacao, finIss, finInss, finRegras, finValorCarga, finMes };

// ---- tela ----
let finDados = null, finBusca = "", finInativos = false, finCargas = [];
async function finAbrir() {
  const s = $("#finforn");
  if (!finDados) s.replaceChildren(h("p", { className: "dica" }, "Carregando fornecedores…"));
  try {
    const mes = hoje.slice(0, 7);
    [finDados, finCargas] = await Promise.all([api("getFinanceiro"), api("getCargasConcreto", mes + "-01", ccFim(mes)).then(r => r.cargas).catch(() => [])]);
  } catch (x) { s.replaceChildren(h("p", { className: "lgerro" }, x.message || String(x))); return; }
  finDesenhar();
}
function finDesenhar() {
  const s = $("#finforn"), d = finDados;
  if (d.faltaTabela) return s.replaceChildren(h("p", { className: "lgerro" }, "Financeiro ainda não ativado no servidor: rode supabase/financeiro.sql no Supabase."));
  const busca = h("input", { type: "search", placeholder: "🔍 Buscar", "aria-label": "Buscar fornecedor ou produto", value: finBusca });
  busca.oninput = () => { finBusca = busca.value; desenharLista(); };
  const inat = h("input", { type: "checkbox", checked: finInativos, onchange: e => { finInativos = e.target.checked; desenharLista(); } });
  const lista = h("div", { className: "finlista" });
  const desenharLista = () => {
    const t = finBusca.trim().toLowerCase(), qtdInat = d.fornecedores.filter(f => !f.ativo).length;
    const fs = d.fornecedores.filter(f => (finInativos || f.ativo) && (!t || [f.nome, f.razao, ...d.precos.filter(p => p.fornecedorId === f.id).map(p => p.produto + " " + p.codigo)].some(x => x.toLowerCase().includes(t))));
    inat.parentElement.hidden = !qtdInat;
    lista.replaceChildren(...(fs.length ? fs.map(finCartao) : [h("p", { className: "dica" }, d.fornecedores.length ? "Nenhum fornecedor encontrado." : "Nenhum fornecedor cadastrado. Comece pelo + Fornecedor.")]));
  };
  s.replaceChildren(
    h("div", { className: "barra" }, busca, fbBotao("+ Fornecedor", () => finJanelaFornecedor(null), ""), h("label", { className: "chk" }, inat, " Mostrar inativos")),
    h("p", { className: "dica" }, "Preços são confidenciais: só o Financeiro, o Administrativo e o administrador veem esta tela. Reajuste é um preço novo com a data em que passa a valer; o antigo fica no histórico."),
    lista);
  desenharLista();
}
function finCartao(f) {
  const prods = finProdutos(finDados.precos, f.id, hoje);
  const pct = v => (v == null ? "" : ` · ${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR")}% no último reajuste`);
  const tabela = prods.length ? h("ul", { className: "finprecos" }, ...prods.map(p => h("li", {}, h("button", { type: "button", onclick: () => finJanelaHistorico(f, p.produto), "aria-label": "Histórico de preços de " + p.produto },
    h("span", { className: "finprod" }, p.produto, p.base.codigo ? h("small", { className: "fincod" }, " · " + p.base.codigo) : ""),
    h("span", { className: "finval" }, p.atual ? h("b", {}, brl(p.atual.preco) + "/" + FIN_UNIDADES[p.atual.unidade]) : h("b", {}, "começa em " + medBr(p.base.vigencia)),
      h("small", {}, (p.atual ? " desde " + medBr(p.atual.vigencia) : "") + pct(p.atual && p.anterior ? finVariacao(p.anterior.preco, p.atual.preco) : null)),
      p.futuro ? medSelo(brl(p.futuro.preco) + " a partir de " + medBr(p.futuro.vigencia), "alerta") : ""))))) : h("p", { className: "dica" }, "Nenhum preço lançado.");
  return h("div", { className: "lgcard egcard fincard" + (f.ativo ? "" : " inativa") },
    h("div", { className: "encab" }, h("b", {}, f.nome), h("span", { className: "encod" }, FIN_CATEGORIAS[f.categoria]), f.ativo ? "" : h("span", { className: "ensel fi" }, "Inativo")),
    h("small", {}, [f.razao, f.cnpj ? "CNPJ " + egCnpjMasc(f.cnpj) : "", f.contato].filter(Boolean).join(" · ") || "Sem razão social nem CNPJ."),
    h("small", {}, h("b", {}, "Retenções: "), finRegras(f)),
    ...(() => { const m = finMes(finCargas, finDados.precos, f); return m.notas ? [h("small", { className: "finmes" }, h("b", {}, "Neste mês: "), `${fmtM3(m.volume, 2)} m³ em ${m.notas} caminhão(ões) · ${brl(m.valor)} pela tabela`,
      m.semPreco ? h("span", { className: "lgerro" }, ` · ${m.semPreco} linha(s) sem preço na data: lance o preço desse traço.`) : "")] : []; })(),
    tabela,
    h("div", { className: "barra" }, fbBotao("+ Preço ou reajuste", () => finJanelaPreco(f, null, null), ""), fbBotao("Editar fornecedor", () => finJanelaFornecedor(f))));
}

// campo com rótulo no padrão do cadastro de empresas
const finCampo = (rotulo, el, ob) => { if (ob) el.setAttribute("aria-required", "true"); return h("label", {}, h("span", {}, rotulo, ob ? h("span", { className: "egob" }, " *") : ""), el); };
const finNumTxt = n => (n == null || n === "" ? "" : String(n).replace(".", ","));
const finNum = txt => { const s = String(txt ?? "").trim().replace(",", "."); return s === "" ? 0 : /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; };

function finJanelaFornecedor(f) {
  const a = f || { categoria: "CONCRETO", issPct: 0, issBasePct: 100, inssPct: 0, descFreteM3: 0, ativo: true };
  const el = {
    nome: h("input", { maxLength: 60, value: a.nome || "", autocomplete: "off" }), razao: h("input", { maxLength: 120, value: a.razao || "" }),
    cnpj: h("input", { maxLength: 18, inputMode: "text", placeholder: "00.000.000/0000-00", value: a.cnpj ? egCnpjMasc(a.cnpj) : "" }), contato: h("input", { maxLength: 120, placeholder: "Telefone, e-mail ou pessoa", value: a.contato || "" }),
    categoria: medSel(FIN_CATEGORIAS, a.categoria), issPct: h("input", { inputMode: "decimal", value: finNumTxt(a.issPct) }), issBasePct: h("input", { inputMode: "decimal", value: finNumTxt(a.issBasePct) }),
    inssPct: h("input", { inputMode: "decimal", value: finNumTxt(a.inssPct) }), descFreteM3: h("input", { inputMode: "decimal", placeholder: "0,00", value: a.descFreteM3 ? medTxtValor(a.descFreteM3) : "" }),
    obs: h("input", { maxLength: 500, value: a.obs || "" }),
  };
  const ativo = h("input", { type: "checkbox", checked: a.ativo }), erro = h("div", { className: "lgerro", role: "alert" }), exemplo = h("p", { className: "dica" });
  const ler = () => ({ id: a.id || "", nome: el.nome.value, razao: el.razao.value, cnpj: el.cnpj.value, contato: el.contato.value, categoria: el.categoria.value, issPct: finNum(el.issPct.value),
    issBasePct: el.issBasePct.value.trim() === "" ? 100 : finNum(el.issBasePct.value), inssPct: finNum(el.inssPct.value), descFreteM3: medValor(el.descFreteM3.value) || 0, ativo: ativo.checked, obs: el.obs.value });
  const conferir = d => {
    if (d.nome.trim().length < 2) return ["nome", "Digite o nome do fornecedor."];
    if (d.cnpj.trim() && !egCnpjValido(d.cnpj)) return ["cnpj", "CNPJ inválido. Confira os números."];
    if (d.issPct == null || d.issPct > 10) return ["issPct", "ISS: digite a alíquota de 0 a 10 (ex.: 5)."];
    if (d.issBasePct == null || d.issBasePct < 1 || d.issBasePct > 100) return ["issBasePct", "Base do ISS: de 1 a 100 (100 = a nota toda)."];
    if (d.inssPct == null || d.inssPct > 20) return ["inssPct", "INSS: digite de 0 a 20."];
    if (medValor(el.descFreteM3.value) === null) return ["descFreteM3", "Desconto do frete: digite o valor em reais, ex.: 100,00."];
    return null;
  };
  const mostrarExemplo = () => {
    const d = ler(); if (conferir(d)) return (exemplo.textContent = "");
    exemplo.textContent = `Exemplo, numa nota de ${brl(10000)}: ISS retido ${brl(finIss(10000, d))}, INSS retido ${brl(finInss(10000, d))}.` + (d.descFreteM3 ? ` Com frete nosso, cada m³ sai ${brl(d.descFreteM3)} mais barato que o preço da tabela.` : "");
  };
  const salvar = h("button", {}, "Salvar fornecedor");
  const f2 = h("form", { noValidate: true, className: "egform" },
    h("fieldset", { className: "egbloco" }, h("legend", {}, "1. Identificação"), h("div", { className: "egcampos" },
      finCampo("Nome curto", el.nome, 1), finCampo("Categoria", el.categoria), finCampo("Razão social", el.razao), finCampo("CNPJ", el.cnpj), finCampo("Contato", el.contato))),
    h("fieldset", { className: "egbloco" }, h("legend", {}, "2. Retenções e descontos"),
      h("p", { className: "dica" }, "Copie do boletim ou da nota do fornecedor. Na dúvida, confirme com a contabilidade: o boletim usa estas regras."),
      h("div", { className: "egcampos" }, finCampo("ISS retido (%)", el.issPct), finCampo("Base do ISS (% da nota)", el.issBasePct), finCampo("INSS retido (%)", el.inssPct),
        finCampo("Desconto por m³ quando o frete é nosso (R$)", el.descFreteM3)),
      h("p", { className: "dica" }, "Frete nosso = nosso motorista, nosso caminhão e nosso diesel."), exemplo),
    h("fieldset", { className: "egbloco" }, h("legend", {}, "3. Observações"), h("div", { className: "egcampos" }, finCampo("Observação", el.obs)),
      ...(f ? [h("label", { className: "chk" }, ativo, " Fornecedor ativo"), h("p", { className: "dica" }, "Inativo, some das opções e o histórico continua.")] : [])),
    erro, h("div", { className: "barra fim" }, salvar, h("button", { type: "button", className: "sec", onclick: () => dlg.close() }, "Cancelar"),
      ...(f ? [h("button", { type: "button", className: "sec", onclick: excluir }, "Excluir")] : [])));
  const dlg = h("dialog", { className: "pergunta egdlg", onclose: () => dlg.remove() }, h("b", {}, f ? f.nome : "Novo fornecedor"), f2);
  async function excluir() {
    const n = finDados.precos.filter(p => p.fornecedorId === f.id).length;
    if (!(await confirmar(`Excluir ${f.nome}${n ? ` e os ${n} preço(s) dele` : ""}? Não dá para desfazer. Para só esconder, desmarque "Fornecedor ativo".`))) return;
    try { await api("excluirFinFornecedor", f.id); } catch (x) { return; }
    dlg.close(); aviso(f.nome + " excluído."); finAbrir();
  }
  f2.oninput = ev => { if (ev.target === el.cnpj) el.cnpj.value = egCnpjMasc(el.cnpj.value); erro.textContent = ""; mostrarExemplo(); };
  f2.onsubmit = async ev => {
    ev.preventDefault(); const d = ler(), ruim = conferir(d);
    if (ruim) { erro.textContent = ruim[1]; el[ruim[0]].focus(); return; }
    salvar.disabled = true;
    try { await api("salvarFinFornecedor", d); } catch (x) { salvar.disabled = false; erro.textContent = x.message || String(x); return; }
    dlg.close(); aviso(d.nome.trim().toUpperCase() + " salvo."); finAbrir();
  };
  document.body.append(dlg); mostrarExemplo(); dlg.showModal(); el.nome.focus();
}

// p: preço a corrigir (ou null para um novo); produto: já escolhido (reajuste a partir do histórico)
function finJanelaPreco(f, p, produto) {
  const nomes = [...new Set(finDados.precos.filter(x => x.fornecedorId === f.id).map(x => x.produto))];
  const lista = h("datalist", { id: "finprods" }, ...nomes.map(n => h("option", { value: n })));
  const base = p || (produto ? finProdutos(finDados.precos, f.id, hoje).find(x => x.produto === produto)?.base : null) || { unidade: f.categoria === "CONCRETO" ? "M3" : "UN" };
  const el = {
    produto: h("input", { maxLength: 120, list: "finprods", placeholder: "Ex.: CONCRETO FCK 40 MPA BRITA 0 - 430 KG CIMENTO", value: p ? p.produto : produto || "", autocomplete: "off" }),
    codigo: h("input", { maxLength: 20, placeholder: "Ex.: 40B0", value: base.codigo || "" }), unidade: medSel(FIN_UNIDADES, base.unidade),
    preco: h("input", { inputMode: "decimal", placeholder: "0,00", value: p ? medTxtValor(p.preco) : "" }), vigencia: h("input", { type: "date", value: p ? p.vigencia : hoje }),
    obs: h("input", { maxLength: 300, placeholder: "Ex.: reajuste do cimento, proposta de 10/12", value: p ? p.obs : "" }),
  };
  if (p || produto) el.produto.readOnly = true;
  const erro = h("div", { className: "lgerro", role: "alert" }), info = h("p", { className: "dica" }), salvar = h("button", {}, p ? "Salvar correção" : "Salvar preço");
  const mostrarInfo = () => {
    const nome = el.produto.value.trim().replace(/\s+/g, " ").toUpperCase(), preco = medValor(el.preco.value), dia = el.vigencia.value;
    const outros = finDados.precos.filter(x => x !== p), ant = dia ? finVigente(outros, f.id, nome, dia) : null, txt = [];
    if (ant && preco != null && preco !== "") {
      const v = finVariacao(ant.preco, preco);
      txt.push(`Reajuste: de ${brl(ant.preco)} (desde ${medBr(ant.vigencia)}) para ${brl(preco)}` + (v == null ? "." : ` (${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR")}%).`));
    } else if (nome && !nomes.includes(nome)) txt.push("Produto novo para este fornecedor.");
    if (dia && dia < hoje) txt.push(`Data no passado: vale para tudo o que chegou desde ${medBr(dia)}.`);
    if (outros.some(x => x.fornecedorId === f.id && x.produto === nome && x.vigencia === dia)) txt.push("Já existe um preço deste produto nesta data: corrija o que já está lá.");
    info.textContent = txt.join(" ");
  };
  el.produto.onchange = () => { // produto já usado: traz código e unidade do último preço
    const nome = el.produto.value.trim().toUpperCase(), ult = finProdutos(finDados.precos, f.id, hoje).find(x => x.produto === nome);
    if (ult) { el.codigo.value = el.codigo.value || ult.base.codigo; el.unidade.value = ult.base.unidade; }
    mostrarInfo();
  };
  const f2 = h("form", { noValidate: true, className: "egform" },
    h("div", { className: "egcampos" }, finCampo("Produto ou serviço", el.produto, 1), finCampo("Código (FCK e brita)", el.codigo), finCampo("Unidade", el.unidade),
      finCampo("Preço por unidade, com o frete do fornecedor (R$)", el.preco, 1), finCampo("Vale a partir de", el.vigencia, 1), finCampo("Observação", el.obs)),
    info, erro, h("div", { className: "barra fim" }, salvar, h("button", { type: "button", className: "sec", onclick: () => dlg.close() }, "Cancelar")));
  const dlg = h("dialog", { className: "pergunta egdlg", onclose: () => dlg.remove() }, h("b", {}, (p ? "Corrigir preço · " : produto ? "Reajuste · " : "Novo preço · ") + f.nome), lista, f2);
  f2.oninput = () => { erro.textContent = ""; mostrarInfo(); };
  f2.onsubmit = async ev => {
    ev.preventDefault();
    const preco = medValor(el.preco.value), d = { id: p ? p.id : "", fornecedorId: f.id, produto: el.produto.value, codigo: el.codigo.value.trim(), unidade: el.unidade.value, preco, vigencia: el.vigencia.value, obs: el.obs.value };
    const ruim = el.produto.value.trim().length < 3 ? [el.produto, "Digite o produto ou serviço."] : preco === "" || preco == null ? [el.preco, "Digite o preço em reais, ex.: 650,00."] : !d.vigencia ? [el.vigencia, "Escolha a data em que o preço começa a valer."] : null;
    const nome = d.produto.trim().replace(/\s+/g, " ").toUpperCase();
    if (finDados.precos.some(x => x !== p && x.fornecedorId === f.id && x.produto === nome && x.vigencia === d.vigencia)) { erro.textContent = "Este produto já tem um preço com essa data. Corrija o que já está lá."; el.vigencia.focus(); return; }
    if (ruim) { erro.textContent = ruim[1]; ruim[0].focus(); return; }
    salvar.disabled = true;
    try { await api("salvarFinPreco", d); } catch (x) { salvar.disabled = false; erro.textContent = x.message || String(x); return; }
    dlg.close(); aviso("Preço salvo."); await finAbrir();
  };
  document.body.append(dlg); mostrarInfo(); dlg.showModal(); (p || produto ? el.preco : el.produto).focus();
}

function finJanelaHistorico(f, produto) {
  const hist = finProdutos(finDados.precos, f.id, hoje).find(x => x.produto === produto)?.historico || [];
  const linha = (p, i) => {
    const v = i ? finVariacao(hist[i - 1].preco, p.preco) : null, atual = finVigente(hist, f.id, produto, hoje) === p;
    return h("li", {}, h("div", { className: "finval" }, h("b", {}, brl(p.preco)), h("small", {}, " a partir de " + medBr(p.vigencia) + (v == null ? "" : ` · ${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR")}%`)),
        atual ? medSelo("vale hoje", "pago") : p.vigencia > hoje ? medSelo("futuro", "alerta") : ""),
      h("small", {}, (p.obs ? p.obs + " · " : "") + "lançado por " + (p.por || "—")),
      h("div", { className: "barra" }, fbBotao("Corrigir", () => { dlg.close(); finJanelaPreco(f, p, null); }), fbBotao("Excluir", () => excluir(p))));
  };
  async function excluir(p) {
    if (!(await confirmar(`Excluir o preço de ${brl(p.preco)} que vale desde ${medBr(p.vigencia)}? Não dá para desfazer.`))) return;
    try { await api("excluirFinPreco", p.id); } catch (x) { return; }
    dlg.close(); aviso("Preço excluído."); finAbrir();
  }
  const dlg = h("dialog", { className: "pergunta egdlg", onclose: () => dlg.remove() }, h("b", {}, produto), h("p", { className: "dica" }, f.nome + " · " + (hist[0]?.codigo || "sem código") + " · por " + FIN_UNIDADES[hist[0]?.unidade || "M3"]),
    h("ul", { className: "finhist" }, ...hist.map(linha).reverse()),
    h("div", { className: "barra fim" }, fbBotao("+ Reajuste", () => { dlg.close(); finJanelaPreco(f, null, produto); }, ""), fbBotao("Fechar", () => dlg.close())));
  document.body.append(dlg); dlg.showModal();
}
