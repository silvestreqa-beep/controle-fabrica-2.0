// DOCUMENTOS DA OBRA: ART (Engenharia › ART) e carta traço (Qualidade › CARTA TRAÇO), com prazo, arquivo e alertas.
// Contas puras no começo (navegador e Node); telas depois. Banco: supabase/obra_documentos.sql.
const OD_AVISO_DIAS = 30; // "vence em N dias" a partir de N <= 30
const OD_AC_TOLERANCIA = 0.01; // diferença aceita entre a relação a/c escrita na carta e água ÷ cimento (arredondamento)
const OD_ATIVIDADE = { PROJETO: "Projeto", FABRICACAO: "Fabricação", MONTAGEM: "Montagem", PROJETO_EXECUCAO: "Projeto e execução", OUTRA: "Outra" };
const OD_STATUS = { ART: { ATIVA: "Em aberto", BAIXADA: "Baixada", CANCELADA: "Cancelada" }, CARTA_TRACO: { ATIVA: "Em uso", SUBSTITUIDA: "Substituída" } };

const odDias = (de, ate) => Math.round((Date.parse(ate + "T00:00:00Z") - Date.parse(de + "T00:00:00Z")) / 864e5);
const odNumero = v => (v === "" || v == null ? null : Number(v));
const odAc = d => { const c = odNumero(d.cimento), a = odNumero(d.agua); return c > 0 && a > 0 ? Math.round(a / c * 100) / 100 : null; };
const odTxt = n => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const odObraDe = o => String(o || "").split(" — ")[0].trim().toUpperCase(); // peça guarda "OBRA — ETAPA"

// alertas de um documento: [{ nivel: "ruim" | "alerta", texto }]
function odAlertasDoc(d, hoje) {
  if (d.status !== "ATIVA") return [];
  const r = [], poe = (nivel, texto) => r.push({ nivel, texto });
  if (d.tipo === "ART") {
    const n = odDias(hoje, d.fim);
    if (n < 0) poe("ruim", `prazo vencido há ${-n} ${n === -1 ? "dia" : "dias"}: prorrogue ou dê baixa`);
    else if (n <= OD_AVISO_DIAS) poe("alerta", n ? `prazo vence em ${n} ${n === 1 ? "dia" : "dias"}` : "prazo vence hoje");
    if (!d.assinada) poe("alerta", "falta a assinatura");
  } else {
    const ac = odAc(d), inf = odNumero(d.ac), r28 = odNumero(d.r28);
    if (ac != null && inf != null && Math.abs(ac - inf) > OD_AC_TOLERANCIA + 1e-9) poe("alerta", `a/c informada ${odTxt(inf)}, mas água ÷ cimento dá ${odTxt(ac)}`);
    if (r28 != null && r28 < Number(d.fck)) poe("ruim", `28 dias (${odTxt(r28)} MPa) abaixo do fck ${odTxt(d.fck)}`);
  }
  if (!d.arquivo) poe("alerta", "sem arquivo anexado");
  return r;
}
// obras de cliente em andamento sem nenhuma ART válida (obra INTERNA não precisa)
function odSemArt(docs, obras) {
  const tem = new Set(docs.filter(d => d.tipo === "ART" && d.status !== "CANCELADA").map(d => d.obra));
  return obras.filter(o => o.ATIVA !== "NÃO" && o.TIPO !== "INTERNA").map(o => odObraDe(o["ABREVIAÇÃO"])).filter(o => o && !tem.has(o));
}
// peças concretadas sem carta traço em uso com fck suficiente: [{ obra, fck, pecas, semCarta }]
function odSemCarta(docs, pecas) {
  const maior = {}, r = new Map();
  docs.filter(d => d.tipo === "CARTA_TRACO" && d.status === "ATIVA").forEach(d => { maior[d.obra] = Math.max(maior[d.obra] || 0, Number(d.fck)); });
  for (const p of pecas) {
    const obra = odObraDe(p.OBRA), fck = Number(p["FCK PROJETO"]);
    if (!obra || !(fck > 0) || (maior[obra] || 0) >= fck) continue;
    const k = obra + "|" + fck, x = r.get(k) || { obra, fck, pecas: 0, semCarta: !maior[obra] };
    r.set(k, { ...x, pecas: x.pecas + 1 });
  }
  return [...r.values()].sort((a, b) => a.obra.localeCompare(b.obra, "pt-BR") || a.fck - b.fck);
}
// rompimentos de 28 dias das peças da obra com o mesmo fck da carta (resist28: função que lê a resistência da peça)
function odRompimentos(d, pecas, resist28) {
  const v = pecas.filter(p => odObraDe(p.OBRA) === d.obra && Number(p["FCK PROJETO"]) === Number(d.fck)).map(resist28).filter(x => x != null);
  return v.length ? { n: v.length, media: Math.round(v.reduce((s, x) => s + x, 0) / v.length * 10) / 10, menor: Math.min(...v), abaixo: v.filter(x => x < Number(d.fck)).length } : null;
}
if (typeof module !== "undefined") module.exports = { odAc, odAlertasDoc, odSemArt, odSemCarta, odRompimentos };

