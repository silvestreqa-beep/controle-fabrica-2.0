// ADMINISTRAÇÃO › ALOJAMENTOS: alojamentos e casas de locação, moradores, manutenção e itens obrigatórios. Banco: supabase/alojamentos.sql.
// Contas puras no começo (testáveis sem tela), tela no fim. Não usa $ nem hoje ao carregar: este arquivo entra antes do script da página.

const AL_TIPOS = { CASA_SUITE: ["🏠", "Casa suíte"], VAGA: ["🛏️", "Vaga individual"], KITNET: ["🏢", "Kitnet"], CONTAINER: ["📦", "Container moradia"], LOCACAO: ["🔑", "Casa de locação"], SITIO: ["🌳", "Local sítio"] };
const AL_SEM_TIPO = ["🏚️", "Tipo a definir"];
// [ícone, nome, prazo em dias até a próxima conferência] — shortcut: prazos fixos, passar para o cadastro se cada casa precisar de um
const AL_MANUT = { ELETRICA: ["⚡", "Elétrica", 90], HIDRAULICA: ["🚿", "Hidráulica", 90], LIMPEZA: ["🧹", "Limpeza", 7] };
// [ícone, nome, quantos por casa: 1 = um por vaga, 0 = um só]
const AL_ITENS = { ARMARIO: ["🗄️", "Armário", 1], CAMA: ["🛏️", "Cama", 1], VENTILADOR: ["🌀", "Ventilador", 1], ROUPA_CAMA: ["🧺", "Roupa de cama", 1], TAMPA_PRIVADA: ["🚽", "Tampa da privada", 0] };
const AL_ESTADO = { OK: ["Em dia", "bom"], ATRASADA: ["Atrasada", "atento"], PROBLEMA: ["Com problema", "ruim"], NUNCA: ["Sem registro", "azul"] };

const alTipo = t => AL_TIPOS[t] || AL_SEM_TIPO;
// não existe emoji de container moradia: desenho próprio (texto fixo, sem dado do usuário); nos menus de texto fica o 📦
const AL_SVG = { CONTAINER: '<svg viewBox="0 0 48 48" width="1em" height="1em" role="img" aria-label="Container moradia"><path d="M3 13 6 7h36l3 6z" fill="#3e4c59"/><rect x="3" y="13" width="42" height="27" rx="1.5" fill="#2f80c0"/>'
  + [7, 11, 15, 19, 23, 27, 31, 35, 39].map(x => '<rect x="' + x + '" y="16" width="1.6" height="21" fill="#226399"/>').join("")
  + '<rect x="3" y="13" width="42" height="3" fill="#1d5486"/><rect x="3" y="37" width="42" height="3" fill="#1d5486"/><rect x="8" y="20" width="12" height="9" rx="1" fill="#d8ecfb" stroke="#fff" stroke-width="1.2"/><path d="M14 20v9M8 24.5h12" stroke="#fff" stroke-width="1.2"/>'
  + '<rect x="28" y="19" width="10" height="18" rx="1" fill="#f0b23e"/><circle cx="35.6" cy="28.5" r="1.1" fill="#7a4b00"/><rect x="2" y="40" width="44" height="2.5" rx="1" fill="#9aa5b1"/></svg>' };
