// SEGURANÇA DO TRABALHO: comprovantes numa pasta do computador (um por funcionário) e fichas para preencher e assinar.
// Os comprovantes NÃO sobem para a internet: ficam na pasta escolhida, neste computador (Chrome ou Edge no computador).

// ---- PASTA DOS COMPROVANTES ----
const SEG_PASTA_OK = typeof window !== "undefined" && "showDirectoryPicker" in window;
// a pasta escolhida fica lembrada neste navegador (IndexedDB): "raiz" = pasta geral; "p:NOME" = pasta própria de um funcionário
function segIdb(modo, fn) {
  return new Promise((ok, erro) => {
    const r = indexedDB.open("seg-pastas", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("h");
    r.onerror = () => erro(r.error);
    r.onsuccess = () => { const t = r.result.transaction("h", modo), q = fn(t.objectStore("h")); t.oncomplete = () => { r.result.close(); ok(q.result); }; t.onerror = () => erro(t.error); };
  });
}
const segPastaLer = k => segIdb("readonly", s => s.get(k));
const segPastaGravar = (k, v) => segIdb("readwrite", s => s.put(v, k));
const segPastaTirar = k => segIdb("readwrite", s => s.delete(k));
const segNomeArq = s => String(s || "").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 120) || "sem nome";
// pedir permissão precisa de um toque do usuário: só chamar a partir de um botão
async function segPermitida(dir, pedir) {
  const o = { mode: "readwrite" };
  if ((await dir.queryPermission(o)) === "granted") return true;
  return pedir ? (await dir.requestPermission(o)) === "granted" : false;
}
// pasta do funcionário: a escolhida para ele ou a subpasta com o nome dele dentro da pasta geral (criada quando precisa)
async function segPastaDe(nome, pedir, criar) {
  const propria = await segPastaLer("p:" + segNorm(nome)), raiz = propria ? null : await segPastaLer("raiz");
  const base = propria || raiz; if (!base) return { vazia: true };
  if (!(await segPermitida(base, pedir))) return { base, propria: !!propria, semPermissao: true };
  if (propria) return { base, propria: true, dir: propria };
  try { return { base, dir: await raiz.getDirectoryHandle(segNomeArq(nome), { create: !!criar }) }; }
  catch (e) { if (e.name === "NotFoundError") return { base, dir: null }; throw e; }
}
async function segEscolherPasta(chave) {
  try { const d = await window.showDirectoryPicker({ id: "seg-comprovantes", mode: "readwrite" }); await segPastaGravar(chave, d); return d; }
  catch (e) { if (e.name !== "AbortError") aviso("Não consegui usar a pasta: " + (e.message || e), true); return null; }
}
const segTamanho = b => (b < 1024 ? b + " B" : b < 1048576 ? Math.round(b / 1024) + " KB" : (b / 1048576).toFixed(1).replace(".", ",") + " MB");
// grava sem apagar: se já existe um arquivo com o mesmo nome, vira "nome (2).pdf"
async function segGravarArquivo(dir, arq) {
  const [, base, ext] = arq.name.match(/^(.*?)(\.[^.]*)?$/);
  for (let n = 1; n < 100; n++) {
    const nome = segNomeArq(n === 1 ? arq.name : `${base} (${n})${ext || ""}`);
    try { await dir.getFileHandle(nome); continue; } catch (e) { if (e.name !== "NotFoundError") throw e; }
    const w = await (await dir.getFileHandle(nome, { create: true })).createWritable(); await w.write(arq); await w.close(); return nome;
  }
  throw new Error("Há arquivos demais com o nome " + arq.name);
}
// bloco da ficha do funcionário: mostra e guarda os comprovantes dele
function segPastaBloco(nome) {
  const box = h("section", { className: "segpasta" }, h("h4", { className: "segfichatit" }, "Comprovantes no computador"));
  if (!SEG_PASTA_OK) return box.append(h("p", { className: "dica" }, "Para guardar os comprovantes (ASO, certificados, fichas assinadas) numa pasta deste computador, abra o programa no Chrome ou no Edge do computador.")), box;
  const corpo = h("div", {}), botoes = h("div", { className: "barra" });
  box.append(corpo, botoes);
  const desenhar = async pedir => {
    let p; try { p = await segPastaDe(nome, pedir, false); } catch (e) { corpo.replaceChildren(h("p", { className: "dica", role: "alert" }, "Erro na pasta: " + (e.message || e))); return; }
    const outra = fbBotao(p.propria ? "Trocar a pasta dele" : "Usar outra pasta para ele", async () => { if (await segEscolherPasta("p:" + segNorm(nome))) desenhar(true); });
    const tirar = p.propria ? fbBotao("Voltar à pasta geral", async () => { await segPastaTirar("p:" + segNorm(nome)); desenhar(true); }) : "";
    if (p.vazia) {
      corpo.replaceChildren(h("p", { className: "dica" }, "Escolha uma vez a pasta geral dos comprovantes (por exemplo, Documentos › Segurança). O programa cria dentro dela uma pasta com o nome de cada funcionário."));
      return botoes.replaceChildren(fbBotao("Escolher a pasta geral", async () => { if (await segEscolherPasta("raiz")) desenhar(true); }, ""), outra);
    }
    const onde = p.propria ? p.base.name : `${p.base.name} › ${segNomeArq(nome)}`;
    if (p.semPermissao) { corpo.replaceChildren(h("p", { className: "dica" }, "Pasta: " + onde)); return botoes.replaceChildren(fbBotao("Mostrar comprovantes", () => desenhar(true), ""), outra, tirar); }
    const arqs = [];
    if (p.dir) for await (const [n, x] of p.dir.entries()) if (x.kind === "file") { const f = await x.getFile(); arqs.push({ n, f }); }
    arqs.sort((a, b) => b.f.lastModified - a.f.lastModified);
    const abrir = f => { const u = URL.createObjectURL(f); window.open(u, "_blank"); setTimeout(() => URL.revokeObjectURL(u), 60000); };
    corpo.replaceChildren(h("p", { className: "dica" }, `Pasta: ${onde} · ${fbPlural(arqs.length, "arquivo", "arquivos")}`),
      arqs.length ? h("ul", { className: "ffpend segarqs" }, ...arqs.map(({ n, f }) => h("li", {}, h("div", { className: "ffquem" }, h("b", {}, n), h("small", {}, `${br(new Date(f.lastModified).toISOString().slice(0, 10))} · ${segTamanho(f.size)}`)), fbBotao("Abrir", () => abrir(f)))))
        : h("p", { className: "dica" }, "Nenhum comprovante guardado ainda."));
    const arq = h("input", { type: "file", multiple: true, hidden: true, accept: ".pdf,image/*,.doc,.docx,.xls,.xlsx" });
    arq.onchange = async () => {
      try { const p2 = await segPastaDe(nome, true, true), nomes = []; for (const f of arq.files) nomes.push(await segGravarArquivo(p2.dir, f));
        aviso(fbPlural(nomes.length, "arquivo guardado", "arquivos guardados") + " na pasta de " + nome + "."); desenhar(true); }
      catch (e) { aviso("Não consegui guardar: " + (e.message || e), true); }
    };
    botoes.replaceChildren(arq, segEdita() ? fbBotao("Guardar comprovantes", () => arq.click(), "") : "", outra, tirar);
  };
  desenhar(false);
  return box;
}

