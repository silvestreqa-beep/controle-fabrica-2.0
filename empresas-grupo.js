// EMPRESAS DO GRUPO (Administração › Cadastro): contas e validações puras no começo, tela no fim. Banco: supabase/empresas_grupo.sql.

// ---- CNPJ: numérico ou com letras (formato novo, 2026); cada caractere vale o código ASCII menos 48 ----
const egCnpjLimpo = v => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14);
const egCnpjMasc = v => {
  const d = egCnpjLimpo(v), p = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 8), d.slice(8, 12), d.slice(12)];
  return p[0] + (p[1] && "." + p[1]) + (p[2] && "." + p[2]) + (p[3] && "/" + p[3]) + (p[4] && "-" + p[4]);
};
function egCnpjValido(v) {
  const d = egCnpjLimpo(v);
  if (!/^[A-Z0-9]{12}\d{2}$/.test(d) || /^(.)\1+$/.test(d)) return false;
  const digito = n => { const s = [...d.slice(0, n)].reduce((t, c, i) => t + (c.charCodeAt(0) - 48) * ((n - 1 - i) % 8 + 2), 0) % 11; return s < 2 ? 0 : 11 - s; };
  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}
// próximo código de obra: a numeração é uma só para todas as empresas (…016, 017, 018)
function egProximoCodigo(codigos, sigla, ano) {
  const n = Math.max(0, ...codigos.map(c => Number((/^(\d{3,})-/.exec(String(c || "").trim()) || [])[1] || 0)));
  return String(n + 1).padStart(3, "0") + "-" + sigla + "-" + ano;
}
// nome usado em Pessoas: aproveita o que já existe (igual ao nome ou à sigla); mesma regra do servidor
function egNomePessoas(e, nome, sigla, lista) {
  if (e.PESSOAS) return e.PESSOAS === e.NOME ? nome : e.PESSOAS;
  const acha = x => x && lista.find(l => l.toLowerCase() === x.toLowerCase());
  return acha(nome) || acha(e.NOME) || acha(sigla) || nome;
}
const EG_CAMPOS = [ // [chave, rótulo, obrigatório?, atributos]
  ["1. Identificação", "Usado em obras, pessoas, propostas e relatórios", [["NOME", "Nome curto", 1, { maxLength: 60 }], ["SIGLA", "Sigla", 1, { maxLength: 6, placeholder: "Ex.: ARN" }], ["CNPJ", "CNPJ", 1, { maxLength: 18, placeholder: "00.000.000/0000-00" }],
    ["RAZAO_SOCIAL", "Razão social", 1, { maxLength: 120 }], ["IE", "Inscrição estadual", 0, { maxLength: 30, placeholder: "Número ou Isento" }], ["IM", "Inscrição municipal", 0, { maxLength: 30 }]]],
  ["2. Endereço e contato", "Usado no cabeçalho de propostas e relatórios", [["ENDERECO", "Endereço", 0, { maxLength: 160, placeholder: "Rua, número, bairro" }], ["CIDADE_UF", "Cidade e estado", 1, { maxLength: 60, placeholder: "Ex.: Mariana - MG" }],
    ["TELEFONE", "Telefone", 0, { type: "tel", maxLength: 30 }], ["EMAIL", "E-mail", 0, { type: "email", maxLength: 80 }], ["SITE", "Site", 0, { maxLength: 80, placeholder: "Ex.: www.empresa.com.br" }]]],
  ["3. Responsáveis", "Usado na assinatura das propostas", [["RESP_LEGAL", "Responsável legal", 0, { maxLength: 80 }], ["RESP_TECNICO", "Responsável técnico", 0, { maxLength: 80 }], ["CREA", "CREA do responsável", 0, { maxLength: 40, placeholder: "Número e estado" }]]],
  ["4. Regras de pessoal", "Usado em Férias e baixada. Copie da convenção coletiva.", [["SINDICATO", "Sindicato ou convenção", 0, { maxLength: 120 }], ["CONVENCAO_ATE", "Convenção vale até", 0, { type: "date" }],
    ["BAIXADA_CADA", "Baixada a cada (dias)", 0, { type: "number", min: 7, max: 365 }], ["BAIXADA_DIAS", "Dias de baixada", 0, { type: "number", min: 1, max: 60 }]]],
];
const EG_TODOS = EG_CAMPOS.flatMap(g => g[2]);
const egFalta = e => [...EG_TODOS.filter(([k]) => !e[k] && k !== "BAIXADA_DIAS").map(c => c[1]), ...(e.LOGO ? [] : ["Logotipo"])];
function egErro(d) { // primeiro problema do formulário: [chave, texto] ou null
  const vazio = EG_TODOS.find(([k, , ob]) => ob && !d[k]);
  if (vazio) return [vazio[0], "Preencha: " + vazio[1] + "."];
  if (!/^[A-Z0-9]{2,6}$/.test(d.SIGLA)) return ["SIGLA", "A sigla tem de 2 a 6 letras ou números, sem espaço nem acento."];
  if (!egCnpjValido(d.CNPJ)) return ["CNPJ", "CNPJ inválido. Confira os números."];
  if (!!d.BAIXADA_CADA !== !!d.BAIXADA_DIAS) return [d.BAIXADA_CADA ? "BAIXADA_DIAS" : "BAIXADA_CADA", "Preencha os dois números da baixada, ou deixe os dois vazios."];
  return null;
}