// ícone do tipo como elemento: desenho próprio quando houver, senão o emoji
function alIcone(t, cls = "alico") { const s = h("span", { className: cls, "aria-hidden": "true" }); if (AL_SVG[t]) s.innerHTML = AL_SVG[t]; else s.textContent = alTipo(t)[0]; return s; }
const alDias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
const alHaDias = (d, dia) => { const n = alDias(d, dia); return n <= 0 ? "hoje" : n === 1 ? "ontem" : "há " + n + " dias"; };
// mora lá no dia: entrou até o dia e não saiu (no dia da saída a vaga já está livre)
const alMoradores = (estadias, codigo, dia) => estadias.filter(e => e.codigo === codigo && e.entrada <= dia && (!e.saida || e.saida > dia));
// situação de cada tipo de manutenção pela última conferência (a lista vem da mais nova para a mais velha)
function alManut(manut, codigo, dia) {
  return Object.fromEntries(Object.entries(AL_MANUT).map(([t, [, , prazo]]) => {
    const u = manut.find(m => m.codigo === codigo && m.tipo === t && m.data <= dia);
    return [t, { ultima: u || null, estado: !u ? "NUNCA" : u.situacao === "PROBLEMA" ? "PROBLEMA" : alDias(u.data, dia) > prazo ? "ATRASADA" : "OK" }];
  }));
}
// itens obrigatórios: quanto precisa (pelas vagas, se ninguém mudou), quanto tem e quanto falta; tem vazio = ainda não conferido
function alItens(u) {
  return Object.entries(AL_ITENS).map(([k, [, , porVaga]]) => {
    const i = (u.itens || {})[k] || {}, precisa = i.precisa ?? (porVaga ? u.capacidade || 1 : 1), tem = i.tem ?? null;
    return { k, precisa, tem, em: i.em || "", falta: tem == null ? 0 : Math.max(0, precisa - tem) };
  });
}
// resumo de uma unidade para o cartão e os números do topo
function alResumo(u, d, dia) {
  const mor = alMoradores(d.estadias, u.codigo, dia), man = alManut(d.manutencoes, u.codigo, dia), it = alItens(u), est = Object.values(man).map(m => m.estado);
  const falta = it.filter(i => i.falta), conferir = it.filter(i => i.tem == null), livres = u.capacidade ? Math.max(0, u.capacidade - mor.length) : 0;
  const cor = est.includes("PROBLEMA") || falta.length || (u.capacidade && mor.length > u.capacidade) ? "ruim" : est.includes("ATRASADA") ? "atento" : est.includes("NUNCA") || conferir.length || !u.tipo ? "azul" : "bom";
  return { u, mor, man, it, falta, conferir, livres, cor };
}

// ---- tela ----
let alDados = null, alFiltro = "", alTipoVista = "", alReq = 0;
const AL_NUMEROS = [["", "Unidades em uso", "toque para ver todas", r => r.u.ativa], ["LIVRE", "Vagas livres", "unidades com vaga", r => r.u.ativa && r.livres > 0, r => r.livres],
  ["MORADOR", "Moradores", "hoje", r => r.mor.length > 0, r => r.mor.length], ["PROBLEMA", "Com problema", "elétrica, hidráulica ou limpeza", r => Object.values(r.man).some(m => m.estado === "PROBLEMA")],
  ["ATRASADA", "Conferência atrasada", "ou nunca feita", r => r.u.ativa && Object.values(r.man).some(m => ["ATRASADA", "NUNCA"].includes(m.estado))], ["ITENS", "Faltam itens", "ou falta conferir", r => r.u.ativa && (r.falta.length || r.conferir.length)]];

