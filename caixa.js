// ADMINISTRAÇÃO › CAIXA: dinheiro físico entregue e recebido, com comprovante no Google Drive ou no computador de quem salvou.
// Permissões e auditoria ficam no servidor (supabase/caixa.sql e a função caixa-drive); aqui as contas e a tela.
// Usa os utilitários do index.html ($, h, api, aviso...), por isso a tela só é montada em cxAbrir().
const CX_LADO_FOTO = 1400, CX_QUALIDADE = 0.45, CX_MAX_PDF = 5 * 1024 * 1024; // 1400 px mantém legível a letra miúda de cupom

// "1.234,56" -> 1234.56; devolve null no que é ambíguo ("12.50") para não lançar valor errado
function cxValor(txt) {
  const s = String(txt || "").replace(/^\s*R\$\s*|\s+/g, "");
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return null;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return v > 0 && v < 1e7 ? v : null;
}
const cxChave = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().replace(/\s+/g, " ").toUpperCase();
const cxTem = l => !!(l.comprovante || l.local);
// soma em centavos: 0,1 + 0,2 em ponto flutuante não fecha
function cxTotais(linhas) {
  const t = { entradas: 0, saidas: 0, semComprovante: 0 };
  linhas.filter(l => !l.cancelado).forEach(l => {
    t[l.tipo === "ENTRADA" ? "entradas" : "saidas"] += Math.round(l.valor * 100);
    if (l.tipo === "SAIDA" && !cxTem(l)) t.semComprovante++;
  });
  return { ...t, entradas: t.entradas / 100, saidas: t.saidas / 100 };
}
function cxAgrupar(linhas, campo) { // [{nome, recebeu, devolveu, liquido}], maior saída primeiro; só quem recebeu dinheiro
  const m = new Map();
  linhas.filter(l => !l.cancelado && l[campo]).forEach(l => {
    const k = cxChave(l[campo]), g = m.get(k) || { nome: l[campo], recebeu: 0, devolveu: 0 };
    g[l.tipo === "SAIDA" ? "recebeu" : "devolveu"] += Math.round(l.valor * 100);
    m.set(k, g);
  });
  return [...m.values()].filter(g => g.recebeu).map(g => ({ nome: g.nome, recebeu: g.recebeu / 100, devolveu: g.devolveu / 100, liquido: (g.recebeu - g.devolveu) / 100 }))
    .sort((a, b) => b.recebeu - a.recebeu || a.nome.localeCompare(b.nome, "pt-BR"));
}
function cxFiltrar(linhas, busca, filtro) {
  const b = cxChave(busca);
  return linhas.filter(l => (filtro === "CANC" ? l.cancelado : filtro === "DEV" ? !l.cancelado && l.devolver && !l.acertado : filtro === "SEM" ? !l.cancelado && l.tipo === "SAIDA" && !cxTem(l) : !filtro || (l.tipo === filtro && !l.cancelado))
    && (!b || cxChave([l.favorecido, l.obra, l.categoria, l.descricao, l.centro, l.veiculo, "#" + l.id].join(" ")).includes(b)));
}

// Foto -> tons de cinza, no máximo 1400 px, WebP (JPEG onde o navegador não gera WebP). PDF segue como está.
async function cxCompactar(arq) {
  if (arq.type === "application/pdf") {
    if (arq.size > CX_MAX_PDF) throw new Error("PDF acima de 5 MB. Tire uma foto do comprovante.");
    return arq;
  }
  const url = URL.createObjectURL(arq);
  try {
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch (e) { throw new Error("Não foi possível ler essa imagem. Use foto JPG ou PNG, ou um PDF."); }
    const e = Math.min(1, CX_LADO_FOTO / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * e)); c.height = Math.max(1, Math.round(img.naturalHeight * e));
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); // PNG transparente não vira fundo preto
    g.imageSmoothingQuality = "high"; g.filter = "grayscale(1)"; g.drawImage(img, 0, 0, c.width, c.height);
    for (const tipo of ["image/webp", "image/jpeg"]) {
      const b = await new Promise(ok => c.toBlob(ok, tipo, CX_QUALIDADE));
      if (b && b.type === tipo) return b;
    }
    throw new Error("Este navegador não conseguiu compactar a foto.");
  } finally { URL.revokeObjectURL(url); }
}
const cxTam = n => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1024 / 1024).toFixed(1).replace(".", ",") + " MB");

