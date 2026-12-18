// PERFIL ADMINISTRATIVO: edita o módulo Administração e só visualiza os outros.
// Três barreiras: a tela esconde o que grava (aqui), api() recusa a gravação (svRecusa) e o banco não aceita (supabase/administrativo.sql).
const administrativo = () => eu && ["ADMINISTRATIVO", "COORD_ADM"].includes(eu.perfil); // COORD_ADM = Administrativo que também edita o Financeiro
const coordAdm = () => eu && eu.perfil === "COORD_ADM";
const encMontagem = () => eu && eu.perfil === "ENC_MONTAGEM"; // vê a Montagem e só grava o RDO (com o apontamento do dia) e as fotos
const svLeitor = () => administrativo() || encMontagem();
const svEdita = m => m === "administracao" || (coordAdm() && m === "financeiro"); // módulos que este perfil grava
const gestorAdm = () => admin() || administrativo(); // módulo Administração completo (menos Usuários, Quem acessa e Google Drive, que são do ADMIN)
const soVer = () => visitante() || (administrativo() && !svEdita(modAtual)); // tela só de leitura

// o que o Administrativo pode gravar; qualquer outra gravação é recusada antes de sair do aparelho
const SV_GRAVA = /^(salvar|excluir|importar|renomear|reabrir|finalizar|aprovar|set[A-Z]|mudar|cancelar|criar|gerar|revogar|marcar|passar|registrar)/;
const SV_LIVRE = /^(salvar(MeuNome|MinhaFoto|RH|EmpresaRH|NomeEmpresa|EmpresaGrupo|Caixa|CaixaCategoria|CaixaLote|CaixaAgenda|CaixaCentro|Pedido|FeriasPessoas|FeriasRegra|FeriasFolha)|excluir(Ausencia|FeriasFolha|CaixaCategoria|CaixaAgenda|CaixaCentro|Pedido)|cancelarCaixa|marcarFerias|passarFerias|registrarAusencia|marcarAtividadesVistas|(salvar|excluir)Aloj[A-Za-z]+|(salvar|excluir)Evento)$/;
const svRecusa = acao => svLeitor() && SV_GRAVA.test(acao) && !SV_LIVRE.test(acao) && !(coordAdm() && /^((salvar|excluir)Fin[A-Z]\w*|marcarKickoff)$/.test(acao)) // marcarKickoff: as tarefas do setor Financeiro
  && !(encMontagem() && /^(salvarMontagemRDO|(salvar|excluir)FotoMontagemRDO|marcarKickoff)$/.test(acao));

const SV_BOTAO = /^\s*(\+|salvar|excluir|importar|adicionar|aprovar|finalizar|reabrir|remover|renomear|desfazer|duplicar|copiar dia|completar|tirar foto|escolher da galeria|marcar todos|selecionar todas as ativas|inativar|ativar|[↑↓×]\s*$)/i;
const SV_IDS = "#bmais, #bant, #bmt, #bpres, #enlimpar, #qlprel, #cmexemplo, .eqacoes, .eqalca, .eqcard select, [type=file]";
const SV_CAMPOS = ["#gcorpo", "#ccorpo", "#planejamento", "#qlromp", "#cmkickoff", "#app > section dialog"].flatMap(s => ["input", "select", "textarea"].map(c => s + " " + c)).join(", ");
const SV_FILTRO = "#plobra, [type=search]"; // filtros continuam funcionando
function svAplicar() {
  if (!svLeitor()) return;
  const ler = encMontagem() || !svEdita(modAtual); document.body.classList.toggle("sover", ler);
  if (!ler) return;
  const telas = [...document.querySelectorAll("#app > section")].filter(s => !/^(inicio|senha|usuarios|adm)/.test(s.id) && s.id !== "administracao" && !(coordAdm() && /^fin/.test(s.id)) && !(encMontagem() && s.id === "mtrdo")); // telas do Financeiro: section#fin…
  telas.forEach(s => {
    s.querySelectorAll("button").forEach(b => { if (SV_BOTAO.test(b.textContent)) b.classList.add("svfora"); else if (b.textContent === "Editar") b.textContent = "Ver"; });
    s.querySelectorAll(SV_IDS).forEach(e => e.classList.add("svfora"));
  });
  document.querySelectorAll(SV_CAMPOS).forEach(e => { if (!e.matches(SV_FILTRO) && telas.some(s => s.contains(e))) e.disabled = true; });
}
let svVigia = null;
function svEntrar() { // as telas são desenhadas aos poucos: reaplica a cada mudança, uma vez por quadro
  if (!svLeitor() || svVigia) return;
  let marcado = false;
  svVigia = new MutationObserver(() => { if (marcado) return; marcado = true; queueMicrotask(() => { marcado = false; svAplicar(); }); });
  svVigia.observe($("#app"), { childList: true, subtree: true }); svAplicar();
}