async function alAbrir() {
  const req = ++alReq; $("#alaviso").hidden = true; $("#alnova").onclick = () => alJanela(""); $("#albusca").oninput = alDesenhar;
  if (!alDados) $("#allista").replaceChildren(h("p", { className: "dica" }, "Carregando…"));
  try {
    if (!cad) { cad = await api("getCadastros"); preencher(); }
    const d = await api("getAlojamentos");
    if (req !== alReq) return;
    alDados = d; alDesenhar();
  } catch (x) {
    if (req !== alReq) return;
    alDados = null; $("#allista").replaceChildren(); $("#alnums").replaceChildren(); $("#alaviso").textContent = x.message; $("#alaviso").hidden = false;
  }
}
const alPassa = r => {
  const b = ($("#albusca").value || "").trim().toLowerCase(), num = AL_NUMEROS.find(n => n[0] === alFiltro);
  return (!alTipoVista || (r.u.tipo || "SEM") === alTipoVista) && (alFiltro ? num[3](r) : true)
    && (!b || [r.u.codigo, r.u.endereco, alTipo(r.u.tipo)[1], ...r.mor.map(m => m.nome)].some(x => String(x).toLowerCase().includes(b)));
};
function alDesenhar() {
  if (!alDados) return;
  const todos = alDados.unidades.map(u => alResumo(u, alDados, hoje));
  $("#alnums").replaceChildren(...AL_NUMEROS.map(([id, titulo, sub, teste, conta]) => {
    const l = todos.filter(teste), n = conta ? l.reduce((s, r) => s + conta(r), 0) : l.length, on = alFiltro === id && !!id;
    const cor = id === "PROBLEMA" ? "ruim" : id === "ATRASADA" || id === "ITENS" ? "atento" : id === "LIVRE" ? "bom" : "neutro";
    const b = h("button", { type: "button", className: `fbnum ${cor}${n ? "" : " zero"}${on ? " on" : ""}`, onclick: () => { alFiltro = on ? "" : id; alDesenhar(); } }, h("b", {}, String(n)), h("span", {}, titulo), h("small", {}, sub));
    b.setAttribute("aria-pressed", String(on)); return b;
  }));
  const chip = (v, [ico, nome]) => { const on = alTipoVista === v, b = h("button", { type: "button", className: on ? "" : "sec", onclick: () => { alTipoVista = v; alDesenhar(); } }, AL_SVG[v] ? alIcone(v, "alico pq") : ico, " " + nome); b.setAttribute("aria-pressed", String(on)); return b; };
  $("#altipos").replaceChildren(chip("", ["🏘️", "Todos"]), ...Object.entries(AL_TIPOS).map(([k, v]) => chip(k, v)), ...(alDados.unidades.some(u => !u.tipo) ? [chip("SEM", AL_SEM_TIPO)] : []));
  const lista = todos.filter(alPassa).sort((a, b) => (b.u.ativa - a.u.ativa) || a.u.codigo.localeCompare(b.u.codigo, "pt-BR", { numeric: true }));
  $("#allista").replaceChildren(...(lista.length ? lista.map(alCartao) : [h("p", { className: "dica" }, alDados.unidades.length ? "Nenhuma unidade com esse filtro." : "Nenhuma unidade cadastrada. Toque em + Nova unidade.")]));
  $("#alnomes").replaceChildren(...cad.pessoas.filter(p => p.ATIVO !== "NÃO" && p.NOME).map(p => h("option", { value: p.NOME }, p.EMPRESA || "")));
}
function alCartao(r) {
  const { u, mor } = r, [ico, nome] = alTipo(u.tipo), abrir = () => alJanela(u.codigo);
  const ocupa = u.capacidade ? mor.length + " de " + u.capacidade + (u.capacidade === 1 ? " vaga" : " vagas") + (mor.length > u.capacidade ? " ⚠️ acima da capacidade" : "") : mor.length + " morador(es) · vagas a definir";
  const manut = Object.entries(r.man).map(([t, m]) => { const [mi, mn] = AL_MANUT[t]; return h("span", { className: "fbselo " + AL_ESTADO[m.estado][1], title: mn + ": " + AL_ESTADO[m.estado][0] }, mi + " " + (m.ultima ? alHaDias(m.ultima.data, hoje) : "nunca")); });
  const itens = r.falta.length ? "⚠️ Falta: " + r.falta.map(i => AL_ITENS[i.k][0] + " " + i.falta + " " + AL_ITENS[i.k][1].toLowerCase()).join(", ")
    : r.conferir.length ? "📋 Conferir: " + r.conferir.map(i => AL_ITENS[i.k][0]).join(" ") : "✅ Itens completos";
  return h("div", { className: "lgcard alcard " + r.cor + (u.ativa ? "" : " inativa"), onclick: abrir },
    h("div", { className: "alcab" }, alIcone(u.tipo), h("div", {}, h("b", {}, u.codigo), h("small", {}, nome + (u.ativa ? "" : " · fora de uso")))),
    u.endereco ? h("small", { className: "dica" }, "📍 " + u.endereco) : "",
    h("div", {}, h("small", {}, "👥 " + ocupa), h("div", { className: "alvagas", "aria-hidden": "true" }, h("i", { style: `width: ${u.capacidade ? Math.min(100, Math.round(mor.length / u.capacidade * 100)) : 0}%` })),
      h("small", {}, mor.length ? mor.map(m => m.nome).join(", ") : "Vazia")),
    h("div", { className: "fbselos" }, ...manut), h("small", {}, itens),
    h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: ev => { ev.stopPropagation(); abrir(); } }, "Abrir ›")));
}