// ---- tela ----
let cxDados = null, cxListas = null, cxTipo = "SAIDA", cxPronto = null, cxAnexoId = 0, cxLigado = false, cxVerUrl = "", cxReq = 0, cxComDrive = false;

function cxLigar() {
  if (cxLigado) return; cxLigado = true;
  $("#cxde").value = hoje.slice(0, 8) + "01"; $("#cxate").value = hoje;
  $("#cxde").onchange = $("#cxate").onchange = cxCarregar;
  $("#cxbusca").oninput = $("#cxfiltro").onchange = cxDesenhar;
  $("#cxsaida").onclick = () => cxNovo("SAIDA");
  $("#cxentrada").onclick = () => cxNovo("ENTRADA");
  $("#cxfechar").onclick = () => $("#cxdlg").close();
  $("#cxform").onsubmit = cxSalvar;
  $("#cxarq").onchange = cxEscolherArquivo;
  $("#cxanexo").onchange = cxAnexarDepois;
  $("#cxonde").onchange = () => localStorage.setItem("cf2:cxonde", $("#cxonde").value);
  $("#cxxlsx").onclick = cxExcel;
  $("#cxtipos").onclick = cxTipos;
  $("#cxdrive").onclick = cxDrive;
  $("#cxacesso").onclick = cxAcessos;
  $("#cxmenu").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { $("#cxmenu").open = false; }));
  document.addEventListener("click", ev => { if (!ev.target.closest("#cxmenu")) $("#cxmenu").open = false; });
  const comListas = fn => async () => { if (!cxDados) return; if (!cxListas) cxListas = await api("getCaixaListas"); fn(); };
  $("#cxlote").onclick = comListas(cxLote);
  $("#cxcontar").onclick = () => cxContar();
  $("#cxcentros").onclick = comListas(cxCentros);
  $("#cxpedidos").onclick = () => pdAbrir();
  $("#cxag").onchange = cxModoAgenda;
  $("#cxcat").onchange = () => { if (!$("#cxcentro").value && cxDados) $("#cxcentro").value = cxCentroDe($("#cxcat").value, cxDados.linhas); };
  $("#cxcfgfechar").onclick = () => $("#cxcfg").close();
  $("#cxverfechar").onclick = () => $("#cxver").close();
  $("#cxver").onclose = () => { URL.revokeObjectURL(cxVerUrl); cxVerUrl = ""; $("#cxvercorpo").replaceChildren(); };
}
async function cxAbrir() {
  cxLigar();
  window.sbApi("caixaDrive", "estado").then(d => { cxComDrive = d.conectado; }, () => { cxComDrive = false; }); // sem Drive: só oferece salvar no computador
  await cxCarregar();
  if (cxDados) cxListas = await api("getCaixaListas"); // a cada abertura: outra pessoa pode ter cadastrado um tipo
}
async function cxCarregar() {
  const de = $("#cxde").value, ate = $("#cxate").value, req = ++cxReq;
  if (!de || !ate) return;
  if (de > ate) return aviso("A data inicial está depois da final.", true);
  $("#cxaviso").hidden = true;
  try {
    const d = await api("getCaixa", de, ate);
    if (req !== cxReq) return; // o período mudou enquanto carregava
    cxDados = d; cxDesenhar();
  } catch (x) {
    if (req !== cxReq) return;
    cxDados = null; $("#cxnums").replaceChildren(); $("#cxcorpo").replaceChildren(); $("#cxrastro").replaceChildren();
    $("#cxaviso").textContent = x.message; $("#cxaviso").hidden = false;
  }
}
const cxVisiveis = () => cxFiltrar(cxDados.linhas, $("#cxbusca").value, $("#cxfiltro").value);

