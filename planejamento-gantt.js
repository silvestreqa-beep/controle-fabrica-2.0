// PLANEJAMENTO em estilo Gantt: uma linha por item, cabem na tela quantos dias a largura permitir.
// A célula do dia é uma barra com o planejado; a faixa de baixo mostra o realizado (verde cumpriu, amarelo em parte, vermelho atrasado).
// Contas puras no começo (testadas em planejamento-gantt.teste.js); tela no fim. Dados: getPlanejamento / salvarPlanDia (supabase-api.js).

const PL_ZOOM = { compacto: 24, medio: 32, largo: 44 }; // largura da coluna de um dia, em px
const PL_MIN_DIAS = 7, PL_MAX_DIAS = 120;
const PL_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

// quantos dias cabem na largura que sobra depois das colunas fixas
const plCabe = (largura, fixas, coluna) => Math.max(PL_MIN_DIAS, Math.min(PL_MAX_DIAS, Math.floor((largura - fixas) / coluna)));
// cabeçalho de meses: dias seguidos do mesmo mês viram uma célula só
function plMeses(dias) {
  const r = [];
  for (const d of dias) { const m = d.slice(0, 7); if (r.length && r[r.length - 1].mes === m) r[r.length - 1].n++; else r.push({ mes: m, n: 1 }); }
  return r.map(x => ({ ...x, rotulo: new Date(x.mes + "-15T12:00:00").toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", "").replace(" de ", "/") }));
}
// valor curto para caber numa coluna estreita: 850, 12,3k, 1,2M
function plCurto(v) {
  const n = Number(v) || 0, a = Math.abs(n);
  if (a < 1000) return String(Math.round(n));
  const [d, s] = a < 1e6 ? [1e3, "k"] : [1e6, "M"];
  return (n / d).toLocaleString("pt-BR", { maximumFractionDigits: n / d < 100 ? 1 : 0 }) + s;
}
// situação do dia de um item
function plEstado(plan, real, dia, hoje) {
  if (!plan) return real ? "extra" : "";
  if (real >= plan) return "ok";
  if (real > 0) return "parcial";
  return dia < hoje ? "atrasado" : "futuro";
}
// pontas da barra: dias planejados seguidos formam uma barra só (início e fim arredondados)
const plPontas = vals => vals.map((v, i) => (!v ? "" : [!vals[i - 1] ? "ini" : "", !vals[i + 1] ? "fim" : ""].filter(Boolean).join(" ")));

if (typeof module !== "undefined") module.exports = { plCabe, plMeses, plCurto, plEstado, plPontas };

// ---- tela ----
let plZoom = "medio", plN = 14;
const plFixas = () => (innerWidth < 700 ? 114 : 332); // Elemento (+ Contratado, Plan., Real. e % no computador)
function plAjustarJanela() {
  const larg = $("#planejamento").clientWidth || innerWidth - 32;
  plN = plCabe(larg - 4, plFixas(), PL_ZOOM[plZoom] || 32);
}
const plDias = () => Array.from({ length: plN }, (_, k) => plSoma(plIni, k));

function plDesenhar() {
  plAjustarJanela();
  const dias = plDias(), { itens, realizado: real } = plDados, col = PL_ZOOM[plZoom] || 32;
  const plan = Object.fromEntries(plDados.dias.map(d => [d.ID_ITEM + "|" + d.DATA, Number(d.QTD) || 0]));
  const planDia = (id, d) => plan[id + "|" + d] || 0, realDia = (id, d) => (real[id] && real[id][d]) || 0;
  const valorDia = d => plSomar(itens.map(i => realDia(i.ID, d) * (Number(i.VALOR_UN) || 0)));
  const fds = d => [0, 6].includes(new Date(d + "T12:00:00").getDay()), classeDia = d => [fds(d) ? "fds" : "", d === hoje ? "hoje" : "", d.endsWith("-01") ? "mes1" : ""].filter(Boolean).join(" ");
  const grade = $("#plgrade"); grade.style.setProperty("--pldia", col + "px"); grade.classList.toggle("plmini", col < 30);

  const cab1 = h("tr", { className: "plmeses" }, h("th", { className: "plfixo plel", rowSpan: 2 }, "Elemento"),
    ...["Contr.", "Plan.", "Real.", "%"].map(t => h("th", { className: "plfixo plnum", rowSpan: 2 }, t)),
    ...plMeses(dias).map(m => h("th", { colSpan: m.n, className: "plmes" }, m.n * col >= 44 ? m.rotulo : "")));
  const cab2 = h("tr", {}, ...dias.map(d => h("th", { className: "pldiacab " + classeDia(d), title: br(d) }, h("small", {}, PL_SEMANA[new Date(d + "T12:00:00").getDay()]), d.slice(8))));

  const linhas = itens.map(i => {
    const vals = dias.map(d => planDia(i.ID, d)), pontas = plPontas(vals);
    const totPlan = plSomar(vals), totReal = plSomar(dias.map(d => realDia(i.ID, d)));
    const acum = plSomar(Object.values(real[i.ID] || {})), feito = Number(i.QTD) ? acum / Number(i.QTD) : 0;
    return h("tr", {},
      h("td", { className: "plfixo plel" }, h("button", { type: "button", className: "plitem", title: "Editar item", onclick: () => plAbrirItem(i) }, i.ELEMENTO)),
      h("td", { className: "plfixo plnum" }, String(i.QTD)), h("td", { className: "plfixo plnum" }, String(totPlan)), h("td", { className: "plfixo plnum" }, String(totReal)),
      h("td", { className: "plfixo plnum plpct", title: `Realizado acumulado: ${acum} de ${i.QTD}` }, h("span", { className: "plprog" }, h("i", { style: `width:${Math.min(100, Math.round(feito * 100))}%` })), Math.round(feito * 100) + "%"),
      ...dias.map((d, k) => {
        const p = vals[k], r = realDia(i.ID, d), est = plEstado(p, r, d, hoje);
        return h("td", { className: "pldia " + classeDia(d) },
          h("button", { type: "button", className: "plcel " + (p ? "tem " + pontas[k] : "") + (est ? " " + est : ""), "aria-label": `${i.ELEMENTO}, ${br(d)}: planejado ${p}, realizado ${r}. Toque para mudar o planejado.`,
            title: `${br(d)} · planejado ${p} · realizado ${r}`, onclick: e => plEditarCel(e.currentTarget, i, d, p) }, p ? String(p) : r ? String(r) : ""));
      }));
  });
  const totais = [
    ["Planejado (peças)", d => plSomar(itens.map(i => planDia(i.ID, d))), String],
    ["Realizado (peças)", d => plSomar(itens.map(i => realDia(i.ID, d))), String],
    ["Realizado (R$)", valorDia, plCurto],
  ].map(([rotulo, valor, formato]) => {
    const vals = dias.map(valor), tot = plSomar(vals);
    return h("tr", { className: "tot" }, h("td", { className: "plfixo plel" }, rotulo), h("td", { className: "plfixo plnum", colSpan: 4 }, formato === plCurto ? plReais(tot) : String(tot)),
      ...vals.map((v, k) => h("td", { className: "pldia " + classeDia(dias[k]), title: formato === plCurto ? plReais(v) : "" }, v ? formato(v) : "")));
  });
  const corpo = itens.length ? [...linhas, ...totais] : [h("tr", {}, h("td", { colSpan: plN + 5 }, "Nenhum item para esta obra. Use + Item."))];
  grade.replaceChildren(h("thead", {}, cab1, cab2), h("tbody", {}, ...corpo));
  const contratado = plSomar(itens.map(i => Number(i.QTD) || 0)), realAcum = plSomar(itens.map(i => plSomar(Object.values(real[i.ID] || {}))));
  $("#plres").textContent = `${br(dias[0])} a ${br(dias[dias.length - 1])} (${plN} dias) · Contratado: ${contratado} peças · Realizado acumulado: ${realAcum} (${pct(contratado ? realAcum / contratado : 0)}) · R$ realizado no período: ${plReais(plSomar(dias.map(valorDia)))}`;
}

// toque no dia: a célula vira uma caixinha; Enter ou sair dela salva, Esc desiste
function plEditarCel(bt, item, dia, atual) {
  const inp = h("input", { type: "number", min: "0", step: "1", inputMode: "numeric", value: atual || "", className: "plinp", "aria-label": `Planejado de ${item.ELEMENTO} em ${br(dia)}` });
  let feito = false;
  const fim = salvar => { if (feito) return; feito = true; if (salvar && String(inp.value) !== String(atual || "")) plSalvarDia(item.ID, dia, inp.value); else plDesenhar(); };
  inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); fim(true); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fim(false); } };
  inp.onblur = () => fim(true);
  bt.replaceWith(inp); inp.focus(); inp.select();
}

if (typeof document !== "undefined") {
  plZoom = localStorage.getItem("cf2:plZoom") || "medio";
  $("#plzoom").value = plZoom;
  $("#plzoom").onchange = e => { plZoom = e.target.value; localStorage.setItem("cf2:plZoom", plZoom); if (plDados) plDesenhar(); };
  let redim = 0;
  addEventListener("resize", () => { clearTimeout(redim); redim = setTimeout(() => { if (!$("#planejamento").hidden && plDados) plDesenhar(); }, 150); });
}