// ---- janela de uma unidade: moradores, manutenção, itens e dados ----
const AL_ABAS = [["MORADORES", "👥 Moradores"], ["MANUT", "🛠️ Manutenção"], ["ITENS", "📦 Itens"], ["DADOS", "📝 Dados"]];
function alJanela(codigo, aba = "MORADORES") {
  document.querySelector(".aldlg")?.remove();
  let cod = codigo, vista = codigo ? aba : "DADOS";
  const corpo = h("div", { className: "alcorpo" }), titulo = h("b", {}), abas = h("div", { className: "barra", role: "group", "aria-label": "Partes da unidade" }), erro = h("div", { className: "lgerro", role: "alert" });
  const dlg = h("dialog", { className: "pergunta aldlg", onclose: () => dlg.remove() }, h("div", { className: "alcab" }, titulo, h("button", { type: "button", className: "sec", onclick: () => dlg.close() }, "Fechar")), abas, erro, corpo);
  const salvar = async (acao, ...a) => { erro.textContent = ""; try { await api(acao, ...a); } catch (x) { erro.textContent = x.message; return false; } alDados = await api("getAlojamentos"); alDesenhar(); desenhar(); return true; };
  function desenhar() {
    const u = alDados.unidades.find(x => x.codigo === cod) || { codigo: "", tipo: "", capacidade: null, ativa: true, itens: {} }, [ico, nome] = alTipo(u.tipo);
    titulo.replaceChildren(...(cod ? [alIcone(u.tipo, "alico pq"), " " + u.codigo + " · " + nome] : ["🏗️ Nova unidade"]));
    abas.replaceChildren(...AL_ABAS.filter(([v]) => cod || v === "DADOS").map(([v, t]) => { const b = h("button", { type: "button", className: v === vista ? "" : "sec", onclick: () => { vista = v; erro.textContent = ""; desenhar(); } }, t); b.setAttribute("aria-pressed", String(v === vista)); return b; }));
    corpo.replaceChildren(...{ MORADORES: alMoradoresTela, MANUT: alManutTela, ITENS: alItensTela, DADOS: alDadosTela }[vista](u, salvar, erro, novo => { cod = novo; vista = "MORADORES"; desenhar(); }, () => dlg.close()));
  }
  document.body.append(dlg); desenhar(); dlg.showModal();
}
const alCampo = (rotulo, el) => h("label", {}, rotulo, el);
const alHist = (cab, linhas, vazio) => linhas.length ? h("div", { className: "rolagem" }, h("table", {}, h("thead", {}, h("tr", {}, ...cab.map(c => h("th", {}, c)))), h("tbody", {}, ...linhas))) : h("p", { className: "dica" }, vazio);
const alExcluir = (acao, id, salvar, pergunta) => h("button", { type: "button", className: "sec", onclick: async () => { if (await confirmar(pergunta)) salvar(acao, id); } }, "Excluir");