function cxDesenhar() {
  if (!cxDados) return;
  const ls = cxVisiveis(), t = cxTotais(ls);
  const num = (rot, v, cls = "") => h("div", { className: cls }, h("span", {}, rot), h("b", {}, v));
  const ct = cxDados.contagens[0], diasCt = ct ? Math.floor((Date.now() - Date.parse(ct.em)) / 864e5) : null;
  $("#cxnums").replaceChildren(num("Dinheiro em caixa agora", brl(cxDados.saldo), "saldo" + (cxDados.saldo < 0 ? " neg" : "")),
    num("Saídas na lista", brl(t.saidas)), num("Entradas na lista", brl(t.entradas)), num("Saídas sem comprovante", String(t.semComprovante)),
    h("button", { type: "button", className: "cxnumbt" + (ct && diasCt < 7 ? " ok" : ""), onclick: () => cxContar(), title: "Contar o dinheiro da gaveta" },
      h("span", {}, "🧮 Última contagem"), h("b", {}, ct ? (diasCt ? "há " + diasCt + " dia" + (diasCt > 1 ? "s" : "") : "hoje") : "nunca"), h("small", {}, ct && diasCt < 7 ? "em dia" : "toque para contar agora")));
  $("#cxpend").replaceChildren(...cxPendencias());
  const busca = $("#cxbusca").value.trim(), filtrado = $("#cxfiltrado"); filtrado.hidden = !busca; // sem isso, quem clica num nome fica "preso" na lista filtrada
  filtrado.replaceChildren(...(busca ? [h("span", {}, "Mostrando só: ", h("b", {}, busca)), h("button", { type: "button", className: "sec", onclick: () => cxBuscar("") }, "‹ Voltar para todos")] : []));
  $("#cxcorpo").replaceChildren(...(ls.length ? ls.map(cxLinha) : [h("tr", {}, h("td", { colSpan: 9 }, cxDados.linhas.length ? "Nenhum lançamento com esse filtro." : "Nenhum lançamento neste período. Comece colocando no caixa o dinheiro que já existe."))]));
  $("#cxrastro").replaceChildren(...(t.saidas ? [cxTabela("Por pessoa", cxAgrupar(ls, "favorecido")), cxTabela("Por obra", cxAgrupar(ls, "obra")), cxTabela("Por centro de custo", cxAgrupar(ls, "centro")), cxTabela("Por veículo", cxAgrupar(ls, "veiculo"))].filter(Boolean) : []));
}
function cxBuscar(texto) { $("#cxbusca").value = texto; cxDesenhar(); $("#cxnums").scrollIntoView({ behavior: "smooth", block: "start" }); }
const cxLink = (texto, fn, titulo) => h("button", { type: "button", className: "cxlink", title: titulo || "", onclick: fn }, texto);