// ---- dados para o resto do app (relatórios, obras, férias); lidos ao entrar ----
let egLista = [], egFaltaSql = false;
async function egCarregar() {
  const r = await window.sbApi("getEmpresasGrupo"); egLista = r.linhas; egFaltaSql = r.faltaTabela;
  $("#egnomes").replaceChildren(...egLista.filter(e => e.ATIVA !== "NÃO").map(e => h("option", { value: e.NOME })));
}
const egIgual = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const egDe = nome => (nome ? egLista.find(e => e.CNPJ && [e.NOME, e.SIGLA, e.PESSOAS].some(x => egIgual(x, nome))) : null) || null;
const egLinhas = e => [e.RAZAO_SOCIAL, "CNPJ " + egCnpjMasc(e.CNPJ) + (e.IE ? " · IE " + e.IE : ""), [e.ENDERECO, e.CIDADE_UF].filter(Boolean).join(" · "), [e.TELEFONE, e.EMAIL, e.SITE].filter(Boolean).join(" · ")].filter(Boolean);
// linha com os dados da empresa no cabeçalho do RDF, RDA e RDO; vazia quando o nome digitado não é do grupo
const egLinhaRelatorio = nome => { const e = egDe(nome); return e ? '<div class="full">' + _rfE(egLinhas(e).join(" · ")) + "</div>" : ""; };
const egComNomes = el => { if (el.tagName === "INPUT") el.setAttribute("list", "egnomes"); return el; }; // sugere as empresas do grupo; no modo leitura não é campo
const egRegraBaixada = (nome, geral) => { const e = egLista.find(x => x.BAIXADA_CADA && egIgual(x.PESSOAS, nome)); return e ? { cada: e.BAIXADA_CADA, dias: e.BAIXADA_DIAS } : geral; };
function egSugerirCodigos(codigos) { // códigos prontos para a obra nova, um por empresa ativa
  $("#encods").replaceChildren(...egLista.filter(e => e.SIGLA && e.ATIVA !== "NÃO").map(e => h("option", { value: egProximoCodigo(codigos, e.SIGLA, hoje.slice(0, 4)) }, e.NOME)));
}

