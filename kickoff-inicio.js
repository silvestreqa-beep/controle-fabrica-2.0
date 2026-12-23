// KICK-OFF na tela inicial: cada setor vê e marca as tarefas de partida das obras aprovadas (supabase/comercial_obras.sql).
// O ADMIN vê todas; visitante e apontador não veem o quadro.
let koReq = 0;

const koMeuSetor = () => (admin() ? "" : CM_SETOR_DO_PERFIL[eu?.perfil] || null);

// OBRA NOVA: cartão para todo setor até alguém dele confirmar; ADMIN e Comercial acompanham quem falta (supabase/comercial_ciclo.sql)
async function onCarregar() {
  const box = $("#obranova"), dono = eu;
  if (!eu || visitante() || apontador()) { box.hidden = true; return; }
  let l;
  try { l = await window.sbApi("getObrasNovas"); } catch (e) { box.hidden = true; return; } // sem rede: o quadro só não aparece
  if (eu === dono) onDesenhar(l);
}
function onDesenhar(l) {
  const box = $("#obranova"), setor = koMeuSetor(), acompanha = admin() || setor === "COMERCIAL";
  const ver = l.map(o => ({ ...o, faltam: o.setores.filter(s => !o.cientes.includes(s)) })).filter(o => (acompanha ? o.faltam.length || (o.kickoff && o.kickoff >= hoje) : setor ? !o.cientes.includes(setor) : o.kickoff && o.kickoff >= hoje));
  box.hidden = !ver.length;
  box.replaceChildren(h("h3", {}, ver.every(o => o.aditivo) ? "🏗️ Aditivo de obra" : "🏗️ Obra nova"), ...ver.map(o => {
    const bt = h("button", { type: "button" }, "Estou ciente");
    bt.onclick = async () => { bt.disabled = true; try { onDesenhar(await api("marcarObraCiente", o.id, o.obra)); aviso("Confirmado: seu setor está ciente da obra " + o.obra + "."); } catch (e) { bt.disabled = false; } }; // api() já mostrou o erro
    return h("div", { className: "koobra onobra" }, h("b", {}, o.obra), o.aditivo ? h("span", { className: "cmpill ab" }, "Aditivo") : "", h("div", {}, o.nome), h("small", {}, [o.ref, o.cliente].filter(Boolean).join(" · ")),
      o.aditivo ? "" : h("div", {}, h("b", {}, "Kick-off: "), o.kickoff ? br(o.kickoff) + (o.hora ? " às " + o.hora : "") : "a marcar"), o.servicos.length ? h("div", {}, h("b", {}, "Serviços: "), o.servicos.join(", ")) : "",
      acompanha ? h("small", {}, o.faltam.length ? "Ainda não confirmaram: " + o.faltam.map(s => CM_SETORES[s] || s).join(", ") : "Todos os setores já confirmaram.") : setor ? bt : "");
  }));
}

async function koCarregar() {
  onCarregar();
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