function cxLinha(l) {
  const podeCancelar = !l.cancelado && (gestorAdm() || l.por === eu.usuario);
  const anexar = texto => cxLink(texto, () => { cxAnexoId = l.id; $("#cxanexo").click(); });
  const local = l.local && h("div", { className: "cxlocal", title: l.local }, "No computador de " + l.localPor, h("small", {}, l.local));
  const comp = l.comprovante ? cxLink("Ver (" + l.comprovanteKb + " KB)", () => cxVer(l)) : l.cancelado ? local : local ? h("div", {}, local, anexar("Anexar de novo")) : h("span", {}, l.tipo === "SAIDA" ? h("span", { className: "cxfalta" }, "Falta ") : "", anexar("Anexar"));
  return h("tr", { className: l.cancelado ? "canc" : "" },
    h("td", {}, br(l.data)), h("td", { className: "cxv " + (l.tipo === "SAIDA" ? "sai" : "ent") }, (l.tipo === "SAIDA" ? "− " : "+ ") + brl(l.valor)),
    h("td", {}, cxLink(l.favorecido, () => cxBuscar(l.favorecido), "Ver só " + l.favorecido), l.funcionario ? "" : h("div", { className: "dica" }, "não é funcionário")),
    h("td", {}, l.obra ? cxLink(l.obra, () => cxBuscar(l.obra), "Ver só " + l.obra) : ""), h("td", {}, l.categoria, l.centro ? h("span", { className: "cxinfo" }, "🏷️ " + l.centro) : "", l.veiculo ? h("span", { className: "cxinfo" }, "🚚 " + l.veiculo) : ""),
    h("td", { className: "cxdesc" }, l.descricao,
      l.devolver ? h("div", {}, h("span", { className: "cxdevtag" + (l.acertado ? " ok" : "") }, l.acertado ? "✔️ Acertado por " + l.acertadoPor + (l.acertoGasto != null ? ", gastou " + brl(l.acertoGasto) : "") : "↩️ A devolver")) : "",
      l.acertoDe ? h("span", { className: "cxinfo" }, "Acerto do nº " + l.acertoDe) : "", l.pedidoId ? h("span", { className: "cxinfo" }, "💸 Pedido de reembolso nº " + l.pedidoId) : "", l.origem === "PLANILHA" ? h("span", { className: "cxinfo" }, "📄 Veio da planilha" + (l.item ? " (item " + l.item + ")" : "")) : "", l.cancelado ? h("div", {}, "Cancelado por " + l.canceladoPor + ": " + l.motivo) : ""),
    h("td", {}, comp), h("td", { title: "Lançado em " + new Date(l.em).toLocaleString("pt-BR") }, l.por + " · nº " + l.id),
    h("td", {}, h("span", { className: "barra" }, ...(l.tipo === "SAIDA" && !l.cancelado ? [h("button", { type: "button", className: "sec", title: "Recibo para a pessoa assinar", onclick: () => cxRecibo(l) }, "🧾 Recibo")] : []),
      ...(l.devolver && !l.acertado && !l.cancelado ? [h("button", { type: "button", className: "sec", onclick: () => cxAcertar(l) }, "✔️ Acertar")] : []),
      ...(podeCancelar ? [h("button", { type: "button", className: "sec", onclick: () => cxCancelar(l) }, "Cancelar")] : []))));
}
function cxTabela(titulo, grupos) {
  if (!grupos.length) return null;
  return h("div", {}, h("h3", {}, titulo), h("div", { className: "rolagem" }, h("table", { className: "cxtab cxresumo" },
    h("thead", {}, h("tr", {}, h("th", {}, { "Por obra": "OBRA", "Por centro de custo": "CENTRO", "Por veículo": "VEÍCULO" }[titulo] || "PESSOA"), ...["RECEBEU", "DEVOLVEU", "DIFERENÇA"].map(x => h("th", { className: "cxv" }, x)))),
    h("tbody", {}, ...grupos.map(g => h("tr", {}, h("td", {}, cxLink(g.nome, () => cxBuscar(g.nome))), h("td", { className: "cxv" }, brl(g.recebeu)), h("td", { className: "cxv" }, g.devolveu ? brl(g.devolveu) : ""), h("td", { className: "cxv" }, h("b", {}, brl(g.liquido)))))))));
}