// ---- TELA ----
var odDados = null, odObras = [], odF = { obra: "", todos: false };
const odPode = tipo => admin() || (tipo === "ART" ? engenharia() : qualidade());
const odSecao = tipo => $(tipo === "ART" ? "#enart" : "#qltraco");
const odPecas = () => (typeof qlDados !== "undefined" && qlDados ? qlDados.pecas : []);

async function odAbrir(tipo) {
  const s = odSecao(tipo);
  if (!odDados) s.replaceChildren(h("p", { className: "dica" }, "Carregando documentos…"));
  try { const [d, o] = await Promise.all([api("getObraDocs"), api("getObras")]); odDados = d; odObras = o.linhas; }
  catch (x) { s.replaceChildren(h("p", { className: "lgerro" }, x.message || String(x))); return; }
  odDesenhar(tipo);
}
function odDesenhar(tipo) {
  const s = odSecao(tipo), art = tipo === "ART", nome = art ? "ART" : "carta traço";
  if (odDados.falta) return s.replaceChildren(h("p", { className: "lgerro" }, "Documentos da obra ainda não ativados no servidor: rode supabase/obra_documentos.sql no Supabase."));
  const docs = odDados.docs.filter(d => d.tipo === tipo), obras = [...new Set([...odObras.filter(o => o.ATIVA !== "NÃO").map(o => odObraDe(o["ABREVIAÇÃO"])), ...docs.map(d => d.obra)])].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (odF.obra && !obras.includes(odF.obra)) odF.obra = "";
  const daObra = o => !odF.obra || o === odF.obra, lista = docs.filter(d => daObra(d.obra) && (odF.todos || d.status === "ATIVA"));
  const avisos = [...docs.filter(d => daObra(d.obra)).flatMap(d => odAlertasDoc(d, hoje).map(a => ({ ...a, obra: d.obra, texto: `${art ? "ART" : "Carta traço"} ${d.numero}: ${a.texto}`, abrir: () => odJanela(d) }))),
    ...(art ? odSemArt(docs, odObras).filter(daObra).map(o => ({ nivel: "ruim", obra: o, texto: "sem ART lançada", novo: true, abrir: () => odJanela({ tipo, obra: o }) }))
      : odSemCarta(docs, odPecas()).filter(x => daObra(x.obra)).map(x => ({ nivel: "alerta", obra: x.obra, novo: true, abrir: () => odJanela({ tipo, obra: x.obra, fck: x.fck }),
        texto: `${x.pecas} ${x.pecas === 1 ? "peça" : "peças"} com fck ${odTxt(x.fck)} e ${x.semCarta ? "nenhuma carta traço em uso" : "carta traço só de fck menor"}` })))]
    .sort((a, b) => (b.nivel === "ruim") - (a.nivel === "ruim"));
  s.replaceChildren(
    h("div", { className: "barra" }, h("select", { "aria-label": "Obra", onchange: e => { odF.obra = e.target.value; odDesenhar(tipo); } }, h("option", { value: "" }, "Todas as obras"), ...obras.map(o => h("option", { value: o, selected: o === odF.obra }, o))),
      odPode(tipo) ? fbBotao(art ? "+ ART" : "+ Carta traço", () => odJanela({ tipo, obra: odF.obra }), "") : "",
      h("label", { className: "odtodos" }, h("input", { type: "checkbox", checked: odF.todos, onchange: e => { odF.todos = e.target.checked; odDesenhar(tipo); } }), art ? " Mostrar baixadas e canceladas" : " Mostrar substituídas")),
    avisos.length ? h("details", { className: "odavisos", open: avisos.length <= 6 || !!odF.obra }, h("summary", {}, avisos.length === 1 ? "1 ponto para resolver" : avisos.length + " pontos para resolver"),
      h("ul", { className: "medalertas" }, ...avisos.map(a => h("li", { className: a.nivel }, h("button", { type: "button", disabled: a.novo && !odPode(tipo), onclick: a.abrir }, h("b", {}, a.obra), " · ", a.texto))))) : "",
    lista.length ? h("div", { className: "odlista" }, ...lista.map(odCartao)) : h("p", { className: "dica" }, `Nenhuma ${nome} ${odF.obra ? "nesta obra" : "lançada"}.` + (odPode(tipo) ? ` Toque em + ${art ? "ART" : "Carta traço"} para lançar.` : "")));
}
function odCartao(d) {
  const art = d.tipo === "ART", al = odAlertasDoc(d, hoje), rot = OD_STATUS[d.tipo][d.status], linha = (r, v) => (v ? [h("div", {}, h("small", {}, r + " "), v)] : []);
  const rp = art ? null : odRompimentos(d, odPecas(), p => resistDe(p, "R28")), ac = d.ac ?? odAc(d);
  return h("article", { className: "odcard" + (al.some(a => a.nivel === "ruim") ? " ruim" : al.length ? " alerta" : "") },
    h("div", { className: "odtopo" }, h("b", {}, d.obra), h("span", { className: "medselo " + (d.status === "ATIVA" ? "bom" : d.status === "BAIXADA" ? "pago" : "") }, rot)),
    h("strong", {}, art ? `ART ${d.numero} · ${OD_ATIVIDADE[d.atividade]}` : `Traço ${d.numero}${d.rev ? " · REV " + d.rev : ""} · fck ${odTxt(d.fck)} MPa`),
    ...(art ? [...linha("Responsável", d.responsavel && d.responsavel + (d.registro ? ` (${d.registro})` : "")), ...linha("Prazo", (d.inicio ? br(d.inicio) + " a " : "até ") + br(d.fim)), ...linha("Baixa em", d.baixaEm && br(d.baixaEm))]
      : [...linha("Concreteira", d.empresa), ...linha("Por m³", [d.cimento && `${odTxt(d.cimento)} kg de cimento${d.cimentoTipo ? " " + d.cimentoTipo : ""}`, d.agua && `${odTxt(d.agua)} L de água`, ac && `a/c ${odTxt(ac)}`].filter(Boolean).join(" · ")), ...linha("Slump", d.slump),
        ...linha("Ensaios da carta", [d.r7 != null && `7 dias ${odTxt(d.r7)}`, d.r28 != null && `28 dias ${odTxt(d.r28)} MPa`].filter(Boolean).join(" · ")),
        ...linha("Rompimentos da obra", rp && `${rp.n} de 28 dias · média ${odTxt(rp.media)} · menor ${odTxt(rp.menor)} MPa${rp.abaixo ? ` · ${rp.abaixo} abaixo do fck` : ""}`)]),
    al.length ? h("ul", {}, ...al.map(a => h("li", { className: a.nivel }, a.texto))) : "",
    h("div", { className: "barra" }, d.arquivo ? fbBotao("Ver arquivo", () => cmAbrirArquivo({ ID: d.id, ARQUIVO: d.arquivo }, "getObraDocArquivo")) : "", fbBotao(odPode(d.tipo) ? "Editar" : "Ver", () => odJanela(d))));
}

