// MONTAGEM · RDO impresso / PDF: o relatório numa folha A4 e, se houver fotos, uma folha de anexo fotográfico.
// Dia muito cheio: htmlMontagemRDOFolha mede a altura e encolhe tudo (zoom) para caber, até MI_ZOOM_MIN; abaixo disso a letra
// ficaria ilegível e o relatório passa para a 2ª folha.
const MI_ALTURA_MM = 277; // A4 (297) menos as margens de cima e de baixo, com folga
const MI_ZOOM_MIN = 0.7;

const MI_CSS = `@page{size:A4 portrait;margin:8mm 8mm 10mm}
*{box-sizing:border-box}body{margin:0;font:8px/1.25 Arial,Helvetica,sans-serif;color:#111;background:#d9dde2;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;z-index:2;background:#1f2933;color:#fff;padding:8px 12px;display:flex;gap:10px;align-items:center;font-size:13px}.bar button{font:inherit;padding:6px 14px;cursor:pointer}
.pg{width:210mm;min-height:297mm;margin:10px auto;padding:8mm 8mm 10mm;background:#fff;box-shadow:0 1px 6px #0004}.pg+.pg{break-before:page}
.top{display:flex;justify-content:space-between;align-items:stretch;gap:4mm;border-bottom:2px solid var(--c);padding-bottom:2mm;margin-bottom:2mm}
.top h1{margin:0 0 1mm;font-size:13px;color:var(--c);letter-spacing:.02em}.top .emp{font-size:7.5px;color:#444}
.idt{border:1.5px solid var(--c);border-radius:3px;padding:1mm 3mm;text-align:right;white-space:nowrap}.idt b{display:block;font-size:12px}.idt small{font-size:7.5px;color:#444}
.ok{display:inline-block;margin-top:1mm;padding:.5mm 2mm;border-radius:2mm;background:#dcfce7;color:#14532d;font-weight:bold;font-size:7.5px}
.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:1mm 3mm;margin-bottom:2mm}.meta div{border-bottom:1px solid #bbb;padding:.6mm 0;overflow-wrap:anywhere}.meta .d2{grid-column:span 2}
.res{display:grid;grid-template-columns:repeat(8,1fr);border:1px solid #333;margin-bottom:2mm}.res div{border-left:1px solid #333;text-align:center;padding:.8mm .5mm}.res div:first-child{border-left:0}
.res b{display:block;font-size:11px}.res small{font-size:6.5px;color:#333;text-transform:uppercase}
.gr{display:grid;grid-template-columns:1fr 1fr;gap:0 3mm}
.sc{margin:0 0 2mm;break-inside:avoid}.sc h2{margin:0;padding:.8mm 2mm;background:var(--c);color:#fff;font-size:8px;letter-spacing:.03em;text-transform:uppercase}
table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #555;padding:.6mm 1.2mm;vertical-align:top;overflow-wrap:anywhere;text-align:left}
th{background:#eef1f6;font-size:7px}td{font-size:7.6px}.c{text-align:center}
.vz{margin:0;padding:1mm 2mm;border:1px solid #555;border-top:0;color:#555;font-style:italic}
.leg{margin:.8mm 0 0;font-size:7.3px;color:#333}
.chk{display:inline-flex;align-items:center;gap:1mm;margin-right:3mm}.box{width:2.6mm;height:2.6mm;border:1px solid #000;display:inline-flex;align-items:center;justify-content:center;font-size:7px;line-height:1}
.ass{display:grid;grid-template-columns:1fr 1fr;gap:12mm;margin-top:3mm;break-inside:avoid}
.asi{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-height:22mm;text-align:center}
.asi img{max-height:15mm;max-width:70mm;object-fit:contain;margin-bottom:-2mm}.asl{align-self:stretch;border-top:1px solid #000;margin-bottom:.6mm}.asi small{display:block;font-size:7px;color:#333}
.fg{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}figure{margin:0;break-inside:avoid}
figure img{display:block;width:100%;height:46mm;object-fit:contain;background:#f1f5f9;border:1px solid #999}figcaption{font-size:7.3px;margin-top:.6mm}
h3{font-size:9px;color:var(--c);margin:3mm 0 1.5mm;text-transform:uppercase}
@media print{body{background:#fff}.bar{display:none}.pg{margin:0;padding:0;width:auto;min-height:0;box-shadow:none}}`;