function alMoradoresTela(u, salvar, erro) {
  const mor = alMoradores(alDados.estadias, u.codigo, hoje), hist = alDados.estadias.filter(e => e.codigo === u.codigo);
  const nome = h("input", { list: "alnomes", maxLength: 80, autocomplete: "off", placeholder: "Funcionário ou outra pessoa" }), entrada = h("input", { type: "date", value: hoje, max: hoje }), obs = h("input", { maxLength: 200, autocomplete: "off" });
  const colocar = async () => {
    const n = nome.value.trim().replace(/\s+/g, " ").toUpperCase(), d = entrada.value;
    if (n.length < 2) return erro.textContent = "Digite o nome do morador.";
    if (!d || d > hoje) return erro.textContent = "Escolha a data de entrada, até hoje.";
    if (u.capacidade && mor.length >= u.capacidade && !(await confirmar(u.codigo + " já está cheia (" + u.capacidade + " vagas). Colocar mesmo assim?"))) return;
    const outra = alDados.estadias.find(e => e.nome === n && !e.saida && e.codigo !== u.codigo);
    if (outra) { if (!(await confirmar(n + " está em " + outra.codigo + ". Registrar a saída de lá em " + br(d) + " e trazer para " + u.codigo + "?"))) return; if (!(await salvar("salvarAlojEstadia", { ...outra, saida: d < outra.entrada ? outra.entrada : d }))) return; }
    if (await salvar("salvarAlojEstadia", { codigo: u.codigo, nome: n, entrada: d, observacao: obs.value })) aviso(n + " entrou em " + u.codigo + ".");
  };
  const atual = mor.map(e => { const s = h("input", { type: "date", value: hoje, min: e.entrada, max: hoje, "aria-label": "Data de saída de " + e.nome });
    return h("li", {}, h("span", {}, "🧑 ", h("b", {}, e.nome), h("small", {}, " desde " + br(e.entrada) + (alPessoa(e.nome) ? " · " + alPessoa(e.nome) : " · não é funcionário"))),
      h("span", { className: "barra" }, s, h("button", { type: "button", className: "sec", onclick: async () => s.value && await confirmar("Registrar a saída de " + e.nome + " de " + u.codigo + " em " + br(s.value) + "?") && salvar("salvarAlojEstadia", { ...e, saida: s.value }) }, "🚪 Registrar saída"))); });
  return [h("p", {}, "👥 " + (u.capacidade ? mor.length + " de " + u.capacidade + " vagas ocupadas" : mor.length + " morador(es). Informe as vagas em Dados.")),
    mor.length ? h("ul", { className: "allista" }, ...atual) : h("p", { className: "dica" }, "Ninguém morando aqui agora."),
    h("fieldset", { className: "egbloco" }, h("legend", {}, "➕ Colocar morador"), h("div", { className: "lgcampos" }, alCampo("Nome", nome), alCampo("Entrada", entrada), h("label", { className: "cheio" }, "Observação", obs)),
      h("button", { type: "button", onclick: colocar }, "Colocar morador")),
    h("h4", {}, "📜 Histórico de estadias"),
    alHist(["Morador", "Entrada", "Saída", "Dias", ""], hist.map(e => h("tr", {}, h("td", {}, e.nome, e.observacao ? h("div", { className: "dica" }, e.observacao) : ""), h("td", {}, br(e.entrada)), h("td", {}, e.saida ? br(e.saida) : "mora aqui"),
      h("td", {}, String(alDias(e.entrada, e.saida || hoje))), h("td", {}, alExcluir("excluirAlojEstadia", e.id, salvar, "Excluir a estadia de " + e.nome + " de " + br(e.entrada) + "? Use só para corrigir um lançamento errado.")))), "Nenhuma estadia registrada.")];
}
const alPessoa = n => { const p = cad.pessoas.find(x => x.NOME === n); return p ? "funcionário" + (p.EMPRESA ? " " + p.EMPRESA : "") + (p.ATIVO === "NÃO" ? " (não ativo)" : "") : ""; };