let cxAgenda = null; // item da agenda sendo alterado, ou {} para agendar um novo
function cxModoAgenda() {
  const ag = $("#cxag").checked;
  $("#cxrepbox").hidden = !ag; $("#cxarqbox").hidden = ag; $("#cxdevbox").hidden = ag || cxTipo !== "SAIDA";
  if (ag) { $("#cxondebox").hidden = true; $("#cxarq").value = ""; cxPronto = null; $("#cxarqinfo").textContent = ""; $("#cxdev").checked = false; }
  $("#cxdata").max = ag ? "" : hoje; $("#cxdata").min = ag ? hoje : "";
  if (ag && $("#cxdata").value < hoje) $("#cxdata").value = hoje;
  $("#cxok").textContent = ag ? "Agendar" : "Salvar";
}
async function cxNovo(tipo, ag) {
  if (!cxDados) return;
  if (!cxListas) cxListas = await api("getCaixaListas");
  cxTipo = tipo; cxPronto = null; cxAgenda = ag ? { ...ag } : null;
  const saida = tipo === "SAIDA", l = cxListas;
  $("#cxform").reset(); $("#cxerro").textContent = ""; $("#cxarqinfo").textContent = "";
  $("#cxtitulo").textContent = saida ? "Dar dinheiro (saída)" : "Colocar dinheiro (entrada)";
  $("#cxquemrot").textContent = saida ? "Para quem *" : "De quem *";
  $("#cxquem").placeholder = saida ? "Funcionário ou outra pessoa" : "Ex.: Banco, ou quem devolveu o troco";
  $("#cxpessoas").replaceChildren(...l.pessoas.map(p => h("option", { value: p })), ...(l.fornecedores || []).map(p => h("option", { value: p, label: "loja / fora do cadastro" })));
  $("#cxcentroslist").replaceChildren(...(l.centros || []).map(c => h("option", { value: c.codigo, label: c.nome || "" })));
  $("#cxveiclist").replaceChildren(...(l.veiculos || []).map(v => h("option", { value: v.id, label: v.nome })));
  $("#cxobra").replaceChildren(h("option", { value: "" }, "Nenhuma"), ...l.obras.map(o => h("option", { value: o.id }, o.nome && o.nome !== o.id ? o.id + " · " + o.nome : o.id)));
  $("#cxcat").replaceChildren(h("option", { value: "" }, "Escolha"), ...cxDoTipo(tipo).map(c => h("option", { value: c.nome }, c.nome)));
  cxOpcoesOnde(); $("#cxondebox").hidden = true;
  $("#cxdata").value = hoje; $("#cxdata").max = hoje;
  $("#cxag").checked = !!ag; $("#cxagbox").hidden = !!(ag && ag.id); $("#cxrep").value = "NAO";
  if (ag && ag.id) { // alterar um item da agenda
    $("#cxtitulo").textContent = "Alterar pagamento agendado"; $("#cxvalor").value = ag.valor.toFixed(2).replace(".", ","); $("#cxquem").value = ag.favorecido;
    $("#cxobra").value = ag.obra; $("#cxcat").value = ag.categoria; $("#cxcentro").value = ag.centro; $("#cxveic").value = ag.veiculo; $("#cxdesc").value = ag.descricao; $("#cxrep").value = ag.repete;
  }
  cxModoAgenda(); if (ag && ag.id) $("#cxdata").value = ag.proxima;
  $("#cxdlg").showModal(); $("#cxvalor").focus();
}
async function cxEscolherArquivo() {
  const arq = $("#cxarq").files[0]; cxPronto = null; $("#cxerro").textContent = ""; $("#cxarqinfo").textContent = ""; $("#cxondebox").hidden = !arq;
  if (!arq) return;
  $("#cxok").disabled = true; // não deixa salvar com a foto pela metade
  try { cxPronto = await cxCompactar(arq); $("#cxarqinfo").textContent = cxPronto === arq ? "PDF de " + cxTam(arq.size) + "." : "Foto de " + cxTam(arq.size) + " compactada para " + cxTam(cxPronto.size) + "."; }
  catch (x) { $("#cxerro").textContent = x.message; $("#cxarq").value = ""; $("#cxondebox").hidden = true; }
  finally { $("#cxok").disabled = false; }
}
async function cxSalvar(ev) {
  ev.preventDefault(); $("#cxerro").textContent = "";
  const erro = (t, campo) => { $("#cxerro").textContent = t; if (campo) $(campo).focus(); };
  const valor = cxValor($("#cxvalor").value), digitado = $("#cxquem").value.trim().replace(/\s+/g, " ");
  if (!valor) return erro("Valor inválido. Escreva assim: 150,00", "#cxvalor");
  if (!digitado) return erro("Informe a pessoa.", "#cxquem");
  const agendar = $("#cxag").checked;
  if (!$("#cxdata").value) return erro("Escolha a data.", "#cxdata");
  if (!agendar && $("#cxdata").value > hoje) return erro("A data não pode ser futura. Para pagar depois, marque Agendar.", "#cxdata");
  if (agendar && $("#cxdata").value < hoje && !(cxAgenda && cxAgenda.id)) return erro("A data do agendamento não pode ser passada.", "#cxdata");
  const centro = $("#cxcentro").value.trim().toUpperCase();
  if (centro && !/^[0-9A-Z.\-]{1,20}$/.test(centro)) return erro("Centro de custo: só números, letras, ponto ou hífen.", "#cxcentro");
  const cadastrado = ((cxListas && cxListas.pessoas) || []).find(p => cxChave(p) === cxChave(digitado)), arquivo = cxPronto, onde = $("#cxonde").value;
  const l = { data: $("#cxdata").value, tipo: cxTipo, valor, favorecido: cadastrado || digitado, funcionario: !!cadastrado, obra: $("#cxobra").value, categoria: $("#cxcat").value, descricao: $("#cxdesc").value,
    centro, veiculo: $("#cxveic").value.trim().toUpperCase(), devolver: cxTipo === "SAIDA" && !agendar && $("#cxdev").checked };
  $("#cxok").disabled = true;
  try {
    if (agendar) {
      await api("salvarCaixaAgenda", { ...l, id: cxAgenda && cxAgenda.id, proxima: l.data, repete: $("#cxrep").value });
      $("#cxdlg").close(); await cxCarregar();
      return aviso(cxAgenda && cxAgenda.id ? "Pagamento agendado alterado." : "Agendado para " + br(l.data) + ". Aparece em \"A pagar\" e no sino nesse dia.");
    }
    if (cxTipo === "SAIDA" && valor > cxDados.saldo && !(await confirmar("O caixa tem " + brl(cxDados.saldo) + " e esta saída é de " + brl(valor) + ". O saldo vai ficar negativo. Lançar mesmo assim?"))) return;
    const novo = await api("salvarCaixa", l);
    $("#cxdlg").close();
    let falha = "";
    if (arquivo) try { await cxGuardar(novo, arquivo, onde); } catch (x) { falha = x.message; }
    await cxCarregar();
    aviso(falha ? "Lançamento nº " + novo.id + " salvo, mas o comprovante não foi: " + falha + " Use Anexar na lista." : "Lançamento nº " + novo.id + " salvo.", !!falha);
  } catch (x) { lgErro("#cxerro", x); } finally { $("#cxok").disabled = false; }
}
// ---- onde guardar: Google Drive (se houver conta conectada) ou o computador de quem está lançando ----
function cxOpcoesOnde() {
  const antes = localStorage.getItem("cf2:cxonde"); // cada aparelho lembra a última escolha
  $("#cxonde").replaceChildren(...(cxComDrive ? [h("option", { value: "drive" }, "Google Drive da empresa")] : []), h("option", { value: "local" }, "Neste computador ou celular"));
  if (cxComDrive && antes === "local") $("#cxonde").value = "local";
}
const cxNomeArq = (l, tipo) => "Caixa " + String(l.id).padStart(5, "0") + " " + l.data + " " + cxChave(l.favorecido).replace(/[^A-Z0-9 ]/g, "").slice(0, 40).trim() + (tipo === "application/pdf" ? ".pdf" : tipo === "image/webp" ? ".webp" : ".jpg");
async function cxGuardar(l, arquivo, onde) {
  if (onde === "drive") return api("caixaDrive", "enviar", l.id, arquivo);
  const nome = cxNomeArq(l, arquivo.type), url = URL.createObjectURL(arquivo);
  baixarPng(nome, url); setTimeout(() => URL.revokeObjectURL(url), 60000);
  await api("caixaComprovanteLocal", l.id, nome);
}
async function cxAnexarDepois() {
  const arq = $("#cxanexo").files[0], l = cxDados.linhas.find(x => x.id === cxAnexoId); $("#cxanexo").value = "";
  if (!arq || !l) return;
  try {
    const b = await cxCompactar(arq);
    const salvar = async onde => {
      $("#cxcfg").close();
      await cxGuardar(l, b, onde); await cxCarregar();
      aviso(onde === "drive" ? "Comprovante guardado no Google Drive (" + cxTam(b.size) + ")." : "Comprovante salvo na pasta de downloads deste aparelho (" + cxTam(b.size) + ").");
    };
    $("#cxcfgtit").textContent = "Onde guardar o comprovante?";
    $("#cxcfgcorpo").replaceChildren(h("p", { className: "dica" }, "No computador, só quem usa esse aparelho consegue abrir o arquivo."),
      h("div", { className: "barra" }, ...(cxComDrive ? [h("button", { type: "button", onclick: () => salvar("drive") }, "Google Drive da empresa")] : []), h("button", { type: "button", className: cxComDrive ? "sec" : "", onclick: () => salvar("local") }, "Neste computador ou celular")));
    $("#cxcfg").showModal();
  } catch (x) { aviso(x.message, true); }
}
async function cxVer(l) {
  const b = await api("caixaDrive", "ver", l.id);
  URL.revokeObjectURL(cxVerUrl); cxVerUrl = URL.createObjectURL(b);
  $("#cxvertit").textContent = brl(l.valor) + " · " + l.favorecido + " · " + br(l.data);
  $("#cxvercorpo").replaceChildren(l.comprovanteTipo === "application/pdf" ? h("p", {}, h("a", { href: cxVerUrl, target: "_blank", rel: "noopener" }, "Abrir o PDF")) : h("img", { src: cxVerUrl, alt: "Comprovante do lançamento " + l.id }));
  $("#cxver").showModal();
}
async function cxCancelar(l) {
  const motivo = String(await perguntar("Cancelar " + brl(l.valor) + " de " + l.favorecido + "? O lançamento continua na lista, riscado, e sai do saldo. Escreva o motivo:", false, true) || "").trim();
  if (!motivo) return;
  await api("cancelarCaixa", l.id, motivo);
  await cxCarregar(); aviso("Lançamento nº " + l.id + " cancelado.");
}
function cxExcel() {
  if (!cxDados) return;
  const ls = cxVisiveis();
  if (!ls.length) return aviso("Não há lançamentos para exportar.", true);
  const cab = ["Nº", "DATA", "TIPO", "VALOR", "PARA / DE QUEM", "FUNCIONÁRIO", "OBRA", "CATEGORIA", "DESCRIÇÃO", "CENTRO DE CUSTO", "VEÍCULO", "A DEVOLVER", "COMPROVANTE", "LANÇADO POR", "CANCELADO", "MOTIVO"];
  const linhas = ls.map(l => ({ "Nº": l.id, DATA: br(l.data), TIPO: l.tipo === "SAIDA" ? "SAÍDA" : "ENTRADA", VALOR: l.tipo === "SAIDA" ? -l.valor : l.valor, "PARA / DE QUEM": l.favorecido, "FUNCIONÁRIO": l.funcionario ? "SIM" : "NÃO", OBRA: l.obra,
    CATEGORIA: l.categoria, "DESCRIÇÃO": l.descricao, "CENTRO DE CUSTO": l.centro, "VEÍCULO": l.veiculo, "A DEVOLVER": l.devolver ? (l.acertado ? "ACERTADO" : "SIM") : "", COMPROVANTE: l.comprovante ? "GOOGLE DRIVE" : l.local ? "COMPUTADOR DE " + l.localPor + ": " + l.local : "NÃO", "LANÇADO POR": l.por, CANCELADO: l.cancelado ? "SIM" : "", MOTIVO: l.motivo }));
  baixarXlsx([tabelaXlsx("Caixa", { cabecalho: cab, linhas })], `Caixa_${$("#cxde").value}_a_${$("#cxate").value}.xlsx`);
}