// ---- FICHAS PARA PREENCHER E ASSINAR ----
const segX = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const SEG_FICHA_CSS = `*{box-sizing:border-box}body{margin:0;font:11px/1.45 Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cab{display:flex;gap:12px;align-items:center;border-bottom:2px solid #111;padding:6px 0;margin-bottom:8px}.cab img{max-height:46px;max-width:130px}.cab div{flex:1;font-size:10px}.cab b{font-size:12px}
h1{font-size:15px;text-align:center;margin:6px 0 10px;text-transform:uppercase;letter-spacing:.03em}h2{font-size:12px;margin:10px 0 4px;border-bottom:1px solid #999}
.dados{display:grid;grid-template-columns:2fr 1fr 1fr;gap:4px 12px;border:1px solid #999;padding:6px}.dados b{display:block}.dados span{font-size:9px;color:#444}
table{width:100%;border-collapse:collapse}th{background:#e8ecf1;text-align:left;padding:4px;font-size:10px;border:1px solid #999}td{border:1px solid #999;padding:7px 4px;vertical-align:top}tr{break-inside:avoid}
.lin{border-bottom:1px solid #999;height:20px}.ass{display:flex;gap:30px;margin-top:34px;break-inside:avoid}.ass div{flex:1;border-top:1px solid #111;text-align:center;padding-top:3px;font-size:10px}
p{text-align:justify;margin:5px 0}.loc{text-align:right;margin-top:14px}.cert{border:3px double #111;padding:24px 30px;text-align:center}.cert p{text-align:center;font-size:14px;line-height:1.8}
.ck td:nth-child(n+2){width:12%;text-align:center}small.n{color:#555}`;
const segLinhas = (n, cols) => Array.from({ length: n }, () => `<tr>${"<td>&nbsp;</td>".repeat(cols)}</tr>`).join("");
const segEmBranco = n => Array.from({ length: n }, () => '<div class="lin"></div>').join("");
// empresa do cabeçalho: a do cadastro de empresas do grupo que bate com a empresa da pessoa (sem acesso, só o nome)
async function segEmpresa(nomeEmp) {
  try { const { linhas } = await api("getEmpresasGrupo"), at = linhas.filter(e => e.ATIVA !== "NÃO"), n = segNorm(nomeEmp);
    return at.find(e => n && [e.PESSOAS, e.SIGLA, e.NOME].some(v => segNorm(v) === n)) || at.find(e => /^RB\b/i.test(e.SIGLA || "")) || at[0] || { NOME: nomeEmp }; }
  catch (e) { return { NOME: nomeEmp || "" }; }
}
const segCnpj = c => (/^\d{14}$/.test(c || "") ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : c || "");
const segCab = e => `<div class="cab">${e.LOGO ? `<img src="${segX(e.LOGO)}" alt="">` : ""}<div><b>${segX(e.RAZAO_SOCIAL || e.NOME || "")}</b><br>${e.CNPJ ? "CNPJ " + segX(segCnpj(e.CNPJ)) : ""}${e.CIDADE_UF ? " · " + segX(e.CIDADE_UF) : ""}</div><div style="text-align:right">Segurança do Trabalho<br>emitido em ${br(hoje)}</div></div>`;
const segDadosPessoa = p => `<div class="dados"><div><span>Funcionário</span><b>${segX(p.nome)}</b></div><div><span>Função</span><b>${segX(p.funcao || "")}</b></div><div><span>Admissão</span><b>${p.admissao ? br(p.admissao) : "____/____/______"}</b></div>
<div><span>Empresa</span><b>${segX(p.empresa || "")}</b></div><div><span>Equipe / setor</span><b>${segX(p.equipe || "")}</b></div><div><span>CPF / matrícula</span><b>&nbsp;</b></div></div>`;
const segLocal = e => `<p class="loc">${segX(e.CIDADE_UF ? e.CIDADE_UF.split(/[/-]/)[0].trim() + ", " : "")}____ de ______________ de ________.</p>`;
async function segFichaImprimir(tipo, titulo, empresa, corpo, papel = "A4 portrait") {
  const e = await segEmpresa(empresa);
  segImprimir("ficha-" + tipo, titulo, papel, "12mm", SEG_FICHA_CSS, segCab(e) + corpo(e));
}

