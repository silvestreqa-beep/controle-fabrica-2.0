// Modo sem internet (celular no campo): Apontamento Diário, apontamento do dia da Logística, RDO da Montagem e DDS da Segurança.
// Leitura: guarda no aparelho a última resposta do servidor; sem rede, usa essa cópia.
// Gravação: sem rede, guarda na fila do aparelho. Com rede, antes de enviar, compara o que está no servidor com o que
// a pessoa tinha visto: se alguém mudou a mesma pessoa/veículo/RDO nesse meio tempo, pergunta qual fica.

const OFF_LER = new Set(["getSeguranca", "getSinaisPessoas", "getCadastros", "getDia", "getEquipesDia", "getFrota", "getFrotaDia", "getFrotaMes", "getMontagemContexto", "getMontagemRDO"]);
const OFF_FILA = "cf2:fila", OFF_CACHE = "cf2:off:", OFF_MAX_CACHE = 80;
let offUltimoGuardado = false; // a última gravação foi para a fila (sem internet)?
let offEnviando = false;

const offRede = e => !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|fetch failed|AuthRetryableFetchError/i.test(String((e && (e.message || e.name)) || e));
const offErro = msg => Object.assign(new Error(msg || "Sem internet. Esta parte precisa de conexão: tente de novo quando a internet voltar."), { offline: true });
// Sem sinal o Supabase tenta renovar o login por mais de um minuto antes de desistir: depois do prazo, vale a cópia/fila.
// Se o envio chegar ao servidor mesmo depois do prazo, a conferência antes de reenviar vê que já está igual.
const OFF_PRAZO_LER = 15000, OFF_PRAZO_GRAVAR = 25000, OFF_PRAZO_SEM_REDE = 3000; // já sem rede: não faz a pessoa esperar em cada tela
function offComPrazo(chamar, ms) {
  if (!navigator.onLine) return Promise.reject(new TypeError("Failed to fetch"));
  return Promise.race([chamar(), new Promise((_, nao) => setTimeout(() => nao(new TypeError("Failed to fetch (sem resposta)")), ms))]);
}
const offUsuario = () => (eu && eu.usuario) || "";
const offDataHora = iso => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// ---- cópia das leituras no aparelho ----
const offChave = (acao, args) => OFF_CACHE + offUsuario() + ":" + acao + ":" + JSON.stringify(args);
function offGuardar(chave, dados) {
  const v = JSON.stringify({ em: new Date().toISOString(), dados });
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try { localStorage.setItem(chave, v); return offPodar(); } catch (e) { offPodar(20); } // aparelho cheio: abre espaço e tenta de novo
  }
}
function offPodar(sobra = OFF_MAX_CACHE) {
  const ks = Object.keys(localStorage).filter(k => k.startsWith(OFF_CACHE));
  if (ks.length <= sobra) return;
  const em = k => { try { return JSON.parse(localStorage.getItem(k)).em; } catch (e) { return ""; } };
  ks.map(k => [k, em(k)]).sort((a, b) => a[1].localeCompare(b[1])).slice(0, ks.length - sobra).forEach(([k]) => localStorage.removeItem(k));
}
function offCopia(acao, args) {
  try { return JSON.parse(localStorage.getItem(offChave(acao, args)) || "null"); } catch (e) { return null; }
}

// ---- fila de envios ----
const offFila = () => { try { return JSON.parse(localStorage.getItem(OFF_FILA) || "[]"); } catch (e) { return []; } };
const offSalvarFila = f => { localStorage.setItem(OFF_FILA, JSON.stringify(f)); offBarra(); };
const offMeus = () => offFila().filter(i => i.usuario === offUsuario());