// ---- tipos de pagamento: cadastrados antes, aparecem em Categoria na hora de lançar ----
const cxDoTipo = tipo => cxListas.categorias.filter(c => c.tipo === tipo).sort((a, b) => (a.nome === "Outros") - (b.nome === "Outros") || a.nome.localeCompare(b.nome, "pt-BR"));
async function cxTipos() {
  if (!cxDados) return;
  if (!cxListas) cxListas = await api("getCaixaListas");
  $("#cxcfgtit").textContent = "Tipos de pagamento";
  const bloco = (titulo, tipo) => {
    const campo = h("input", { maxLength: 40, autocomplete: "off", placeholder: tipo === "SAIDA" ? "Ex.: Hospedagem" : "Ex.: Venda de sucata", ariaLabel: "Novo tipo: " + titulo, oninput: ev => ev.target.setCustomValidity("") });
    return h("section", {}, h("h3", {}, titulo),
      h("form", { className: "barra", onsubmit: ev => { ev.preventDefault(); return cxAddTipo(tipo, campo); } }, campo, h("button", {}, "Adicionar")),
      ...cxDoTipo(tipo).map(c => h("div", { className: "cxusr" }, h("span", {}, c.nome), h("button", { type: "button", className: "sec", ariaLabel: "Remover " + c.nome, onclick: () => cxTirarTipo(c) }, "Remover"))));
  };
  $("#cxcfgcorpo").replaceChildren(h("p", { className: "dica" }, "Aparecem em Categoria na hora de lançar. Remover um tipo não muda os lançamentos já feitos."), bloco("Quando sai dinheiro", "SAIDA"), bloco("Quando entra dinheiro", "ENTRADA"));
  if (!$("#cxcfg").open) $("#cxcfg").showModal();
}
async function cxAddTipo(tipo, campo) {
  const nome = campo.value.trim().replace(/\s+/g, " ");
  if (!nome) return campo.focus();
  if (cxDoTipo(tipo).some(c => cxChave(c.nome) === cxChave(nome))) { campo.setCustomValidity("Esse tipo já está cadastrado."); return campo.reportValidity(); } // junto do campo: a faixa de avisos fica atrás da janela
  const novo = await api("salvarCaixaCategoria", tipo, nome);
  cxListas = { ...cxListas, categorias: [...cxListas.categorias, novo] };
  await cxTipos(); aviso(nome + " cadastrado.");
}
async function cxTirarTipo(c) {
  if (!(await confirmar("Remover " + c.nome + " da lista? Os lançamentos já feitos continuam com esse tipo."))) return;
  await api("excluirCaixaCategoria", c.id, c.nome);
  cxListas = { ...cxListas, categorias: cxListas.categorias.filter(x => x.id !== c.id) };
  await cxTipos(); aviso(c.nome + " removido.");
}

