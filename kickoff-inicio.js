// KICK-OFF na tela inicial: cada setor vê e marca as tarefas de partida das obras aprovadas (supabase/comercial_obras.sql).
// O ADMIN vê todas; visitante e apontador não veem o quadro.
let koReq = 0;

const koMeuSetor = () => (admin() ? "" : CM_SETOR_DO_PERFIL[eu?.perfil] || null);

async function koCarregar() {
  const box = $("#kohome");
  if (!eu || visitante() || apontador() || koMeuSetor() === null) { box.hidden = true; return; }
  const dono = eu, req = ++koReq;
  let r;
  try { r = await window.sbApi("getKickoff"); } catch (e) { box.hidden = true; return; } // sem rede: o quadro só não aparece
  if (eu !== dono || req !== koReq) return;
  koDesenhar(r.itens || []);
}

function koDesenhar(itens) {
  const box = $("#kohome"), setor = koMeuSetor();
  const meus = itens.filter(k => !setor || k.setor === setor), pend = meus.filter(k => k.status !== "FEITO");
  if (!pend.length) { box.hidden = true; return; }
  const porObra = [...new Set(pend.map(k => k.obra))];
  box.hidden = false;
  box.replaceChildren(
    h("h3", {}, "Kick-off das obras"),
    h("p", { className: "sub" }, setor ? "Tarefas de " + CM_SETORES[setor] + " para começar as obras aprovadas" : "Tarefas pendentes de todos os setores"),
    ...porObra.map(obra => {
      const daObra = pend.filter(k => k.obra === obra), um = daObra[0];
      return h("div", { className: "koobra" },
        h("b", {}, obra), h("small", {}, " · " + [um.ref, um.cliente].filter(Boolean).join(" · ")),
        ...daObra.map(k => h("label", { className: "koitem" },
          h("input", { type: "checkbox", onchange: e => koMarcar(k, e.target) }),
          h("span", {}, k.item, setor ? "" : h("small", {}, " · " + (CM_SETORES[k.setor] || "sem setor")), k.prazo ? h("small", { className: k.prazo < hoje ? "koatraso" : "" }, " · até " + br(k.prazo)) : ""))));
    }));
}

async function koMarcar(k, caixa) {
  caixa.disabled = true;
  try { koDesenhar((await api("marcarKickoff", k.id, true, k.item + " (" + k.obra + ")")).itens); aviso("Tarefa concluída: " + k.item + "."); }
  catch (e) { caixa.checked = false; caixa.disabled = false; } // api() já mostrou o erro
}