// Ordem de Serviço de SST (NR-01, item 1.4.1 c): riscos e medidas vêm do PGR; ficam linhas para preencher
function segFichaOS(p) {
  const eps = segEpis().filter(x => x.vigente && segNorm(x.nome) === segNorm(p.nome)).map(x => x.epi);
  segFichaImprimir("os", "Ordem de Serviço " + p.nome, p.empresa, e => `<h1>Ordem de Serviço de Segurança e Saúde no Trabalho</h1>${segDadosPessoa(p)}
<p><small class="n">NR-01, item 1.4.1 c: informar o trabalhador sobre os riscos da função, as medidas de prevenção e os procedimentos de segurança. Preencha conforme o PGR.</small></p>
<h2>1. Atividades da função</h2>${segEmBranco(3)}<h2>2. Riscos ocupacionais (conforme o PGR)</h2>${segEmBranco(4)}
<h2>3. Medidas de prevenção e procedimentos de trabalho seguro</h2>${segEmBranco(4)}
<h2>4. EPIs obrigatórios</h2>${eps.length ? `<p>${eps.map(segX).join(" · ")}</p>` : ""}${segEmBranco(eps.length ? 1 : 2)}
<h2>5. Proibições</h2>${segEmBranco(2)}<h2>6. Em caso de acidente ou incidente</h2><p>Comunicar imediatamente o encarregado e o Técnico de Segurança, mesmo sem lesão aparente. Não remover a vítima sem orientação, exceto em risco iminente.</p>${segEmBranco(1)}
<p>Declaro que recebi esta Ordem de Serviço, que fui orientado sobre o seu conteúdo e que me comprometo a cumpri-la. Sei que a recusa injustificada em cumprir as ordens de serviço e em usar os EPIs é falta (CLT, art. 158).</p>
${segLocal(e)}<div class="ass"><div>${segX(p.nome)}<br>funcionário</div><div>Técnico de Segurança do Trabalho</div><div>Empresa</div></div>`);
}
// ciência do resultado do ASO (o funcionário recebe a via dele)
function segFichaAso(p) {
  const a = segRegs().filter(r => r.tipo === "ASO" && r.vigente && !segSoAgenda(r) && segNorm(r.nome) === segNorm(p.nome))[0];
  segFichaImprimir("aso", "Recebimento do ASO " + p.nome, p.empresa, e => `<h1>Comprovante de recebimento do ASO</h1>${segDadosPessoa(p)}
<table style="margin-top:10px"><tr><th>Tipo do exame</th><th>Data do exame</th><th>Próximo exame</th><th>Resultado</th></tr>
<tr><td>${segX(a?.item || "")}</td><td>${a?.realizado ? br(a.realizado) : ""}</td><td>${a?.vencimento ? br(a.vencimento) : ""}</td><td>( ) Apto &nbsp; ( ) Inapto</td></tr></table>
<p style="margin-top:10px">Declaro que recebi a minha via do Atestado de Saúde Ocupacional (ASO) acima, conforme a NR-07, e que fui informado do resultado.</p>
${segLocal(e)}<div class="ass"><div>${segX(p.nome)}<br>funcionário</div><div>Técnico de Segurança do Trabalho</div></div>`);
}
// certificado de um treinamento lançado: pede carga horária, instrutor e conteúdo
function segCertificado(r) {
  const p = segPessoa(r.nome) || { nome: r.nome }, inp = (rot, a = {}) => ffCampo(rot, h("input", { autocomplete: "off", ...a }));
  const ch = h("input", { type: "number", min: 1, max: 999, inputMode: "numeric", value: (r.item.match(/NR-35|NR-11|NR-12/) ? 8 : "") }), ins = h("input", { maxLength: 120 }), reg = h("input", { maxLength: 60, placeholder: "Ex.: CREA, MTE, registro do técnico" });
  const cont = h("textarea", { rows: 3, maxLength: 600, placeholder: "Conteúdo programático (opcional)" });
  const fechar = fbJanela("Certificado · " + r.item, h("p", { className: "dica" }, `${r.nome} · feito em ${br(r.realizado || hoje)}`),
    h("div", { className: "ffform" }, ffCampo("Carga horária (h)", ch), ffCampo("Instrutor", ins), ffCampo("Registro do instrutor", reg), ffCampo("Conteúdo", cont)),
    h("div", { className: "barra fim" }, fbBotao("Gerar certificado", () => { fechar();
      segFichaImprimir("cert", "Certificado " + r.nome, p.empresa, e => `<div class="cert"><h1 style="font-size:24px">Certificado</h1>
<p>Certificamos que <b>${segX(r.nome)}</b>${p.funcao ? ", " + segX(p.funcao) + "," : ""} participou do treinamento <b>${segX(r.item)}</b>, realizado em <b>${br(r.realizado || hoje)}</b>${+ch.value ? `, com carga horária de <b>${+ch.value} horas</b>` : ""}, promovido por ${segX(e.RAZAO_SOCIAL || e.NOME || "")}.</p>
${r.vencimento ? `<p>Validade: até ${br(r.vencimento)}.</p>` : ""}${cont.value.trim() ? `<p style="font-size:11px;text-align:justify"><b>Conteúdo:</b> ${segX(cont.value.trim())}</p>` : ""}
<div class="ass"><div>${segX(r.nome)}<br>participante</div><div>${segX(ins.value.trim()) || "Instrutor"}${reg.value.trim() ? "<br>" + segX(reg.value.trim()) : ""}</div><div>Responsável técnico</div></div></div>`, "A4 landscape"); }, ""),
      fbBotao("Cancelar", () => fechar())));
}
// lista de presença de treinamento ou DDS: participantes por empresa/equipe ou todos os ativos
function segListaPresenca() {
  const at = segDados.efetivo.filter(p => p.ativo), emps = [...new Set(at.map(p => p.empresa).filter(Boolean))].sort(), eqs = [...new Set(at.map(p => p.equipe).filter(Boolean))].sort();
  const tema = h("input", { list: "segtemas", maxLength: 120, placeholder: "Ex.: NR-35 · Trabalho em altura, ou o tema do DDS" }), data = h("input", { type: "date", value: hoje }), ch = h("input", { type: "number", min: 0, max: 999, inputMode: "numeric" });
  const ins = h("input", { maxLength: 120 }), sel = (rot, ops) => h("select", { "aria-label": rot }, h("option", { value: "" }, rot), ...ops.map(o => h("option", { value: o }, o)));
  const emp = sel("Todas as empresas", emps), eq = sel("Todas as equipes", eqs), branco = h("input", { type: "number", min: 0, max: 60, value: 5, inputMode: "numeric" }), dds = h("input", { type: "checkbox" });
  const conta = h("p", { className: "dica", "aria-live": "polite" }), quem = () => at.filter(p => (!emp.value || p.empresa === emp.value) && (!eq.value || p.equipe === eq.value)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const pinta = () => { conta.textContent = fbPlural(quem().length, "participante", "participantes") + " na lista, mais as linhas em branco."; }; emp.onchange = eq.onchange = pinta; pinta();
  const fechar = fbJanela("Lista de presença",
    h("div", { className: "ffform" }, ffCampo("Tema", tema), ffCampo("Data", data), ffCampo("Carga horária (h)", ch, "DDS: deixe vazio"), ffCampo("Instrutor / responsável", ins), ffCampo("Empresa", emp), ffCampo("Equipe", eq), ffCampo("Linhas em branco", branco)),
    h("label", { className: "ffchk" }, dds, " É um DDS (Diálogo Diário de Segurança)"), conta, segDl("segtemas", [...SEG_TREINOS.map(t => t[0]), "DDS · " + segMes().nome]),
    h("div", { className: "barra fim" }, fbBotao("Gerar lista", () => { const l = quem(); fechar();
      segFichaImprimir("presenca", "Lista de presença " + (tema.value || ""), emp.value, e => `<h1>Lista de presença · ${dds.checked ? "DDS" : "Treinamento"}</h1>
<div class="dados"><div><span>Tema</span><b>${segX(tema.value) || "&nbsp;"}</b></div><div><span>Data</span><b>${data.value ? br(data.value) : ""}</b></div><div><span>Carga horária</span><b>${+ch.value ? +ch.value + " h" : "&nbsp;"}</b></div>
<div><span>Instrutor / responsável</span><b>${segX(ins.value) || "&nbsp;"}</b></div><div><span>Empresa</span><b>${segX(emp.value || "todas")}</b></div><div><span>Equipe</span><b>${segX(eq.value || "todas")}</b></div></div>
<table style="margin-top:8px"><thead><tr><th style="width:4%">Nº</th><th>Nome</th><th style="width:24%">Função</th><th style="width:32%">Assinatura</th></tr></thead><tbody>
${l.map((p, i) => `<tr><td>${i + 1}</td><td>${segX(p.nome)}</td><td>${segX(p.funcao)}</td><td></td></tr>`).join("")}${Array.from({ length: +branco.value || 0 }, (_, i) => `<tr><td>${l.length + i + 1}</td><td></td><td></td><td></td></tr>`).join("")}</tbody></table>
<div class="ass"><div>${segX(ins.value) || "Instrutor / responsável"}</div><div>Técnico de Segurança do Trabalho</div></div>`); }, ""), fbBotao("Cancelar", () => fechar())));
}
// ficha de inspeção para levar ao equipamento e preencher à mão
function segFichaInspecao(c) {
  segFichaImprimir("inspecao", "Inspeção " + c.item, "", e => `<h1>Ficha de inspeção · ${segX(c.item)}</h1>
<div class="dados"><div><span>Item</span><b>${segX(c.item)}</b></div><div><span>Identificação</span><b>${segX(c.identificacao) || "&nbsp;"}</b></div><div><span>Local</span><b>${segX(c.local) || "&nbsp;"}</b></div>
<div><span>Categoria</span><b>${segX(c.categoria) || "&nbsp;"}</b></div><div><span>Última</span><b>${c.ultima ? br(c.ultima) : "&nbsp;"}</b></div><div><span>Data desta inspeção</span><b>____/____/______</b></div></div>
<table class="ck" style="margin-top:8px"><thead><tr><th>Item verificado</th><th>Conforme</th><th>Não conforme</th><th>Não se aplica</th></tr></thead><tbody>${segLinhas(14, 4)}</tbody></table>
<h2>Observações e providências</h2>${segEmBranco(4)}<div class="ass"><div>Inspecionado por</div><div>Técnico de Segurança do Trabalho</div></div>`);
}
// escolha das fichas de um funcionário
function segFichas(nome) {
  const p = segPessoa(nome) || { nome }, trs = segRegs().filter(r => r.tipo === "TREINAMENTO" && r.vigente && !segSoAgenda(r) && segNorm(r.nome) === segNorm(nome));
  const item = (t, d, fn) => h("li", {}, h("div", { className: "ffquem" }, h("b", {}, t), h("small", {}, d)), fbBotao("Gerar", () => { fechar(); fn(); }, ""));
  const fechar = fbJanela("Fichas para assinar · " + p.nome, h("p", { className: "dica" }, "Saem preenchidas com os dados do programa. Escolha o papel na janela de impressão; depois de assinadas, guarde a foto ou o PDF em Comprovantes."),
    h("ul", { className: "ffpend segficha" }, item("Ordem de Serviço de SST", "NR-01: riscos, medidas e EPIs da função", () => segFichaOS(p)),
      item("Ficha de entrega de EPI", "NR-06: com as entregas lançadas e linhas em branco", () => segFichaEpi(p.nome)),
      item("Recebimento do ASO", "NR-07: o funcionário assina que recebeu a via dele", () => segFichaAso(p)),
      ...trs.map(r => item("Certificado · " + r.item, "feito em " + br(r.realizado || hoje), () => segCertificado(r)))),
    h("div", { className: "barra fim" }, fbBotao("Fechar", () => fechar())));
}