// Normalização para comparar o que a tela envia com o que o servidor devolve.
const offTxt = v => (v == null ? "" : typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : String(v).trim());
const apontVazio = r => !r || CAMPOS.every(c => !offTxt(r[c]));
const apontK = r => (apontVazio(r) ? "" : JSON.stringify([...CAMPOS.map(c => offTxt(r[c])), offTxt(r.EQUIPE)]));
const FROTA_CAMPOS = ["VEÍCULO", "OBRAS", "MOTORISTA", "OBSERVAÇÃO", "ATIVIDADES", "LOCAL", "DETALHES", "INICIO", "FIM", "STATUS", "INDISP_MOTIVO", "INDISP_PREVISAO", "INDISP_RESP", "FIM_DIA_SEGUINTE", "DATA_FIM", "ATIV"];
function frotaOut(l, d) { // do formato de envio para o formato que o servidor devolve
  const o = { DATA: d };
  FROTA_CAMPOS.forEach(c => { o[c] = offTxt(l[c]); });
  o.INICIO = o.INICIO.slice(0, 5); o.FIM = o.FIM.slice(0, 5); o.INDISP_PREVISAO = o.INDISP_PREVISAO.slice(0, 10); o.DATA_FIM = o.DATA_FIM.slice(0, 10);
  o.FIM_DIA_SEGUINTE = o.FIM_DIA_SEGUINTE === "SIM" ? "SIM" : "";
  return o;
}
const frotaK = l => (l ? JSON.stringify(FROTA_CAMPOS.map(c => frotaOut(l, "")[c])) : "");
const rdoK = r => (r && r.existe ? r.atualizadoEm || JSON.stringify([r.responsavel, r.pessoas, r.pecas, r.equipamentos, r.atividades, r.ocorrencias, r.pendencias, r.observacoesGerais]) : "");
const porChave = (lista, campo) => Object.fromEntries((lista || []).map(x => [x[campo], x]));

function apontTexto(r) {
  if (apontVazio(r)) return "sem apontamento";
  const t = (s, o) => (r[s] || "—") + (r[o] ? " (" + r[o] + ")" : "");
  return "Manhã: " + t("MANHÃ", "OBRA MANHÃ") + " · Tarde: " + t("TARDE", "OBRA TARDE") + (r["OBSERVAÇÃO"] ? " · " + r["OBSERVAÇÃO"] : "");
}
function frotaTexto(l) {
  if (!l) return "sem apontamento";
  const o = frotaOut(l, "");
  return [o.OBRAS, o.MOTORISTA, [o.INICIO, o.FIM].filter(Boolean).join(" às "), o.STATUS, o.INDISP_MOTIVO && "oficina: " + o.INDISP_MOTIVO].filter(Boolean).join(" · ") || "apontado sem detalhes";
}
function veiculoNome(id) { // a tela da Logística pode não ter sido aberta: procura na cópia da frota guardada no aparelho
  try { const v = lgVeic(id); if (v) return lgNome(v); } catch (e) { /* frota ainda não carregada */ }
  const k = Object.keys(localStorage).find(x => x.startsWith(OFF_CACHE + offUsuario() + ":getFrota:"));
  const v = k && (JSON.parse(localStorage.getItem(k)).dados.veiculos || []).find(x => String(x.ID) === String(id));
  return v ? [v["DESCRIÇÃO"] || v.CATEGORIA, v.PLACA || v["CÓDIGO"]].filter(Boolean).join(" ") : id;
}

