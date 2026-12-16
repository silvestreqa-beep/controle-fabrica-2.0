// DDS · Diálogo Diário de Segurança (aba do módulo Segurança do Trabalho)
// Registro: data, horário, local, quem conduziu, tema, resumo, riscos levantados, presença por equipe e foto do grupo.
// Ata para imprimir e assinar; painel do mês com participação por equipe e quem mais faltou. Funciona sem internet (offline.js).

// temas prontos para fábrica de pré-moldados e montagem (a pessoa também pode escrever outro)
const SEG_DDS_TEMAS = ["EPI: uso, conservação e troca", "Trabalho em altura na montagem (NR-35)", "Içamento: plano de carga e ninguém sob carga suspensa",
  "Inspeção de cintas, cabos, manilhas, olhais e ganchos", "Ponte rolante: checagem antes de usar e limite de carga", "Caminhão munck: patolamento, rede elétrica e isolamento da área",
  "Cantos vivos e proteção das cintas no içamento de peças", "Armação: corte e dobra de aço, pontas expostas", "Concretagem: cimento na pele, vibrador e mangote",
  "Protensão: área proibida atrás das ancoragens", "Desforma: resistência do concreto e risco de tombamento", "Estocagem no pátio: calços, nivelamento e escoramento",
  "Transporte e amarração de peças na carreta", "Espaço confinado: silos e galerias (NR-33)", "Eletricidade: quadros, extensões e aterramento (NR-10)",
  "Levantamento manual de peso e coluna", "Prevenção e combate a incêndio: extintores e rota de fuga", "Proteção de máquinas: serra, policorte e betoneira (NR-12)",
  "Escadas, andaimes e plataformas (NR-18)", "Corda-guia para controlar o giro da peça içada", "Sinalização, isolamento de área e circulação de veículos",
  "Ruído: protetor auricular no vibrador e no corte de aço", "Poeira e sílica no corte e no acabamento: respirador", "Ferramentas manuais e elétricas: inspeção antes do uso",
  "Clima na montagem: vento forte, chuva e raios", "Organização e limpeza (5S) nas pistas e corredores", "Produtos químicos: desmoldante e aditivos (FISPQ)",
  "Sinais de mão entre sinaleiro e operador", "Direito de recusa diante de risco grave (NR-01)", "Emergência, primeiros socorros e relato de quase-acidente"];

var segDd = { mes: "" };
const segDdsLista = () => (segDados?.dds || []);
const segDdsMesAtual = () => segDd.mes || hoje.slice(0, 7);
const segDdsHora = d => (d.horaIni ? d.horaIni + (d.horaFim ? " às " + d.horaFim : "") : "");
const segDdsMin = d => (d.horaIni && d.horaFim ? (+d.horaFim.slice(0, 2) * 60 + +d.horaFim.slice(3)) - (+d.horaIni.slice(0, 2) * 60 + +d.horaIni.slice(3)) : null);