const miCssTxt = s => String(s || "").replace(/["\\\n\r<>]/g, " "); // texto dentro de content:"…" do CSS
// 1, 2, 3, 5, 6 → "1–3, 5–6"
function miFaixas(ns) {
  const out = [];
  for (const n of [...ns].sort((a, b) => a - b)) { const l = out.at(-1); if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); }
  return out.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)).join(", ");
}
// peças iguais com as mesmas marcas viram uma linha só (LAJE nº 1–12)
function miPecasAgrupadas(pecas) {
  const g = new Map();
  for (const p of pecas) {
    if (!p.marcas) { g.set(Symbol(), { p, ns: null }); continue; } // modelo antigo: como está
    const k = [p.nomePeca, p.etapa, p.marcas.join("+"), p.motivo, p.reforco, p.obs].join("|");
    if (!g.has(k)) g.set(k, { p, ns: [] });
    g.get(k).ns.push(Number(p.n) || 1);
  }
  return [...g.values()].map(({ p, ns }) => [p.nomePeca, p.etapa || "—", ns ? `nº ${miFaixas(ns)}${ns.length > 1 ? ` (${ns.length})` : ""}` : `${p.qtd || 0} un.`,
    p.marcas ? p.marcas.join(" · ") : p.status || "", [p.motivo, mpRefMarca(p) && p.reforco, p.obs].filter(Boolean).join(" · ")]);
}
// mede o relatório numa moldura escondida e devolve o HTML já encolhido para caber numa folha
async function htmlMontagemRDOFolha(d, cor) {
  const f = h("iframe", { title: "", "aria-hidden": "true", style: "position:fixed;left:-10000px;top:0;width:1000px;height:1500px;border:0" });
  document.body.append(f);
  try {
    f.srcdoc = htmlMontagemRDO(d, cor, 1);
    await new Promise(ok => { f.onload = ok; });
    const mm = f.contentDocument.querySelector(".pg > div").getBoundingClientRect().height * 25.4 / 96;
    return htmlMontagemRDO(d, cor, Math.max(MI_ZOOM_MIN, Math.min(1, MI_ALTURA_MM / mm)));
  } finally { f.remove(); }
}