// Cada tipo de gravação: como guardar, como mostrar na tela enquanto espera e como conferir antes de enviar.
const OFF_TIPOS = {
  salvarDia: {
    chave: ([d]) => d, rotulo: i => "Apontamento de " + br(i.chave),
    guardar(item, [d, lista]) {
      const base = porChave(offCopia("getDia", [d])?.dados, "NOME");
      item.linhas ||= {};
      lista.forEach(r => { item.linhas[r.NOME] = { local: r, base: item.linhas[r.NOME] ? item.linhas[r.NOME].base : base[r.NOME] || null }; });
    },
    resposta: ([, lista]) => ({ atualizadas: lista.length, inseridas: 0, removidas: 0 }),
    sobrepor(item, dia) {
      const fora = new Set(Object.keys(item.linhas));
      const locais = Object.values(item.linhas).map(x => x.local).filter(r => !apontVazio(r)).map(r => ({ ...r, DATA: item.chave }));
      return dia.filter(r => !(fora.has(r.NOME) && (r.DATA || item.chave) === item.chave)).concat(locais);
    },
    conferir(item, servidor) {
      const srv = porChave(servidor, "NOME"), enviar = [], conflitos = [];
      Object.entries(item.linhas).forEach(([nome, { local, base }]) => {
        const kL = apontK(local), kS = apontK(srv[nome]);
        if (kL === kS) return; // o servidor já está igual
        if (kS === apontK(base)) return enviar.push(local); // ninguém mexeu nessa pessoa desde que a tela foi aberta
        conflitos.push({ titulo: nome, servidor: apontTexto(srv[nome]), aparelho: apontTexto(local), usar: () => enviar.push(local) });
      });
      return { conflitos, enviar: () => (enviar.length ? [item.chave, enviar] : null) };
    },
  },
  salvarFrotaDia: {
    chave: ([d]) => d, rotulo: i => "Logística de " + br(i.chave),
    guardar(item, [d, linhas]) {
      if (!item.base) item.base = offCopia("getFrotaDia", [d])?.dados || offCopia("getFrotaMes", [d.slice(0, 7)])?.dados?.apontamentos?.filter(r => r.DATA === d) || [];
      item.local = linhas;
    },
    resposta: ([, linhas]) => linhas.length,
    sobrepor: (item, dia) => dia.filter(r => r.DATA && r.DATA !== item.chave).concat(item.local.map(l => frotaOut(l, item.chave))),
    conferir(item, servidor) {
      const L = porChave(item.local, "VEÍCULO"), B = porChave(item.base, "VEÍCULO"), S = porChave(servidor, "VEÍCULO");
      const fica = {}, conflitos = [];
      let muda = false;
      new Set([...Object.keys(L), ...Object.keys(B), ...Object.keys(S)]).forEach(v => {
        const kL = frotaK(L[v]), kB = frotaK(B[v]), kS = frotaK(S[v]);
        if (kL === kS || kL === kB) { if (S[v]) fica[v] = S[v]; return; } // igual, ou só o servidor mudou: fica o do servidor
        if (kS === kB) { if (L[v]) fica[v] = L[v]; muda = true; return; } // só este aparelho mudou
        if (S[v]) fica[v] = S[v];
        conflitos.push({ titulo: veiculoNome(v), servidor: frotaTexto(S[v]), aparelho: frotaTexto(L[v]), usar: () => { muda = true; if (L[v]) fica[v] = L[v]; else delete fica[v]; } });
      });
      return { conflitos, enviar: () => (muda ? [item.chave, Object.values(fica)] : null) };
    },
  },
  salvarMontagemRDO: {
    chave: ([d, obra]) => d + "|" + obra, rotulo: i => "RDO " + i.local.obra + " de " + br(i.local.data),
    guardar(item, [d, obra, body]) {
      if (!("base" in item)) item.base = offCopia("getMontagemRDO", [d, obra])?.dados || null;
      item.local = { ...body, data: d, obra };
    },
    resposta: ([, , body]) => ({ ...body, pessoas: body.pessoas || [], pecas: body.pecas || [], equipamentos: body.equipamentos || [], atividades: body.atividades || [], ocorrencias: body.ocorrencias || [], pendencias: body.pendencias || [], fotosOcorrencias: {} }),
    sobrepor(item, r) { const { id, data, obra, ...resto } = item.local; return { ...r, ...resto, id: r.id || id }; },
    conferir(item, srv) {
      const { data, obra, ...body } = item.local, args = () => [data, obra, { ...body, id: srv.id || body.id }];
      if (rdoK(srv) === rdoK(item.base)) return { conflitos: [], enviar: args };
      let usar = false;
      return {
        conflitos: [{ titulo: "RDO inteiro", servidor: "salvo por " + (srv.atualizadoPor || "outra pessoa") + (srv.atualizadoEm ? " em " + offDataHora(srv.atualizadoEm) : ""), aparelho: "o que você preencheu neste aparelho em " + offDataHora(item.em), usar: () => { usar = true; } }],
        enviar: () => (usar ? args() : null),
      };
    },
  },
};
// DDS: cada um tem código próprio (uid). Novo: só envia. Editado: conflito se alguém salvou o mesmo DDS depois que ele foi aberto.
OFF_TIPOS.salvarDds = {
  chave: ([d]) => d.uid, rotulo: i => "DDS de " + br(i.local.data) + " · " + i.local.tema, ler: i => ["getDds", [i.chave]],
  guardar(item, [d]) { item.local = item.local?.foto !== undefined && d.foto === undefined ? { ...d, foto: item.local.foto } : d; },
  resposta: () => true,
  conferir(item, srv) {
    const d = item.local, enviar = () => [d];
    if (!srv || !d.vistoEm || srv.em === d.vistoEm) return { conflitos: [], enviar };
    let usar = false;
    return { conflitos: [{ titulo: "DDS inteiro", servidor: "salvo por " + (srv.por || "outra pessoa") + (srv.em ? " em " + offDataHora(srv.em) : "") + " · " + srv.presentes.length + " presentes",
      aparelho: "o que você preencheu neste aparelho em " + offDataHora(item.em) + " · " + d.presentes.length + " presentes", usar: () => { usar = true; } }], enviar: () => (usar ? enviar() : null) };
  },
};
const OFF_LER_DE = { salvarDia: "getDia", salvarFrotaDia: "getFrotaDia", salvarMontagemRDO: "getMontagemRDO" };