// números do mês: participação por equipe (presentes ÷ chamados) e quem mais faltou
function segDdsResumo(lista, mes) {
  const doMes = lista.filter(d => d.data.startsWith(mes)), eq = {}, faltas = {};
  for (const d of doMes) {
    const equipes = d.equipes.length ? d.equipes : ["(sem equipe)"];
    for (const e of equipes) { eq[e] ??= { equipe: e, dds: 0 }; eq[e].dds++; }
    d.ausentes.forEach(n => { faltas[n] = (faltas[n] || 0) + 1; });
  }
  const pres = doMes.reduce((s, d) => s + d.presentes.length, 0), cham = pres + doMes.reduce((s, d) => s + d.ausentes.length, 0);
  return { doMes, total: doMes.length, presencas: pres, pessoas: new Set(doMes.flatMap(d => d.presentes)).size, pct: cham ? Math.round((pres / cham) * 100) : null,
    minutos: doMes.reduce((s, d) => s + (segDdsMin(d) || 0), 0), equipes: Object.values(eq).sort((a, b) => b.dds - a.dds || a.equipe.localeCompare(b.equipe, "pt-BR")),
    faltas: Object.entries(faltas).map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR")) };
}
if (typeof module !== "undefined") module.exports = { segDdsResumo, SEG_DDS_TEMAS };

// ---- ABA ----
function segVerDds() {
  const mes = segDdsMesAtual(), r = segDdsResumo(segDdsLista(), mes);
  const selMes = h("input", { type: "month", value: mes, "aria-label": "Mês", max: hoje.slice(0, 7), onchange: e => { segDd = { ...segDd, mes: e.target.value || "" }; segDesenhar(); } });
  const barra = h("div", { className: "ffbarra" }, h("label", { className: "segddsmes" }, "Mês ", selMes),
    h("div", { className: "ffacoes" }, ...(segEdita() ? [fbBotao("+ Registrar DDS", () => segJanelaDds({}), "")] : []), r.total ? fbBotao("Imprimir o mês", () => segDdsImprimirMes(mes, r)) : ""));
  const num = (rot, v, cor) => h("div", { className: "fbnum " + cor }, h("b", {}, v), h("small", {}, rot));
  const faixa = h("div", { className: "fffaixa" }, num("DDS no mês", String(r.total), r.total ? "bom" : "neutro"), num("presenças registradas", String(r.presencas), "azul"),
    num("pessoas diferentes participaram", String(r.pessoas), "azul"), num("de presença das equipes chamadas", r.pct == null ? "—" : r.pct + "%", r.pct == null ? "neutro" : r.pct >= 90 ? "bom" : r.pct >= 75 ? "atento" : "ruim"),
    r.minutos ? h("p", { className: "fftotais" }, (r.minutos < 60 ? r.minutos + " min" : Math.floor(r.minutos / 60) + " h" + (r.minutos % 60 ? " " + (r.minutos % 60) + " min" : "")) + " de DDS no mês (os que têm hora de fim)") : "");
  const m = segMes(new Date(mes + "-15T12:00:00"));
  const dica = h("p", { className: "dica" }, `Campanha de ${m.nome}: ${m.causa}. Ideia: ${m.dds}`);
  const equipes = r.equipes.length ? h("section", { className: "segddsbloco" }, h("h3", {}, "DDS por equipe"),
    h("ul", { className: "segddsequipes" }, ...r.equipes.map(e => h("li", {}, h("b", {}, e.equipe), h("span", {}, fbPlural(e.dds, "DDS", "DDS")))))) : "";
  const faltas = r.faltas.length ? h("section", { className: "segddsbloco" }, h("h3", {}, "Quem mais faltou"),
    h("ul", { className: "segddsequipes" }, ...r.faltas.slice(0, 10).map(f => h("li", {}, h("b", {}, f.nome), h("span", {}, fbPlural(f.n, "falta", "faltas")))))) : "";
  const lista = r.total ? h("ul", { className: "segddslista" }, ...r.doMes.map(d => h("li", {},
    h("button", { type: "button", onclick: () => segJanelaDds(d), "aria-label": `Abrir o DDS de ${br(d.data)}: ${d.tema}` },
      h("span", { className: "segddsdata" }, h("b", {}, br(d.data).slice(0, 5)), h("small", {}, segDdsHora(d))),
      h("span", { className: "segddsinfo" }, h("b", {}, d.tema), h("small", {}, [d.local, "conduzido por " + d.conduzidoPor, d.equipes.join(", ")].filter(Boolean).join(" · ")),
        h("small", {}, `${fbPlural(d.presentes.length, "presente", "presentes")}${d.ausentes.length ? " · " + fbPlural(d.ausentes.length, "faltou", "faltaram") : ""}${d.temFoto ? " · 📷 foto" : ""}`),
        d.pendente ? h("small", { className: "segddspend" }, "guardado neste aparelho, aguardando internet") : "")))))
    : h("p", { className: "dica" }, segDdsLista().length || mes !== hoje.slice(0, 7) ? "Nenhum DDS registrado neste mês." : "Nenhum DDS registrado ainda. Toque em \"+ Registrar DDS\" no fim de cada diálogo com a equipe.");
  return [barra, dica, faixa, lista, h("div", { className: "segddsblocos" }, equipes, faltas)];
}

// ---- REGISTRAR / EDITAR ----
function segJanelaDds(d0) {
  const novo = !d0.uid, ativos = segDados.efetivo.filter(p => p.ativo);
  const d = { data: hoje, horaIni: "", horaFim: "", local: "", conduzidoPor: novo ? (eu.nome || eu.usuario || "") : "", tema: "", resumo: "", riscos: "", equipes: [], presentes: [], ausentes: [], ...d0 };
  const inp = (v, a = {}) => h("input", { value: v ?? "", autocomplete: "off", ...a });
  const data = inp(d.data, { type: "date", max: hoje }), hIni = inp(d.horaIni, { type: "time" }), hFim = inp(d.horaFim, { type: "time" });
  const local = inp(d.local, { maxLength: 80, placeholder: "Ex.: pátio, galpão 2, obra ALFA" }), quem = inp(d.conduzidoPor, { maxLength: 120 });
  const tema = inp(d.tema, { list: "segddstemas", maxLength: 160, placeholder: "Escolha da lista ou escreva" });
  const resumo = h("textarea", { value: d.resumo, maxLength: 2000, rows: 3, placeholder: "O que foi falado, em poucas linhas" });
  const riscos = h("textarea", { value: d.riscos, maxLength: 2000, rows: 2, placeholder: "Riscos, quase-acidentes e sugestões que a equipe trouxe" });
  if (novo && !hIni.value) { const n = new Date(); hIni.value = String(n.getHours()).padStart(2, "0") + ":" + String(n.getMinutes()).padStart(2, "0"); }

  // presença: as equipes marcadas trazem as pessoas ativas já marcadas; quem não veio é desmarcado
  const marcados = new Map([...d.presentes.map(n => [n, true]), ...d.ausentes.map(n => [n, false])]);
  const equipesSel = new Set(d.equipes), equipes = [...new Set(ativos.map(p => p.equipe).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const lista = h("div", { className: "segddspres" }), conta = h("small", { className: "dica", "aria-live": "polite" });
  const desenharLista = () => {
    const nomes = [...marcados.keys()].sort((a, b) => a.localeCompare(b, "pt-BR")), sim = nomes.filter(n => marcados.get(n)).length;
    conta.textContent = nomes.length ? `${sim} de ${nomes.length} presentes` : "Marque a equipe ou acrescente as pessoas.";
    lista.replaceChildren(...nomes.map(n => h("label", { className: "segddspessoa" + (marcados.get(n) ? "" : " falta") },
      h("input", { type: "checkbox", checked: marcados.get(n), disabled: !segEdita(), onchange: e => { marcados.set(n, e.target.checked); desenharLista(); } }),
      h("span", {}, n, h("small", {}, segFuncao(n) || "fora do cadastro")))));
  };
  const chips = h("div", { className: "segddschips" }, ...equipes.map(e => h("label", { className: "ffchk" },
    h("input", { type: "checkbox", checked: equipesSel.has(e), disabled: !segEdita(), onchange: ev => {
      if (ev.target.checked) { equipesSel.add(e); ativos.filter(p => p.equipe === e && !marcados.has(p.nome)).forEach(p => marcados.set(p.nome, true)); }
      else { equipesSel.delete(e); ativos.filter(p => p.equipe === e).forEach(p => marcados.delete(p.nome)); }
      desenharLista(); } }), " " + e)));
  const mais = inp("", { list: "segnomes", placeholder: "Nome de quem participou", maxLength: 120 });
  const somar = () => { const n = mais.value.trim().replace(/\s+/g, " ").toUpperCase(); if (n.length < 2) return; marcados.set(segPessoa(n)?.nome || n, true); mais.value = ""; desenharLista(); mais.focus(); };
  mais.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); somar(); } });
  const todos = v => () => { [...marcados.keys()].forEach(n => marcados.set(n, v)); desenharLista(); };

  // foto do grupo: compactada no aparelho (a mesma do Caixa) e guardada junto do DDS
  let foto; // undefined = não mexeu; "" = tirou; "data:..." = nova
  const fotoImg = h("img", { className: "segddsfoto", alt: "Foto do grupo", hidden: true }), fotoInfo = h("small", { className: "dica" });
  const arq = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true });
  const tirarFoto = fbBotao("📷 Foto do grupo", () => arq.click()), semFoto = fbBotao("Tirar a foto", () => { foto = ""; fotoImg.hidden = true; semFoto.hidden = true; fotoInfo.textContent = "A foto sai ao salvar."; });
  semFoto.hidden = !d.temFoto;
  arq.onchange = async () => {
    const a = arq.files[0]; arq.value = ""; if (!a) return;
    try { const b = await cxCompactar(a); foto = await new Promise((ok, nao) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = nao; r.readAsDataURL(b); }); }
    catch (x) { fotoInfo.textContent = x.message || "Não foi possível usar essa foto."; return; }
    if (foto.length > 700000) { foto = undefined; fotoInfo.textContent = "Foto grande demais. Tire outra mais de perto."; return; }
    fotoImg.src = foto; fotoImg.hidden = false; semFoto.hidden = false; fotoInfo.textContent = "";
  };
  if (d.temFoto) api("getDdsFoto", d.uid).then(f => { if (f && foto === undefined) { fotoImg.src = f; fotoImg.hidden = false; } }).catch(() => { fotoInfo.textContent = "A foto aparece quando houver internet."; });

  const valor = () => {
    const nomes = [...marcados.keys()];
    return { uid: d.uid || crypto.randomUUID(), vistoEm: d.em || "", data: data.value, horaIni: hIni.value, horaFim: hFim.value, local: local.value.trim(), conduzidoPor: quem.value.trim(), tema: tema.value.trim().replace(/\s+/g, " "),
      resumo: resumo.value.trim(), riscos: riscos.value.trim(), equipes: [...equipesSel], presentes: nomes.filter(n => marcados.get(n)), ausentes: nomes.filter(n => !marcados.get(n)), ...(foto === undefined ? {} : { foto }) };
  };
  const erro = fbErro(), salvar = h("button", { type: "button" }, "Salvar");
  const confere = () => {
    const v = valor();
    if (!v.data || v.data > hoje) return (erro.textContent = "Informe a data do DDS (não pode ser no futuro)."), null;
    if (v.tema.length < 2) return (erro.textContent = "Escreva o tema do DDS."), null;
    if (v.conduzidoPor.length < 2) return (erro.textContent = "Informe quem conduziu o DDS."), null;
    if (v.horaFim && !v.horaIni) return (erro.textContent = "Preencha a hora de início ou apague a hora de fim."), null;
    if (v.horaFim && v.horaFim < v.horaIni) return (erro.textContent = "A hora de fim está antes da hora de início."), null;
    if (!v.presentes.length) return (erro.textContent = "Marque pelo menos uma pessoa presente."), null;
    return v;
  };
  salvar.onclick = async () => {
    const v = confere(); if (!v) return;
    salvar.disabled = true; erro.textContent = "";
    try { await api("salvarDds", v); } catch (x) { erro.textContent = x.message || String(x); salvar.disabled = false; return; }
    const msg = offTexto(novo ? "DDS registrado." : "DDS salvo."); d.uid = v.uid;
    fechar(); segDados = null; await segCarregar(); aviso(msg);
  };
  const excluir = novo || !segEdita() ? "" : fbBotao("Excluir", async () => {
    if (!(await confirmar(`Excluir o DDS de ${br(d.data)} (${d.tema})? Isso não pode ser desfeito.`))) return;
    segGravar(erro, salvar, () => api("excluirDds", d.uid), "DDS excluído.", fechar);
  });
  const ata = fbBotao("Ata para assinar", () => { const v = valor(); segDdsAta({ ...v, foto: foto === undefined ? (fotoImg.hidden ? "" : fotoImg.src) : foto }); });
  const fechar = fbJanela(novo ? "Registrar DDS" : "DDS de " + br(d.data),
    h("div", { className: "ffform" }, ffCampo("Data", data), ffCampo("Início", hIni), ffCampo("Fim", hFim, "opcional"), ffCampo("Local / frente", local),
      ffCampo("Conduzido por", quem), ffCampo("Tema", tema, "lista com temas de pré-moldados e montagem"), ffCampo("O que foi falado", resumo), ffCampo("Riscos e sugestões da equipe", riscos)),
    h("fieldset", { className: "segddsfs" }, h("legend", {}, "Presença"), equipes.length ? h("p", { className: "dica" }, "Marque a(s) equipe(s): todos entram como presentes; desmarque quem faltou.") : "", chips,
      segEdita() ? h("div", { className: "segddsmais" }, mais, fbBotao("Acrescentar", somar), fbBotao("Todos presentes", todos(true))) : "", conta, lista),
    h("div", { className: "segddsfotobox" }, segEdita() ? tirarFoto : "", semFoto, arq, fotoInfo, fotoImg),
    segDl("segnomes", ativos.map(p => p.nome)), segDl("segddstemas", [...new Set([...SEG_DDS_TEMAS, ...segDdsLista().map(x => x.tema)])]),
    d.por ? h("p", { className: "dica" }, `Última alteração: ${d.por}${d.em ? " em " + br(d.em.slice(0, 10)) : ""}`) : "", erro,
    h("div", { className: "barra fim" }, ...(segEdita() ? [salvar, excluir] : []), ata, fbBotao(segEdita() ? "Cancelar" : "Fechar", () => fechar())));
  segSoLeitura([data, hIni, hFim, local, quem, tema, resumo, riscos]);
  desenharLista();
}