function alManutTela(u, salvar, erro) {
  const man = alManut(alDados.manutencoes, u.codigo, hoje), hist = alDados.manutencoes.filter(m => m.codigo === u.codigo);
  let tipo = "LIMPEZA", sit = "OK";
  const escolha = (opcoes, atual, muda) => { const g = h("div", { className: "alicones", role: "group" }); const pinta = v => [...g.children].forEach(b => { b.className = b.dataset.v === v ? "" : "sec"; b.setAttribute("aria-pressed", String(b.dataset.v === v)); });
    g.append(...opcoes.map(([v, ico, t]) => { const b = h("button", { type: "button", onclick: () => { muda(v); pinta(v); } }, h("span", { "aria-hidden": "true" }, ico), t); b.dataset.v = v; return b; })); pinta(atual); return g; };
  const data = h("input", { type: "date", value: hoje, max: hoje }), desc = h("textarea", { rows: 2, maxLength: 300, placeholder: "O que foi visto ou feito" });
  const gravar = async () => {
    if (!data.value || data.value > hoje) return erro.textContent = "Escolha a data, até hoje.";
    if (sit === "PROBLEMA" && desc.value.trim().length < 3) { erro.textContent = "Conte qual é o problema."; return desc.focus(); }
    if (await salvar("salvarAlojManutencao", { codigo: u.codigo, tipo, data: data.value, situacao: sit, descricao: desc.value })) aviso(AL_MANUT[tipo][1] + " de " + u.codigo + " registrada.");
  };
  return [h("div", { className: "altiles" }, ...Object.entries(man).map(([t, m]) => { const [ico, nome, prazo] = AL_MANUT[t], [rot, cor] = AL_ESTADO[m.estado];
      return h("div", { className: "fbnum " + cor }, h("b", {}, ico), h("span", {}, nome + ": " + rot), h("small", {}, m.ultima ? br(m.ultima.data) + " (" + alHaDias(m.ultima.data, hoje) + ")" + (m.ultima.descricao ? " · " + m.ultima.descricao : "") : "Nenhuma conferência registrada"), h("small", {}, "Conferir a cada " + prazo + " dias")); })),
    h("fieldset", { className: "egbloco" }, h("legend", {}, "✍️ Registrar conferência"),
      escolha(Object.entries(AL_MANUT).map(([k, [ico, t]]) => [k, ico, t]), tipo, v => { tipo = v; }),
      escolha([["OK", "✅", "Tudo certo"], ["PROBLEMA", "⚠️", "Precisa conserto"]], sit, v => { sit = v; }),
      h("div", { className: "lgcampos" }, alCampo("Data", data), h("label", { className: "cheio" }, "Descrição", desc)), h("button", { type: "button", onclick: gravar }, "Salvar registro")),
    h("h4", {}, "📜 Histórico de manutenção"),
    alHist(["Data", "Tipo", "Resultado", "Descrição", ""], hist.map(m => h("tr", {}, h("td", {}, br(m.data)), h("td", {}, AL_MANUT[m.tipo][0] + " " + AL_MANUT[m.tipo][1]),
      h("td", {}, h("span", { className: "fbselo " + (m.situacao === "OK" ? "bom" : "ruim") }, m.situacao === "OK" ? "✅ Tudo certo" : "⚠️ Problema")), h("td", {}, m.descricao, m.por ? h("div", { className: "dica" }, "por " + m.por) : ""),
      h("td", {}, alExcluir("excluirAlojManutencao", m.id, salvar, "Excluir o registro de " + AL_MANUT[m.tipo][1].toLowerCase() + " de " + br(m.data) + "?")))), "Nenhuma manutenção registrada.")];
}

function alItensTela(u, salvar) {
  const linhas = alItens(u).map(i => ({ ...i, p: h("input", { type: "number", min: 0, max: 99, value: i.precisa, "aria-label": AL_ITENS[i.k][1] + ": precisa" }), t: h("input", { type: "number", min: 0, max: 99, value: i.tem ?? "", placeholder: "?", "aria-label": AL_ITENS[i.k][1] + ": tem" }) }));
  const gravar = async () => {
    const itens = Object.fromEntries(linhas.map(l => { const p = Math.max(0, Math.min(99, Number(l.p.value) || 0)), t = l.t.value === "" ? null : Math.max(0, Math.min(99, Number(l.t.value)));
      return [l.k, { precisa: p, tem: t, em: t === l.tem && p === l.precisa ? l.em : t == null ? "" : hoje }]; }));
    if (await salvar("salvarAlojUnidade", u.codigo, { ...u, itens })) aviso("Itens de " + u.codigo + " salvos.");
  };
  return [h("p", { className: "dica" }, "Conte o que tem na casa. Deixe \"Tem\" vazio se ainda não conferiu. A quantidade necessária começa pelo número de vagas."),
    h("div", { className: "rolagem" }, h("table", { className: "alitens" }, h("thead", {}, h("tr", {}, ...["Item", "Precisa", "Tem"].map(c => h("th", {}, c)))),
      h("tbody", {}, ...linhas.map(l => { const [ico, nome] = AL_ITENS[l.k];
        const s = l.tem == null ? ["📋 Conferir", "azul"] : l.falta ? ["⚠️ Falta " + l.falta, "ruim"] : ["✅ Completo", "bom"];
        return h("tr", {}, h("td", {}, h("span", { className: "alico pq", "aria-hidden": "true" }, ico), " " + nome, h("div", {}, h("span", { className: "fbselo " + s[1] }, s[0]), l.em ? h("small", { className: "dica" }, " conferido em " + br(l.em)) : "")), h("td", {}, l.p), h("td", {}, l.t)); })))),
    h("button", { type: "button", onclick: gravar }, "Salvar itens")];
}