// Mostra na tela o que está esperando envio, por cima do que veio do servidor (ou da cópia).
function offSobrepor(acao, args, dados) {
  const meus = offMeus();
  if (!meus.length || dados == null) return dados;
  const de = (tipo, chave) => meus.find(i => i.acao === tipo && i.chave === chave);
  if (acao === "getDia") { const i = de("salvarDia", args[0]); return i ? OFF_TIPOS.salvarDia.sobrepor(i, dados) : dados; }
  if (acao === "getEquipesDia") return meus.filter(i => i.acao === "salvarDia").reduce((d, i) => OFF_TIPOS.salvarDia.sobrepor(i, d), dados);
  if (acao === "getFrotaDia") { const i = de("salvarFrotaDia", args[0]); return i ? OFF_TIPOS.salvarFrotaDia.sobrepor(i, dados) : dados; }
  if (acao === "getFrotaMes" && dados.apontamentos) {
    const ap = meus.filter(i => i.acao === "salvarFrotaDia" && i.chave.startsWith(args[0])).reduce((d, i) => OFF_TIPOS.salvarFrotaDia.sobrepor(i, d), dados.apontamentos);
    return { ...dados, apontamentos: ap };
  }
  if (acao === "getMontagemRDO") { const i = de("salvarMontagemRDO", args[0] + "|" + args[1]); return i ? OFF_TIPOS.salvarMontagemRDO.sobrepor(i, dados) : dados; }
  if (acao === "getSeguranca") { // DDS guardados aparecem na lista, marcados como pendentes
    const pend = meus.filter(i => i.acao === "salvarDds").map(i => ({ ...i.local, temFoto: !!i.local.foto, foto: undefined, pendente: true, por: i.usuario, em: i.local.vistoEm }));
    if (!pend.length) return dados;
    const uids = new Set(pend.map(d => d.uid));
    return { ...dados, dds: [...pend, ...(dados.dds || []).filter(d => !uids.has(d.uid))].sort((a, b) => b.data.localeCompare(a.data)) };
  }
  return dados;
}

// Sem cópia no aparelho: o dia começa vazio (dá para apontar mesmo sem ter aberto antes).
function offVazio(acao, args) {
  if (acao === "getDia" || acao === "getFrotaDia" || acao === "getEquipesDia") return [];
  if (acao === "getMontagemRDO") {
    const [d, obra] = args, outro = Object.keys(localStorage).find(k => k.startsWith(offChave("getMontagemRDO", []).slice(0, -2)) && k.includes(JSON.stringify(obra)));
    const cat = outro ? (JSON.parse(localStorage.getItem(outro)).dados.auto || {}).catalogoPecas || [] : rascPecasDe(obra); // senão, a lista guardada para o rascunho
    return { existe: false, id: "", data: d, obra, frente: "", empresa: "RB PRÉ-FABRICADOS", responsavel: "", climaManha: "Tempo bom", climaTarde: "Tempo bom", horarioPadrao: "07:00 - 17:00", status: "ABERTO", pessoas: [], pecas: [], equipamentos: [], atividades: [], ocorrencias: [], pendencias: [], fotos: { enviados: false, naoSeAplica: false, pendentes: false }, observacoesGerais: "", fiscalizacaoCliente: "", assinaturaCliente: {}, fotosOcorrencias: {}, auto: { externosDia: [], catalogoPecas: cat, frotaDia: [] } };
  }
  return undefined;
}

// Ponto de entrada: api() chama no lugar de window.sbApi.
async function offApi(acao, args, chamar) {
  if (OFF_TIPOS[acao]) return offGravar(acao, args, chamar);
  if (!OFF_LER.has(acao) || !offUsuario()) {
    try { const r = await chamar(); offRedeVoltou(); return r; } catch (e) { if (!offRede(e)) throw e; offRedeCaiu(); throw offErro(); }
  }
  const chave = offChave(acao, args);
  try {
    const dados = await offComPrazo(chamar, offSemRede ? OFF_PRAZO_SEM_REDE : OFF_PRAZO_LER);
    offGuardar(chave, dados); offRedeVoltou();
    if (acao === "getCadastros") rascGuardarBase(dados); // dados básicos do aparelho, para o rascunho sem login (rascunho.js)
    return offSobrepor(acao, args, dados);
  } catch (e) {
    if (!offRede(e)) throw e;
    const c = offCopia(acao, args), dados = c ? c.dados : offVazio(acao, args);
    if (dados === undefined) throw offErro("Sem internet, e esta tela ainda não foi aberta com internet neste aparelho.");
    offRedeCaiu(c ? c.em : "");
    return offSobrepor(acao, args, dados);
  }
}