// ---- tela: cartões e formulário ----
async function egAbrir() {
  await egCarregar();
  const logos = await api("getEmpresaLogos"); egLista = egLista.map(e => ({ ...e, LOGO: logos[e.ID] || "" }));
  $("#egaviso").hidden = !egFaltaSql; $("#egnova").disabled = egFaltaSql;
  $("#eglista").replaceChildren(...(egLista.length ? egLista.map(egCartao) : [h("p", { className: "dica" }, "Nenhuma empresa do grupo cadastrada.")]));
}
function egCartao(e) {
  const falta = egFalta(e), vencida = e.CONVENCAO_ATE && e.CONVENCAO_ATE < hoje, inativa = e.ATIVA === "NÃO";
  return h("div", { className: "lgcard egcard" + (inativa ? " inativa" : "") },
    h("div", { className: "encab" }, e.LOGO ? h("img", { className: "enlogo", src: e.LOGO, alt: "" }) : "", h("b", {}, e.NOME), e.SIGLA ? h("span", { className: "encod" }, e.SIGLA) : "", inativa ? h("span", { className: "ensel fi" }, "Inativa") : ""),
    e.CNPJ ? h("small", {}, e.RAZAO_SOCIAL, h("br"), "CNPJ " + egCnpjMasc(e.CNPJ) + " · " + e.CIDADE_UF, h("br"), "Em Pessoas: " + e.PESSOAS) : h("small", { className: "egfalta" }, "Complete o cadastro para usar em relatórios, obras e férias."),
    ...(vencida ? [h("small", { className: "egfalta" }, "A convenção venceu em " + br(e.CONVENCAO_ATE) + ". Confira a nova.")] : []),
    ...(e.CNPJ && falta.length ? [h("small", {}, "Ainda falta: " + falta.join(", ") + ".")] : []),
    h("div", { className: "barra" }, h("button", { type: "button", className: "sec", disabled: egFaltaSql, onclick: () => egEditar(e) }, e.CNPJ ? "Editar" : "Completar")));
}
// de e dados: empresa que já estava em Empreiteiros ou Outros e agora é do grupo; mantém o nome usado em Pessoas
function egEditar(e, de, dados) {
  const antes = { ...e, ...(de ? { PESSOAS: de } : {}) }, velho = !antes.CNPJ && empDados ? dados || empDados.rh[antes.NOME] || {} : {}; // aproveita o que já estava em Empresas e empreiteiros
  const ini = { ...antes, NOME: antes.NOME || de, SIGLA: antes.SIGLA || (/^[A-Z0-9]{2,6}$/.test(de) ? de : ""), LOGO: antes.LOGO || velho.LOGO, RAZAO_SOCIAL: antes.RAZAO_SOCIAL || velho.RAZAO_SOCIAL, CNPJ: egCnpjMasc(antes.CNPJ || (egCnpjValido(velho.DOCUMENTO) ? velho.DOCUMENTO : "")), ENDERECO: antes.ENDERECO || velho.ENDERECO, CIDADE_UF: antes.CIDADE_UF || velho.CIDADE_UF, TELEFONE: antes.TELEFONE || velho.TELEFONE, EMAIL: antes.EMAIL || velho.EMAIL };
  const el = {}, erro = h("div", { className: "lgerro", id: "egerro" }), salvar = h("button", {}, "Salvar empresa"), nomes = [...new Set(empNomes())];
  erro.setAttribute("role", "alert"); let logo = antes.LOGO ? undefined : velho.LOGO || undefined; // undefined = não mexeu
  const campo = ([k, rotulo, ob, props]) => { el[k] = h("input", { autocomplete: "off", ...props, value: ini[k] || "" }); if (ob) el[k].setAttribute("aria-required", "true"); return h("label", {}, h("span", {}, rotulo, ob ? h("span", { className: "egob" }, " *") : ""), el[k]); };
  const prev = h("img", { className: "enlogo" + (ini.LOGO ? "" : " vazia"), src: ini.LOGO || "", alt: "Logotipo escolhido" }), arq = h("input", { type: "file", accept: "image/png,image/jpeg" });
  const verLogo = v => { logo = v; prev.src = v; prev.classList.toggle("vazia", !v); tirar.hidden = !v; };
  const tirar = h("button", { type: "button", className: "sec", hidden: !ini.LOGO, onclick: () => { arq.value = ""; verLogo(""); } }, "Remover");
  arq.onchange = async () => { if (!arq.files[0]) return; try { verLogo(await lerLogo(arq.files[0])); erro.textContent = ""; } catch (x) { arq.value = ""; erro.textContent = x.message; } };
  const ativa = h("input", { type: "checkbox", checked: antes.ATIVA !== "NÃO" }), amostra = h("dl", { className: "egprev" });
  const ler = () => ({ ...Object.fromEntries(EG_TODOS.map(([k]) => [k, el[k].value.trim()])), NOME: el.NOME.value.trim().replace(/\s+/g, " ").toUpperCase(), SIGLA: el.SIGLA.value.trim().toUpperCase(), CNPJ: egCnpjLimpo(el.CNPJ.value) });
  const mostrarPrev = () => {
    const d = ler(), usa = (t, v) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
    amostra.replaceChildren(usa("Código da obra", "000-" + (d.SIGLA || "SIGLA") + "-" + hoje.slice(0, 4)), usa("Empresa da pessoa", d.NOME ? egNomePessoas(antes, d.NOME, d.SIGLA, nomes) : "—"), usa("Quem emite a proposta", d.RAZAO_SOCIAL || "—"));
  };
  const grupo = ([t, s, cs], i) => h("fieldset", { className: "egbloco" }, h("legend", {}, t), h("p", { className: "dica" }, s), h("div", { className: "egcampos" }, ...cs.map(campo),
    ...(i === 1 ? [h("div", { className: "lgfotobox" }, prev, h("label", {}, "Logotipo (PNG ou JPG) ", arq), tirar)] : [])));
  const f = h("form", { noValidate: true, className: "egform" }, h("p", { className: "dica" }, h("span", { className: "egob" }, "*"), " obrigatório para salvar"), ...EG_CAMPOS.map(grupo),
    h("fieldset", { className: "egbloco" }, h("legend", {}, "Como vai aparecer"), amostra, ...(e ? [h("label", { className: "chk" }, ativa, " Empresa ativa no grupo")] : []),
      ...(e ? [h("p", { className: "dica" }, "Mudar a sigla não altera o código das obras já cadastradas. Inativa, a empresa some das opções e o histórico continua.")] : [])),
    erro, h("div", { className: "barra fim" }, salvar, h("button", { type: "button", className: "sec", onclick: () => dlg.close() }, "Cancelar")));
  const dlg = h("dialog", { className: "pergunta egdlg", onclose: () => dlg.remove() }, h("b", {}, e ? antes.NOME : "Nova empresa do grupo"), f);
  f.oninput = ev => { if (ev.target === el.CNPJ) el.CNPJ.value = egCnpjMasc(el.CNPJ.value); erro.textContent = ""; mostrarPrev(); };
  f.onsubmit = async ev => {
    ev.preventDefault(); const d = ler(), ruim = egErro(d) || EG_TODOS.filter(([k]) => !el[k].checkValidity()).map(([k, r]) => [k, "Confira: " + r + "."])[0];
    if (ruim) { erro.textContent = ruim[1]; el[ruim[0]].focus(); return; }
    salvar.disabled = true; erro.textContent = "";
    try {
      await api("salvarEmpresaGrupo", { ...d, ID: antes.ID || "", ATIVA: ativa.checked, ...(de ? { NOME_PESSOAS: de } : {}), ...(logo === undefined ? {} : { LOGO: logo }) });
    } catch (x) { salvar.disabled = false; return lgErro("#egerro", x); }
    dlg.close(); aviso(d.NOME + " salva."); empVista = "GRUPO"; enEmpresas = null; enLogos = {};
    if (!tab.sujo) tab.nome = "";
    cad = await api("getCadastros"); preencher(); await empAbrir();
  };
  document.body.append(dlg); mostrarPrev(); dlg.showModal(); (e ? Object.values(el).find(x => !x.value) || el.NOME : el.NOME).focus();
}
