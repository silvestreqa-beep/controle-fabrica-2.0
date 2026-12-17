// AVISOS: contratação, desligamento e preso (pessoas); novo, vendido, com defeito e na oficina (frota); proposta aprovada (obras).
// O servidor cria o aviso e decide quem recebe (supabase/avisos.sql); aqui só a janela, o sino e a marca de lido.
const AV_TIPOS = {
  CONTRATACAO: ["Nova contratação", "bom"], DESLIGADO: ["Desligado", "ruim"], PRESO: ["Preso", "ruim"],
  VEICULO_NOVO: ["Novo veículo ou equipamento", "bom"], VEICULO_VENDIDO: ["Veículo ou equipamento vendido", "neutro"], DEFEITO: ["Com defeito", "ruim"], MANUTENCAO: ["Foi para a oficina / manutenção", "alerta"],
  CONTAGEM: ["🧮 Contar o dinheiro do caixa", "alerta"], A_PAGAR: ["📅 Pagamento do caixa para hoje", "alerta"], PEDIDO_NOVO: ["💸 Pedido de reembolso para aprovar", "alerta"],
  PEDIDO_APROVADO: ["✅ Reembolso aprovado", "bom"], PEDIDO_RECUSADO: ["❌ Reembolso recusado", "ruim"], PEDIDO_PAGO: ["💵 Reembolso pago", "bom"],
  PROPOSTA_APROVADA: ["🏗️ Proposta aprovada: obra nova", "bom"]
};
const AV_INTERVALO = 60 * 1000, AV_PAUSA_DIGITANDO = 8000;
let avLista = [], avDono = null, avReq = 0, avTecla = 0;

const avTitulo = a => (AV_TIPOS[a.tipo] || [a.tipo])[0];
const avNovos = () => avLista.filter(a => !a.lido);
// não abre por cima de outra janela nem enquanto a pessoa digita: o Enter dela fecharia o aviso sem ler
const avPodeAbrir = () => !document.querySelector("dialog[open]") && !$("#carga").classList.contains("on") && Date.now() - avTecla > AV_PAUSA_DIGITANDO;

async function avBuscar() {
  if (!eu || !token || visitante() || document.hidden) return;
  const dono = eu, req = ++avReq;
  let r;
  try { r = await window.sbApi("getAvisos"); } catch (e) { return; } // sem rede: tenta de novo na próxima volta
  if (eu !== dono || req !== avReq) return;
  avDono = dono; avLista = r.itens; avSino(r.recebe);
  if (avNovos().length && avPodeAbrir()) avAbrir(avNovos());
}
function avSino(recebe) {
  const n = avNovos().length, b = $("#bavisos");
  b.hidden = !recebe;
  b.title = b.ariaLabel = n ? n + (n === 1 ? " aviso não lido" : " avisos não lidos") : "Avisos";
  $("#avnum").textContent = n || ""; $("#avnum").hidden = !n;
}
const avCartao = a => h("li", { className: "avcard " + (AV_TIPOS[a.tipo] || ["", "neutro"])[1] }, h("b", {}, avTitulo(a)), h("strong", {}, a.nome), ...(a.detalhe ? [h("span", {}, a.detalhe)] : []),
  h("small", {}, br(a.data) + (a.por ? " · lançado por " + a.por : "")));
function avAbrir(itens) {
  const novos = avNovos(), d = $("#avdlg");
  $("#avtit").textContent = novos.length ? (novos.length === 1 ? "1 aviso novo" : novos.length + " avisos novos") : "Avisos dos últimos 30 dias";
  $("#avitens").replaceChildren(...(itens.length ? itens.map(avCartao) : [h("li", { className: "dica" }, "Nenhum aviso nos últimos 30 dias.")]));
  $("#avok").textContent = novos.length ? "Entendi, marcar como lido" : "Fechar";
  $("#avtodos").hidden = !novos.length || itens.length === avLista.length;
  if (!d.open) d.showModal();
  d.scrollTop = 0; $("#avok").focus({ preventScroll: true });
}
async function avEntendi() {
  const ids = avNovos().map(a => a.id);
  if (!ids.length) return $("#avdlg").close();
  $("#avok").disabled = true;
  try {
    await api("lerAvisos", ids);
    avLista = avLista.map(a => ({ ...a, lido: a.lido || ids.includes(a.id) })); avReq++; // descarta busca em andamento, que ainda traria "não lido"
    avSino(true); $("#avdlg").close();
  } catch (e) { /* api() já mostrou o erro; continua não lido */ } finally { $("#avok").disabled = false; }
}
function avLigar() {
  $("#bavisos").onclick = () => avAbrir(avNovos().length ? avNovos() : avLista);
  $("#avok").onclick = avEntendi;
  $("#avtodos").onclick = () => avAbrir(avLista);
  document.addEventListener("keydown", () => { avTecla = Date.now(); }, true);
  document.addEventListener("visibilitychange", avBuscar);
  setInterval(avBuscar, AV_INTERVALO);
}
// ao entrar: limpa o que era do usuário anterior e busca na hora
function avEntrar() {
  if (avDono !== eu) { avLista = []; avSino(false); if ($("#avdlg").open) $("#avdlg").close(); }
  avTecla = 0; avBuscar();
}