async function offGravar(acao, args, chamar) {
  const tipo = OFF_TIPOS[acao], chave = tipo.chave(args);
  offUltimoGuardado = false;
  const pendente = offMeus().find(i => i.acao === acao && i.chave === chave);
  if (navigator.onLine) {
    try {
      const r = await offComPrazo(chamar, offSemRede ? OFF_PRAZO_SEM_REDE * 2 : OFF_PRAZO_GRAVAR);
      if (pendente) offTirarEnviados(acao, chave, args); // quem salvou com internet viu o que estava guardado e decidiu por cima
      offRedeVoltou(); return r;
    } catch (e) { if (!offRede(e)) throw e; offSemRede = true; }
  }
  const fila = offFila();
  let item = fila.find(i => i.usuario === offUsuario() && i.acao === acao && i.chave === chave);
  if (!item) { item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), usuario: offUsuario(), acao, chave, em: new Date().toISOString() }; fila.push(item); }
  tipo.guardar(item, args);
  item.em = new Date().toISOString();
  offSalvarFila(fila);
  offUltimoGuardado = true;
  flutuar("Sem internet: guardado neste aparelho", "Vai para o servidor sozinho quando a internet voltar. Antes, o programa confere se alguém mudou o mesmo dia.", "", null, 8000);
  return tipo.resposta(args);
}
// A mensagem de "salvo" de cada tela diz a verdade quando foi para a fila.
const offTexto = t => (offUltimoGuardado ? offTexto.guardado : t);
offTexto.guardado = "Sem internet: guardado neste aparelho, aguardando envio.";

function offTirarEnviados(acao, chave, args) {
  const fila = offFila(), i = fila.findIndex(x => x.usuario === offUsuario() && x.acao === acao && x.chave === chave);
  if (i < 0) return;
  if (acao === "salvarDia") { args[1].forEach(r => delete fila[i].linhas[r.NOME]); if (Object.keys(fila[i].linhas).length) return offSalvarFila(fila); }
  fila.splice(i, 1); offSalvarFila(fila);
}

// ---- envio do que está guardado ----
async function offEnviar() {
  if (offEnviando || !offUsuario() || !token) return;
  const meus = offMeus();
  if (!meus.length) return offBarra();
  offEnviando = true; offBarra();
  const enviados = [], adiados = [];
  try {
    for (const item of meus) {
      const tipo = OFF_TIPOS[item.acao];
      const [leAcao, leArgs] = tipo.ler ? tipo.ler(item) : [OFF_LER_DE[item.acao], item.acao === "salvarMontagemRDO" ? [item.local.data, item.local.obra] : [item.chave]];
      const servidor = await window.sbApi(leAcao, ...leArgs);
      const plano = tipo.conferir(item, servidor);
      if (plano.conflitos.length && !(await offResolver(tipo.rotulo(item), plano.conflitos))) { adiados.push(tipo.rotulo(item)); continue; }
      const args = plano.enviar();
      if (args) await window.sbApi(item.acao, ...args);
      offSalvarFila(offFila().filter(i => i.id !== item.id));
      enviados.push(tipo.rotulo(item));
    }
    offRedeVoltou();
  } catch (e) {
    if (offRede(e)) offSemRede = true; else aviso("Não foi possível enviar o que está guardado no aparelho: " + (e.message || e), true);
  } finally {
    offEnviando = false; offBarra();
  }
  const msg = document.getElementById("msg"); if (enviados.length && msg && msg.textContent === offTexto.guardado) msg.textContent = "";
  if (enviados.length) flutuar("✓ Enviado o que estava guardado no aparelho", enviados.join(" · ") + ". Recarregue a tela para ver como ficou.", "", null, 12000);
  else if (adiados.length) flutuar("Ficou guardado para decidir depois", adiados.join(" · "), "", null, 8000);
}