function odJanela(d) {
  const art = d.tipo === "ART", novo = !d.id, pode = odPode(d.tipo), T = (v, max, ex) => h("input", { type: "text", value: v ?? "", maxLength: max, autocomplete: "off", ...ex }), N = (v, min, max, step = "0.1") => h("input", { type: "number", inputMode: "decimal", min, max, step, value: v ?? "" });
  const obras = [...new Set([...odObras.filter(o => o.ATIVA !== "NÃO").map(o => odObraDe(o["ABREVIAÇÃO"])), d.obra])].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const e = { obra: h("select", {}, h("option", { value: "" }, "Escolha a obra"), ...obras.map(o => h("option", { value: o, selected: o === d.obra }, o))), numero: T(d.numero, 60), status: medSel(OD_STATUS[d.tipo], d.status || "ATIVA"), empresa: T(d.empresa, 120), data: medData(d.data), obs: medTexto(d.obs, 500),
    ...(art ? { atividade: medSel({ "": "Escolha", ...OD_ATIVIDADE }, d.atividade || ""), responsavel: T(d.responsavel, 120), registro: T(d.registro, 40), inicio: medData(d.inicio), fim: medData(d.fim), baixaEm: medData(d.baixaEm) }
      : { rev: T(d.rev, 10), fck: N(d.fck, 5, 150), cimento: N(d.cimento, 50, 1000), cimentoTipo: T(d.cimentoTipo, 80), agua: N(d.agua, 20, 500), ac: N(d.ac, 0.15, 1.5, "0.01"), slump: T(d.slump, 40), r7: N(d.r7, 0, 200), r28: N(d.r28, 0, 200) }) };
  const assinada = h("input", { type: "checkbox", checked: !!d.assinada }), arq = h("input", { type: "file", accept: "application/pdf,image/*" }), conta = h("small", { className: "dica", role: "status" }), erro = fbErro(), F = ffCampo;
  const baixa = art ? F("Data da baixa", e.baixaEm, "quando o CREA registrou") : "";
  const mostra = () => { if (art) return (baixa.hidden = e.status.value !== "BAIXADA"); const ac = odAc({ cimento: e.cimento.value, agua: e.agua.value }); conta.textContent = ac == null ? "" : `Pela conta, água ÷ cimento = ${odTxt(ac)}.` + (e.ac.value && Math.abs(ac - Number(e.ac.value)) > OD_AC_TOLERANCIA + 1e-9 ? " Está diferente da carta: confirme com a concreteira." : ""); };
  const campos = art ? [F("Obra", e.obra), F("Número da ART", e.numero, "como está no alto do documento"), F("Do que é a ART", e.atividade), F("Situação", e.status), baixa, F("Responsável técnico", e.responsavel), F("CREA", e.registro, "opcional"), F("Empresa contratada", e.empresa, "opcional"), F("Data de registro", e.data, "opcional"), F("Início", e.inicio, "opcional"), F("Previsão de término", e.fim, `o programa avisa ${OD_AVISO_DIAS} dias antes`)]
    : [F("Obra", e.obra), F("Número ou código do traço", e.numero), F("Revisão", e.rev, "opcional"), F("Situação", e.status), F("Concreteira", e.empresa), F("Data da carta", e.data, "opcional"), F("fck (MPa)", e.fck), F("Slump", e.slump, "Ex.: 220 ± 20 mm"), F("Cimento (kg por m³)", e.cimento), F("Tipo do cimento", e.cimentoTipo, "Ex.: CP V ARI"), F("Água (L por m³)", e.agua), F("Relação a/c da carta", e.ac, "copie o número escrito na carta"), F("Resultado de 7 dias (MPa)", e.r7, "opcional"), F("Resultado de 28 dias (MPa)", e.r28, "se houver mais de um, use o menor")];
  const form = h("form", { noValidate: true }, h("div", { className: "ffform" }, ...campos), conta, art ? h("label", { className: "odtodos" }, assinada, " O arquivo está assinado") : "", F("Observação", e.obs, "opcional"),
    pode ? F(d.arquivo ? "Trocar o arquivo" : "Arquivo", arq, (d.arquivo ? `Atual: ${d.arquivo}. ` : "") + "PDF ou foto, até 4 MB") : "", erro);
  form.oninput = mostra; mostra();
  const salvar = h("button", { type: "submit" }, "Salvar"), falha = (el, msg) => { erro.textContent = msg; el.focus(); };
  form.onsubmit = async ev => {
    ev.preventDefault(); erro.textContent = "";
    for (const [k, msg] of [["obra", "Escolha a obra."], ["numero", "Escreva o número."], ...(art ? [["atividade", "Escolha do que é a ART."], ["fim", "Informe a previsão de término."]] : [["fck", "Informe o fck."]])]) if (!e[k].value.trim()) return falha(e[k], msg);
    if (art && e.inicio.value && e.fim.value < e.inicio.value) return falha(e.fim, "O término não pode ser antes do início.");
    if (art && e.status.value === "BAIXADA" && !e.baixaEm.value) return falha(e.baixaEm, "Informe a data da baixa.");
    const ruim = Object.values(e).find(x => x.type === "number" && !x.checkValidity()); if (ruim) return falha(ruim, `Confira este número: o normal é entre ${odTxt(ruim.min)} e ${odTxt(ruim.max)}.`);
    salvar.disabled = true;
    try {
      const f = arq.files[0], dados = f ? await cmLerArquivo(f) : null, v = Object.fromEntries(Object.entries(e).map(([k, x]) => [k, x.value.trim()]));
      if (art && v.status !== "BAIXADA") v.baixaEm = "";
      odDados = await api("salvarObraDoc", { ...v, id: d.id || null, tipo: d.tipo, assinada: art && assinada.checked, arquivo: f ? f.name.slice(-200) : "" }, dados);
    } catch (x) { erro.textContent = x.message || String(x); salvar.disabled = false; return; }
    fechar(); odDesenhar(d.tipo); aviso(art ? "ART salva." : "Carta traço salva.");
  };
  form.append(h("div", { className: "barra fim" }, pode ? salvar : "", pode && !novo ? fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir ${art ? "a ART" : "a carta traço"} ${d.numero} e o arquivo dela? Não dá para desfazer. Se ela só deixou de valer, mude a Situação.`))) return;
    try { odDados = await api("excluirObraDoc", d.id); } catch (x) { erro.textContent = x.message || String(x); return; }
    fechar(); odDesenhar(d.tipo); aviso("Documento excluído.");
  }) : "", fbBotao(pode ? "Cancelar" : "Fechar", () => fechar())));
  if (!pode) medTravar(form);
  const fechar = fbJanela(novo ? (art ? "Nova ART" : "Nova carta traço") : (art ? "ART " : "Carta traço ") + d.numero, form);
}
// aviso no topo de Engenharia › OBRAS: é a primeira tela do módulo
async function odAvisoObras(obras) {
  const el = $("#enartaviso"); let r;
  try { r = await window.sbApi("getObraDocs"); } catch (x) { return; } // sem rede: a aba ART mostra o erro
  if (r.falta) return;
  const sem = odSemArt(r.docs, obras).length, venc = r.docs.filter(d => d.tipo === "ART" && d.status === "ATIVA" && d.fim < hoje).length;
  const t = [sem && `${sem} ${sem === 1 ? "obra" : "obras"} sem ART`, venc && `${venc} ART com prazo vencido`].filter(Boolean).join(" · ");
  el.hidden = !t; el.replaceChildren(h("span", {}, h("b", {}, t)), fbBotao("Ver ART", () => mostrar("enart")));
}