// ---- IMPRIMIR ----
const SEG_DDS_CSS = `body{font:12px Arial;color:#111;margin:0}h1{font-size:17px;margin:6px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:5px;text-align:left;vertical-align:top}
th{background:#eee}.cab td{border:0;padding:2px 0}.ass td{height:26px}.ass td:first-child{width:28px;text-align:center}.txt{white-space:pre-wrap;border:1px solid #999;padding:6px;min-height:36px;margin:4px 0 8px}
.foto{max-width:60%;max-height:240px;margin:6px 0}.fim{margin-top:28px;display:flex;gap:40px}.fim div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}h2{font-size:13px;margin:10px 0 2px}`;
const segDdsX = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function segDdsAta(d) {
  const x = segDdsX, linhas = [...d.presentes, "", "", "", ""].map((n, i) => `<tr><td>${i + 1}</td><td>${x(n)}</td><td>${x(n ? segFuncao(n) : "")}</td><td></td></tr>`).join("");
  segImprimir("ddsata", "DDS " + br(d.data), "A4 portrait", "12mm", SEG_DDS_CSS, `<h1>Diálogo Diário de Segurança (DDS)</h1>
<table class="cab"><tr><td><b>Data:</b> ${br(d.data)} ${x(segDdsHora(d))}</td><td><b>Local:</b> ${x(d.local)}</td></tr><tr><td><b>Conduzido por:</b> ${x(d.conduzidoPor)}</td><td><b>Equipe(s):</b> ${x(d.equipes.join(", "))}</td></tr></table>
<h2>Tema</h2><div class="txt">${x(d.tema)}</div><h2>O que foi falado</h2><div class="txt">${x(d.resumo)}</div><h2>Riscos e sugestões da equipe</h2><div class="txt">${x(d.riscos)}</div>
${d.foto ? `<img class="foto" src="${x(d.foto)}" alt="Foto do grupo">` : ""}
<h2>Participantes</h2><table class="ass"><tr><th>Nº</th><th>Nome</th><th>Função</th><th style="width:38%">Assinatura</th></tr>${linhas}</table>
<div class="fim"><div>${x(d.conduzidoPor)}<br>quem conduziu</div><div>Técnico de Segurança do Trabalho</div></div>`);
}
function segDdsImprimirMes(mes, r) {
  const x = segDdsX, [a, m] = mes.split("-");
  segImprimir("ddsmes", `DDS ${m}/${a}`, "A4 landscape", "10mm", SEG_DDS_CSS, `<h1>DDS realizados em ${m}/${a}</h1>
<p>${fbPlural(r.total, "DDS", "DDS")} · ${r.presencas} presenças · ${r.pct == null ? "" : r.pct + "% de presença das equipes chamadas"}</p>
<table><tr><th>Data</th><th>Horário</th><th>Tema</th><th>Local</th><th>Conduzido por</th><th>Equipe(s)</th><th>Presentes</th><th>Faltaram</th></tr>
${r.doMes.map(d => `<tr><td>${br(d.data)}</td><td>${x(segDdsHora(d))}</td><td>${x(d.tema)}</td><td>${x(d.local)}</td><td>${x(d.conduzidoPor)}</td><td>${x(d.equipes.join(", "))}</td><td>${d.presentes.length}</td><td>${x(d.ausentes.join(", "))}</td></tr>`).join("")}</table>`);
}