// Pergunta, para cada conflito, qual versão fica. Devolve false se a pessoa deixar para depois.
function offResolver(rotulo, conflitos) {
  return new Promise(ok => {
    const escolhas = conflitos.map((c, n) => {
      const opc = (valor, titulo, texto) => h("label", { className: "offopc" }, h("input", { type: "radio", name: "offc" + n, value: valor }), h("span", {}, h("b", {}, titulo), h("small", {}, texto)));
      return h("fieldset", { className: "offconf" }, h("legend", {}, c.titulo), opc("servidor", "Manter o que está no servidor", c.servidor), opc("aparelho", "Enviar o deste aparelho", c.aparelho));
    });
    const erro = h("p", { className: "offerro" });
    const todos = valor => () => escolhas.forEach(f => { f.querySelector(`input[value="${valor}"]`).checked = true; });
    const atalhos = conflitos.length > 1 ? [h("div", { className: "barra" }, h("button", { type: "button", className: "sec", onclick: todos("servidor") }, "Manter tudo do servidor"),
      h("button", { type: "button", className: "sec", onclick: todos("aparelho") }, "Enviar tudo deste aparelho"))] : [];
    const enviar = h("button", { type: "button" }, "Enviar"), depois = h("button", { type: "button", className: "sec" }, "Decidir depois");
    const d = h("dialog", { className: "pergunta offdlg" },
      h("h3", {}, "Conferir antes de enviar: " + rotulo),
      h("p", {}, conflitos.length === 1 ? "Enquanto você estava sem internet, outra pessoa mudou o mesmo registro. Escolha qual fica." : `Enquanto você estava sem internet, outra pessoa mudou ${conflitos.length} registros que você também mudou. Escolha qual fica em cada um.`),
      ...atalhos, ...escolhas, erro, h("div", { className: "barra" }, enviar, depois));
    const fim = v => { d.close(); d.remove(); ok(v); };
    enviar.onclick = () => {
      const marcadas = escolhas.map(f => f.querySelector("input:checked"));
      if (marcadas.some(m => !m)) { erro.textContent = "Escolha uma opção em cada registro."; return; }
      marcadas.forEach((m, n) => { if (m.value === "aparelho") conflitos[n].usar(); });
      fim(true);
    };
    depois.onclick = () => fim(false);
    d.oncancel = e => { e.preventDefault(); fim(false); };
    document.body.append(d); d.showModal();
  });
}

// ---- faixa no rodapé: sem internet / guardados esperando ----
let offSemRede = false, offCopiaEm = ""; // offCopiaEm: quando foi baixada a cópia que a tela está mostrando
function offRedeVoltou() { if (offSemRede) { offSemRede = false; offCopiaEm = ""; offBarra(); } }
function offRedeCaiu(copiaEm) { offSemRede = true; if (copiaEm) offCopiaEm = copiaEm; offBarra(); }
function offBarra() {
  const n = offMeus().length, sem = offSemRede || !navigator.onLine;
  let b = document.getElementById("offbarra");
  if (!n && !sem) { if (b) b.remove(); offAltura(); return; }
  if (!b) { b = h("div", { id: "offbarra", role: "status" }); document.body.append(b); }
  const txt = offEnviando ? "Enviando o que estava guardado…" : [sem ? "Sem internet" + (offCopiaEm ? " · dados baixados em " + offDataHora(offCopiaEm) : "") : "",
    n ? n + (n === 1 ? " envio guardado" : " envios guardados") + " neste aparelho" : ""].filter(Boolean).join(" · ");
  b.replaceChildren(h("span", {}, txt), ...(n && !offEnviando ? [h("button", { type: "button", onclick: offEnviar }, "Enviar agora")] : []));
  offAltura();
}
// a altura da faixa vai para --offh: o botão Salvar, os avisos e a barra de rolagem ficam em cima dela, sem ser tampados
function offAltura() {
  const b = document.getElementById("offbarra");
  document.documentElement.style.setProperty("--offh", (b ? b.offsetHeight : 0) + "px");
}
addEventListener("resize", offAltura);

addEventListener("online", () => { offRedeVoltou(); offEnviar(); });
addEventListener("offline", () => offBarra());
document.addEventListener("visibilitychange", () => { if (!document.hidden && navigator.onLine) offEnviar(); });
setInterval(() => { if (offMeus().length && navigator.onLine) offEnviar(); }, 60 * 1000); // alguns celulares não avisam quando a rede volta