// ---- só ADMIN: conta do Google Drive e quem acessa ----
async function cxDrive() {
  const d = await api("caixaDrive", "estado"), corpo = [];
  cxComDrive = d.conectado;
  $("#cxcfgtit").textContent = "Google Drive dos comprovantes";
  if (!d.configurado) corpo.push(h("p", {}, "Falta cadastrar a chave do Google no Supabase (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET)."));
  else {
    corpo.push(h("p", {}, d.conectado ? "Conectado" + (d.email ? ": " + d.email : "") + ". Os comprovantes ficam na pasta “Controle Fábrica - Comprovantes do caixa”." : "Nenhuma conta conectada. Use a conta Google da empresa: os comprovantes vão para o Drive dela."));
    corpo.push(h("p", { className: "dica" }, "O app só enxerga os arquivos que ele mesmo criou." + (d.conectado ? " Ao trocar de conta, os comprovantes antigos continuam na conta anterior e deixam de abrir aqui." : "")));
    corpo.push(h("div", { className: "barra" }, h("button", { type: "button", onclick: cxConectar }, d.conectado ? "Trocar conta" : "Conectar conta Google"),
      ...(d.conectado ? [h("button", { type: "button", className: "sec", onclick: async () => { if (!(await confirmar("Desconectar o Google Drive? Os comprovantes do Drive não abrem aqui até conectar de novo, e os novos só podem ser salvos no computador. Os arquivos não são apagados."))) return; await api("caixaDrive", "desconectar"); await cxDrive(); } }, "Desconectar")] : [])));
  }
  $("#cxcfgcorpo").replaceChildren(...corpo);
  if (!$("#cxcfg").open) $("#cxcfg").showModal();
}
async function cxConectar() {
  const aba = open("", "_blank"); // aberta já no clique: depois da espera o navegador bloquearia
  try {
    const { url } = await api("caixaDrive", "autorizar");
    if (aba) { aba.opener = null; aba.location.href = url; } else location.href = url;
    addEventListener("focus", () => { if ($("#cxcfg").open) cxDrive(); }, { once: true });
  } catch (x) { if (aba) aba.close(); }
}
async function cxAcessos() {
  const us = await api("getCaixaAcessos");
  $("#cxcfgtit").textContent = "Quem acessa o caixa";
  $("#cxcfgcorpo").replaceChildren(h("p", { className: "dica" }, "Quem for marcado passa a ver o módulo Administração só com a aba CAIXA. Salários e documentos continuam só para o ADMIN."),
    ...us.map(u => {
      const c = h("input", { type: "checkbox", checked: u.acesso, disabled: u.perfil === "ADMIN" });
      c.onchange = async () => { c.disabled = true; try { await api("mudarCaixaAcesso", u.id, c.checked, u.usuario); } catch (x) { c.checked = !c.checked; } c.disabled = false; };
      return h("label", { className: "cxusr" }, c, u.nome ? u.nome + " (" + u.usuario + ")" : u.usuario, h("small", { className: "dica" }, u.perfil));
    }));
  $("#cxcfg").showModal();
}

if (typeof module !== "undefined") module.exports = { cxValor, cxTotais, cxAgrupar, cxFiltrar, cxChave };