function htmlMontagemRDO(d, cor, zoom = 1) {
  d = d || {};
  const c = /^#[0-9a-f]{6}$/i.test(cor) ? cor : "#5b21b6";
  const L = k => (Array.isArray(d[k]) ? d[k] : []), r = mtRdoResumo(d), f = d.fotos || {}, dataBr = _rfD(d.data), E = _rfE;
  const ac = d.assinaturaCliente || {}, cli = ac.nome ? ac : { nome: d.fiscalizacaoCliente || "" };
  const box = (on, rot) => `<span class="chk"><span class="box">${on ? "✓" : ""}</span>${rot}</span>`;
  const tab = (cab, larg, linhas, vazio) => (linhas.length
    ? `<table><colgroup>${larg.map(w => `<col${w ? ` style="width:${w}%"` : ""}>`).join("")}</colgroup><thead><tr>${cab.map(t => `<th>${t}</th>`).join("")}</tr></thead><tbody>${linhas.map(l => "<tr>" + l.map((v, i) => `<td${larg[i] && larg[i] <= 10 ? ' class="c"' : ""}>${E(v)}</td>`).join("") + "</tr>").join("")}</tbody></table>`
    : `<p class="vz">${vazio}</p>`);
  const S = (n, tit, corpo) => `<div class="sc"><h2>${n} · ${tit}</h2>${corpo}</div>`;

  const ap = mpApropriar(d), idOc = (o, i) => ap.item[o.id || "#" + i];
  const pes = L("pessoas").map(p => [p.nome, p.funcao, mpFaltou(p) ? "Não trabalhou" : `${p.horaInicio || ""}–${p.horaFim || ""}`, p.horasExtra ? `${mpTempo(mpMin(p.horasExtra))} ${p.tipoHE && p.tipoHE !== "—" ? p.tipoHE : ""}` : "—", p.atividade]);
  const pec = miPecasAgrupadas(L("pecas"));
  const noDia = MP_MARCAS.map(m => [m, L("pecas").filter(p => p.marcas && p.marcas.includes(m)).length]).filter(x => x[1]);
  const eqp = L("equipamentos").map(e => [e.nome, e.operador, `${e.inicio || ""}–${e.fim || ""}`, `${mpTempo(mpMin(e.horasTrab))} / ${mpTempo(mpMin(e.horasParadas))}`, e.status]);
  const ats = L("atividades").map(a => [a.frente, a.descricao, a.responsavel, a.status]);
  const fOc = id => ((d.fotosOcorrencias || {})[id] || []).filter(x => x && _RDA_JPG.test(x.foto));
  const ocs = L("ocorrencias").map((o, i) => [o.tipo, [o.descricao, o.acao ? "Ação: " + o.acao : ""].filter(Boolean).join(" · ") + (fOc(o.id).length ? ` (${fOc(o.id).length} foto(s) no anexo)` : ""),
    o.responsavel && o.responsavel !== "—" ? o.responsavel : "", o.inicio || o.fim ? `${o.inicio || ""}–${o.fim || ""}` : "",
    Array.isArray(o.pessoasNomes) && o.pessoasNomes.length ? o.pessoasNomes.join(", ") : mpNum(o.pessoasParadas ?? L("pessoas").length), mpTempo(idOc(o, i).par), mpTempo(idOc(o, i).hh)]);
  const quem = ap.quem.map(q => [q.resp === "—" ? "Não informado" : q.resp, (q.tipo === "m" ? "Máquina: " : "") + q.nome, String(q.ids.length), mpTempo(q.min), mpDec(q.min)]);
  const pen = L("pendencias").map(p => [p.atividade, p.responsavel, _rfD(p.prazo), p.prioridade]);

  const fotosRdo = ((d.fotosOcorrencias || {})[MF_OC] || []).map(x => x && x.foto).filter(mfOk).slice(0, MF_MAX);
  const fotosOc = [...L("ocorrencias").flatMap(o => fOc(o.id).map(x => [x.foto, `${o.tipo}: ${o.descricao}`])),
    ...L("pecas").filter(p => mpRefMarca(p) && p.refFoto).flatMap(p => fOc(p.refFoto).map(x => [x.foto, [`${mpRot(p)}: ${mpRefMarca(p)}`, p.reforco].filter(Boolean).join(" · ")]))];
  const rodape = miCssTxt(`RDO Montagem · ${d.obra} · ${dataBr}`);
  const cab = sub => `<div class="top"><div><h1>RELATÓRIO DIÁRIO DE OBRA · MONTAGEM${sub}</h1><div class="emp">${E(d.empresa)}${typeof egLinhaRelatorio === "function" ? egLinhaRelatorio(d.empresa).replace(/<\/?div[^>]*>/g, " ") : ""}</div>
    ${ac.img ? `<span class="ok">✓ Assinado pelo cliente em ${E(asQuando(ac.em))}</span>` : ""}</div><div class="idt"><small>Data</small><b>${E(dataBr)}</b><small>Obra</small><b>${E(d.obra)}</b></div></div>`;

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RDO Montagem ${E(d.obra)} ${E(dataBr)}</title><style>${MI_CSS}
:root{--c:${c}}@page{@bottom-left{content:"${rodape}";font:7px Arial;color:#555}@bottom-right{content:"Página " counter(page) " de " counter(pages);font:7px Arial;color:#555}}</style></head><body>
<div class="bar"><button onclick="print()">Imprimir / Salvar PDF</button><span>A4 retrato · escolha "Salvar como PDF"</span></div>
<section class="pg"><div style="zoom:${Number(zoom).toFixed(3)}">${cab("")}
  <div class="meta"><div class="d2"><b>Frente / local:</b> ${E(d.frente)}</div><div><b>Turno:</b> ${E(d.horarioPadrao)}</div><div><b>Clima (M/T):</b> ${E([d.climaManha, d.climaTarde].filter(Boolean).join(" / "))}</div>
    <div class="d2"><b>Responsável pela montagem:</b> ${E(d.responsavel)}</div><div class="d2"><b>Situação do RDO:</b> ${E(d.status)}</div></div>
  <div class="res">${[[r.pessoas, "Equipe"], [mpTempo(mpMin(r.he)), "Hora extra"], [r.pecas, "Peças montadas"], [fmtM3(r.volume, 2), "Volume m³"], [r.equip, "Equipamentos"], [r.ocor, "Ocorrências"], [mpTempo(ap.par), "Horas paradas"], [mpTempo(ap.hh), "Homem-hora parado"]]
    .map(([v, t]) => `<div><b>${E(v)}</b><small>${t}</small></div>`).join("")}</div>
  ${S(1, "Equipe em campo e hora extra", tab(["Colaborador", "Função", "Horário", "H.E.", "Atividade"], [28, 16, 12, 9, 0], pes, "Nenhum colaborador lançado."))}
  <div class="gr">
    ${S(2, "Peças do dia", tab(["Peça", "Etapa", "Nº", "Marcado no dia", "Motivo / obs."], [24, 10, 16, 24, 0], pec, "Nenhuma peça lançada.") + (noDia.length ? `<p class="leg">No dia: ${noDia.map(([m, n]) => `${m} ${n}`).join(" · ")}</p>` : ""))}
    ${S(3, "Equipamentos em campo", tab(["Equipamento", "Operador", "Horário", "H. trab./par.", "Situação"], [27, 22, 16, 14, 0], eqp, "Nenhum equipamento lançado."))}
  </div>
  ${S(4, "Atividades executadas", tab(["Frente / eixo", "Descrição do serviço", "Responsável", "Status"], [16, 0, 16, 8], ats, "Nenhuma atividade lançada."))}
  ${S(5, "Ocorrências e impedimentos", tab(["Motivo", "Ocorrência", "Respons.", "Horário", "Pessoas paradas", "H. par.", "H.H."], [14, 0, 9, 9, 20, 6, 6], ocs, d.semParada ? "Nada parou neste dia." : "Nenhuma ocorrência.") + (quem.length ? `<p class="leg">Horas paradas por função e máquina (somadas):</p>` + tab(["Responsável", "Função / máquina", "Qtd.", "Horas", "Decimal"], [22, 0, 8, 10, 10], quem, "") : ""))}
  <div class="gr">
    ${S(6, "Pendências e programação", tab(["Atividade", "Responsável", "Prazo", "Prior."], [0, 24, 15, 12], pen, "Nenhuma pendência."))}
    ${S(7, "Observações", `<p class="vz" style="font-style:normal;color:#111">${E(d.observacoesGerais) || "—"}</p><p class="leg">Registro fotográfico: ${box(f.enviados, "enviado ao grupo")}${box(f.naoSeAplica, "não se aplica")}${box(f.pendentes, "pendente")}${fotosRdo.length ? ` · ${fotosRdo.length} foto(s) no anexo` : ""}</p>`)}
  </div>
  <div class="ass">${asHtml({ nome: d.responsavel }, "Responsável pela montagem" + (d.empresa ? " · " + E(d.empresa) : ""))}${asHtml(cli, "Cliente / fiscalização")}</div>
</div></section>
${fotosRdo.length || fotosOc.length ? `<section class="pg">${cab(" · ANEXO FOTOGRÁFICO")}
  ${fotosRdo.length ? `<div class="fg">${fotosRdo.map((x, i) => `<figure><img src="${E(x)}" alt=""><figcaption>Foto ${i + 1}</figcaption></figure>`).join("")}</div>` : ""}
  ${fotosOc.length ? `<h3>Fotos das ocorrências e dos reforços</h3><div class="fg">${fotosOc.map(([x, leg]) => `<figure><img src="${E(x)}" alt=""><figcaption>${E(leg)}</figcaption></figure>`).join("")}</div>` : ""}
</section>` : ""}</body></html>`;
}