function alDadosTela(u, salvar, erro, criada, fechar) {
  const codigo = h("input", { value: u.codigo, maxLength: 20, autocomplete: "off", placeholder: "Ex.: 13 ou 13C" }), tipo = h("select", {}, h("option", { value: "" }, AL_SEM_TIPO.join(" ")), ...Object.entries(AL_TIPOS).map(([k, v]) => h("option", { value: k, selected: k === u.tipo }, v.join(" "))));
  const end = h("input", { value: u.endereco || "", maxLength: 160, autocomplete: "off", placeholder: "Rua, número, bairro, cidade" }), cap = h("input", { type: "number", min: 1, max: 99, value: u.capacidade ?? "" }), area = h("input", { type: "number", min: 1, step: "0.01", value: u.area ?? "" });
  const obs = h("textarea", { rows: 3, maxLength: 300, value: u.observacao || "" }), ativa = h("input", { type: "checkbox", checked: u.ativa !== false });
  const gravar = async () => {
    const c = codigo.value.trim().replace(/\s+/g, " ").toUpperCase(), n = cap.value === "" ? null : Number(cap.value), a = area.value === "" ? null : Number(area.value);
    if (!c) { erro.textContent = "Informe o código."; return codigo.focus(); }
    if (n != null && !(Number.isInteger(n) && n >= 1 && n <= 99)) { erro.textContent = "Vagas: um número de 1 a 99."; return cap.focus(); }
    if (a != null && !(a > 0)) { erro.textContent = "Área: um número maior que zero."; return area.focus(); }
    if (await salvar("salvarAlojUnidade", u.codigo, { ...u, codigo: c, tipo: tipo.value, endereco: end.value, capacidade: n, area: a, observacao: obs.value, ativa: ativa.checked })) { aviso("Unidade " + c + " salva."); criada(c); }
  };
  const excluir = async () => { if (await confirmar("Excluir a unidade " + u.codigo + "? Só dá para excluir sem histórico; se ela tiver, desmarque \"Em uso\".") && await salvar("excluirAlojUnidade", u.codigo)) { aviso("Unidade " + u.codigo + " excluída."); fechar(); } };
  return [h("div", { className: "lgcampos" }, alCampo("Código", codigo), alCampo("Tipo", tipo), h("label", { className: "cheio" }, "Endereço", end), alCampo("Vagas (camas)", cap), alCampo("Área (m²)", area),
      h("label", { className: "cheio" }, "Observação", obs), h("label", { className: "chk cheio" }, ativa, " Em uso")),
    u.codigo ? h("p", { className: "dica" }, "Mudar o código leva junto o histórico de moradores e de manutenção.") : "",
    h("div", { className: "barra" }, h("button", { type: "button", onclick: gravar }, "Salvar"), u.codigo ? h("button", { type: "button", className: "sec", onclick: excluir }, "Excluir unidade") : "")];
}

if (typeof module !== "undefined") module.exports = { alMoradores, alManut, alItens, alResumo, alDias, AL_MANUT };
