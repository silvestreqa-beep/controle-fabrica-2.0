// Adaptador Supabase para Controle Fábrica 2.0
// Mantém a interface api(acao, ...args) esperada pelo index.html, substituindo o backend Google Apps Script por Supabase (PostgreSQL + Auth + Edge Functions).
(() => {
  if (!window.supabase || typeof SUPABASE_URL === "undefined") {
    throw new Error("Supabase SDK ou config.js não carregados.");
  }

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  window.sb = sb;

  // ---- Helpers de conversão ----
  const sn = v => (v === false ? "NÃO" : v === true ? "SIM" : "");
  const toBool = (v, def = true) => {
    if (typeof v === "boolean") return v;
    const s = String(v ?? "").trim().toUpperCase();
    if (!s) return def;
    return !["NÃO", "NAO", "FALSE", "0", "N"].includes(s);
  };
  const iso = v => (v ? String(v).slice(0, 10) : "");
  const hhmm = v => (v ? String(v).slice(0, 5) : "");
  const num = v => (v === "" || v == null ? null : Number(v));
  const txt = v => (v == null || String(v).trim() === "" ? null : String(v).trim());
  const uid = p => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const uiPerfil = p => (p === "FROTA" ? "FROTAS" : p);
  const normUsuario = u => String(u || "").trim().toLowerCase();
  const emailDe = u => {
    const s = normUsuario(u);
    return s.includes("@") ? s : `${s}@controlefabrica.app`;
  };
  const spAgora = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16);

  function err(msg) {
    return Object.assign(new Error(msg), { _sbMsg: msg });
  }

  function chk(res) {
    if (res.error) {
      if (res.error.code === "42501" || res.error.status === 401) throw err("Sem permissão ou sessão expirada.");
      throw err(res.error.message || "Erro no banco de dados.");
    }
    return res.data;
  }

  async function edgeAuth(acao, args = []) {
    const { data: { session } } = await sb.auth.getSession();
    const headers = { "Content-Type": "application/json", apikey: SUPABASE_KEY };
    if (session?.access_token) headers.Authorization = "Bearer " + session.access_token;
    const r = await fetch(ADMIN_AUTH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ acao, args }),
    });
    const j = await r.json();
    if (!j.ok) {
      if (j.erro === "SESSAO_EXPIRADA") throw err("SESSAO_EXPIRADA");
      throw err(j.erro || "Erro de autenticação.");
    }
    return j.dados;
  }

  // sem internet o Supabase não confirma o login: isso não é sessão vencida (que mandaria a pessoa para a tela de entrar)
  const semSessao = e => err(e && (e.name === "AuthRetryableFetchError" || e.status === 0 || !navigator.onLine) ? "Failed to fetch" : "SESSAO_EXPIRADA");

  async function meuPerfil(forcar = false) {
    if (!forcar && window._cfPerfilCache) return window._cfPerfilCache;
    const { data: { user }, error } = await sb.auth.getUser();
    if (!user) throw semSessao(error);
    const data = chk(await sb.from("perfis").select("*").eq("user_id", user.id).maybeSingle());
    if (!data || !data.ativo) throw err("SESSAO_EXPIRADA");
    window._cfPerfilCache = data;
    return data;
  }

  async function registrarLog(modulo, acao, resumo) {
    try {
      const p = await meuPerfil();
      if (!p || p.perfil === "VISITANTE") return;
      await sb.from("atividade_log").insert({
        data_hora_texto: spAgora(),
        usuario: p.usuario,
        perfil: p.perfil,
        modulo,
        acao,
        resumo,
      });
    } catch { /* log nunca bloqueia a operação */ }
  }

  // ---- Mapeadores de tabelas ----
  const mapPessoaOut = r => ({
    NOME: r.nome || "",
    EQUIPE: r.equipe || "",
    "FUNÇÃO": r.funcao || "",
    "CLASSIFICAÇÃO": r.classificacao || "",
    EMPRESA: r.empresa || "",
    TC: r.tc || "",
    "OBSERVAÇÃO PADRÃO": r.observacao_padrao || "",
    ATIVO: r.ativo === false ? "NÃO" : "SIM",
    "DESLIGADO EM": iso(r.desligado_em),
  });
  const mapAtencaoOut = a => ({ motivo: a.motivo, por: a.criado_por, em: a.criado_em });
  const mapPessoaIn = r => ({
    nome: String(r.NOME || "").trim(),
    equipe: txt(r.EQUIPE),
    funcao: txt(r["FUNÇÃO"]),
    classificacao: txt(r["CLASSIFICAÇÃO"]),
    empresa: txt(r.EMPRESA),
    tc: txt(r.TC),
    observacao_padrao: txt(r["OBSERVAÇÃO PADRÃO"]),
    ativo: toBool(r.ATIVO, true),
    desligado_em: txt(r["DESLIGADO EM"]),
  });

  const mapObraOut = r => ({
    "ABREVIAÇÃO": r.abreviacao || "",
    NOME: r.nome || "",
    LOCAL: r.local_obra || "",
    "OBSERVAÇÃO": r.observacao || "",
    ETAPAS: r.etapas || "",
    ATIVA: r.ativa === false ? "NÃO" : "SIM",
    "CÓDIGO": r.codigo || "",
    TIPO: r.tipo || "",
    FINALIZADA_EM: iso(r.finalizada_em),
    CONTRATANTE: r.contratante || "",
    CLIENTE_FINAL: r.cliente_final || "",
    PROPOSTA_REF: r.proposta_ref || "",
    CONTRATO: r.contrato || "",
    ORDEM_COMPRA: r.ordem_compra || "",
    TEM_MONTAGEM: !!r.tem_montagem,
  });
  const mapObraIn = r => ({
    abreviacao: String(r["ABREVIAÇÃO"] || "").trim(),
    nome: txt(r.NOME),
    local_obra: txt(r.LOCAL),
    observacao: txt(r["OBSERVAÇÃO"]),
    etapas: txt(r.ETAPAS),
    ativa: toBool(r.ATIVA, true),
    codigo: txt(r["CÓDIGO"]),
    tipo: txt(r.TIPO),
    finalizada_em: txt(r.FINALIZADA_EM),
    contratante: txt(r.CONTRATANTE),
    cliente_final: txt(r.CLIENTE_FINAL),
    ...(r.PROPOSTA_REF !== undefined ? { proposta_ref: txt(r.PROPOSTA_REF) } : {}),
    ...(r.CONTRATO !== undefined ? { contrato: txt(r.CONTRATO) } : {}),
    ...(r.ORDEM_COMPRA !== undefined ? { ordem_compra: txt(r.ORDEM_COMPRA) } : {}),
    ...(r.TEM_MONTAGEM !== undefined ? { tem_montagem: toBool(r.TEM_MONTAGEM, false) } : {}),
  });

  const mapFuncaoOut = r => ({ "FUNÇÃO": r.funcao || "", GRUPO: r.grupo || "" });
  const mapFuncaoIn = r => ({ funcao: String(r["FUNÇÃO"] || "").trim(), grupo: txt(r.GRUPO) });

  const mapSitOut = r => ({
    "SITUAÇÃO": r.situacao || "",
    "CONTA NO TOTAL": r.conta_no_total === false ? "NÃO" : "SIM",
    CATEGORIA: r.categoria || "",
    COR: r.cor || "",
  });
  const mapSitIn = r => ({
    situacao: String(r["SITUAÇÃO"] || "").trim(),
    conta_no_total: toBool(r["CONTA NO TOTAL"], true),
    categoria: txt(r.CATEGORIA),
    cor: txt(r.COR),
  });

  const mapListaOut = r => ({ ID: r.id, EQUIPE: r.equipe || "", EMPRESA: r.empresa || "", TC: r.tc || "" });
  const mapAtivOut = r => ({ ATIVIDADE: r.atividade || "", ATIVA: r.ativa === false ? "NÃO" : "SIM" });

  const mapApontOut = r => ({
    DATA: iso(r.data),
    NOME: r.nome || "",
    EQUIPE: r.equipe || "",
    "FUNÇÃO": r.funcao || "",
    "CLASSIFICAÇÃO": r.classificacao || "",
    EMPRESA: r.empresa || "",
    TC: r.tc || "",
    "MANHÃ": r.manha || "",
    "OBRA MANHÃ": r.obra_manha || "",
    "ATIVIDADE MANHÃ": r.atividade_manha || "",
    TARDE: r.tarde || "",
    "OBRA TARDE": r.obra_tarde || "",
    "ATIVIDADE TARDE": r.atividade_tarde || "",
    TAREFA: r.tarefa || "",
    "OBSERVAÇÃO": r.observacao || "",
  });
  const mapApontIn = (dataISO, r) => ({
    data: dataISO,
    nome: r.NOME,
    equipe: txt(r.EQUIPE),
    funcao: txt(r["FUNÇÃO"]),
    classificacao: txt(r["CLASSIFICAÇÃO"]),
    empresa: txt(r.EMPRESA),
    tc: txt(r.TC),
    manha: txt(r["MANHÃ"]),
    obra_manha: txt(r["OBRA MANHÃ"]),
    atividade_manha: txt(r["ATIVIDADE MANHÃ"]),
    tarde: txt(r.TARDE),
    obra_tarde: txt(r["OBRA TARDE"]),
    atividade_tarde: txt(r["ATIVIDADE TARDE"]),
    tarefa: txt(r.TAREFA),
    observacao: txt(r["OBSERVAÇÃO"]),
  });

  const mapConcretoOut = r => ({
    ID: r.id,
    DATA: iso(r.data),
    VOLUME: r.volume == null ? "" : Number(r.volume),
    FORNECEDOR: r.fornecedor || "",
    "OBSERVAÇÕES": r.observacoes || "",
  });

  const mapVeicOut = r => {
    const extra = r.dados && typeof r.dados === "object" ? { ...r.dados } : {};
    const vendido = extra._vendido === true;
    delete extra._vendido;
    return {
      ID: r.id,
      "CÓDIGO": r.codigo || "",
      PLACA: r.placa || "",
      "DESCRIÇÃO": r.descricao || "",
      CATEGORIA: r.categoria || "",
      EMPRESA: r.empresa || "",
      ANO: r.ano || "",
      "PREÇO FIPE": r.preco_fipe ?? "",
      "VALOR AQUISIÇÃO": r.valor_aquisicao ?? "",
      "DATA AQUISIÇÃO": iso(r.data_aquisicao),
      "ALUGUEL MENSAL": r.aluguel_mensal ?? "",
      "VINCULADO A": r.vinculado_a || "",
      ATIVO: vendido ? "VENDIDO" : r.ativo === false ? "NÃO" : "SIM",
      FOTO: r.foto || "",
      "OBSERVAÇÕES": r.observacoes || "",
      DADOS: Object.keys(extra).length ? JSON.stringify(extra) : "",
    };
  };

  const mapMotOut = r => ({
    ID: r.id,
    NOME: r.nome || "",
    EMPRESA: r.empresa || "",
    "OBSERVAÇÃO": r.observacao || "",
    ATIVO: r.ativo === false ? "NÃO" : "SIM",
    TIPO: r.tipo || "PROFISSIONAL",
  });

  const mapFrotaApontOut = r => ({
    DATA: iso(r.data),
    "VEÍCULO": r.veiculo || "",
    OBRAS: r.obras || "",
    MOTORISTA: r.motorista || "",
    "OBSERVAÇÃO": r.observacao || "",
    ATIVIDADES: r.atividades || "",
    LOCAL: r.local_obra || "",
    DETALHES: r.detalhes || "",
    INICIO: hhmm(r.inicio),
    FIM: hhmm(r.fim),
    STATUS: r.status || "",
    INDISP_MOTIVO: r.indisp_motivo || "",
    INDISP_PREVISAO: iso(r.indisp_previsao),
    INDISP_RESP: r.indisp_resp || "",
    FIM_DIA_SEGUINTE: r.fim_dia_seguinte ? "SIM" : "",
    DATA_FIM: iso(r.data_fim),
    ATIV: r.atividade || "",
  });

  const mapCustoOut = r => ({
    ID: r.id,
    DATA: iso(r.data),
    "VEÍCULO": r.veiculo || "",
    TIPO: r.tipo || "",
    "DESCRIÇÃO": r.descricao || "",
    VALOR: r.valor == null ? 0 : Number(r.valor),
  });

  const mapSolicOut = r => ({
    ID: r.id,
    DATA: iso(r.data),
    "VEÍCULO": r.veiculo || "",
    MATERIAL: r.material || "",
    NUMERO: r.numero || "",
    PRIORIDADE: r.prioridade || "média",
    STATUS: r.status || "Solicitado",
  });

  const mapInstrOut = r => ({
    ID: r.id,
    TAG: r.tag || "",
    EQUIPAMENTO: r.equipamento || "",
    "CÓDIGO": r.codigo || "",
    MARCA: r.marca || "",
    "NÚMERO": r.numero || "",
    "SITUAÇÃO": r.situacao || "",
    DATA: iso(r.data),
    VENCIMENTO: iso(r.vencimento),
    CERTIFICADO: r.certificado || "",
    "RESPONSÁVEL": r.responsavel || "",
    ATIVO: r.ativo === false ? "NÃO" : "SIM",
    "OBSERVAÇÃO": r.observacao || "",
    "OBRA/LOCAL": r.obra_local || "",
    "USUÁRIO RESPONSÁVEL": r.usuario_responsavel || "",
    "LABORATÓRIO": r.laboratorio || "",
    "FREQUÊNCIA (MESES)": r.frequencia_meses ?? "",
  });

  // Qual_Pecas: reconstrói todas as 58 colunas a partir de valores.linha (ou colunas estruturadas)
  const PECA_COLS = (window.COLUNAS_PECAS || []).map(([c]) => c);
  function mapPecaOut(r) {
    const out = {};
    const arr = r.valores && Array.isArray(r.valores.linha) ? r.valores.linha : null;
    if (arr && PECA_COLS.length) {
      PECA_COLS.forEach((col, idx) => {
        out[col] = arr[idx] ?? "";
      });
    }
    const over = {
      ID: r.id,
      OBRA: r.obra ?? out.OBRA ?? "",
      ORDEM: r.ordem ?? out.ORDEM ?? "",
      NOTA: r.nota ?? out.NOTA ?? "",
      DATA: iso(r.data) || out.DATA || "",
      "NOME DO PROJETO": r.nome_projeto ?? out["NOME DO PROJETO"] ?? "",
      "O.C.": r.oc ?? out["O.C."] ?? "",
      LOCAL: r.local_peca ?? out.LOCAL ?? "",
      "NOME DA PEÇA": r.nome_peca ?? out["NOME DA PEÇA"] ?? "",
      PLANNIX: r.planix ?? out.PLANNIX ?? "",
      "ETAPAS DE CONCRETAGEM": r.etapas ?? out["ETAPAS DE CONCRETAGEM"] ?? "",
      QTD: r.qtd ?? out.QTD ?? "",
      "VOLUME PEÇA (m³)": r.volume_peca ?? out["VOLUME PEÇA (m³)"] ?? "",
      "VOLUME NOTA (m³)": r.volume_nota ?? out["VOLUME NOTA (m³)"] ?? "",
      "FCK PROJETO": r.fck_projeto ?? out["FCK PROJETO"] ?? "",
      "SLUMP LOCAL": r.slump_local ?? out["SLUMP LOCAL"] ?? "",
      "DATA ENVIO": iso(r.data_envio) || out["DATA ENVIO"] || "",
      CARGA: r.carga ?? out.CARGA ?? "",
      "DATA ENTREGA": iso(r.data_entrega) || out["DATA ENTREGA"] || "",
      "NOTA FATURAMENTO": r.nota_faturamento ?? out["NOTA FATURAMENTO"] ?? "",
      "APROVAÇÃO": r.aprovacao ?? out["APROVAÇÃO"] ?? "",
      "OBSERVAÇÃO": r.observacao ?? out["OBSERVAÇÃO"] ?? "",
    };
    const final = { ...out, ...over };
    // Normaliza decimais com vírgula vindos da importação da planilha para campos numéricos
    ["QTD", "VOLUME PEÇA (m³)", "VOLUME NOTA (m³)", "FCK PROJETO", "FCK RODADO", "ÁGUA RETIDA", "ÁGUA ADICIONADA",
     "EXC HORAS", "EXC DIAS", "EXC CARGA", "EXC RESIST", "R7 CARGA", "R7 RESIST", "R28 CARGA", "R28 RESIST"].forEach(k => {
      if (typeof final[k] === "string" && /^\d+,\d+$/.test(final[k].trim())) {
        final[k] = final[k].trim().replace(",", ".");
      }
    });
    return final;
  }

  function mapPecaIn(p, id) {
    const obj = { ...p, ID: id };
    const linha = PECA_COLS.map(col => (obj[col] == null ? "" : String(obj[col])));
    return {
      id,
      obra: txt(obj.OBRA),
      ordem: txt(obj.ORDEM),
      nota: txt(obj.NOTA),
      data: txt(obj.DATA),
      nome_projeto: txt(obj["NOME DO PROJETO"]),
      oc: txt(obj["O.C."]),
      local_peca: txt(obj.LOCAL),
      nome_peca: txt(obj["NOME DA PEÇA"]),
      planix: txt(obj.PLANNIX),
      etapas: txt(obj["ETAPAS DE CONCRETAGEM"]),
      qtd: num(obj.QTD),
      volume_peca: num(obj["VOLUME PEÇA (m³)"]),
      volume_nota: num(obj["VOLUME NOTA (m³)"]),
      fck_projeto: txt(obj["FCK PROJETO"]),
      slump_local: txt(obj["SLUMP LOCAL"]),
      data_envio: txt(obj["DATA ENVIO"]),
      carga: txt(obj.CARGA),
      data_entrega: txt(obj["DATA ENTREGA"]),
      nota_faturamento: txt(obj["NOTA FATURAMENTO"]),
      aprovacao: txt(obj["APROVAÇÃO"]),
      observacao: txt(obj["OBSERVAÇÃO"]),
      valores: { linha },
    };
  }

  const mapEmpresaOut = (r, comLogo = false) => ({
    ID: r.id,
    NOME: r.nome || "",
    TIPO: r.tipo || "CLIENTE",
    ...(comLogo ? { LOGO: r.logo || "" } : {}),
    "OBSERVAÇÃO": r.observacao || "",
    CNPJ: r.cnpj || "", CONTATO: r.contato || "", TELEFONE: r.telefone || "", EMAIL: r.email || "", CIDADE_UF: r.cidade_uf || "",
    ATIVA: r.ativa === false ? "NÃO" : "SIM",
  });

  // ---- Cache de Cadastros ----
  async function carregarCadastros() {
    const [pes, obr, fun, sit, lis, ati] = await Promise.all([
      sb.from("pessoas").select("*").order("nome"),
      sb.from("obras").select("*").order("abreviacao"),
      sb.from("funcoes").select("*").order("funcao"),
      sb.from("situacoes").select("*").order("situacao"),
      sb.from("listas").select("*").order("id"),
      sb.from("atividades").select("*").order("atividade"),
    ]);
    return {
      pessoas: chk(pes).map(mapPessoaOut),
      obras: chk(obr).map(mapObraOut),
      funcoes: chk(fun).map(mapFuncaoOut),
      situacoes: chk(sit).map(mapSitOut),
      listas: chk(lis).map(mapListaOut),
      atividades: chk(ati).map(mapAtivOut),
    };
  }

  async function calcularResumo(dataISO, { turno = "MANHÃ", funcao = "TODAS", tc = "TODOS" } = {}) {
    const [cadAtual, diaRows] = await Promise.all([
      window.cad ? Promise.resolve(window.cad) : carregarCadastros(),
      chk(await sb.from("apontamentos").select("*").eq("data", dataISO)).map(mapApontOut),
    ]);
    const sitMap = Object.fromEntries(cadAtual.situacoes.map(s => [s["SITUAÇÃO"], s]));
    const fnGrupo = Object.fromEntries(cadAtual.funcoes.map(f => [f["FUNÇÃO"], f.GRUPO || "SEM GRUPO"]));
    const porNome = Object.fromEntries(diaRows.map(l => [l.NOME, l]));
    const ativos = cadAtual.pessoas.filter(p => p.ATIVO !== "NÃO");
    const ativosSet = new Set(ativos.map(p => p.NOME));

    const todosDoDia = ativos.map(p => porNome[p.NOME] || {
      NOME: p.NOME, EQUIPE: p.EQUIPE, "FUNÇÃO": p["FUNÇÃO"], TC: p.TC, "MANHÃ": "", TARDE: "", "OBSERVAÇÃO": "",
    }).concat(diaRows.filter(l => !ativosSet.has(l.NOME) && (l["MANHÃ"] || l.TARDE)));

    const semApontamento = [];
    const porTC = {};
    const ensureTC = k => (porTC[k] ||= { total: 0, presente: 0, falta: 0, atestado: 0, outros: 0, feriasAfast: 0, pct: 0 });
    const gruposMap = new Map();
    const ausencias = { total: 0, naTaxa: 0, fora: 0, porMotivo: {}, pessoas: [] };
    const direta = { total: 0, presente: 0 };
    let presentes = 0;

    for (const l of todosDoDia) {
      const fn = l["FUNÇÃO"] || "(sem função)";
      const tcVal = l.TC || "(sem TC)";
      if (funcao !== "TODAS" && fn !== funcao) continue;
      if (tc !== "TODOS" && tcVal !== tc) continue;

      const s = String(l[turno] || "").trim();
      if (!s) {
        semApontamento.push({ nome: l.NOME, funcao: l["FUNÇÃO"] || "" });
        continue;
      }

      const info = sitMap[s] || { "CONTA NO TOTAL": "SIM", CATEGORIA: "OUTRO" };
      const conta = info["CONTA NO TOTAL"] !== "NÃO";
      const cat = String(info.CATEGORIA || "OUTRO").toUpperCase();
      const ehPresente = cat === "PRESENTE";
      const ehFalta = cat === "FALTA";
      const ehAtest = cat === "ATESTADO";
      const ehFeriasAfast = cat === "FÉRIAS" || cat === "AFASTADO";

      const rowTC = ensureTC(tcVal);
      if (conta) rowTC.total++;
      if (ehPresente) {
        rowTC.presente++;
        presentes++;
      } else {
        ausencias.total++;
        ausencias.porMotivo[s] = (ausencias.porMotivo[s] || 0) + 1;
        if (ehFeriasAfast) {
          rowTC.feriasAfast++;
          ausencias.fora++;
        } else {
          if (conta) ausencias.naTaxa++;
          if (ehFalta) rowTC.falta++;
          else if (ehAtest) rowTC.atestado++;
          else rowTC.outros++;
        }
        ausencias.pessoas.push({
          nome: l.NOME,
          motivo: s,
          foraDaTaxa: ehFeriasAfast,
          falta: ehFalta,
          equipe: l.EQUIPE || "",
        });
      }

      const ehExt = /^OBRA EXTERNA/i.test(String(l["OBSERVAÇÃO"] || ""));
      const ehTerc = /^TERCEI?RIZAD/i.test(tcVal);
      const grupoNome = ehExt ? "OBRA EXTERNA" : ehTerc ? "TERCEIRIZADOS" : (fnGrupo[fn] || "SEM GRUPO");

      if (grupoNome === "DIRETA") {
        if (conta) direta.total++;
        if (ehPresente) direta.presente++;
      }

      if (!gruposMap.has(grupoNome)) gruposMap.set(grupoNome, { nome: grupoNome, total: 0, presente: 0, falta: 0, funcoes: new Map() });
      const g = gruposMap.get(grupoNome);
      if (conta) g.total++;
      if (ehPresente) g.presente++;
      if (ehFalta) g.falta++;

      if (!g.funcoes.has(fn)) g.funcoes.set(fn, { funcao: fn, total: 0, presente: 0, falta: 0, porTC: {} });
      const gf = g.funcoes.get(fn);
      if (conta) gf.total++;
      if (ehPresente) gf.presente++;
      if (ehFalta) gf.falta++;
      const gft = (gf.porTC[tcVal] ||= { total: 0, presente: 0, falta: 0 });
      if (conta) gft.total++;
      if (ehPresente) gft.presente++;
      if (ehFalta) gft.falta++;
    }

    const totalGeral = { total: 0, presente: 0, falta: 0, atestado: 0, outros: 0, feriasAfast: 0, pct: 0 };
    Object.values(porTC).forEach(v => {
      v.pct = v.total ? v.presente / v.total : 0;
      totalGeral.total += v.total;
      totalGeral.presente += v.presente;
      totalGeral.falta += v.falta;
      totalGeral.atestado += v.atestado;
      totalGeral.outros += v.outros;
      totalGeral.feriasAfast += v.feriasAfast;
    });
    totalGeral.pct = totalGeral.total ? totalGeral.presente / totalGeral.total : 0;
    porTC.TOTAL = totalGeral;

    const ordemGrupos = ["DIRETA", "INDIRETA", "LOGÍSTICA", "SEM GRUPO", "OBRA EXTERNA", "TERCEIRIZADOS"];
    const grupos = [...gruposMap.values()]
      .sort((a, b) => {
        const ia = ordemGrupos.indexOf(a.nome), ib = ordemGrupos.indexOf(b.nome);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.nome.localeCompare(b.nome, "pt-BR");
      })
      .map(g => ({
        nome: g.nome,
        total: g.total,
        presente: g.presente,
        falta: g.falta,
        linhas: [...g.funcoes.values()].sort((a, b) => a.funcao.localeCompare(b.funcao, "pt-BR")),
      }));

    return {
      cards: { presentes, direta, ausencias, taxa: totalGeral.pct },
      porTC,
      grupos,
      semApontamento,
    };
  }

  // ---- Mês yyyy-mm -> [inicio, fim] ----
  function rangeMes(mes) {
    const [a, m] = mes.split("-").map(Number);
    const fim = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    return [`${mes}-01`, fim];
  }

  // ---- Despacho das ações ----
  window.sbApi = async function sbApi(acao, ...args) {
    // --- Auth & Usuários ---
    if (acao === "estado") return edgeAuth("estado");

    if (acao === "criarAdmin") {
      const [u, s, foto] = args;
      const d = await edgeAuth("criarAdmin", [u, s, foto || ""]);
      const { data, error } = await sb.auth.signInWithPassword({ email: d.email, password: String(s) });
      if (error) throw err(error.message);
      window._cfPerfilCache = null;
      return { token: data.session.access_token, usuario: d.usuario, perfil: d.perfil, foto: d.foto || "" };
    }

    if (acao === "login") {
      const [u, s] = args;
      const { data, error } = await sb.auth.signInWithPassword({ email: emailDe(u), password: String(s || "") });
      if (error) throw err("Usuário ou senha inválidos.");
      window._cfPerfilCache = null;
      const p = await meuPerfil(true);
      return { token: data.session.access_token, usuario: p.usuario, perfil: uiPerfil(p.perfil), foto: p.foto || "" };
    }

    if (acao === "sair") {
      window._cfPerfilCache = null;
      await sb.auth.signOut().catch(() => {});
      return true;
    }

    if (acao === "eu") {
      const p = await meuPerfil(true);
      return { usuario: p.usuario, nome: p.nome || "", perfil: uiPerfil(p.perfil), foto: p.foto || "" };
    }

    if (acao === "salvarMeuNome") {
      const nome = String(args[0] || "").trim().slice(0, 60);
      const foto = args[1];
      if (!nome) throw err("Informe o seu nome.");
      const p = await meuPerfil();
      const patch = { nome };
      if (foto !== undefined) patch.foto = foto ? String(foto) : null;
      chk(await sb.from("perfis").update(patch).eq("user_id", p.user_id));
      window._cfPerfilCache = null;
      return { nome, ...(foto !== undefined ? { foto: foto || "" } : {}) };
    }

    if (acao === "salvarMinhaFoto") {
      const foto = args[0] ? String(args[0]) : null;
      if (foto && (foto.length > 30000 || !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(foto))) {
        throw err("Foto inválida ou grande demais.");
      }
      const p = await meuPerfil();
      chk(await sb.from("perfis").update({ foto }).eq("user_id", p.user_id));
      window._cfPerfilCache = null;
      return { foto: foto || "" };
    }

    if (acao === "trocarSenha") {
      const [atual, nova] = args;
      if (String(nova || "").length < 6) throw err("A nova senha deve ter pelo menos 6 caracteres.");
      const { data: { user }, error } = await sb.auth.getUser();
      if (!user?.email) throw semSessao(error);
      const { error: vErr } = await sb.auth.signInWithPassword({ email: user.email, password: String(atual || "") });
      if (vErr) throw err("Senha atual incorreta.");
      const { error: uErr } = await sb.auth.updateUser({ password: String(nova) });
      if (uErr) throw err(uErr.message);
      return true;
    }

    if (acao === "entrarVisitante") {
      const d = await edgeAuth("entrarVisitante", args);
      const { data, error } = await sb.auth.verifyOtp({ token_hash: d.token_hash, type: "magiclink" });
      if (error || !data.session) throw err(error?.message || "SESSAO_EXPIRADA");
      window._cfPerfilCache = null;
      return { token: data.session.access_token, usuario: "visitante", perfil: "VISITANTE" };
    }

    if (acao === "aceitarConvite") {
      const [tok, u, s, foto] = args;
      const d = await edgeAuth("aceitarConvite", [tok, u, s, foto || ""]);
      const { data, error } = await sb.auth.signInWithPassword({ email: d.email, password: String(s) });
      if (error || !data.session) throw err(error?.message || "Erro ao entrar.");
      window._cfPerfilCache = null;
      return { token: data.session.access_token, usuario: d.usuario, perfil: d.perfil, foto: d.foto || "" };
    }

    if (acao === "excluirUsuario") {
      const usuario = normUsuario(args[0]);
      if (!usuario) throw err("Informe o usuário.");
      const { error } = await sb.rpc("excluir_usuario", { p_usuario: usuario });
      if (error) {
        if (error.code === "PGRST202") throw err("Exclusão ainda não ativada no servidor: rode supabase/excluir_usuario.sql no Supabase.");
        throw err(error.message || "Erro ao excluir usuário.");
      }
      await registrarLog("Usuários", "excluirUsuario", `excluiu o usuário ${usuario}`);
      return true;
    }

    if (["listarUsuarios", "salvarUsuario", "criarConvite", "verConvite", "verLinkVisitante", "gerarLinkVisitante", "revogarLinkVisitante"].includes(acao)) {
      return edgeAuth(acao, args);
    }

    // --- Apontamento & Cadastros ---
    if (acao === "getCadastros") return carregarCadastros();

    if (acao === "getDia") {
      const dataISO = args[0];
      return chk(await sb.from("apontamentos").select("*").eq("data", dataISO).order("nome")).map(mapApontOut);
    }

    // equipes numa data passada: a equipe fica gravada em cada apontamento
    if (acao === "getEquipesDia") {
      const [ate, dias] = args, d = new Date(ate + "T12:00:00");
      d.setDate(d.getDate() - dias);
      const de = d.toLocaleDateString("sv-SE"), todas = [];
      for (let off = 0; ; off += 1000) {
        const lote = chk(await sb.from("apontamentos").select("*").gte("data", de).lte("data", ate).order("data", { ascending: false }).order("nome").range(off, off + 999));
        todas.push(...lote);
        if (lote.length < 1000) return todas.map(mapApontOut);
      }
    }

    if (acao === "salvarDia") {
      const [dataISO, lista] = args;
      const apagar = [], gravar = [], desligados = [];
      for (const r of lista) {
        if (!r["MANHÃ"] && !r.TARDE && !r["OBSERVAÇÃO"]) apagar.push(r.NOME);
        else gravar.push(mapApontIn(dataISO, r));
        if (r["MANHÃ"] === "DESLIGADO" || r.TARDE === "DESLIGADO") desligados.push(r.NOME);
      }
      if (apagar.length) {
        chk(await sb.from("apontamentos").delete().eq("data", dataISO).in("nome", apagar));
      }
      if (gravar.length) {
        chk(await sb.from("apontamentos").upsert(gravar, { onConflict: "data,nome" }));
      }
      if (desligados.length) {
        chk(await sb.from("pessoas").update({ ativo: false, desligado_em: dataISO }).in("nome", desligados));
      }
      const [, dm, dd] = dataISO.split("-");
      await registrarLog("Apontamento", "salvarDia", `salvou o apontamento de ${dd}/${dm} (${lista.length} pessoas)`);
      return { atualizadas: gravar.length, inseridas: 0, removidas: apagar.length };
    }

    if (acao === "getResumo") return calcularResumo(args[0], args[1]);

    if (acao === "setGrupoFuncao") {
      const [funcao, grupo] = args;
      chk(await sb.from("funcoes").upsert({ funcao, grupo: txt(grupo) }, { onConflict: "funcao" }));
      await registrarLog("Apontamento", "setGrupoFuncao", `grupo de ${funcao} alterado para ${grupo || "SEM GRUPO"}`);
      return true;
    }

    if (acao === "getTabela") {
      const nome = args[0];
      if (nome === "Pessoas") return { cabecalho: ["NOME", "EQUIPE", "FUNÇÃO", "CLASSIFICAÇÃO", "EMPRESA", "TC", "OBSERVAÇÃO PADRÃO", "ATIVO", "DESLIGADO EM"], linhas: chk(await sb.from("pessoas").select("*").order("nome")).map(mapPessoaOut) };
      if (nome === "Obras") return { cabecalho: ["ABREVIAÇÃO", "NOME", "LOCAL", "OBSERVAÇÃO", "ETAPAS", "ATIVA", "CÓDIGO", "TIPO", "FINALIZADA_EM", "CONTRATANTE", "CLIENTE_FINAL"], linhas: chk(await sb.from("obras").select("*").order("abreviacao")).map(mapObraOut) };
      if (nome === "Funções") return { cabecalho: ["FUNÇÃO", "GRUPO"], linhas: chk(await sb.from("funcoes").select("*").order("funcao")).map(mapFuncaoOut) };
      if (nome === "Situações") return { cabecalho: ["SITUAÇÃO", "CONTA NO TOTAL", "CATEGORIA", "COR"], linhas: chk(await sb.from("situacoes").select("*").order("situacao")).map(mapSitOut) };
      if (nome === "Listas") return { cabecalho: ["EQUIPE", "EMPRESA", "TC"], linhas: chk(await sb.from("listas").select("*").order("id")).map(mapListaOut) };
      if (nome === "Atividades") return { cabecalho: ["ATIVIDADE", "ATIVA"], linhas: chk(await sb.from("atividades").select("*").order("atividade")).map(mapAtivOut) };
      throw err("Tabela desconhecida: " + nome);
    }

    if (acao === "salvarTabela") {
      const [nome, linhasEnv] = args;
      if (nome === "Pessoas") {
        const rows = linhasEnv.map(mapPessoaIn).filter(r => r.nome);
        const atuais = chk(await sb.from("pessoas").select("nome")).map(x => x.nome);
        const novosSet = new Set(rows.map(r => r.nome));
        const rem = atuais.filter(n => !novosSet.has(n));
        if (rows.length) chk(await sb.from("pessoas").upsert(rows, { onConflict: "nome" }));
        if (rem.length) chk(await sb.from("pessoas").delete().in("nome", rem));
      } else if (nome === "Obras") {
        const rows = linhasEnv.map(mapObraIn).filter(r => r.abreviacao);
        if (rows.length) chk(await sb.from("obras").upsert(rows, { onConflict: "abreviacao" }));
      } else if (nome === "Funções") {
        const rows = linhasEnv.map(mapFuncaoIn).filter(r => r.funcao);
        const atuais = chk(await sb.from("funcoes").select("funcao")).map(x => x.funcao);
        const novosSet = new Set(rows.map(r => r.funcao));
        const rem = atuais.filter(n => !novosSet.has(n));
        if (rows.length) chk(await sb.from("funcoes").upsert(rows, { onConflict: "funcao" }));
        if (rem.length) chk(await sb.from("funcoes").delete().in("funcao", rem));
      } else if (nome === "Situações") {
        const rows = linhasEnv.map(mapSitIn).filter(r => r.situacao);
        const atuais = chk(await sb.from("situacoes").select("situacao")).map(x => x.situacao);
        const novosSet = new Set(rows.map(r => r.situacao));
        const rem = atuais.filter(n => !novosSet.has(n));
        if (rows.length) chk(await sb.from("situacoes").upsert(rows, { onConflict: "situacao" }));
        if (rem.length) chk(await sb.from("situacoes").delete().in("situacao", rem));
      } else if (nome === "Listas") {
        chk(await sb.from("listas").delete().gte("id", 0));
        const rows = linhasEnv.map(r => ({ equipe: txt(r.EQUIPE), empresa: txt(r.EMPRESA), tc: txt(r.TC) })).filter(r => r.equipe || r.empresa || r.tc);
        if (rows.length) chk(await sb.from("listas").insert(rows));
      } else if (nome === "Atividades") {
        const rows = linhasEnv.map(r => ({ atividade: String(r.ATIVIDADE || "").trim(), ativa: toBool(r.ATIVA, true) })).filter(r => r.atividade);
        const atuais = chk(await sb.from("atividades").select("atividade")).map(x => x.atividade);
        const novosSet = new Set(rows.map(r => r.atividade));
        const rem = atuais.filter(n => !novosSet.has(n));
        if (rows.length) chk(await sb.from("atividades").upsert(rows, { onConflict: "atividade" }));
        if (rem.length) chk(await sb.from("atividades").delete().in("atividade", rem));
      }
      await registrarLog("Cadastros", "salvarTabela", `atualizou cadastro de ${nome}`);
      return true;
    }

    // --- Sinais das pessoas (última situação e bandeira de atenção) ---
    if (acao === "getSinaisPessoas") {
      const [ate, dias] = args, d = new Date(ate + "T12:00:00");
      d.setDate(d.getDate() - dias);
      const de = d.toLocaleDateString("sv-SE");
      const ultimas = async () => {
        const todas = [];
        for (let off = 0; ; off += 1000) {
          const lote = chk(await sb.from("apontamentos").select("nome,data,manha,tarde").gte("data", de).lte("data", ate).order("data", { ascending: false }).order("nome").range(off, off + 999));
          todas.push(...lote);
          if (lote.length < 1000) return todas.map(l => ({ ...l, data: iso(l.data) }));
        }
      };
      const bandeiras = async () => {
        const pode = await sb.rpc("atencao_pode");
        if (pode.error && ["PGRST202", "42883"].includes(pode.error.code)) return null; // SQL ainda não rodado: sem bandeiras
        if (!chk(pode)) return null;
        return Object.fromEntries(chk(await sb.from("pessoas_atencao").select("*")).map(a => [a.nome, mapAtencaoOut(a)]));
      };
      const [linhas, atencao] = await Promise.all([ultimas(), bandeiras()]);
      return { linhas, atencao };
    }
    if (acao === "salvarAtencao") {
      const [nome, motivo] = args;
      const r = chk(await sb.from("pessoas_atencao").upsert({ nome, motivo }, { onConflict: "nome" }).select().single());
      await registrarLog("Apontamento", "salvarAtencao", "colocou ou alterou uma bandeira de atenção"); // sem nome nem motivo: outros perfis leem as atividades
      return mapAtencaoOut(r);
    }
    if (acao === "excluirAtencao") {
      chk(await sb.from("pessoas_atencao").delete().eq("nome", args[0]));
      await registrarLog("Apontamento", "excluirAtencao", "tirou uma bandeira de atenção");
      return true;
    }

    if (acao === "getHistorico") {
      const [nome, mes] = args;
      const [de, ate] = rangeMes(mes);
      return chk(await sb.from("apontamentos").select("*").eq("nome", nome).gte("data", de).lte("data", ate).order("data")).map(mapApontOut);
    }

    if (acao === "exportar") {
      const [de, ate] = args;
      // Busca paginada automática se passar de 1000 linhas
      let apont = [], off = 0;
      while (true) {
        const lote = chk(await sb.from("apontamentos").select("*").gte("data", de).lte("data", ate).order("data").order("nome").range(off, off + 999));
        apont.push(...lote.map(mapApontOut));
        if (lote.length < 1000) break;
        off += 1000;
      }
      const c = await carregarCadastros();
      return {
        apontamentos: apont,
        pessoas: { cabecalho: ["NOME", "EQUIPE", "FUNÇÃO", "CLASSIFICAÇÃO", "EMPRESA", "TC", "OBSERVAÇÃO PADRÃO", "ATIVO", "DESLIGADO EM"], linhas: c.pessoas },
        obras: { cabecalho: ["ABREVIAÇÃO", "NOME", "LOCAL", "OBSERVAÇÃO", "ETAPAS", "ATIVA", "CÓDIGO", "TIPO", "FINALIZADA_EM", "CONTRATANTE", "CLIENTE_FINAL"], linhas: c.obras },
        funcoes: { cabecalho: ["FUNÇÃO", "GRUPO"], linhas: c.funcoes },
        situacoes: { cabecalho: ["SITUAÇÃO", "CONTA NO TOTAL", "CATEGORIA", "COR"], linhas: c.situacoes },
      };
    }

    // --- Concreto ---
    if (acao === "getConcreto") {
      return chk(await sb.from("concreto").select("*").order("data")).map(mapConcretoOut);
    }
    if (acao === "salvarConcreto") {
      const c = args[0];
      const id = c.ID || uid("c");
      const row = { id, data: c.DATA, volume: Number(c.VOLUME), fornecedor: txt(c.FORNECEDOR), observacoes: txt(c["OBSERVAÇÕES"]) };
      const saved = chk(await sb.from("concreto").upsert(row, { onConflict: "id" }).select().single());
      await registrarLog("Concreto", "salvarConcreto", `lançou ${String(row.volume).replace(".", ",")} m³ em ${c.DATA}`);
      return mapConcretoOut(saved);
    }
    if (acao === "excluirConcreto") {
      chk(await sb.from("concreto").delete().eq("id", args[0]));
      await registrarLog("Concreto", "excluirConcreto", `excluiu lançamento ${args[0]}`);
      return true;
    }
    if (acao === "importarConcreto") {
      const lista = args[0] || [];
      const existentes = new Set(chk(await sb.from("concreto").select("id")).map(x => x.id));
      const novos = lista.filter(x => !x.ID || !existentes.has(x.ID)).map(x => ({
        id: x.ID || uid("c"), data: x.DATA, volume: Number(x.VOLUME), fornecedor: txt(x.FORNECEDOR), observacoes: txt(x["OBSERVAÇÕES"]),
      }));
      if (novos.length) chk(await sb.from("concreto").insert(novos));
      return { importados: novos.length, ignorados: lista.length - novos.length };
    }

    // --- Concreto caminhão por caminhão: supabase/concreto_cargas.sql (preço fica no Financeiro) ---
    const chkCc = res => {
      const c = res.error?.code;
      if (c && ["PGRST205", "PGRST202", "42P01", "42883"].includes(c)) throw err("Caminhões de concreto ainda não ativados no servidor: rode supabase/financeiro.sql e depois supabase/concreto_cargas.sql no Supabase.");
      if (c === "42501") throw err(res.error.message.includes("boletim") ? res.error.message : "Só o administrador, o coordenador, o encarregado e o Financeiro lançam caminhões.");
      if (c === "23514") throw err(String(res.error.message).includes("cc_nosso_tem_caminhao") ? "Frete nosso: escolha o caminhão da Frota." : "Confira: volume de 0,001 a 30 m³ por linha, nota e aplicação preenchidas.");
      return chk(res);
    };
    const cargaOut = r => ({ id: r.id, data: iso(r.data), fornecedorId: r.fornecedor_id, nota: r.nota, produto: r.produto, codigo: r.codigo || "", volume: Number(r.volume), aplicacao: r.aplicacao, centroCusto: r.centro_custo || "",
      frete: r.frete, veiculoId: r.veiculo_id || "", placa: r.placa || "", motorista: r.motorista || "", obs: r.obs || "", boletimId: r.boletim_id || null, por: r.atualizado_por || "", em: r.atualizado_em || "" });
    if (acao === "getCargasConcreto") { // [primeiro dia, último dia]
      const r = await sb.from("concreto_cargas").select("*").gte("data", args[0]).lte("data", args[1]).order("data").order("nota");
      if (r.error && ["PGRST205", "42P01"].includes(r.error.code)) return { faltaTabela: true, cargas: [] };
      return { faltaTabela: false, cargas: chkCc(r).map(cargaOut) };
    }
    if (acao === "getCatalogoConcreto") {
      const r = await sb.rpc("cc_catalogo");
      if (r.error && ["PGRST202", "42883"].includes(r.error.code)) return [];
      return chkCc(r).map(x => ({ fornecedorId: x.fornecedor_id, fornecedor: x.fornecedor, produto: x.produto, codigo: x.codigo || "" }));
    }
    if (acao === "getFrotaConcreto") { // caminhões (betoneiras primeiro) e motoristas da Frota, sem valores
      const r = await sb.rpc("cc_frota");
      if (r.error && ["PGRST202", "42883"].includes(r.error.code)) return { veiculos: [], motoristas: [] };
      const l = chkCc(r);
      return { veiculos: l.filter(x => x.tipo === "V").map(x => ({ id: x.id, placa: x.placa, nome: x.nome })), motoristas: l.filter(x => x.tipo === "M").map(x => x.nome) };
    }
    if (acao === "salvarNotaConcreto") { // { linhas: [{id?, data, fornecedorId, nota, produto, codigo, volume, aplicacao, frete, obs}], removidos: [id] }
      const { linhas = [], removidos = [] } = args[0] || {};
      if (!linhas.length) throw err("Lance ao menos uma aplicação com volume.");
      const rows = linhas.map(l => {
        const nota = String(l.nota || "").trim().toUpperCase(), aplicacao = String(l.aplicacao || "").trim().replace(/\s+/g, " ").toUpperCase(), volume = Number(l.volume);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(l.data || ""))) throw err("Escolha a data.");
        if (!l.fornecedorId) throw err("Escolha o fornecedor.");
        if (!nota) throw err("Digite o número da nota.");
        if (!String(l.produto || "").trim()) throw err("Escolha o traço do concreto.");
        if (!(volume > 0 && volume <= 30)) throw err("Volume de cada aplicação: de 0,001 a 30 m³.");
        if (aplicacao.length < 2) throw err("Diga onde o concreto foi aplicado.");
        if (l.frete !== "FORNECEDOR" && !l.veiculoId && l.data >= "2026-12-18") throw err("Frete nosso: escolha o caminhão da Frota."); // antes: importados da planilha
        return { id: l.id || null, linha: { data: l.data, fornecedor_id: l.fornecedorId, nota, produto: String(l.produto).trim(), codigo: txt(l.codigo), volume, aplicacao, centro_custo: txt(l.centroCusto), frete: l.frete === "FORNECEDOR" ? "FORNECEDOR" : "NOSSO",
          veiculo_id: l.frete === "FORNECEDOR" ? null : String(l.veiculoId), placa: l.frete === "FORNECEDOR" ? null : txt(l.placa), motorista: l.frete === "FORNECEDOR" ? null : txt(l.motorista), obs: txt(l.obs) } };
      });
      const salvas = [];
      for (const r of rows) salvas.push(r.id ? chkCc(await sb.from("concreto_cargas").update(r.linha).eq("id", r.id).select().single()) : chkCc(await sb.from("concreto_cargas").insert(r.linha).select().single()));
      if (removidos.length) chkCc(await sb.from("concreto_cargas").delete().in("id", removidos));
      const total = rows.reduce((s, r) => s + r.linha.volume, 0);
      await registrarLog("Concreto", acao, `lançou a nota ${rows[0].linha.nota} de ${rows[0].linha.data}: ${String(Math.round(total * 1000) / 1000).replace(".", ",")} m³`);
      return salvas.map(cargaOut);
    }
    if (acao === "centroCustoConcreto") { // (ids, centro) — centro de custo em lote; "" tira
      const ids = (args[0] || []).filter(Boolean), centro = txt(args[1]);
      if (!ids.length) throw err("Marque ao menos uma linha.");
      if (centro && centro.length > 120) throw err("Centro de custo longo demais.");
      const n = chkCc(await sb.from("concreto_cargas").update({ centro_custo: centro }).in("id", ids).select("id")).length;
      if (!n) throw err("Nada alterado. Atualize a tela.");
      await registrarLog("Concreto", acao, `centro de custo ${centro || "(vazio)"} em ${n} linha(s)`); return n;
    }
    if (acao === "excluirNotaConcreto") {
      if (!chkCc(await sb.from("concreto_cargas").delete().in("id", args[0] || []).select("id")).length) throw err("Não encontrado. Atualize a tela.");
      await registrarLog("Concreto", acao, "excluiu uma nota de concreto"); return true;
    }

    // --- Logística / Frota ---
    if (acao === "getFrota") {
      const dataRDA = args[0];
      const [veic, mot, pes, obr, rda] = await Promise.all([
        sb.from("frota_veiculos").select("*"),
        sb.from("frota_motoristas").select("*"),
        sb.from("pessoas").select("nome, funcao, ativo"),
        sb.from("obras").select("*"),
        dataRDA ? sb.from("frota_rda").select("*").eq("data", dataRDA).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const motoristasPessoas = chk(pes)
        .filter(p => p.ativo !== false && /MOTORISTA|OPERADOR/i.test(p.funcao || ""))
        .map(p => p.nome)
        .sort((a, b) => a.localeCompare(b, "pt-BR"));
      const obras = chk(obr).filter(o => o.ativa !== false).map(o => ({
        "ABREVIAÇÃO": o.abreviacao,
        NOME: o.nome || "",
        ETAPAS: o.etapas ? o.etapas.split(";").map(s => s.trim()).filter(Boolean) : [],
      }));
      let rdaObj = { existe: false };
      if (rda?.data) {
        const d = rda.data;
        const fotos = chk(await sb.from("frota_fotos").select("*").eq("data", d.data));
        const fotosOcorrencias = {};
        fotos.forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });
        rdaObj = {
          existe: true,
          empresa: d.empresa || "",
          responsavel: d.responsavel || "",
          colaboradores: d.colaboradores || "",
          semSolicitacoes: d.sem_solicitacoes === "SIM" || d.sem_solicitacoes === true,
          solicitacoes: d.solicitacoes ? JSON.parse(d.solicitacoes) : [],
          ocorrencias: d.ocorrencias ? JSON.parse(d.ocorrencias) : [],
          pendencias: d.pendencias ? JSON.parse(d.pendencias) : [],
          fotos: d.fotos ? JSON.parse(d.fotos) : {},
          supervisao: d.supervisao || "",
          fotosOcorrencias,
        };
      }
      return {
        veiculos: chk(veic).map(mapVeicOut),
        motoristas: chk(mot).map(mapMotOut),
        motoristasPessoas,
        obras,
        rda: rdaObj,
      };
    }

    if (acao === "getFrotaMes") {
      const [mes, soApont] = args;
      const [de, ate] = rangeMes(mes);
      const ap = chk(await sb.from("frota_apontamentos").select("*").gte("data", de).lte("data", ate).order("data")).map(mapFrotaApontOut);
      if (soApont) return { apontamentos: ap, custos: [], solicitacoes: [] };
      const [cu, so] = await Promise.all([
        sb.from("frota_custos").select("*").gte("data", de).lte("data", ate),
        sb.from("frota_solicitacoes").select("*").gte("data", de).lte("data", ate),
      ]);
      return { apontamentos: ap, custos: chk(cu).map(mapCustoOut), solicitacoes: chk(so).map(mapSolicOut) };
    }

    if (acao === "getFrotaDia") {
      return chk(await sb.from("frota_apontamentos").select("*").eq("data", args[0])).map(mapFrotaApontOut);
    }

    if (acao === "salvarFrotaDia") {
      const [dataISO, linhas] = args;
      const rows = (linhas || []).map(l => ({
        data: dataISO,
        veiculo: l["VEÍCULO"],
        obras: txt(l.OBRAS),
        motorista: txt(l.MOTORISTA),
        observacao: txt(l["OBSERVAÇÃO"]),
        atividades: txt(l.ATIVIDADES),
        local_obra: txt(l.LOCAL),
        detalhes: l.DETALHES && typeof l.DETALHES === "object" ? JSON.stringify(l.DETALHES) : txt(l.DETALHES), // objeto virava "[object Object]"
        inicio: txt(l.INICIO),
        fim: txt(l.FIM),
        status: txt(l.STATUS),
        indisp_motivo: txt(l.INDISP_MOTIVO),
        indisp_previsao: txt(l.INDISP_PREVISAO),
        indisp_resp: txt(l.INDISP_RESP),
        fim_dia_seguinte: l.FIM_DIA_SEGUINTE === "SIM",
        data_fim: txt(l.DATA_FIM),
        atividade: txt(l.ATIV),
      }));
      // grava primeiro e só depois apaga quem saiu do dia: se a conexão cair no meio, o dia não fica vazio
      if (rows.length) chk(await sb.from("frota_apontamentos").upsert(rows, { onConflict: "data,veiculo" }));
      const fora = rows.map(r => '"' + String(r.veiculo).replace(/"/g, '\\"') + '"').join(",");
      chk(await (rows.length ? sb.from("frota_apontamentos").delete().eq("data", dataISO).not("veiculo", "in", `(${fora})`) : sb.from("frota_apontamentos").delete().eq("data", dataISO)));
      const [, dm, dd] = dataISO.split("-");
      await registrarLog("Logística", "salvarFrotaDia", `apontou veículos em ${dd}/${dm}`);
      return rows.length;
    }

    if (acao === "salvarEncerramentos") {
      const encs = args[0] || [];
      for (const e of encs) {
        const cur = chk(await sb.from("frota_apontamentos").select("*").eq("data", e.DATA_ORIGEM).eq("veiculo", e["VEÍCULO"]).maybeSingle());
        if (!cur) continue;
        let det = {};
        try { det = cur.detalhes ? JSON.parse(cur.detalhes) : {}; } catch {}
        det.status = "C";
        const up = {
          fim: txt(e.FIM),
          fim_dia_seguinte: e.FIM_DIA_SEGUINTE === "SIM",
          data_fim: txt(e.DATA_FIM),
          status: "C",
          detalhes: JSON.stringify(det),
        };
        if (cur.atividade) {
          try {
            const ativs = JSON.parse(cur.atividade);
            if (Array.isArray(ativs)) {
              ativs.forEach(a => { if (a.status === "A") { a.status = "C"; a.fim = e.FIM; } });
              up.atividade = JSON.stringify(ativs);
            }
          } catch {}
        }
        chk(await sb.from("frota_apontamentos").update(up).eq("data", e.DATA_ORIGEM).eq("veiculo", e["VEÍCULO"]));
      }
      return true;
    }

    if (acao === "salvarVeiculo") {
      const v = args[0];
      const id = v.ID || uid("v");
      let dadosObj = {};
      if (v.DADOS && typeof v.DADOS === "string") { try { dadosObj = JSON.parse(v.DADOS); } catch {} }
      else if (v.DADOS && typeof v.DADOS === "object") dadosObj = { ...v.DADOS };
      if (v.ATIVO === "VENDIDO") dadosObj._vendido = true; else delete dadosObj._vendido;

      const row = {
        id,
        codigo: txt(v["CÓDIGO"]),
        placa: txt(v.PLACA),
        descricao: txt(v["DESCRIÇÃO"]),
        categoria: txt(v.CATEGORIA),
        empresa: txt(v.EMPRESA),
        ano: txt(v.ANO),
        preco_fipe: num(v["PREÇO FIPE"]),
        valor_aquisicao: num(v["VALOR AQUISIÇÃO"]),
        data_aquisicao: txt(v["DATA AQUISIÇÃO"]),
        aluguel_mensal: num(v["ALUGUEL MENSAL"]),
        vinculado_a: txt(v["VINCULADO A"]),
        ativo: v.ATIVO === "SIM" || v.ATIVO === true,
        foto: txt(v.FOTO),
        observacoes: txt(v["OBSERVAÇÕES"]),
        dados: Object.keys(dadosObj).length ? dadosObj : null,
      };
      const saved = chk(await sb.from("frota_veiculos").upsert(row, { onConflict: "id" }).select().single());
      await registrarLog("Logística", "salvarVeiculo", `salvou veículo ${row.codigo || row.placa || id}`);
      return mapVeicOut(saved);
    }

    if (acao === "excluirVeiculo") {
      const id = args[0];
      const { count } = await sb.from("frota_apontamentos").select("data", { count: "exact", head: true }).eq("veiculo", id);
      if ((count || 0) > 0) throw err("Veículo já possui apontamentos. Marque como Inativo ou Vendido em vez de excluir.");
      chk(await sb.from("frota_veiculos").delete().eq("id", id));
      await registrarLog("Logística", "excluirVeiculo", `excluiu veículo ${id}`);
      return true;
    }

    if (acao === "salvarMotorista") {
      const m = args[0];
      const id = m.ID || uid("m");
      const row = { id, nome: txt(m.NOME), empresa: txt(m.EMPRESA), observacao: txt(m["OBSERVAÇÃO"]), ativo: toBool(m.ATIVO, true), tipo: txt(m.TIPO) || "PROFISSIONAL" };
      const saved = chk(await sb.from("frota_motoristas").upsert(row, { onConflict: "id" }).select().single());
      await registrarLog("Logística", "salvarMotorista", `salvou motorista ${row.nome}`);
      return mapMotOut(saved);
    }

    if (acao === "salvarFrotaSolicitacao") {
      const s = args[0];
      const id = s.ID || uid("fs");
      const row = { id, data: txt(s.DATA), veiculo: txt(s["VEÍCULO"]), material: txt(s.MATERIAL), numero: txt(s.NUMERO), prioridade: txt(s.PRIORIDADE), status: txt(s.STATUS) };
      const saved = chk(await sb.from("frota_solicitacoes").upsert(row, { onConflict: "id" }).select().single());
      return mapSolicOut(saved);
    }
    if (acao === "excluirFrotaSolicitacao") {
      chk(await sb.from("frota_solicitacoes").delete().eq("id", args[0]));
      return true;
    }

    if (acao === "salvarCusto") {
      const c = args[0];
      const id = c.ID || uid("fc");
      const row = { id, data: txt(c.DATA), veiculo: txt(c["VEÍCULO"]), tipo: txt(c.TIPO), descricao: txt(c["DESCRIÇÃO"]), valor: Number(c.VALOR) || 0 };
      const saved = chk(await sb.from("frota_custos").upsert(row, { onConflict: "id" }).select().single());
      await registrarLog("Logística", "salvarCusto", `lançou custo ${row.tipo}`);
      return mapCustoOut(saved);
    }
    if (acao === "excluirCusto") {
      chk(await sb.from("frota_custos").delete().eq("id", args[0]));
      return true;
    }

    if (acao === "getFrotaRelatorio") {
      const d = args[0];
      const deHist = new Date(Date.parse(d + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0, 10);
      const [rel, apDia, apHist, cuDia, soDia] = await Promise.all([
        sb.from("frota_relatorios").select("*").eq("data", d).maybeSingle(),
        sb.from("frota_apontamentos").select("*").eq("data", d),
        sb.from("frota_apontamentos").select("*").gte("data", deHist).lt("data", d),
        sb.from("frota_custos").select("*").eq("data", d),
        sb.from("frota_solicitacoes").select("*").eq("data", d),
      ]);
      return {
        relatorio: rel.data ? rel.data.dados : null,
        apontamentosDia: chk(apDia).map(mapFrotaApontOut),
        apontamentosHist: chk(apHist).map(mapFrotaApontOut),
        custosDia: chk(cuDia).map(mapCustoOut),
        solicitacoesDia: chk(soDia).map(mapSolicOut),
      };
    }

    if (acao === "salvarFrotaRelatorio") {
      const [d, dados] = args;
      chk(await sb.from("frota_relatorios").upsert({ data: d, dados }, { onConflict: "data" }));
      return dados;
    }

    if (acao === "getRDA") {
      const d = args[0];
      const [rda, fotos] = await Promise.all([
        sb.from("frota_rda").select("*").eq("data", d).maybeSingle(),
        sb.from("frota_fotos").select("*").eq("data", d),
      ]);
      const fotosOcorrencias = {};
      chk(fotos).forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });
      if (!rda.data) return { existe: false, fotosOcorrencias };
      const r = rda.data;
      return {
        existe: true,
        empresa: r.empresa || "",
        responsavel: r.responsavel || "",
        colaboradores: r.colaboradores || "",
        semSolicitacoes: r.sem_solicitacoes === "SIM" || r.sem_solicitacoes === true,
        solicitacoes: r.solicitacoes ? JSON.parse(r.solicitacoes) : [],
        ocorrencias: r.ocorrencias ? JSON.parse(r.ocorrencias) : [],
        pendencias: r.pendencias ? JSON.parse(r.pendencias) : [],
        fotos: r.fotos ? JSON.parse(r.fotos) : {},
        supervisao: r.supervisao || "",
        fotosOcorrencias,
      };
    }

    if (acao === "salvarRDA") {
      const [d, body] = args;
      const solicitacoes = (body.solicitacoes || []).filter(s => s.material || s.veiculo || s.numero);
      const ocorrencias = (body.ocorrencias || []).filter(o => o.descricao || o.acao);
      const pendencias = (body.pendencias || []).filter(p => p.atividade || p.responsavel);
      const row = {
        data: d,
        empresa: txt(body.empresa),
        responsavel: txt(body.responsavel),
        colaboradores: txt(body.colaboradores),
        sem_solicitacoes: body.semSolicitacoes ? "SIM" : "NÃO",
        solicitacoes: JSON.stringify(solicitacoes),
        ocorrencias: JSON.stringify(ocorrencias),
        pendencias: JSON.stringify(pendencias),
        fotos: JSON.stringify(body.fotos || {}),
        supervisao: txt(body.supervisao),
        atualizado_em: spAgora(),
      };
      chk(await sb.from("frota_rda").upsert(row, { onConflict: "data" }));
      const fotos = chk(await sb.from("frota_fotos").select("*").eq("data", d));
      const fotosOcorrencias = {};
      fotos.forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });
      await registrarLog("Logística", "salvarRDA", `salvou RDA de ${d}`);
      return { solicitacoes, ocorrencias, pendencias, fotosOcorrencias };
    }

    if (acao === "salvarFotoOcorrencia") {
      const [d, ocId, foto] = args;
      const id = uid("ff");
      chk(await sb.from("frota_fotos").insert({ id, data: d, ocorrencia: ocId, foto }));
      return id;
    }
    if (acao === "excluirFotoOcorrencia") {
      chk(await sb.from("frota_fotos").delete().eq("id", args[0]));
      return true;
    }

    // --- Qualidade ---
    if (acao === "getQualidade") {
      const [inst, pec, obr] = await Promise.all([
        sb.from("qual_instrumentos").select("*"),
        sb.from("qual_pecas").select("*"),
        sb.from("obras").select("abreviacao, nome, etapas, ativa"),
      ]);
      const obras = chk(obr).filter(o => o.ativa !== false).map(o => ({
        "ABREVIAÇÃO": o.abreviacao,
        NOME: o.nome || "",
        ETAPAS: o.etapas ? o.etapas.split(";").map(s => s.trim()).filter(Boolean) : [],
      }));
      return {
        instrumentos: chk(inst).map(mapInstrOut),
        pecas: chk(pec).map(mapPecaOut),
        obras,
      };
    }

    if (acao === "salvarPeca") {
      const p = args[0];
      const id = p.ID || uid("qp");
      const row = mapPecaIn(p, id);
      const saved = chk(await sb.from("qual_pecas").upsert(row, { onConflict: "id" }).select().single());
      await registrarLog("Qualidade", "salvarPeca", `salvou peça ${row.nome_peca || id}`);
      return mapPecaOut(saved);
    }
    if (acao === "excluirPeca") {
      chk(await sb.from("qual_pecas").delete().eq("id", args[0]));
      await registrarLog("Qualidade", "excluirPeca", `excluiu peça ${args[0]}`);
      return true;
    }

    if (acao === "salvarInstrumento") {
      const i = args[0];
      const id = i.ID || uid("qi");
      const row = {
        id,
        tag: txt(i.TAG),
        equipamento: txt(i.EQUIPAMENTO),
        codigo: txt(i["CÓDIGO"]),
        marca: txt(i.MARCA),
        numero: txt(i["NÚMERO"]),
        situacao: txt(i["SITUAÇÃO"]),
        data: txt(i.DATA),
        vencimento: txt(i.VENCIMENTO),
        certificado: txt(i.CERTIFICADO),
        responsavel: txt(i["RESPONSÁVEL"]),
        ativo: toBool(i.ATIVO, true),
        observacao: txt(i["OBSERVAÇÃO"]),
        obra_local: txt(i["OBRA/LOCAL"]),
        usuario_responsavel: txt(i["USUÁRIO RESPONSÁVEL"]),
        laboratorio: txt(i["LABORATÓRIO"]),
        frequencia_meses: num(i["FREQUÊNCIA (MESES)"]),
      };
      const saved = chk(await sb.from("qual_instrumentos").upsert(row, { onConflict: "id" }).select().single());
      await registrarLog("Qualidade", "salvarInstrumento", `salvou instrumento ${row.tag || id}`);
      return mapInstrOut(saved);
    }
    if (acao === "excluirInstrumento") {
      chk(await sb.from("qual_instrumentos").delete().eq("id", args[0]));
      await registrarLog("Qualidade", "excluirInstrumento", `excluiu instrumento ${args[0]}`);
      return true;
    }

    if (acao === "importarQualidade") {
      const { instrumentos = [], pecas = [] } = args[0] || {};
      const [exInst, exPec] = await Promise.all([
        sb.from("qual_instrumentos").select("id"),
        sb.from("qual_pecas").select("id"),
      ]);
      const setI = new Set(chk(exInst).map(x => x.id));
      const setP = new Set(chk(exPec).map(x => x.id));
      const novosI = instrumentos.filter(x => !x.ID || !setI.has(x.ID)).map(i => ({
        id: i.ID || uid("qi"), tag: txt(i.TAG), equipamento: txt(i.EQUIPAMENTO), codigo: txt(i["CÓDIGO"]),
        marca: txt(i.MARCA), numero: txt(i["NÚMERO"]), situacao: txt(i["SITUAÇÃO"]), data: txt(i.DATA),
        vencimento: txt(i.VENCIMENTO), certificado: txt(i.CERTIFICADO), responsavel: txt(i["RESPONSÁVEL"]),
        ativo: toBool(i.ATIVO, true), observacao: txt(i["OBSERVAÇÃO"]), obra_local: txt(i["OBRA/LOCAL"]),
        usuario_responsavel: txt(i["USUÁRIO RESPONSÁVEL"]), laboratorio: txt(i["LABORATÓRIO"]),
        frequencia_meses: num(i["FREQUÊNCIA (MESES)"]),
      }));
      const novosP = pecas.filter(x => !x.ID || !setP.has(x.ID)).map(p => mapPecaIn(p, p.ID || uid("qp")));
      if (novosI.length) chk(await sb.from("qual_instrumentos").insert(novosI));
      if (novosP.length) chk(await sb.from("qual_pecas").insert(novosP));
      await registrarLog("Qualidade", "importarQualidade", `importou ${novosP.length} peças e ${novosI.length} instrumentos`);
      return {
        pecas: { novos: novosP.length, ignorados: pecas.length - novosP.length },
        instrumentos: { novos: novosI.length, ignorados: instrumentos.length - novosI.length },
      };
    }

    // --- Planejamento ---
    // documentos da obra (ART e carta traço): supabase/obra_documentos.sql
    const OD_COLS = { id: "id", tipo: "tipo", obra: "obra", numero: "numero", rev: "rev", status: "status", empresa: "empresa", data: "data", obs: "obs", atividade: "atividade", responsavel: "responsavel", registro: "registro", inicio: "inicio", fim: "fim", assinada: "assinada",
      baixaEm: "baixa_em", fck: "fck", cimento: "cimento", cimentoTipo: "cimento_tipo", agua: "agua", ac: "ac", slump: "slump", r7: "r7", r28: "r28", arquivo: "arquivo_nome" };
    const chkDoc = res => {
      const c = res.error?.code;
      if (c === "23505") throw err("Este documento já está lançado nesta obra, com o mesmo número e revisão.");
      if (c === "23514") throw err("Confira os campos: há um número fora do normal, uma data trocada ou um arquivo que não é PDF nem foto.");
      if (c === "42501") throw err("Seu perfil não pode alterar este documento: ART é da Engenharia e carta traço é da Qualidade.");
      return chk(res);
    };
    if (acao === "getObraDocs") {
      const r = await sb.from("obra_documentos").select("*").order("obra").order("id", { ascending: false });
      if (["PGRST205", "42P01"].includes(r.error?.code)) return { falta: true, docs: [] };
      return { docs: chkDoc(r).map(d => Object.fromEntries(Object.entries(OD_COLS).map(([k, c]) => [k, d[c]]))) };
    }
    if (acao === "getObraDocArquivo") return chkDoc(await sb.from("obra_documentos_arq").select("dados").eq("id_documento", args[0]).single()).dados;
    if (acao === "salvarObraDoc") {
      const [d, dados] = args;
      chkDoc(await sb.rpc("obra_doc_salvar", { p: Object.fromEntries(Object.entries(OD_COLS).map(([k, c]) => [c, d[k] === "" || d[k] == null ? null : d[k]])), p_dados: dados || null }));
      await registrarLog(d.tipo === "ART" ? "Engenharia" : "Qualidade", acao, `${d.id ? "atualizou" : "lançou"} ${d.tipo === "ART" ? "a ART" : "a carta traço"} ${d.numero} da obra ${d.obra}`);
      return sbApi("getObraDocs");
    }
    if (acao === "excluirObraDoc") {
      if (!chkDoc(await sb.from("obra_documentos").delete().eq("id", args[0]).select("id")).length) throw err("Documento não encontrado ou sem permissão para excluir.");
      await registrarLog("Obras", acao, "excluiu um documento da obra"); return sbApi("getObraDocs");
    }
    if (acao === "getObras") {
      return { linhas: chk(await sb.from("obras").select("*").order("abreviacao")).map(mapObraOut) };
    }

    if (acao === "getPlanejamento") {
      const obra = args[0];
      const itensRaw = chk(await sb.from("plan_itens").select("*").eq("obra", obra).order("ordem").order("elemento"));
      const itens = itensRaw.map(r => ({
        ID: r.id, OBRA: r.obra || "", ELEMENTO: r.elemento || "",
        QTD: r.qtd ?? 0, M3_UN: r.m3_un ?? 0, VALOR_UN: r.valor_un ?? 0, ORDEM: r.ordem ?? 0,
      }));
      const ids = itens.map(i => i.ID);
      const dias = ids.length ? chk(await sb.from("plan_dias").select("*").in("id_item", ids)).map(d => ({
        ID_ITEM: d.id_item, DATA: iso(d.data), QTD: Number(d.qtd || 0),
      })) : [];
      // Realizado automático vindo de qual_pecas da obra
      const pecas = chk(await sb.from("qual_pecas").select("data, nome_peca, qtd, obra").like("obra", `${obra}%`));
      const realizado = {};
      itens.forEach(it => {
        const el = String(it.ELEMENTO || "").trim().toUpperCase();
        if (!el) return;
        pecas.forEach(p => {
          if (!p.data) return;
          const np = String(p.nome_peca || "").trim().toUpperCase();
          if (np === el || np.startsWith(el + " ")) {
            (realizado[it.ID] ||= {})[iso(p.data)] = ((realizado[it.ID] || {})[iso(p.data)] || 0) + Number(p.qtd || 1);
          }
        });
      });
      return { itens, dias, realizado };
    }

    if (acao === "salvarPlanDia") {
      const [idItem, dataISO, qtd] = args;
      if (!qtd || Number(qtd) <= 0) chk(await sb.from("plan_dias").delete().eq("id_item", idItem).eq("data", dataISO));
      else chk(await sb.from("plan_dias").upsert({ id_item: idItem, data: dataISO, qtd: Number(qtd) }, { onConflict: "id_item,data" }));
      return true;
    }

    if (acao === "salvarItemPlan") {
      const it = args[0];
      const id = it.ID || uid("pi");
      chk(await sb.from("plan_itens").upsert({
        id, obra: it.OBRA, elemento: txt(it.ELEMENTO), qtd: num(it.QTD) || 0,
        m3_un: num(it.M3_UN) || 0, valor_un: num(it.VALOR_UN) || 0, ordem: Number(it.ORDEM) || 0,
      }, { onConflict: "id" }));
      return true;
    }

    if (acao === "excluirItemPlan") {
      chk(await sb.from("plan_itens").delete().eq("id", args[0]));
      return true;
    }

    // --- Comercial ---
    // quem define se a obra tem montagem é o contrato: basta uma proposta aprovada da obra com o serviço (aditivos somam)
    // aditivo só pode ligar a montagem: quem define o resto é o contrato principal, que pode nem estar no programa
    const acertarMontagemDaObra = async (ob, aditivo = false) => {
      const igual = String(ob).replace(/[\\%_]/g, "\\$&"); // ilike: % e _ da abreviação não são curinga
      const ps = chk(await sb.from("com_propostas").select("escopo_base,aditivo_de").eq("status", "APROVADA").ilike("obra_abrev", igual));
      if (ps.length && !ps.some(p => cmTemAlgumServico(p.escopo_base))) return; // propostas antigas sem serviço marcado: vale o que está na obra
      if (aditivo && !ps.some(p => cmTemServico(p.escopo_base, "Montagem")) && !ps.some(p => !p.aditivo_de && cmTemAlgumServico(p.escopo_base))) return;
      chk(await sb.from("obras").update({ tem_montagem: ps.some(p => cmTemServico(p.escopo_base, "Montagem")) }).ilike("abreviacao", igual));
    };
    const mapProposta = p => ({
          ID: p.id, REF: p.ref || "", OBRA: p.obra || "", EMPRESA: p.empresa || "", CLIENTE: p.cliente || "",
          TIPO_SERVICO: p.tipo_servico || "", STATUS: p.status || "EM ABERTO", REV: p.rev || "00",
          DATA_EMISSAO: iso(p.data_emissao), VALIDADE_DIAS: p.validade_dias ?? "", VOLUME_M3: p.volume_m3 ?? "",
          VALOR_M3: p.valor_m3 ?? "", VALOR_TOTAL: p.valor_total ?? "",
          PRAZO_FABRICACAO_DIAS: p.prazo_fabricacao_dias ?? "", PRAZO_INICIO_DIAS: p.prazo_inicio_dias ?? "",
          PREVISAO_INICIO: iso(p.previsao_inicio),
          ESCOPO_BASE: Array.isArray(p.escopo_base) ? p.escopo_base : [],
          RESPONSAVEL: p.responsavel || "", ESCOPO_CONTRATADA: p.escopo_contratada || "",
          ESCOPO_CONTRATANTE: p.escopo_contratante || "", PAGAMENTO: p.pagamento || "",
          CONDICOES: p.condicoes || "", OBS: p.obs || "", OBRA_ABREV: p.obra_abrev || "",
          ATUALIZADO_EM: p.atualizado_em || "", CABECALHO: typeof p.cabecalho === "string" ? p.cabecalho : (p.cabecalho?.texto || ""),
          LOCAL_EMISSAO: p.local_emissao || "", QUANTIDADE: p.quantidade ?? "", UNIDADE: p.unidade || "", VALOR_UNITARIO: p.valor_unitario ?? "",
          FORMA_FATURAMENTO: p.forma_faturamento || "", ADIANTAMENTO_PCT: p.adiantamento_pct ?? "",
          ETAPA: p.etapa || "ELABORANDO", ENVIADA_EM: iso(p.enviada_em), RETORNO_EM: iso(p.retorno_em), ACEITA_EM: iso(p.aceita_em), PEDIDO_CLIENTE: p.pedido_cliente || "",
          MOTIVO_PERDA: p.motivo_perda || "", KICKOFF_EM: iso(p.kickoff_em), KICKOFF_HORA: hhmm(p.kickoff_hora), LIBERADA_EM: iso(p.liberada_em),
          ADITIVO_DE: p.aditivo_de || "", ITENS: Array.isArray(p.itens) ? p.itens : [], DESCONTO: p.desconto ?? "", RDO_DIAS: (p.rdo_dias || []).map(iso),
        });
    if (acao === "getComercial") {
      const [prop, rev, cont, ev, doc, ko, emp, obr] = await Promise.all([
        sb.from("com_propostas").select("id,ref,obra,empresa,cliente,tipo_servico,status,rev,data_emissao,validade_dias,volume_m3,valor_m3,valor_total,prazo_fabricacao_dias,prazo_inicio_dias,previsao_inicio,escopo_base,responsavel,escopo_contratada,escopo_contratante,pagamento,condicoes,obs,obra_abrev,atualizado_em,cabecalho,local_emissao,quantidade,unidade,valor_unitario,forma_faturamento,adiantamento_pct,etapa,enviada_em,retorno_em,aceita_em,pedido_cliente,motivo_perda,kickoff_em,kickoff_hora,liberada_em,aditivo_de,itens,desconto,rdo_dias"),
        sb.from("com_revisoes").select("id,id_proposta,rev,data,volume_m3,valor_m3,valor_total,motivo,etapa_env:dados->>etapa"),
        sb.from("com_contatos").select("*"),
        sb.from("com_eventos").select("*"),
        sb.from("com_documentos").select("*"),
        sb.from("com_kickoff").select("*"),
        sb.from("empresas").select("nome,tipo,ativa,cnpj,contato,telefone,email,cidade_uf"),
        sb.from("obras").select("abreviacao,nome,contratante,ativa"),
      ]);
      const emps = chk(emp).filter(e => e.ativa !== false);
      return {
        propostas: chk(prop).map(mapProposta),
        obras: chk(obr).filter(o => o.ativa !== false && o.abreviacao).map(o => ({ ab: o.abreviacao.trim(), nome: o.nome || "", cliente: o.contratante || "" })).sort((a, b) => a.ab.localeCompare(b.ab, "pt-BR")),
        revisoes: chk(rev).map(r => ({
          ID: r.id, ID_PROPOSTA: r.id_proposta, REV: r.rev || "", DATA: iso(r.data),
          VOLUME_M3: r.volume_m3 ?? "", VALOR_M3: r.valor_m3 ?? "", VALOR_TOTAL: r.valor_total ?? "", MOTIVO: r.motivo || "", ENVIADA: !!(r.etapa_env ?? r.dados?.etapa),
        })),
        contatos: chk(cont).map(c => ({
          ID: c.id, ID_PROPOSTA: c.id_proposta, LADO: c.lado || "", NOME: c.nome || "",
          FUNCAO: c.funcao || "", TELEFONE: c.telefone || "", EMAIL: c.email || "",
        })),
        eventos: chk(ev).map(e => ({
          ID: e.id, ID_PROPOSTA: e.id_proposta, DATA: iso(e.data), TIPO: e.tipo || "",
          DESCRICAO: e.descricao || "", PROXIMO_PRAZO: iso(e.proximo_prazo), RESPONSAVEL: e.responsavel || "",
        })),
        documentos: chk(doc).map(d => ({
          ID: d.id, ID_PROPOSTA: d.id_proposta, TIPO: d.tipo || "", NUMERO: d.numero || "",
          DATA: iso(d.data), VALOR: d.valor ?? "", STATUS: d.status || "", LINK: d.link || "", OBS: d.obs || "", REV: d.rev || "", ARQUIVO: d.arquivo_nome || "",
        })),
        kickoff: chk(ko).map(k => ({
          ID: k.id, ID_PROPOSTA: k.id_proposta, ITEM: k.item || "", RESPONSAVEL: k.responsavel || "",
          PRAZO: iso(k.prazo), STATUS: k.status || "PENDENTE", FEITO_EM: iso(k.feito_em), OBS: k.obs || "", SETOR: k.setor || "",
        })),
        empresas: {
          grupo: emps.filter(e => e.tipo === "GRUPO").map(e => e.nome).sort(),
          clientes: emps.filter(e => e.tipo === "CLIENTE").map(e => e.nome).sort(),
          dadosClientes: Object.fromEntries(emps.filter(e => e.tipo === "CLIENTE").map(e => [e.nome, { cnpj: e.cnpj || "", contato: e.contato || "", telefone: e.telefone || "", email: e.email || "", cidade: e.cidade_uf || "" }])),
        },
        constantes: {
          status: ["EM ABERTO", "APROVADA", "PERDIDA", "CANCELADA"],
          lados: ["CLIENTE", "NOSSO"],
          eventos: ["ENVIO", "REUNIÃO", "COBRANÇA", "AJUSTE", "OUTRO"],
          docs: ["PROPOSTA", "CONTRATO", "PEDIDO / OC", "ART", "PROJETO", "OUTRO"],
          docStatus: ["PENDENTE", "EM ANÁLISE", "APROVADO"],
        },
      };
    }

    if (acao === "getHorasParadas") { // paradas por causa do cliente, dia a dia, para virar proposta
      return chk(await sb.rpc("rdo_horas_paradas", { p_obra: args[0] })).map(r => {
        const rdo = [{ data: iso(r.data), obra: args[0], dados: r.dados }], par = mpParadas(rdo), cli = par.filter(x => x.responsavel === "Cliente");
        return { data: iso(r.data), assinado: r.assinado, cobrado: r.cobrado || "", preso: r.preso, semResp: par.some(x => x.responsavel === "Não informado"),
          motivo: [...new Set(cli.map(x => x.tipo + (x.descricao ? ": " + x.descricao : "")))].join("; ").slice(0, 200),
          quem: mpParadasQuem(rdo).filter(q => q.responsavel === "Cliente").map(({ tipo, nome, qtd, horas }) => ({ tipo, nome, qtd, horas })) };
      });
    }
    if (acao === "getPropostaSecoes") {
      const p = chk(await sb.from("com_propostas").select("secoes").eq("id", args[0]).single());
      return p.secoes ? (typeof p.secoes === "string" ? JSON.parse(p.secoes) : p.secoes) : null;
    }

    if (acao === "salvarRegistro") {
      const [tipo, reg, idOrig, motivo] = args;
      if (tipo === "propostas") {
        const id = idOrig || uid("cp");
        let eraAprovada = false;
        const itens = (reg.ITENS || []).map(i => ({ d: String(i.d || "").trim(), q: num(i.q), u: String(i.u || "").trim(), p: num(i.p) })), desconto = itens.length ? num(reg.DESCONTO) : null;
        const vol = num(reg.VOLUME_M3), val = num(reg.VALOR_M3);
        const qtd = num(reg.QUANTIDADE), vu = num(reg.VALOR_UNITARIO);
        const tot = itens.length ? cmItensTotal(itens, desconto).total || null : reg.VALOR_TOTAL !== "" && reg.VALOR_TOTAL != null ? num(reg.VALOR_TOTAL) : (vol && val ? vol * val : qtd && vu ? Math.round(qtd * vu * 100) / 100 : null);
        if (idOrig) {
          const prev = chk(await sb.from("com_propostas").select("*").eq("id", idOrig).single());
          eraAprovada = prev.status === "APROVADA";
          if (eraAprovada && txt(reg.STATUS) === "APROVADA" && !txt(reg.ADITIVO_DE) && !cmTemAlgumServico(reg.ESCOPO_BASE)) throw err("Marque os serviços do contrato antes de salvar.");
          if (prev.rev !== reg.REV) {
            chk(await sb.from("com_revisoes").insert({
              id: uid("cr"), id_proposta: idOrig, rev: prev.rev, data: prev.data_emissao,
              volume_m3: prev.volume_m3, valor_m3: prev.valor_m3, valor_total: prev.valor_total,
              motivo: txt(motivo) || "Nova revisão", secoes: prev.secoes,
            }));
          }
        }
        const escBase = Array.isArray(reg.ESCOPO_BASE)
          ? reg.ESCOPO_BASE
          : typeof reg.ESCOPO_BASE === "string" && reg.ESCOPO_BASE ? JSON.parse(reg.ESCOPO_BASE) : [];
        chk(await sb.from("com_propostas").upsert({
          id, ref: txt(reg.REF), obra: txt(reg.OBRA), empresa: txt(reg.EMPRESA), cliente: txt(reg.CLIENTE),
          tipo_servico: txt(reg.TIPO_SERVICO), status: txt(reg.STATUS) || "EM ABERTO", rev: txt(reg.REV) || "00",
          data_emissao: txt(reg.DATA_EMISSAO), validade_dias: num(reg.VALIDADE_DIAS), volume_m3: vol, valor_m3: val,
          valor_total: tot, prazo_fabricacao_dias: num(reg.PRAZO_FABRICACAO_DIAS), prazo_inicio_dias: num(reg.PRAZO_INICIO_DIAS),
          previsao_inicio: txt(reg.PREVISAO_INICIO), escopo_base: escBase,
          responsavel: txt(reg.RESPONSAVEL), obs: txt(reg.OBS), cabecalho: reg.CABECALHO ? { texto: reg.CABECALHO } : null,
          local_emissao: txt(reg.LOCAL_EMISSAO), quantidade: qtd, unidade: txt(reg.UNIDADE), valor_unitario: vu,
          forma_faturamento: txt(reg.FORMA_FATURAMENTO), adiantamento_pct: num(reg.ADIANTAMENTO_PCT), secoes: reg.SECOES ? JSON.parse(reg.SECOES) : null, aditivo_de: txt(reg.ADITIVO_DE), itens: itens.length ? itens : null, desconto, rdo_dias: reg.RDO_DIAS?.length ? reg.RDO_DIAS : null, atualizado_em: spAgora(),
        }, { onConflict: "id" }));
        if (idOrig) {
          const ob = chk(await sb.from("com_propostas").select("obra_abrev").eq("id", id).single()).obra_abrev;
          if (ob && (eraAprovada || txt(reg.STATUS) === "APROVADA")) await acertarMontagemDaObra(ob, !!txt(reg.ADITIVO_DE));
        }
      } else if (tipo === "contatos") {
        chk(await sb.from("com_contatos").insert({ id: uid("cc"), id_proposta: reg.ID_PROPOSTA, lado: txt(reg.LADO), nome: txt(reg.NOME), funcao: txt(reg.FUNCAO), telefone: txt(reg.TELEFONE), email: txt(reg.EMAIL) }));
      } else if (tipo === "eventos") {
        chk(await sb.from("com_eventos").insert({ id: uid("ce"), id_proposta: reg.ID_PROPOSTA, data: txt(reg.DATA), tipo: txt(reg.TIPO), descricao: txt(reg.DESCRICAO), proximo_prazo: txt(reg.PROXIMO_PRAZO), responsavel: txt(reg.RESPONSAVEL) }));
      } else if (tipo === "documentos") {
        chk(await sb.from("com_documentos").insert({ id: uid("cd"), id_proposta: reg.ID_PROPOSTA, tipo: txt(reg.TIPO), numero: txt(reg.NUMERO), data: txt(reg.DATA), valor: num(reg.VALOR), status: txt(reg.STATUS), link: txt(reg.LINK), obs: txt(reg.OBS) }));
      } else if (tipo === "kickoff") {
        chk(await sb.from("com_kickoff").upsert({ id: idOrig || uid("ck"), id_proposta: reg.ID_PROPOSTA, item: txt(reg.ITEM), responsavel: txt(reg.RESPONSAVEL), setor: txt(reg.SETOR), prazo: txt(reg.PRAZO), status: txt(reg.STATUS), feito_em: reg.STATUS === "FEITO" ? new Date().toLocaleDateString("sv-SE") : null, obs: txt(reg.OBS) }, { onConflict: "id" }));
      }
      return sbApi("getComercial");
    }

    if (acao === "excluirRegistro") {
      const [tipo, id] = args;
      const tbl = { contatos: "com_contatos", eventos: "com_eventos", documentos: "com_documentos", kickoff: "com_kickoff", propostas: "com_propostas" }[tipo];
      if (tbl) chk(await sb.from(tbl).delete().eq("id", id));
      return sbApi("getComercial");
    }

    if (acao === "aprovarProposta") {
      const [idProp, abrev, aditivo] = args;
      const ob = String(abrev || "").trim().toUpperCase();
      if (!ob) throw err("Informe a abreviação da obra.");
      if (ob.includes(" — ") || ob.length > 40) throw err('A abreviação tem até 40 letras e não pode conter " — ".');
      const pr = chk(await sb.from("com_propostas").select("*").eq("id", idProp).maybeSingle());
      if (!pr) throw err("Proposta não encontrada. Atualize a tela.");
      if (!aditivo && !cmTemAlgumServico(pr.escopo_base)) throw err("Marque os serviços do contrato e salve a proposta antes de aprovar.");
      const tem = s => cmTemServico(pr.escopo_base, s), temMont = tem("Montagem");
      // a obra nasce da proposta (se ainda não existe); a Engenharia completa código, etapas etc.
      const jaObra = chk(await sb.from("obras").select("abreviacao").ilike("abreviacao", ob)).length;
      if (aditivo && !jaObra) throw err("O aditivo precisa de uma obra que já existe no cadastro.");
      if (!jaObra) chk(await sb.from("obras").insert({ abreviacao: ob, nome: txt(pr.obra), tipo: "CLIENTE", contratante: txt(pr.cliente), proposta_ref: txt((pr.ref || "") + " REV " + (pr.rev || "00")), tem_montagem: temMont, ativa: true,
        observacao: "Criada pela aprovação da proposta " + (pr.ref || "") + " REV " + (pr.rev || "00") + "." }));
      // contrato para Medições: só se ainda não houver; o valor fica vazio (vem das propostas aprovadas)
      const PCT = { NOTA_ENTREGA: [0, 100, 0], NOTA_FABRICACAO: [100, 0, 0] }[pr.forma_faturamento] || [0, 0, 0];
      const total = num(pr.valor_total), adi = total && pr.adiantamento_pct ? Math.round(total * Number(pr.adiantamento_pct)) / 100 : 0;
      const ctr = await sb.from("obra_contratos").select("obra").eq("obra", ob);
      if (!aditivo && !ctr.error && !ctr.data.length) {
        const forma = { NOTA_ENTREGA: "Nota de venda a cada carga fabricada e entregue", NOTA_FABRICACAO: "Nota de venda ao fabricar", ETAPAS: "Medição por etapas", MENSAL: "Medição mensal" }[pr.forma_faturamento];
        await sb.from("obra_contratos").insert({ obra: ob, adiantamento: adi, pct_fabricacao: PCT[0], pct_entrega: PCT[1], pct_montagem: PCT[2],
          obs: ["Proposta " + (pr.ref || "") + " REV " + (pr.rev || "00"), forma, pr.adiantamento_pct ? "adiantamento de " + pr.adiantamento_pct + "%" : ""].filter(Boolean).join(" · ").slice(0, 500) });
        // sem medicoes.sql no servidor: segue sem o contrato (a Engenharia informa depois)
      }
      const padrao = cmKickoffPadrao({ fab: tem("Produção e Concreto"), transp: tem("Transporte"), mont: temMont, adiPct: Number(pr.adiantamento_pct || 0) });
      const existing = chk(await sb.from("com_kickoff").select("id").eq("id_proposta", idProp));
      if (!aditivo && !existing.length) {
        chk(await sb.from("com_kickoff").insert(padrao.map(([setor, item]) => ({ id: uid("ck"), id_proposta: idProp, item, setor, status: "PENDENTE" }))));
      }
      // por último: o banco confere documento, valor e kick-off; se recusar, dá para corrigir e tentar de novo sem duplicar nada
      chk(await sb.from("com_propostas").update({ status: "APROVADA", obra_abrev: ob, aditivo_de: aditivo ? ob : null, atualizado_em: spAgora() }).eq("id", idProp));
      if (jaObra) await acertarMontagemDaObra(ob, !!aditivo);
      await registrarLog("Comercial", "aprovarProposta", `aprovou ${aditivo ? "o aditivo" : "a proposta"} ${pr.ref} (obra ${ob})`);
      return sbApi("getComercial");
    }
    if (acao === "mudarEtapaProposta") { // [id, ENVIAR | RETORNO | ACEITAR | VOLTAR | ALTERAR | REABRIR | PERDER | KICKOFF, dados]
      const [id, mov, dados] = args, antes = chk(await sb.from("com_propostas").select("ref,rev,status,obra_abrev,aditivo_de").eq("id", id).single());
      chk(await sb.rpc("com_proposta_mover", { p_id: id, p_acao: mov, p: dados || {} }));
      if (antes.status === "APROVADA" && mov === "PERDER" && antes.obra_abrev) await acertarMontagemDaObra(antes.obra_abrev, !!antes.aditivo_de);
      const fez = { ENVIAR: "marcou como enviada", RETORNO: "remarcou o retorno d", ACEITAR: "registrou o aceite d", VOLTAR: "desfez a etapa d", ALTERAR: "abriu nova revisão d", REABRIR: "reabriu", PERDER: "encerrou", KICKOFF: "marcou o kick-off d" }[mov];
      await registrarLog("Comercial", acao, fez + (fez.endsWith(" d") ? "a" : " a") + " proposta " + antes.ref + " REV " + antes.rev);
      return sbApi("getComercial");
    }
    if (acao === "salvarDocumentoProposta") {
      const [d, dados] = args;
      chk(await sb.rpc("com_documento_salvar", { p: { id_proposta: d.ID_PROPOSTA, tipo: d.TIPO, numero: txt(d.NUMERO), data: txt(d.DATA), valor: num(d.VALOR), status: "APROVADO", arquivo_nome: d.ARQUIVO }, p_dados: dados }));
      await registrarLog("Comercial", acao, "anexou um documento de proposta");
      return sbApi("getComercial");
    }
    if (acao === "getArquivoProposta") return chk(await sb.from("com_arquivos").select("dados").eq("id_documento", args[0]).single()).dados;
    if (acao === "getRevisaoProposta") { const d = chk(await sb.from("com_revisoes").select("dados").eq("id", args[0]).single()).dados; return { ...mapProposta(d), SECOES: d.secoes }; }
    if (acao === "getObrasNovas") {
      const r = await sb.rpc("obras_novas");
      if (r.error && ["PGRST202", "42883"].includes(r.error.code)) return []; // comercial_ciclo.sql ainda não rodado
      return chk(r).map(o => ({ id: o.id, obra: o.obra || "", nome: o.nome || "", ref: o.ref || "", cliente: o.cliente || "", servicos: cmEscopoServicos(o.servicos), kickoff: iso(o.kickoff_em), hora: o.kickoff_hora || "", aditivo: !!o.aditivo, liberada: iso(o.liberada_em), setores: o.setores || [], cientes: o.cientes || [] }));
    }
    if (acao === "marcarObraCiente") {
      chk(await sb.rpc("obra_ciente", { p_id: args[0] }));
      await registrarLog("Comercial", acao, "confirmou estar ciente da obra " + (args[1] || ""));
      return sbApi("getObrasNovas");
    }
    if (acao === "getKickoff") {
      const r = await sb.rpc("kickoff_lista");
      if (r.error && ["PGRST202", "42883"].includes(r.error.code)) return { falta: true, itens: [] }; // comercial_obras.sql ainda não rodado
      return { itens: chk(r).map(k => ({ id: k.id, obra: k.obra || "", ref: k.ref || "", cliente: k.cliente || "", item: k.item || "", setor: k.setor || "", status: k.status || "PENDENTE", prazo: iso(k.prazo), feitoEm: iso(k.feito_em), responsavel: k.responsavel || "" })) };
    }
    if (acao === "marcarKickoff") {
      chk(await sb.rpc("kickoff_marcar", { p_id: args[0], p_feito: !!args[1] }));
      await registrarLog("Comercial", "marcarKickoff", (args[1] ? "concluiu" : "reabriu") + " a tarefa de kick-off " + (args[2] || ""));
      return sbApi("getKickoff");
    }

    // --- Engenharia / Empresas ---
    if (acao === "getEmpresas") {
      return { linhas: chk(await sb.from("empresas").select("id,nome,tipo,observacao,ativa,cnpj,contato,telefone,email,cidade_uf").order("nome")).map(r => mapEmpresaOut(r, false)) };
    }
    if (acao === "getEmpresaLogos") {
      const rows = chk(await sb.from("empresas").select("id,logo"));
      return Object.fromEntries(rows.filter(r => r.logo).map(r => [r.id, r.logo]));
    }
    if (acao === "salvarEmpresa") {
      const [dados, origId] = args;
      const id = origId || uid("e");
      const up = { id, nome: txt(dados.NOME), tipo: txt(dados.TIPO), observacao: txt(dados["OBSERVAÇÃO"]), ativa: toBool(dados.ATIVA, true) };
      for (const c of ["CNPJ", "CONTATO", "TELEFONE", "EMAIL", "CIDADE_UF"]) if (dados[c] !== undefined) up[c.toLowerCase()] = txt(dados[c]); // cadastro rápido da proposta só manda o nome
      if (dados.LOGO !== undefined) up.logo = txt(dados.LOGO);
      chk(await sb.from("empresas").upsert(up, { onConflict: "id" }));
      return sbApi("getEmpresas");
    }

    if (acao === "salvarObra") {
      const [dados, orig] = args;
      const ab = String(dados["ABREVIAÇÃO"] || "").trim();
      if (!ab) throw err("A abreviação da obra é obrigatória.");
      if (ab.includes(" — ")) throw err('A abreviação não pode conter " — ".');
      const row = {
        abreviacao: ab, nome: txt(dados.NOME), local_obra: txt(dados.LOCAL), observacao: txt(dados["OBSERVAÇÃO"]),
        etapas: txt(dados.ETAPAS), codigo: txt(dados["CÓDIGO"]), tipo: txt(dados.TIPO),
        contratante: txt(dados.CONTRATANTE), cliente_final: txt(dados.CLIENTE_FINAL),
        ...(orig ? {} : { ativa: true }),
      };
      chk(await sb.from("obras").upsert(row, { onConflict: "abreviacao" }));
      await registrarLog("Engenharia", "salvarObra", `salvou obra ${ab}`);
      return sbApi("getObras");
    }

    if (acao === "finalizarObra" || acao === "reabrirObra") {
      const fin = acao === "finalizarObra";
      chk(await sb.from("obras").update({ ativa: !fin, finalizada_em: fin ? new Date().toLocaleDateString("sv-SE") : null }).eq("abreviacao", args[0]));
      return sbApi("getObras");
    }
    if (acao === "finalizarObras" || acao === "reabrirObras") {
      const fin = acao === "finalizarObras";
      chk(await sb.from("obras").update({ ativa: !fin, finalizada_em: fin ? new Date().toLocaleDateString("sv-SE") : null }).in("abreviacao", args[0]));
      return sbApi("getObras");
    }
    if (acao === "excluirObra") {
      const ab = args[0];
      const { count } = await sb.from("apontamentos").select("data", { count: "exact", head: true }).or(`obra_manha.ilike.${ab}%,obra_tarde.ilike.${ab}%`);
      if ((count || 0) > 0) throw err("Esta obra já possui apontamentos. Use Finalizar em vez de excluir.");
      chk(await sb.from("obras").delete().eq("abreviacao", ab));
      return sbApi("getObras");
    }

    // --- RH ---
    if (acao === "getRH") {
      const [pes, rh] = await Promise.all([
        sb.from("pessoas").select("*").order("nome"),
        sb.from("rh_pessoas").select("*"),
      ]);
      return {
        pessoas: chk(pes).map(mapPessoaOut),
        rh: chk(rh).map(r => ({
          NOME: r.nome, CPF: r.cpf || "", PIS: r.pis || "",
          DATA_NASCIMENTO: iso(r.data_nascimento), DATA_ADMISSAO: iso(r.data_admissao),
          SALARIO: r.salario ?? "", TIPO_CONTRATO: r.tipo_contrato || "", TELEFONE: r.telefone || "", OBS: r.obs || "",
        })),
      };
    }
    if (acao === "salvarRH") {
      const [nome, d] = args;
      const sal = d.SALARIO ? Number(String(d.SALARIO).replace(/\./g, "").replace(",", ".")) : null;
      const row = {
        nome, cpf: txt(d.CPF), pis: txt(d.PIS), data_nascimento: txt(d.DATA_NASCIMENTO),
        data_admissao: txt(d.DATA_ADMISSAO), salario: isNaN(sal) ? null : sal,
        tipo_contrato: txt(d.TIPO_CONTRATO), telefone: txt(d.TELEFONE), obs: txt(d.OBS),
      };
      const r = chk(await sb.from("rh_pessoas").upsert(row, { onConflict: "nome" }).select().single());
      return {
        NOME: r.nome, CPF: r.cpf || "", PIS: r.pis || "",
        DATA_NASCIMENTO: iso(r.data_nascimento), DATA_ADMISSAO: iso(r.data_admissao),
        SALARIO: r.salario ?? "", TIPO_CONTRATO: r.tipo_contrato || "", TELEFONE: r.telefone || "", OBS: r.obs || "",
      };
    }

    // --- RH: dados das empresas e empreiteiros (tabela rh_empresas, chave = nome da empresa em listas) ---
    const mapEmpRH = r => ({ NOME: r.nome, TIPO: r.tipo || "EMPRESA", DOCUMENTO: r.documento || "", RAZAO_SOCIAL: r.razao_social || "", ENDERECO: r.endereco || "",
      CIDADE_UF: r.cidade_uf || "", TELEFONE: r.telefone || "", CONTATO: r.contato || "", EMAIL: r.email || "", OBS: r.observacao || "", LOGO: r.logo || "" });
    const semTabelaEmp = e => e && (e.code === "PGRST205" || e.code === "42P01");
    if (acao === "getEmpresasRH") {
      const res = await sb.from("rh_empresas").select("*");
      if (semTabelaEmp(res.error)) return { faltaTabela: true, linhas: [] };
      return { faltaTabela: false, linhas: chk(res).map(mapEmpRH) };
    }
    if (acao === "salvarEmpresaRH") {
      const [nome, d] = args;
      const row = { nome: txt(nome), tipo: d.TIPO === "EMPREITEIRO" ? "EMPREITEIRO" : "EMPRESA", documento: txt(String(d.DOCUMENTO || "").replace(/\D/g, "")),
        razao_social: txt(d.RAZAO_SOCIAL), endereco: txt(d.ENDERECO), cidade_uf: txt(d.CIDADE_UF), telefone: txt(d.TELEFONE), contato: txt(d.CONTATO),
        email: txt(d.EMAIL), observacao: txt(d.OBS), atualizado_em: new Date().toISOString(), ...(d.LOGO === undefined ? {} : { logo: d.LOGO || null }) };
      if (!row.nome) throw err("Informe a empresa.");
      const res = await sb.from("rh_empresas").upsert(row, { onConflict: "nome" }).select().single();
      if (semTabelaEmp(res.error)) throw err("Dados de empresa ainda não ativados no servidor: rode supabase/rh_empresas.sql no Supabase.");
      if (res.error?.code === "PGRST204") throw err("Logomarca ainda não ativada no servidor: rode supabase/administrativo.sql no Supabase.");
      await registrarLog("Administração", "salvarEmpresaRH", `atualizou os dados da empresa ${row.nome}`);
      return mapEmpRH(chk(res));
    }
    // incluir (de vazio), renomear ou excluir (para vazio) um nome da coluna Empresa de Pessoas, tudo de uma vez no servidor: supabase/administrativo.sql
    if (acao === "salvarNomeEmpresa") {
      const [de, para, tipo] = args;
      const res = await sb.rpc("salvar_nome_empresa", { p_de: txt(de), p_para: txt(para), p_tipo: tipo || null });
      if (res.error && ["PGRST202", "42883"].includes(res.error.code)) throw err("Cadastro de empresas ainda não atualizado no servidor: rode supabase/administrativo.sql no Supabase.");
      chk(res);
      await registrarLog("Administração", "salvarNomeEmpresa", !de ? `incluiu a empresa ${para}` : !para ? `excluiu a empresa ${de}` : `renomeou a empresa ${de} para ${para}`);
      return true;
    }

    // --- Empresas do grupo (Administração › Cadastro): supabase/empresas_grupo.sql; nome, logo e situação ficam em empresas ---
    if (acao === "getEmpresasGrupo") {
      const [emp, det] = await Promise.all([sb.from("empresas").select("id,nome,ativa").eq("tipo", "GRUPO").order("nome").then(chk), sb.from("empresas_grupo").select("*")]);
      const falta = semTabelaEmp(det.error), por = falta ? {} : Object.fromEntries(chk(det).map(r => [r.empresa_id, r]));
      return { faltaTabela: !!falta, linhas: emp.map(e => {
        const r = por[e.id] || {};
        return { ID: e.id, NOME: e.nome || "", ATIVA: e.ativa === false ? "NÃO" : "SIM", SIGLA: r.sigla || "", CNPJ: r.cnpj || "", RAZAO_SOCIAL: r.razao_social || "", IE: r.ie || "", IM: r.im || "", ENDERECO: r.endereco || "",
          CIDADE_UF: r.cidade_uf || "", TELEFONE: r.telefone || "", EMAIL: r.email || "", SITE: r.site || "", RESP_LEGAL: r.resp_legal || "", RESP_TECNICO: r.resp_tecnico || "", CREA: r.crea || "", SINDICATO: r.sindicato || "",
          CONVENCAO_ATE: iso(r.convencao_ate) || "", BAIXADA_CADA: r.baixada_cada || "", BAIXADA_DIAS: r.baixada_dias || "", PESSOAS: r.nome_pessoas || "" };
      }) };
    }
    if (acao === "salvarEmpresaGrupo") {
      const [d] = args, p = Object.fromEntries(Object.entries(d).map(([k, v]) => [k.toLowerCase(), v]));
      const res = await sb.rpc("salvar_empresa_grupo", { p });
      if (res.error && ["PGRST202", "42883"].includes(res.error.code)) throw err("Empresas do grupo ainda não ativadas no servidor: rode supabase/empresas_grupo.sql no Supabase.");
      const id = chk(res);
      if (d.SITE !== undefined) chk(await sb.rpc("salvar_empresa_grupo_site", { p_id: id, p_site: d.SITE || "" }));
      await registrarLog("Administração", "salvarEmpresaGrupo", `salvou a empresa do grupo ${d.NOME}`);
      return id;
    }

    // --- Alojamentos e casas (Administração › Alojamentos): supabase/alojamentos.sql. Nos registros de atividade não vai o nome do morador ---
    const chkAloj = res => { if (res.error && ["PGRST205", "42P01"].includes(res.error.code)) throw err("Alojamentos ainda não ativados no servidor: rode supabase/alojamentos.sql no Supabase."); return chk(res); };
    const todasAloj = async q => { const r = []; for (let off = 0; ; off += 1000) { const l = chkAloj(await q().range(off, off + 999)); r.push(...l); if (l.length < 1000) return r; } };
    if (acao === "getAlojamentos") {
      const [u, e, m] = await Promise.all([sb.from("aloj_unidades").select("*").order("codigo").then(chkAloj),
        todasAloj(() => sb.from("aloj_estadias").select("*").order("entrada", { ascending: false }).order("id", { ascending: false })),
        todasAloj(() => sb.from("aloj_manutencoes").select("*").order("data", { ascending: false }).order("id", { ascending: false }))]);
      return { unidades: u.map(x => ({ codigo: x.codigo, tipo: x.tipo || "", endereco: x.endereco || "", capacidade: x.capacidade || null, area: x.area == null ? null : Number(x.area), observacao: x.observacao || "", ativa: x.ativa !== false, itens: x.itens || {} })),
        estadias: e.map(x => ({ id: x.id, codigo: x.codigo, nome: x.nome, entrada: iso(x.entrada), saida: iso(x.saida) || "", observacao: x.observacao || "", por: x.criado_por || "" })),
        manutencoes: m.map(x => ({ id: x.id, codigo: x.codigo, tipo: x.tipo, data: iso(x.data), situacao: x.situacao, descricao: x.descricao || "", por: x.criado_por || "" })) };
    }
    if (acao === "salvarAlojUnidade") { // [código antigo ou "" para nova, dados]
      const [antigo, d] = args, row = { codigo: String(d.codigo || "").trim().toUpperCase(), tipo: d.tipo || null, endereco: txt(d.endereco), capacidade: d.capacidade || null, area: d.area || null,
        observacao: txt(d.observacao), ativa: d.ativa !== false, ...(d.itens ? { itens: d.itens } : {}), atualizado_em: new Date().toISOString() };
      if (!row.codigo) throw err("Informe o código.");
      const res = antigo ? await sb.from("aloj_unidades").update(row).eq("codigo", antigo).select() : await sb.from("aloj_unidades").insert(row).select();
      if (res.error?.code === "23505") throw err("Já existe uma unidade com o código " + row.codigo + ".");
      if (!chkAloj(res).length) throw err("Unidade não encontrada. Atualize a tela.");
      await registrarLog("Administração", acao, (antigo ? "atualizou" : "cadastrou") + " o alojamento " + row.codigo); return true;
    }
    if (acao === "excluirAlojUnidade") {
      const res = await sb.from("aloj_unidades").delete().eq("codigo", args[0]);
      if (res.error?.code === "23503") throw err("Esta unidade tem histórico de moradores ou manutenção: desmarque \"Em uso\" em vez de excluir.");
      chkAloj(res); await registrarLog("Administração", acao, "excluiu o alojamento " + args[0]); return true;
    }
    if (acao === "salvarAlojEstadia" || acao === "salvarAlojManutencao") { // [dados com id para alterar, sem id para incluir]
      const [d] = args, tab = acao === "salvarAlojEstadia" ? "aloj_estadias" : "aloj_manutencoes";
      const row = tab === "aloj_estadias" ? { codigo: d.codigo, nome: String(d.nome || "").trim().replace(/\s+/g, " ").toUpperCase(), entrada: d.entrada, saida: d.saida || null, observacao: txt(d.observacao) }
        : { codigo: d.codigo, tipo: d.tipo, data: d.data, situacao: d.situacao, descricao: txt(d.descricao) };
      chkAloj(d.id ? await sb.from(tab).update(row).eq("id", d.id) : await sb.from(tab).insert(row));
      await registrarLog("Administração", acao, (tab === "aloj_estadias" ? "atualizou os moradores" : "registrou manutenção") + " do alojamento " + d.codigo); return true;
    }
    if (acao === "excluirAlojEstadia" || acao === "excluirAlojManutencao") {
      chkAloj(await sb.from(acao === "excluirAlojEstadia" ? "aloj_estadias" : "aloj_manutencoes").delete().eq("id", args[0]));
      await registrarLog("Administração", acao, "excluiu um registro de alojamento"); return true;
    }

    // --- Férias e baixada (Administração): supabase/ferias.sql ---
    const semFerias = e => e && ["PGRST205", "PGRST202", "42P01"].includes(e.code);
    const chkFerias = res => { if (semFerias(res.error)) throw err("Férias e baixada ainda não ativadas no servidor: rode supabase/ferias.sql no Supabase."); return chk(res); };
    const mapFerias = r => ({ id: r.id, nome: r.nome, tipo: r.tipo, inicio: iso(r.inicio), dias: r.dias, abono: r.abono || 0, periodo: iso(r.periodo) || "", avisoEm: iso(r.aviso_em) || "", pagoEm: iso(r.pago_em) || "", por: r.criado_por || "" });
    const mapFeriasPessoa = r => ({ contarDesde: iso(r.contar_desde) || "", faltas: r.faltas || {}, baixada: !!r.baixada, baixadaCada: r.baixada_cada || null, baixadaDias: r.baixada_dias || null });
    if (acao === "getFerias") {
      const [situacoes] = args; // nomes das situações do Apontamento que interessam (férias, baixada e falta)
      const lista = "(" + situacoes.map(s => '"' + s.replace(/["\\]/g, "\\$&") + '"').join(",") + ")";
      const tudo = async q => { const r = []; for (let off = 0; ; off += 1000) { const l = chkFerias(await q().range(off, off + 999)); r.push(...l); if (l.length < 1000) return r; } };
      const [regra, extras, registros, pessoas, rh, primeiro, dias] = await Promise.all([
        sb.from("ferias_regra").select("*").then(chkFerias), sb.from("ferias_pessoas").select("*").then(chkFerias), tudo(() => sb.from("ferias_registros").select("*").order("id")),
        sb.from("pessoas").select("nome,equipe,funcao,empresa,tc,ativo").order("nome").then(chk), sb.from("rh_pessoas").select("nome,data_admissao").then(chk),
        sb.from("apontamentos").select("data").order("data").limit(1).then(chk),
        situacoes.length ? tudo(() => sb.from("apontamentos").select("nome,data,manha,tarde").or("manha.in." + lista + ",tarde.in." + lista).order("data").order("nome")) : [],
      ]);
      return { regra: { cada: regra[0]?.baixada_cada || null, dias: regra[0]?.baixada_dias || null }, extras: Object.fromEntries(extras.map(r => [r.nome, mapFeriasPessoa(r)])), registros: registros.map(mapFerias),
        pessoas: pessoas.map(p => ({ nome: p.nome, equipe: p.equipe || "", funcao: p.funcao || "", empresa: p.empresa || "", tc: p.tc || "", ativo: p.ativo !== false })),
        admissao: Object.fromEntries(rh.map(r => [r.nome, iso(r.data_admissao) || ""])), apontaDesde: primeiro[0] ? iso(primeiro[0].data) : "", dias: dias.map(d => ({ ...d, data: iso(d.data) })) };
    }
    // nos registros de atividade não vai o nome da pessoa: outros perfis leem essa lista
    if (acao === "salvarFeriasRegra") {
      const [cada, dias] = args;
      chkFerias(await sb.from("ferias_regra").upsert({ id: 1, baixada_cada: cada, baixada_dias: dias }, { onConflict: "id" }));
      await registrarLog("Administração", acao, "alterou a regra da baixada"); return true;
    }
    if (acao === "salvarFeriasPessoas") { // [{ nome, ...extra }]
      const linhas = args[0].map(p => ({ nome: p.nome, contar_desde: p.contarDesde || null, faltas: p.faltas || {}, baixada: !!p.baixada, baixada_cada: p.baixadaCada || null, baixada_dias: p.baixadaDias || null }));
      chkFerias(await sb.from("ferias_pessoas").upsert(linhas, { onConflict: "nome" }));
      await registrarLog("Administração", acao, `atualizou o controle de férias de ${linhas.length} pessoa(s)`); return true;
    }
    // --- Férias › Controle da folha (supabase/ferias_folha.sql): uma linha por período aquisitivo; no registro de atividade não vai o nome ---
    const chkFolha = res => { if (res.error && ["PGRST205", "42P01"].includes(res.error.code)) throw err("Controle da folha ainda não ativado no servidor: rode supabase/ferias_folha.sql no Supabase."); return chk(res); };
    if (acao === "getFeriasFolha") {
      const r = []; for (let off = 0; ; off += 1000) { const l = chkFolha(await sb.from("ferias_folha").select("*").order("id").range(off, off + 999)); r.push(...l); if (l.length < 1000) break; }
      return r.map(x => ({ id: x.id, empresa: x.empresa, matricula: x.matricula || "", nome: x.nome, nomeFolha: x.nome_folha, admissao: iso(x.admissao), aqInicio: iso(x.aq_inicio), aqFim: iso(x.aq_fim),
        direito: num(x.direito), gozados: num(x.gozados) || 0, restantes: num(x.restantes) || 0, faltas: x.faltas || 0, limite: iso(x.limite), mes: iso(x.mes), inicio: iso(x.inicio), fim: iso(x.fim),
        status: x.status || "", abono: x.abono == null ? null : !!x.abono, obs: x.obs || "", ativo: x.ativo !== false, por: x.atualizado_por || "", em: x.atualizado_em || "" }));
    }
    if (acao === "salvarFeriasFolha") { // [[linhas]]: sem id = nova, com id = atualiza
      const linha = d => ({ empresa: String(d.empresa || "").trim().toUpperCase(), matricula: txt(d.matricula) || null, nome: String(d.nome || "").trim(), nome_folha: String(d.nomeFolha || d.nome || "").trim(),
        admissao: d.admissao || null, aq_inicio: d.aqInicio, aq_fim: d.aqFim, direito: num(d.direito), gozados: num(d.gozados) || 0, restantes: num(d.restantes) || 0, faltas: Math.round(num(d.faltas) || 0),
        limite: d.limite || null, mes: d.mes || null, inicio: d.inicio || null, fim: d.fim || null, status: d.status || null, abono: d.abono == null ? null : !!d.abono, obs: txt(d.obs) || null, ativo: d.ativo !== false });
      const lista = args[0] || [], novas = lista.filter(d => !d.id).map(linha), velhas = lista.filter(d => d.id);
      const ok = res => { if (res.error?.code === "23505") throw err("Já existe um período com esse funcionário e essa data de início."); if (res.error?.code === "23514") throw err("Algum valor está fora do permitido (datas ou dias)."); return chkFolha(res); };
      if (novas.length) ok(await sb.from("ferias_folha").insert(novas));
      for (let i = 0; i < velhas.length; i += 10) await Promise.all(velhas.slice(i, i + 10).map(async d => { if (!ok(await sb.from("ferias_folha").update(linha(d)).eq("id", d.id).select("id")).length) throw err("Período não encontrado. Atualize a tela."); }));
      await registrarLog("Administração", acao, `controle de férias: ${novas.length} período(s) novo(s), ${velhas.length} atualizado(s)`); return true;
    }
    if (acao === "excluirFeriasFolha") {
      chkFolha(await sb.from("ferias_folha").delete().eq("id", args[0]));
      await registrarLog("Administração", acao, "excluiu um período do controle de férias"); return true;
    }

    // --- Segurança do Trabalho: supabase/seguranca.sql (ASOs, treinamentos, documentos e o efetivo só com os dados básicos) ---
    const chkSeg = res => { if (res.error && ["PGRST205", "PGRST202", "42P01", "42883"].includes(res.error.code)) throw err("Módulo Segurança ainda não ativado no servidor: rode supabase/seguranca.sql no Supabase."); return chk(res); };
    const segOk = res => { if (res.error?.code === "23514") throw err("Alguma data está fora do permitido (o vencimento não pode ser antes da realização)."); return chkSeg(res); };
    const ddsLer = async uid => { // sem a tabela ainda (dds.sql não rodou): a Segurança abre do mesmo jeito, só sem DDS
      let q = sb.from("seg_dds").select("uid,data,hora_inicio,hora_fim,local,conduzido_por,tema,resumo,riscos,equipes,presentes,ausentes,tem_foto,atualizado_por,atualizado_em");
      q = uid ? q.eq("uid", uid) : q.gte("data", new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10)).order("data", { ascending: false }).limit(2000);
      const r = await q; if (r.error && ["PGRST205", "42P01"].includes(r.error.code)) return [];
      return chk(r).map(x => ({ uid: x.uid, data: iso(x.data), horaIni: (x.hora_inicio || "").slice(0, 5), horaFim: (x.hora_fim || "").slice(0, 5), local: x.local || "", conduzidoPor: x.conduzido_por, tema: x.tema,
        resumo: x.resumo || "", riscos: x.riscos || "", equipes: x.equipes || [], presentes: x.presentes || [], ausentes: x.ausentes || [], temFoto: !!x.tem_foto, por: x.atualizado_por || "", em: x.atualizado_em || "" }));
    };
    const segTudo = async (tabela, ordem) => { const r = []; for (let off = 0; ; off += 1000) { const l = chkSeg(await sb.from(tabela).select("*").order(ordem).range(off, off + 999)); r.push(...l); if (l.length < 1000) break; } return r; };
    if (acao === "getSeguranca") {
      const [reg, docs, efe, ctl, epi, dds] = await Promise.all([segTudo("seg_registros", "id"), segTudo("seg_documentos", "id"), sb.rpc("seg_efetivo").then(chkSeg), segTudo("seg_controles", "id"), segTudo("seg_epis", "id"), ddsLer()]);
      return {
        registros: reg.map(x => ({ id: x.id, tipo: x.tipo, nome: x.nome, item: x.item, realizado: iso(x.realizado), vencimento: iso(x.vencimento), agendado: iso(x.agendado), obs: x.obs || "", por: x.atualizado_por || "", em: x.atualizado_em || "" })),
        documentos: docs.map(x => ({ id: x.id, documento: x.documento, empresa: x.empresa || "", emissao: iso(x.emissao), validade: iso(x.validade), responsavel: x.responsavel || "", obs: x.obs || "", por: x.atualizado_por || "", em: x.atualizado_em || "" })),
        controles: ctl.map(x => ({ id: x.id, item: x.item, categoria: x.categoria || "", identificacao: x.identificacao || "", local: x.local || "", ultima: iso(x.ultima), periodicidade: x.periodicidade || null,
          vencimento: iso(x.vencimento), aviso: x.aviso || 30, responsavel: x.responsavel || "", obs: x.obs || "", por: x.atualizado_por || "", em: x.atualizado_em || "" })),
        epis: epi.map(x => ({ id: x.id, nome: x.nome, epi: x.epi, ca: x.ca || "", caValidade: iso(x.ca_validade), quantidade: x.quantidade || 1, entregue: iso(x.entregue), troca: iso(x.troca),
          devolvido: iso(x.devolvido), motivo: x.motivo || "", obs: x.obs || "", por: x.atualizado_por || "", em: x.atualizado_em || "" })),
        dds,
        efetivo: efe.map(x => ({ nome: x.nome, funcao: x.funcao || "", empresa: x.empresa || "", equipe: x.equipe || "", tc: x.tc || "", ativo: x.ativo !== false, desligadoEm: iso(x.desligado_em), nascimento: iso(x.data_nascimento), admissao: iso(x.data_admissao) })),
      };
    }
    // DDS: supabase/dds.sql. Lista dos últimos 400 dias sem a foto (a foto vem só quando abre o DDS)
    if (acao === "getDdsFoto") return chk(await sb.from("seg_dds").select("foto").eq("uid", args[0]).maybeSingle())?.foto || "";
    if (acao === "getDds") return (await ddsLer(args[0]))[0] || null; // o modo sem internet confere se alguém mudou o mesmo DDS
    if (acao === "salvarDds") {
      const d = args[0], lista = v => [...new Set((v || []).map(x => String(x).trim()).filter(Boolean))];
      const linha = { uid: d.uid, data: d.data, hora_inicio: d.horaIni || null, hora_fim: d.horaIni && d.horaFim ? d.horaFim : null, local: txt(d.local) || null, conduzido_por: String(d.conduzidoPor || "").trim(),
        tema: String(d.tema || "").trim(), resumo: txt(d.resumo) || null, riscos: txt(d.riscos) || null, equipes: lista(d.equipes), presentes: lista(d.presentes), ausentes: lista(d.ausentes) };
      if (d.foto !== undefined) linha.foto = d.foto || null; // undefined: não mexe na foto que já está lá
      if (!/^[0-9a-f-]{36}$/i.test(String(linha.uid))) throw err("DDS sem código. Atualize a tela e tente de novo.");
      segOk(await sb.from("seg_dds").upsert(linha, { onConflict: "uid" }));
      await registrarLog("Segurança", acao, `registrou o DDS de ${String(d.data).split("-").reverse().join("/")} (${linha.tema})`); return true;
    }
    if (acao === "excluirDds") {
      chkSeg(await sb.from("seg_dds").delete().eq("uid", args[0]));
      await registrarLog("Segurança", acao, "excluiu um DDS"); return true;
    }
    if (acao === "salvarSegRegistro") { // sem id = novo, com id = atualiza
      const d = args[0], linha = { tipo: d.tipo, nome: String(d.nome || "").trim(), item: String(d.item || "").trim(), realizado: d.realizado || null, vencimento: d.vencimento || null, agendado: d.agendado || null, obs: txt(d.obs) || null };
      if (d.id) { if (!segOk(await sb.from("seg_registros").update(linha).eq("id", d.id).select("id")).length) throw err("Registro não encontrado. Atualize a tela."); }
      else segOk(await sb.from("seg_registros").insert(linha));
      await registrarLog("Segurança", acao, `${d.id ? "atualizou" : "lançou"} ${d.tipo === "ASO" ? "um ASO" : "um treinamento"}`); return true;
    }
    if (acao === "salvarSegAgenda") { // [[{id, agendado, obs, vencimento?}]] muda só esses campos; sem id = primeiro exame ou treinamento da pessoa
      const l = args[0] || [], novos = l.filter(d => !d.id).map(d => ({ tipo: d.tipo, nome: String(d.nome || "").trim(), item: String(d.item || "").trim(), realizado: null, vencimento: d.vencimento, agendado: d.agendado, obs: txt(d.obs) || null }));
      const feitos = await Promise.all(l.filter(d => d.id).map(d => sb.from("seg_registros").update({ agendado: d.agendado || null, obs: txt(d.obs) || null, ...(d.vencimento ? { vencimento: d.vencimento } : {}) }).eq("id", d.id).select("id")));
      if (feitos.some(r => !segOk(r).length)) throw err("Algum registro não foi encontrado. Atualize a tela e agende de novo.");
      if (novos.length) segOk(await sb.from("seg_registros").insert(novos));
      await registrarLog("Segurança", acao, `mudou a data marcada de ${l.length} exame(s) ou treinamento(s)`); return true;
    }
    if (acao === "importarSegRegistros") { // [[registros novos]]: só insere; quem chama já tirou os que existem
      const l = (args[0] || []).map(d => ({ tipo: d.tipo, nome: String(d.nome || "").trim(), item: String(d.item || "").trim(), realizado: d.realizado || null, vencimento: d.vencimento || null, agendado: d.agendado || null, obs: txt(d.obs) || null }));
      for (let i = 0; i < l.length; i += 500) segOk(await sb.from("seg_registros").insert(l.slice(i, i + 500)));
      await registrarLog("Segurança", acao, `importou ${l.length} ASO(s) e treinamento(s) da planilha`); return true;
    }
    if (acao === "excluirSegRegistro") {
      chkSeg(await sb.from("seg_registros").delete().eq("id", args[0]));
      await registrarLog("Segurança", acao, "excluiu um ASO ou treinamento"); return true;
    }
    if (acao === "salvarSegDocumento") {
      const d = args[0], linha = { documento: String(d.documento || "").trim(), empresa: txt(d.empresa) || null, emissao: d.emissao || null, validade: d.validade || null, responsavel: txt(d.responsavel) || null, obs: txt(d.obs) || null };
      if (d.id) { if (!segOk(await sb.from("seg_documentos").update(linha).eq("id", d.id).select("id")).length) throw err("Documento não encontrado. Atualize a tela."); }
      else segOk(await sb.from("seg_documentos").insert(linha));
      await registrarLog("Segurança", acao, `${d.id ? "atualizou" : "cadastrou"} o documento ${linha.documento}`); return true;
    }
    // equipamentos/controles e EPIs: mesmo jeito dos documentos (sem id = novo)
    const segGrava = async (tabela, d, linha, nome) => {
      if (d.id) { if (!segOk(await sb.from(tabela).update(linha).eq("id", d.id).select("id")).length) throw err(nome + " não encontrado. Atualize a tela."); }
      else segOk(await sb.from(tabela).insert(linha));
    };
    if (acao === "salvarSegControle") {
      const d = args[0], linha = { item: String(d.item || "").trim(), categoria: txt(d.categoria) || null, identificacao: txt(d.identificacao) || null, local: txt(d.local) || null, ultima: d.ultima || null,
        periodicidade: +d.periodicidade || null, vencimento: d.vencimento || null, aviso: +d.aviso || 30, responsavel: txt(d.responsavel) || null, obs: txt(d.obs) || null };
      await segGrava("seg_controles", d, linha, "Controle");
      await registrarLog("Segurança", acao, `${d.id ? "atualizou" : "lançou"} o controle ${linha.item}`); return true;
    }
    if (acao === "salvarSegEpi") {
      const d = args[0], linha = { nome: String(d.nome || "").trim(), epi: String(d.epi || "").trim(), ca: txt(d.ca) || null, ca_validade: d.caValidade || null, quantidade: +d.quantidade || 1,
        entregue: d.entregue, troca: d.troca || null, devolvido: d.devolvido || null, motivo: txt(d.motivo) || null, obs: txt(d.obs) || null };
      await segGrava("seg_epis", d, linha, "Entrega");
      await registrarLog("Segurança", acao, `${d.id ? "atualizou uma entrega" : "entregou"} de EPI (${linha.epi})`); return true;
    }
    if (acao === "excluirSegControle" || acao === "excluirSegEpi") {
      chkSeg(await sb.from(acao === "excluirSegEpi" ? "seg_epis" : "seg_controles").delete().eq("id", args[0]));
      await registrarLog("Segurança", acao, acao === "excluirSegEpi" ? "excluiu uma entrega de EPI" : "excluiu um controle"); return true;
    }
    if (acao === "excluirSegDocumento") {
      chkSeg(await sb.from("seg_documentos").delete().eq("id", args[0]));
      await registrarLog("Segurança", acao, "excluiu um documento"); return true;
    }
    // --- Medições e pleitos das obras: supabase/medicoes.sql ---
    const medFalta = e => e && ["PGRST205", "PGRST202", "42P01", "42883"].includes(e.code);
    const chkMed = res => {
      const c = res.error?.code;
      if (medFalta(res.error)) throw err("Medições e pleitos ainda não ativados no servidor: rode supabase/medicoes.sql no Supabase.");
      if (c === "23505") throw err("Já existe uma medição com esse número nesta obra.");
      if (c === "23514") throw err("Confira os valores: a glosa e o desconto do adiantamento não podem passar do valor medido, as porcentagens das etapas somam no máximo 100 e as datas não podem vir antes do fato.");
      if (c === "42501") throw err("Só o Comercial (ADMIN) e a Engenharia lançam medições e pleitos.");
      return chk(res);
    };
    const nOu = v => (v === "" || v == null ? null : Number(v));
    const dOu = v => (v ? String(v).slice(0, 10) : null);
    const medOut = r => ({ id: r.id, obra: r.obra, numero: r.numero, tipo: r.tipo, setor: r.setor, periodoIni: iso(r.periodo_ini), corte: iso(r.corte), descricao: r.descricao || "",
      m3: nOu(r.quantidade_m3), bruto: Number(r.valor_bruto), glosa: Number(r.glosa || 0), glosaMotivo: r.glosa_motivo || "", retencao: Number(r.retencao_pct || 0), amortizacao: Number(r.amortizacao || 0),
      liquido: Number(r.valor_liquido), status: r.status, enviadaEm: iso(r.enviada_em), aprovadaEm: iso(r.aprovada_em), nf: r.nf || "", pagPrevisto: iso(r.pagamento_previsto), pagoEm: iso(r.pago_em),
      obs: r.obs || "", por: r.atualizado_por || "", em: r.atualizado_em || "" });
    const pleOut = r => ({ id: r.id, obra: r.obra, titulo: r.titulo, motivo: r.motivo, setor: r.setor, fatoEm: iso(r.fato_em), notificarAte: iso(r.notificar_ate), notificadoEm: iso(r.notificado_em),
      valorPleiteado: Number(r.valor_pleiteado || 0), diasPleiteados: Number(r.dias_pleiteados || 0), valorAprovado: nOu(r.valor_aprovado), diasAprovados: nOu(r.dias_aprovados), status: r.status,
      aditivo: r.aditivo || "", rdoDatas: (r.rdo_datas || []).map(iso), descricao: r.descricao || "", provas: r.provas || "", por: r.atualizado_por || "", em: r.atualizado_em || "" });
    const ctrOut = r => ({ obra: r.obra, valor: nOu(r.valor_contrato), valorM3: nOu(r.valor_m3), retencao: Number(r.retencao_pct || 0), adiantamento: Number(r.adiantamento || 0),
      pctFab: Number(r.pct_fabricacao || 0), pctEnt: Number(r.pct_entrega || 0), pctMont: Number(r.pct_montagem || 0), prazoNotif: Number(r.prazo_notificacao || 15), obs: r.obs || "" });
    if (acao === "getMedicoes") {
      const [m, p, c, pr] = await Promise.all([sb.from("obra_medicoes").select("*").order("obra").order("numero"), sb.from("obra_pleitos").select("*").order("fato_em", { ascending: false }),
        sb.from("obra_contratos").select("*"), sb.rpc("med_contratos")]);
      if ([m, p, c, pr].some(x => medFalta(x.error))) return { faltaTabela: true, medicoes: [], pleitos: [], contratos: [], propostas: [] };
      return { faltaTabela: false, medicoes: chkMed(m).map(medOut), pleitos: chkMed(p).map(pleOut), contratos: chkMed(c).map(ctrOut),
        propostas: chkMed(pr).map(x => ({ obra: x.obra, cliente: x.cliente || "", valor: nOu(x.valor), volume: nOu(x.volume_m3), valorM3: nOu(x.valor_m3),
          aditivos: (x.aditivos || []).map(a => ({ ref: a.ref || "", titulo: a.titulo || "", valor: nOu(a.valor), abertos: a.abertos || [], aceitaEm: iso(a.aceita_em) })) })) };
    }
    if (acao === "salvarMedicao") {
      const d = args[0], obra = String(d.obra || "").trim().toUpperCase();
      if (!obra) throw err("Escolha a obra.");
      const linha = { obra, numero: Number(d.numero), tipo: d.tipo, setor: d.setor, periodo_ini: dOu(d.periodoIni), corte: dOu(d.corte), descricao: txt(d.descricao), quantidade_m3: nOu(d.m3),
        valor_bruto: Number(d.bruto || 0), glosa: Number(d.glosa || 0), glosa_motivo: txt(d.glosaMotivo), retencao_pct: Number(d.retencao || 0), amortizacao: Number(d.amortizacao || 0),
        status: d.status || "RASCUNHO", enviada_em: dOu(d.enviadaEm), aprovada_em: dOu(d.aprovadaEm), nf: txt(d.nf), pagamento_previsto: dOu(d.pagPrevisto), pago_em: dOu(d.pagoEm), obs: txt(d.obs) };
      const r = d.id ? chkMed(await sb.from("obra_medicoes").update(linha).eq("id", d.id).select().single()) : chkMed(await sb.from("obra_medicoes").insert(linha).select().single());
      await registrarLog("Medições", acao, `${d.id ? "atualizou" : "lançou"} a medição nº ${r.numero} da obra ${obra}`); return medOut(r);
    }
    if (acao === "salvarPleito") {
      const d = args[0], obra = String(d.obra || "").trim().toUpperCase();
      if (!obra) throw err("Escolha a obra.");
      const linha = { obra, titulo: String(d.titulo || "").trim(), motivo: d.motivo, setor: d.setor, fato_em: dOu(d.fatoEm), notificar_ate: dOu(d.notificarAte), notificado_em: dOu(d.notificadoEm),
        valor_pleiteado: Number(d.valorPleiteado || 0), dias_pleiteados: Number(d.diasPleiteados || 0), valor_aprovado: nOu(d.valorAprovado), dias_aprovados: nOu(d.diasAprovados),
        status: d.status || "ELABORACAO", aditivo: txt(d.aditivo), rdo_datas: (d.rdoDatas || []).filter(Boolean), descricao: txt(d.descricao), provas: txt(d.provas) };
      const r = d.id ? chkMed(await sb.from("obra_pleitos").update(linha).eq("id", d.id).select().single()) : chkMed(await sb.from("obra_pleitos").insert(linha).select().single());
      await registrarLog("Medições", acao, `${d.id ? "atualizou" : "abriu"} o pleito "${r.titulo}" da obra ${obra}`); return pleOut(r);
    }
    if (acao === "salvarMedContrato") {
      const d = args[0], obra = String(d.obra || "").trim().toUpperCase();
      if (!obra) throw err("Escolha a obra.");
      const linha = { obra, valor_contrato: nOu(d.valor), valor_m3: nOu(d.valorM3), retencao_pct: Number(d.retencao || 0), adiantamento: Number(d.adiantamento || 0),
        pct_fabricacao: Number(d.pctFab || 0), pct_entrega: Number(d.pctEnt || 0), pct_montagem: Number(d.pctMont || 0), prazo_notificacao: Number(d.prazoNotif || 15), obs: txt(d.obs) };
      const r = chkMed(await sb.from("obra_contratos").upsert(linha, { onConflict: "obra" }).select().single());
      await registrarLog("Medições", acao, `atualizou os dados do contrato da obra ${obra}`); return ctrOut(r);
    }
    if (acao === "excluirMedicao" || acao === "excluirPleito") {
      const med = acao === "excluirMedicao";
      if (!chkMed(await sb.from(med ? "obra_medicoes" : "obra_pleitos").delete().eq("id", args[0]).select("id")).length) throw err("Não encontrado. Atualize a tela.");
      await registrarLog("Medições", acao, med ? "excluiu uma medição" : "excluiu um pleito"); return true;
    }

    // --- Financeiro, etapa 1: fornecedores e tabela de preços (supabase/financeiro.sql); só ADMIN, FINANCEIRO e ADMINISTRATIVO ---
    const finFalta = e => e && ["PGRST205", "PGRST202", "42P01", "42883"].includes(e.code);
    const chkFin = res => {
      const c = res.error?.code;
      if (finFalta(res.error)) throw err("Financeiro ainda não ativado no servidor: rode supabase/financeiro.sql no Supabase.");
      if (c === "23505") throw err(res.error.message.includes("fin_precos") ? "Este produto já tem um preço com essa data. Edite o preço desse dia." : "Já existe um fornecedor com esse nome.");
      if (c === "23514") throw err("Confira os valores: ISS até 10%, base do ISS de 1% a 100%, INSS até 20% e nada negativo.");
      if (c === "42501") throw err("Só o Financeiro, o Administrativo e o administrador mexem nos fornecedores.");
      if (c === "23503") throw err("Este fornecedor já tem caminhões lançados no Concreto. Em vez de excluir, desmarque \"Fornecedor ativo\".");
      return chk(res);
    };
    const fornOut = r => ({ id: r.id, nome: r.nome, razao: r.razao_social || "", cnpj: r.cnpj || "", contato: r.contato || "", categoria: r.categoria, issPct: Number(r.iss_pct), issBasePct: Number(r.iss_base_pct),
      inssPct: Number(r.inss_pct), descFreteM3: Number(r.desc_frete_m3), ativo: r.ativo !== false, obs: r.obs || "", por: r.atualizado_por || "", em: r.atualizado_em || "" });
    const precoOut = r => ({ id: r.id, fornecedorId: r.fornecedor_id, produto: r.produto, codigo: r.codigo || "", unidade: r.unidade, preco: Number(r.preco), vigencia: iso(r.vigencia), obs: r.obs || "", por: r.atualizado_por || "", em: r.atualizado_em || "" });
    if (acao === "getFinanceiro") {
      const [f, p] = await Promise.all([sb.from("fin_fornecedores").select("*").order("nome"), sb.from("fin_precos").select("*").order("produto").order("vigencia")]);
      if ([f, p].some(x => finFalta(x.error))) return { faltaTabela: true, fornecedores: [], precos: [] };
      return { faltaTabela: false, fornecedores: chkFin(f).map(fornOut), precos: chkFin(p).map(precoOut) };
    }
    if (acao === "salvarFinFornecedor") {
      const d = args[0], nome = String(d.nome || "").trim().replace(/\s+/g, " ").toUpperCase(), cnpj = String(d.cnpj || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (nome.length < 2) throw err("Digite o nome do fornecedor.");
      if (cnpj && !egCnpjValido(cnpj)) throw err("CNPJ inválido. Confira os números.");
      const linha = { nome, razao_social: txt(d.razao), cnpj: cnpj || null, contato: txt(d.contato), categoria: d.categoria || "CONCRETO", iss_pct: Number(d.issPct || 0), iss_base_pct: Number(d.issBasePct || 100),
        inss_pct: Number(d.inssPct || 0), desc_frete_m3: Number(d.descFreteM3 || 0), ativo: d.ativo !== false, obs: txt(d.obs) };
      const r = d.id ? chkFin(await sb.from("fin_fornecedores").update(linha).eq("id", d.id).select().single()) : chkFin(await sb.from("fin_fornecedores").insert(linha).select().single());
      await registrarLog("Financeiro", acao, `${d.id ? "atualizou" : "cadastrou"} o fornecedor ${nome}`); return fornOut(r);
    }
    if (acao === "salvarFinPreco") {
      const d = args[0], produto = String(d.produto || "").trim().replace(/\s+/g, " ").toUpperCase(), preco = Number(d.preco);
      if (!d.fornecedorId) throw err("Escolha o fornecedor.");
      if (produto.length < 3) throw err("Digite o produto ou serviço.");
      if (!(preco >= 0) || d.preco === "" || d.preco == null) throw err("Digite o preço.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.vigencia || ""))) throw err("Escolha a data em que o preço começa a valer.");
      const linha = { fornecedor_id: d.fornecedorId, produto, codigo: txt(String(d.codigo || "").toUpperCase()), unidade: d.unidade || "M3", preco, vigencia: d.vigencia, obs: txt(d.obs) };
      const r = d.id ? chkFin(await sb.from("fin_precos").update(linha).eq("id", d.id).select().single()) : chkFin(await sb.from("fin_precos").insert(linha).select().single());
      await registrarLog("Financeiro", acao, `${d.id ? "corrigiu" : "lançou"} o preço de ${produto} a partir de ${d.vigencia}`); return precoOut(r);
    }
    if (acao === "excluirFinPreco" || acao === "excluirFinFornecedor") {
      const forn = acao === "excluirFinFornecedor";
      if (!chkFin(await sb.from(forn ? "fin_fornecedores" : "fin_precos").delete().eq("id", args[0]).select("id")).length) throw err("Não encontrado. Atualize a tela.");
      await registrarLog("Financeiro", acao, forn ? "excluiu um fornecedor e os preços dele" : "excluiu um preço"); return true;
    }

    // --- Calendário da empresa: supabase/calendario.sql (feriados nacionais são calculados no navegador) ---
    const chkCal = res => { if (res.error && ["PGRST205", "PGRST202", "42P01", "42883"].includes(res.error.code)) throw err("Calendário ainda não ativado no servidor: rode supabase/calendario.sql no Supabase."); if (res.error?.code === "23514") throw err("Confira as datas: o fim não pode ser antes do início."); return chk(res); };
    if (acao === "getCalendario") {
      const [ev, ani, com, med, art] = await Promise.all([sb.from("calendario_eventos").select("*").order("inicio").then(chkCal), sb.rpc("cal_aniversarios").then(chkCal), sb.rpc("cal_comercial").then(chkCal), sb.rpc("med_calendario").then(r => (r.error ? [] : r.data || [])), sb.rpc("obra_doc_calendario").then(r => (r.error ? [] : r.data || []))]); // sem medicoes.sql (ou sem acesso), o calendário segue sem essas datas
      return { eventos: ev.map(x => ({ id: x.id, titulo: x.titulo, tipo: x.tipo, inicio: iso(x.inicio), fim: iso(x.fim), parado: !!x.dia_parado, anual: !!x.anual, horaIni: (x.hora_inicio || "").slice(0, 5), horaFim: (x.hora_fim || "").slice(0, 5), local: x.local || "", obs: x.obs || "", por: x.atualizado_por || "", em: x.atualizado_em || "" })),
        aniversarios: ani.map(x => ({ nome: x.nome, dia: x.dia, mes: x.mes })), obras: [...com, ...med, ...art].map(x => ({ data: iso(x.data), tipo: x.tipo, titulo: x.titulo, obra: x.obra || "" })) };
    }
    if (acao === "salvarEvento") {
      const d = args[0], linha = { titulo: String(d.titulo || "").trim(), tipo: d.tipo || "EVENTO", inicio: d.inicio, fim: d.fim && d.fim !== d.inicio ? d.fim : null, dia_parado: !!d.parado, anual: !!d.anual, hora_inicio: d.horaIni || null, hora_fim: d.horaIni && d.horaFim ? d.horaFim : null, local: txt(d.local) || null, obs: txt(d.obs) || null };
      if (d.id) { if (!chkCal(await sb.from("calendario_eventos").update(linha).eq("id", d.id).select("id")).length) throw err("Evento não encontrado. Atualize a tela."); }
      else chkCal(await sb.from("calendario_eventos").insert(linha));
      await registrarLog("Calendário", acao, `${d.id ? "atualizou" : "cadastrou"} o evento ${linha.titulo}`); return true;
    }
    if (acao === "excluirEvento") {
      chkCal(await sb.from("calendario_eventos").delete().eq("id", args[0]));
      await registrarLog("Calendário", acao, "excluiu um evento"); return true;
    }
    if (acao === "registrarAusencia") {
      const a = args[0], ferias = a.tipo === "FERIAS";
      const r = chkFerias(await sb.from("ferias_registros").insert({ nome: a.nome, tipo: a.tipo, inicio: a.inicio, dias: a.dias, abono: ferias ? a.abono || 0 : 0, periodo: ferias ? a.periodo : null }).select().single());
      await registrarLog("Administração", acao, ferias ? "registrou férias" : "registrou uma baixada"); return mapFerias(r);
    }
    if (acao === "marcarFerias") { // [id, "aviso_em" | "pago_em", data ou ""]
      const [id, campo, data] = args; if (!["aviso_em", "pago_em"].includes(campo)) throw err("Campo inválido.");
      chkFerias(await sb.from("ferias_registros").update({ [campo]: data || null }).eq("id", id));
      await registrarLog("Administração", acao, campo === "aviso_em" ? "marcou o aviso de férias" : "marcou o pagamento de férias"); return true;
    }
    if (acao === "excluirAusencia") {
      chkFerias(await sb.from("ferias_registros").delete().eq("id", args[0]));
      await registrarLog("Administração", acao, "excluiu um registro de férias ou baixada"); return true;
    }
    if (acao === "passarFerias") { // histórico que ficou com o nome antigo de alguém renomeado no cadastro
      const [de, para] = args;
      chkFerias(await sb.from("ferias_registros").update({ nome: para }).eq("nome", de));
      await registrarLog("Administração", acao, "passou um histórico de férias para o nome atual"); return true;
    }

    // --- Caixa físico (Administração › Caixa): supabase/caixa.sql; comprovantes no Google Drive pela função caixa-drive ---
    const semCaixa = e => e && ["PGRST205", "PGRST202", "42P01", "42883"].includes(e.code);
    const chkCaixa = res => { if (semCaixa(res.error)) throw err("Caixa ainda não ativado no servidor: rode supabase/caixa.sql no Supabase."); return chk(res); };
    const mapCaixa = r => ({ id: r.id, data: iso(r.data), tipo: r.tipo, valor: Number(r.valor), favorecido: r.favorecido, funcionario: !!r.funcionario, obra: r.obra || "", categoria: r.categoria || "", descricao: r.descricao || "",
      comprovante: !!r.comprovante_id, comprovanteTipo: r.comprovante_tipo || "", comprovanteKb: r.comprovante_kb || 0, local: r.comprovante_local || "", localPor: r.comprovante_local_por || "", por: r.criado_por, em: r.criado_em, cancelado: !!r.cancelado_em,
      centro: r.centro_custo || "", veiculo: r.veiculo || "", devolver: !!r.devolver, acertoDe: r.acerto_de || null, acertado: !!r.acertado_em, acertadoPor: r.acertado_por || "", acertoGasto: r.acerto_gasto == null ? null : Number(r.acerto_gasto), acertoObs: r.acerto_obs || "",
      agendaId: r.agenda_id || null, pedidoId: r.pedido_id || null, origem: r.origem || "APP", item: r.item_planilha || null, canceladoPor: r.cancelado_por || "", motivo: r.cancelado_motivo || "" });
    const mapAgenda = r => ({ id: r.id, proxima: iso(r.proxima), repete: r.repete, tipo: r.tipo, valor: Number(r.valor), favorecido: r.favorecido, funcionario: !!r.funcionario, obra: r.obra || "", categoria: r.categoria || "", centro: r.centro_custo || "", veiculo: r.veiculo || "", descricao: r.descricao || "", por: r.criado_por });
    const linhaCaixa = l => ({ data: l.data, tipo: l.tipo, valor: l.valor, favorecido: txt(l.favorecido), funcionario: !!l.funcionario, obra: txt(l.obra), categoria: txt(l.categoria), descricao: txt(l.descricao), centro_custo: txt(l.centro) || null, veiculo: txt(l.veiculo) || null, devolver: !!l.devolver && l.tipo === "SAIDA" });
    if (acao === "possoCaixa") { const { data } = await sb.rpc("caixa_pode"); return data === true; } // sem o SQL rodado: só não mostra o módulo
    if (acao === "getCaixa") {
      const [de, ate] = args, linhas = [];
      const saldo = Number(chkCaixa(await sb.rpc("caixa_saldo")));
      const [ate1, dev, ag, ct] = await Promise.all([sb.rpc("caixa_saldo_ate", { p_ate: ate }), sb.from("caixa_lancamentos").select("*").eq("devolver", true).is("acertado_em", null).is("cancelado_em", null).order("data"),
        sb.from("caixa_agenda").select("*").eq("ativo", true).order("proxima"), sb.from("caixa_contagens").select("*").order("id", { ascending: false }).limit(30)]);
      const extra = { saldoAte: Number(chkCaixa(ate1)), devolver: chkCaixa(dev).map(mapCaixa), agenda: chkCaixa(ag).map(mapAgenda), contagens: chkCaixa(ct).map(c => ({ id: c.id, contado: Number(c.contado), saldo: Number(c.saldo), notas: c.notas || {}, obs: c.obs || "", ajuste: c.ajuste_id, por: c.criado_por, em: c.criado_em })) };
      for (let off = 0; ; off += 1000) { // o servidor entrega no máximo 1000 por vez
        const lote = chkCaixa(await sb.from("caixa_lancamentos").select("*").gte("data", de).lte("data", ate).order("data", { ascending: false }).order("id", { ascending: false }).range(off, off + 999));
        linhas.push(...lote.map(mapCaixa));
        if (lote.length < 1000) return { saldo, linhas, ...extra };
      }
    }
    if (acao === "getCaixaListas") {
      const [pes, obr, cat, vei, forn, cen] = await Promise.all([sb.from("pessoas").select("nome,ativo").order("nome"), sb.from("obras").select("abreviacao,nome,ativa").order("abreviacao"), sb.from("caixa_categorias").select("id,tipo,nome").order("id"),
        sb.from("frota_veiculos").select("id,codigo,placa,descricao,ativo").order("codigo"), sb.from("caixa_lancamentos").select("favorecido").eq("funcionario", false).order("id", { ascending: false }).limit(3000), sb.from("caixa_centros").select("codigo,nome").order("codigo")]);
      return { categorias: chkCaixa(cat), centros: chkCaixa(cen), fornecedores: [...new Set(chkCaixa(forn).map(x => x.favorecido))].sort((a, b) => a.localeCompare(b, "pt-BR")),
        veiculos: (vei.error ? [] : vei.data).filter(v => v.ativo !== false).map(v => ({ id: v.placa || v.codigo || v.id, nome: [v.codigo, v.placa, v.descricao].filter(Boolean).join(" · ") })), pessoas: chk(pes).filter(x => x.ativo !== false).map(x => x.nome), obras: chk(obr).filter(x => x.ativa !== false).map(x => ({ id: x.abreviacao, nome: x.nome || "" })) };
    }
    if (acao === "salvarCaixaCategoria") {
      const [tipo, nome] = args, res = await sb.from("caixa_categorias").insert({ tipo, nome }).select("id,tipo,nome").single();
      if (res.error && res.error.code === "23505") throw err("Esse tipo já está cadastrado.");
      const r = chkCaixa(res);
      await registrarLog("Administração", "salvarCaixaCategoria", "cadastrou o tipo de pagamento " + r.nome);
      return r;
    }
    if (acao === "excluirCaixaCategoria") {
      const [id, nome] = args;
      chkCaixa(await sb.from("caixa_categorias").delete().eq("id", id));
      await registrarLog("Administração", "excluirCaixaCategoria", "removeu o tipo de pagamento " + nome);
      return true;
    }
    if (acao === "salvarCaixa") {
      const l = args[0];
      const r = chkCaixa(await sb.from("caixa_lancamentos").insert(linhaCaixa(l)).select().single());
      await registrarLog("Administração", "salvarCaixa", "registrou um lançamento no caixa"); // sem valor nem nome: visitantes veem as atividades
      return mapCaixa(r);
    }
    if (acao === "salvarCaixaLote") { // uma única gravação: entra tudo ou nada
      const r = chkCaixa(await sb.from("caixa_lancamentos").insert(args[0].map(linhaCaixa)).select());
      await registrarLog("Administração", acao, "registrou " + r.length + " lançamentos de uma vez no caixa");
      return r.map(mapCaixa);
    }
    if (acao === "acertarCaixa") {
      const [id, gasto, data, obs] = args;
      chkCaixa(await sb.rpc("caixa_acertar", { p_id: id, p_gasto: gasto, p_data: data || null, p_obs: obs || null }));
      await registrarLog("Administração", acao, "acertou um dinheiro a devolver do caixa"); return true;
    }
    if (acao === "salvarCaixaAgenda") {
      const a = args[0], row = { proxima: a.proxima, repete: a.repete, tipo: a.tipo, valor: a.valor, favorecido: txt(a.favorecido), funcionario: !!a.funcionario, obra: txt(a.obra), categoria: txt(a.categoria), centro_custo: txt(a.centro) || null, veiculo: txt(a.veiculo) || null, descricao: txt(a.descricao) };
      const r = chkCaixa(await (a.id ? sb.from("caixa_agenda").update(row).eq("id", a.id) : sb.from("caixa_agenda").insert(row)).select().single());
      await registrarLog("Administração", acao, a.id ? "alterou um pagamento da agenda do caixa" : "agendou um pagamento no caixa"); return mapAgenda(r);
    }
    if (acao === "excluirCaixaAgenda") {
      chkCaixa(await sb.from("caixa_agenda").update({ ativo: false }).eq("id", args[0]));
      await registrarLog("Administração", acao, "tirou um pagamento da agenda do caixa"); return true;
    }
    if (acao === "pagarCaixaAgenda") {
      const n = chkCaixa(await sb.rpc("caixa_pagar_agenda", { p_itens: args[0] }));
      await registrarLog("Administração", acao, "pagou " + n + " item(ns) da agenda do caixa"); return n;
    }
    if (acao === "contarCaixa") {
      const [contado, notas, obs, ajustar] = args;
      const r = chkCaixa(await sb.rpc("caixa_contar", { p_contado: contado, p_notas: notas || {}, p_obs: obs || null, p_ajustar: !!ajustar }));
      await registrarLog("Administração", acao, "registrou uma contagem do dinheiro do caixa"); return r;
    }
    if (acao === "salvarCaixaCentro") {
      const [codigo, nome] = args;
      chkCaixa(await sb.from("caixa_centros").upsert({ codigo: String(codigo).trim().toUpperCase(), nome: txt(nome) || null }, { onConflict: "codigo" }));
      await registrarLog("Administração", acao, "salvou o centro de custo " + String(codigo).trim().toUpperCase()); return true;
    }
    if (acao === "excluirCaixaCentro") {
      chkCaixa(await sb.from("caixa_centros").delete().eq("codigo", args[0]));
      await registrarLog("Administração", acao, "removeu o centro de custo " + args[0]); return true;
    }
    if (acao === "getCaixaVeiculo") { // gastos do caixa com um veículo (só quem tem o caixa enxerga)
      const r = chkCaixa(await sb.from("caixa_lancamentos").select("data,tipo,valor,favorecido,categoria,descricao").eq("veiculo", args[0]).is("cancelado_em", null).order("data", { ascending: false }).limit(500));
      return r.map(x => ({ data: iso(x.data), valor: Number(x.valor) * (x.tipo === "SAIDA" ? 1 : -1), favorecido: x.favorecido, categoria: x.categoria, descricao: x.descricao || "" }));
    }
    // pedidos de reembolso: qualquer usuário pede; ADMIN/ADMINISTRATIVO decidem; quem tem o caixa paga (supabase/caixa2.sql)
    const mapPedido = p => ({ id: p.id, usuario: p.usuario, nome: p.nome, valor: Number(p.valor), data: iso(p.data_gasto), descricao: p.descricao, obra: p.obra || "", veiculo: p.veiculo || "", categoria: p.categoria || "",
      temFoto: !!p.tem_foto, status: p.status, decididoPor: p.decidido_por || "", decididoEm: p.decidido_em, motivo: p.motivo || "", lancamento: p.lancamento_id, em: p.criado_em });
    if (acao === "getPedidos") {
      const [lista, aprova, caixa] = await Promise.all([sb.from("caixa_pedidos").select("id,usuario,nome,valor,data_gasto,descricao,obra,veiculo,categoria,status,decidido_por,decidido_em,motivo,lancamento_id,criado_em,tem_foto").order("id", { ascending: false }).limit(300),
        sb.rpc("avisos_pode", { p_grupo: "APROVA" }), sb.rpc("caixa_pode")]);
      if (semCaixa(lista.error)) throw err("Pedidos de reembolso ainda não ativados no servidor: rode supabase/caixa2.sql no Supabase.");
      return { aprova: aprova.data === true, paga: caixa.data === true, pedidos: chk(lista).map(mapPedido) };
    }
    if (acao === "getPedidoFoto") return chk(await sb.from("caixa_pedidos").select("foto").eq("id", args[0]).single()).foto || "";
    if (acao === "salvarPedido") {
      const p = args[0];
      chk(await sb.from("caixa_pedidos").insert({ nome: txt(p.nome), valor: p.valor, data_gasto: p.data, descricao: txt(p.descricao), obra: txt(p.obra) || null, veiculo: txt(p.veiculo) || null, categoria: txt(p.categoria) || null, foto: p.foto || null }));
      await registrarLog("Administração", acao, "pediu um reembolso"); return true;
    }
    if (acao === "excluirPedido") { chk(await sb.from("caixa_pedidos").delete().eq("id", args[0])); await registrarLog("Administração", acao, "desistiu de um pedido de reembolso"); return true; }
    if (acao === "decidirPedido") {
      const [id, aprovar, motivo] = args;
      chk(await sb.rpc("caixa_decidir_pedido", { p_id: id, p_aprovar: !!aprovar, p_motivo: motivo || null }));
      await registrarLog("Administração", acao, (aprovar ? "aprovou" : "recusou") + " um pedido de reembolso"); return true;
    }
    if (acao === "pagarPedido") {
      const [id, data, centro] = args;
      const l = chkCaixa(await sb.rpc("caixa_pagar_pedido", { p_id: id, p_data: data || null, p_centro: centro || null }));
      await registrarLog("Administração", acao, "pagou um pedido de reembolso pelo caixa"); return l;
    }
    if (acao === "caixaComprovanteLocal") {
      chkCaixa(await sb.rpc("caixa_comprovante_local", { p_id: args[0], p_arquivo: args[1] }));
      return true;
    }
    if (acao === "cancelarCaixa") {
      chkCaixa(await sb.rpc("caixa_cancelar", { p_id: args[0], p_motivo: args[1] }));
      await registrarLog("Administração", "cancelarCaixa", "cancelou um lançamento do caixa");
      return true;
    }
    if (acao === "getCaixaAcessos") {
      const [us, ac] = await Promise.all([sb.from("perfis").select("user_id,usuario,nome,perfil,ativo").order("usuario"), sb.from("caixa_acessos").select("user_id")]);
      const tem = new Set(chkCaixa(ac).map(x => x.user_id));
      return chk(us).filter(u => u.ativo && u.perfil !== "VISITANTE").map(u => ({ id: u.user_id, usuario: u.usuario, nome: u.nome || "", perfil: uiPerfil(u.perfil), acesso: u.perfil === "ADMIN" || tem.has(u.user_id) }));
    }
    if (acao === "mudarCaixaAcesso") {
      const [id, liberar, usuario] = args, t = sb.from("caixa_acessos");
      chkCaixa(await (liberar ? t.insert({ user_id: id }) : t.delete().eq("user_id", id)));
      await registrarLog("Administração", "mudarCaixaAcesso", `${liberar ? "liberou" : "retirou"} o acesso ao caixa de ${usuario}`);
      return true;
    }
    if (acao === "caixaDrive") { // args: ação da função, id do lançamento, arquivo (Blob)
      const [oQue, id, arquivo] = args;
      const { data: { session }, error } = await sb.auth.getSession();
      if (!session) throw semSessao(error);
      let r;
      try {
        r = await fetch(`${SUPABASE_URL}/functions/v1/caixa-drive?acao=${oQue}${id ? "&id=" + id : ""}`, { method: oQue === "estado" || oQue === "ver" ? "GET" : "POST",
          headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + session.access_token, ...(arquivo ? { "Content-Type": arquivo.type } : {}) }, body: arquivo });
      } catch { throw err("Sem resposta do serviço de comprovantes. Confira a internet e se a função caixa-drive foi publicada no Supabase."); }
      if (oQue === "ver" && r.ok) return r.blob();
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw err(j.erro || (r.status === 404 ? "A função caixa-drive ainda não foi publicada no Supabase." : "Erro no serviço de comprovantes."));
      return j;
    }

    // --- Avisos de pessoas e frota: supabase/avisos.sql cria e decide quem recebe ---
    if (acao === "getAvisos") {
      await sb.rpc("caixa_lembretes"); // contagem semanal e agenda do dia; sem caixa2.sql ou sem caixa: não faz nada
      const [lista, pes, fro, cx, apr, obr] = await Promise.all([sb.rpc("meus_avisos"), ...["PESSOAS", "FROTA", "CAIXA", "APROVA", "OBRAS"].map(g => sb.rpc("avisos_pode", { p_grupo: g }))]);
      if (lista.error && ["PGRST202", "42883"].includes(lista.error.code)) return { recebe: false, itens: [] }; // SQL ainda não rodado: sem sino
      return { recebe: [pes, fro, cx, apr, obr].some(x => x.data === true) || (lista.data || []).length > 0, itens: chk(lista).map(a => ({ id: a.id, tipo: a.tipo, nome: a.nome, detalhe: a.detalhe || "", data: iso(a.data_ref), por: a.criado_por || "", lido: a.lido })) };
    }
    if (acao === "lerAvisos") {
      chk(await sb.from("avisos_lidos").upsert(args[0].map(id => ({ aviso_id: id })), { onConflict: "aviso_id,user_id", ignoreDuplicates: true })); // lido em outro aparelho: sem erro
      return true;
    }

    // --- Atividades ---
    if (acao === "getResumoAtividades") {
      const p = await meuPerfil();
      const desde = p.atividades_vistas_em || new Date(Date.now() - 7 * 864e5).toISOString();
      const logs = chk(await sb.from("atividade_log").select("*").gt("criado_em", desde).order("id", { ascending: false }).limit(120));
      const perfisRows = chk(await sb.from("perfis").select("usuario, nome, foto"));
      const nomesMap = Object.fromEntries(perfisRows.map(u => [u.usuario, u.nome]));
      const fotosMap = Object.fromEntries(perfisRows.map(u => [u.usuario, u.foto || ""]));
      const itens = logs.filter(l => l.usuario !== p.usuario).map(l => ({
        data: (l.data_hora_texto || l.criado_em.slice(0, 16)).replace(" ", "T"),
        usuario: nomesMap[l.usuario] || l.usuario,
        foto: fotosMap[l.usuario] || "",
        semNome: !nomesMap[l.usuario],
        perfil: uiPerfil(l.perfil),
        modulo: l.modulo,
        acao: l.acao,
        resumo: l.resumo,
      }));
      const porModulo = {};
      itens.forEach(i => { porModulo[i.modulo] = (porModulo[i.modulo] || 0) + 1; });
      return { desde: desde.slice(0, 16).replace(" ", "T"), itens, porModulo };
    }

    if (acao === "marcarAtividadesVistas") {
      const p = await meuPerfil();
      const agora = new Date().toISOString();
      chk(await sb.from("perfis").update({ atividades_vistas_em: agora }).eq("user_id", p.user_id));
      window._cfPerfilCache = null;
      return { desde: agora.slice(0, 16) };
    }

    if (acao === "getAtividades") {
      const { de, ate, usuario, modulo } = args[0] || {};
      let q = sb.from("atividade_log").select("*").order("id", { ascending: false }).limit(300);
      if (de) q = q.gte("data_hora_texto", de);
      if (ate) q = q.lte("data_hora_texto", ate + " 23:59");
      if (modulo) q = q.eq("modulo", modulo);
      const logs = chk(await q);
      const perfisRows = chk(await sb.from("perfis").select("usuario, nome, foto"));
      const nomesMap = Object.fromEntries(perfisRows.map(u => [u.usuario, u.nome]));
      const fotosMap = Object.fromEntries(perfisRows.map(u => [u.usuario, u.foto || ""]));
      return logs.map(l => ({
        data: (l.data_hora_texto || l.criado_em.slice(0, 16)).replace(" ", "T"),
        usuario: nomesMap[l.usuario] || l.usuario,
        foto: fotosMap[l.usuario] || "",
        semNome: !nomesMap[l.usuario],
        perfil: uiPerfil(l.perfil),
        modulo: l.modulo,
        acao: l.acao,
        resumo: l.resumo,
      })).filter(i => !usuario || i.usuario === usuario);
    }

    // --- RDF (Relatório Diário da Fábrica) ---
    if (acao === "getRDF") {
      const d = args[0];
      const [rdfRes, fotosRes, apontRes, concRes, pecasRes, obrRes] = await Promise.all([
        sb.from("fabrica_rdf").select("*").eq("data", d).maybeSingle(),
        sb.from("fabrica_rdf_fotos").select("*").eq("data", d),
        sb.from("apontamentos").select("nome,equipe,funcao,manha,tarde,observacao").eq("data", d),
        sb.from("concreto").select("id,volume,fornecedor,observacoes").eq("data", d),
        sb.from("qual_pecas").select("id,obra,nome_peca,qtd,volume_peca,valores").eq("data", d),
        sb.from("obras").select("abreviacao,nome,etapas,ativa").order("abreviacao"),
      ]);
      const fotosOcorrencias = {};
      chk(fotosRes).forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });

      const apontRows = chk(apontRes);
      const sitRes = chk(await sb.from("situacoes").select("situacao,conta_no_total,categoria"));
      const sitMap = Object.fromEntries(sitRes.map(s => [s.situacao, s]));
      let prevM = 0, presM = 0, prevT = 0, presT = 0, ausM = 0, ausT = 0;
      const obsDia = [];
      apontRows.forEach(a => {
        if (a.manha) {
          const s = sitMap[a.manha] || {};
          if (s.conta_no_total !== false) prevM++;
          if (s.categoria === "PRESENTE") presM++; else ausM++;
        }
        if (a.tarde) {
          const s = sitMap[a.tarde] || {};
          if (s.conta_no_total !== false) prevT++;
          if (s.categoria === "PRESENTE") presT++; else ausT++;
        }
        const obsTxt = String(a.observacao || "").trim().replace(/^OBRA EXTERNA(?:\s*—\s*)?/i, "").trim();
        if (obsTxt) obsDia.push(`${a.nome}: ${obsTxt}`);
      });

      const concRows = chk(concRes);
      const volConc = concRows.reduce((s, c) => s + (Number(c.volume) || 0), 0);
      const fornecedores = [...new Set(concRows.map(c => c.fornecedor).filter(Boolean))];

      const pecasRows = chk(pecasRes).map(p => ({
        obra: p.obra || "",
        peca: p.nome_peca || "",
        qtd: Number(p.qtd) || 0,
        volume: Number(p.volume_peca) || 0,
      }));
      const volPecas = pecasRows.reduce((s, p) => s + (p.volume * (p.qtd || 1)), 0);
      const qtdPecas = pecasRows.reduce((s, p) => s + (p.qtd || 1), 0);

      const obras = chk(obrRes).filter(o => o.ativa !== false).map(o => ({
        "ABREVIAÇÃO": o.abreviacao,
        NOME: o.nome || "",
        ETAPAS: o.etapas ? o.etapas.split(";").map(s => s.trim()).filter(Boolean) : [],
      }));

      const row = rdfRes.data;
      const dd = (row && row.dados) || {};
      return {
        existe: !!row,
        data: d,
        empresa: row?.empresa || "RB PRÉ-FABRICADOS",
        responsavel: row?.responsavel || "",
        cargo: row?.cargo || "",
        clima: row?.clima || "Tempo bom",
        turno: row?.turno || "Integral",
        atividades: Array.isArray(dd.atividades) ? dd.atividades : [],
        paradas: Array.isArray(dd.paradas) ? dd.paradas : [],
        solicitacoes: Array.isArray(dd.solicitacoes) ? dd.solicitacoes : [],
        semSolicitacoes: !!dd.semSolicitacoes,
        ocorrencias: Array.isArray(dd.ocorrencias) ? dd.ocorrencias : [],
        pendencias: Array.isArray(dd.pendencias) ? dd.pendencias : [],
        fotos: dd.fotos || { enviados: false, naoSeAplica: false, pendentes: false },
        supervisao: dd.supervisao || "",
        observacoesGerais: dd.observacoesGerais || "",
        fotosOcorrencias,
        auto: {
          efetivo: { prevM, presM, ausM, prevT, presT, ausT, obsDia },
          concreto: { registros: concRows.length, volume: volConc, fornecedores },
          pecas: { total: qtdPecas, volume: volPecas, lista: pecasRows },
          obras,
        },
      };
    }

    if (acao === "salvarRDF") {
      const [d, body] = args;
      const atividades = (body.atividades || []).filter(a => a.setor || a.obra || a.descricao);
      const paradas = (body.paradas || []).filter(p => p.equipamento || p.motivo);
      const solicitacoes = (body.solicitacoes || []).filter(s => s.material || s.setor || s.numero);
      const ocorrencias = (body.ocorrencias || []).filter(o => o.descricao || o.acao);
      const pendencias = (body.pendencias || []).filter(p => p.atividade || p.responsavel);
      const dados = {
        atividades,
        paradas,
        solicitacoes,
        semSolicitacoes: !!body.semSolicitacoes,
        ocorrencias,
        pendencias,
        fotos: body.fotos || {},
        supervisao: txt(body.supervisao) || "",
        observacoesGerais: txt(body.observacoesGerais) || "",
      };
      chk(await sb.from("fabrica_rdf").upsert({
        data: d,
        empresa: txt(body.empresa),
        responsavel: txt(body.responsavel),
        cargo: txt(body.cargo),
        clima: txt(body.clima),
        turno: txt(body.turno),
        dados,
        atualizado_em: new Date().toISOString(),
      }, { onConflict: "data" }));
      const fotos = chk(await sb.from("fabrica_rdf_fotos").select("*").eq("data", d));
      const fotosOcorrencias = {};
      fotos.forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });
      const [, dm, dd] = d.split("-");
      await registrarLog("Apontamento", "salvarRDF", `salvou o RDF de ${dd}/${dm}`);
      return { ...dados, fotosOcorrencias };
    }

    if (acao === "salvarFotoRDF") {
      const [d, ocId, foto] = args;
      const id = uid("frf");
      chk(await sb.from("fabrica_rdf_fotos").insert({ id, data: d, ocorrencia: ocId, foto }));
      return id;
    }

    if (acao === "excluirFotoRDF") {
      chk(await sb.from("fabrica_rdf_fotos").delete().eq("id", args[0]));
      return true;
    }

    // --- Montagem em Campo (Obras com Montagem, RDO próprio, Pessoas/Obra Externa, H.E., Peças e Equipamentos) ---
    const isObraExterna = obs => /OBRA EXTERNA/i.test(String(obs || ""));
    const matchObraCampo = (campoObra, obraAbrev) => {
      const a = String(campoObra || "").trim().toUpperCase();
      const b = String(obraAbrev || "").trim().toUpperCase();
      return !!a && !!b && (a === b || a.startsWith(b + " — "));
    };
    const normMontPecaKey = (nome, etapa) => `${String(nome || "").trim().toUpperCase()}|${String(etapa || "").trim().toUpperCase()}`;

    if (acao === "getMontagemContexto") {
      const [obrRes, pesRes, veiRes, rdoRes] = await Promise.all([
        sb.from("obras").select("*").order("abreviacao"),
        sb.from("pessoas").select("nome,equipe,funcao,empresa,observacao_padrao,ativo").order("nome"),
        sb.from("frota_veiculos").select("id,codigo,placa,descricao,categoria,ativo").order("codigo"),
        sb.from("montagem_rdo").select("obra,data,dados"),
      ]);
      const obras = chk(obrRes).filter(o => o.ativa !== false).map(mapObraOut);
      const rdoStats = {};
      chk(rdoRes).forEach(r => {
        const st = (rdoStats[r.obra] ||= { qtdRdos: 0, ultimoRdo: "", pecasMontadas: 0, volMontado: 0, horasExtra: 0 });
        st.qtdRdos++;
        const dt = iso(r.data);
        if (dt > st.ultimoRdo) st.ultimoRdo = dt;
        const dd = r.dados || {};
        (dd.pecas || []).forEach(p => {
          const q = Number(p.qtd) || 0;
          st.pecasMontadas += q;
          st.volMontado += Number(p.volTotal ?? ((Number(p.volUnit) || 0) * q)) || 0;
        });
        (dd.pessoas || []).forEach(p => { st.horasExtra += Number(p.horasExtra) || 0; });
      });
      return {
        obras: obras.map(o => ({ ...o, stats: rdoStats[o["ABREVIAÇÃO"]] || { qtdRdos: 0, ultimoRdo: "", pecasMontadas: 0, volMontado: 0, horasExtra: 0 } })),
        pessoas: chk(pesRes).filter(p => p.ativo !== false).map(p => ({
          NOME: p.nome || "",
          EQUIPE: p.equipe || "",
          "FUNÇÃO": p.funcao || "",
          EMPRESA: p.empresa || "",
          EXTERNA: isObraExterna(p.observacao_padrao),
        })),
        veiculos: chk(veiRes).filter(v => v.ativo !== false).map(v => ({
          ID: v.id,
          NOME: [v.codigo, v.placa, v.descricao].filter(Boolean).join(" · "),
          CATEGORIA: v.categoria || "",
        })),
      };
    }

    if (acao === "setObraMontagem") {
      const [ab, ativa] = args;
      chk(await sb.from("obras").update({ tem_montagem: !!ativa }).eq("abreviacao", ab));
      await registrarLog("Comercial", "setObraMontagem", `${ativa ? "marcou" : "tirou"} o serviço de montagem da obra ${ab}`);
      return sbApi("getObras");
    }

    const montarCatalogoPecasObra = (pecasQual, planItens, rdosObra, dataAtualExcluir) => {
      const mapa = new Map();
      const getEntry = (nome, etapa) => {
        const k = normMontPecaKey(nome, etapa);
        if (!mapa.has(k)) {
          mapa.set(k, {
            key: k,
            idQual: "",
            nomePeca: String(nome || "").trim(),
            etapa: String(etapa || "").trim(),
            qtdProd: 0,
            qtdEnviada: 0,
            volUnit: 0,
            jaMontada: 0,
            ultimoRdo: "",
          });
        }
        return mapa.get(k);
      };
      (pecasQual || []).forEach(p => {
        const et = String(p.etapas || "").trim() || (String(p.obra || "").includes(" — ") ? String(p.obra || "").split(" — ").slice(1).join(" — ").trim() : "");
        const e = getEntry(p.nome_peca, et);
        const q = Number(p.qtd) || 1;
        e.idQual = e.idQual || p.id;
        e.qtdProd += q;
        if (p.data_envio) e.qtdEnviada += q;
        if (!e.volUnit && Number(p.volume_peca) > 0) e.volUnit = Number(p.volume_peca);
      });
      (planItens || []).forEach(pi => {
        const e = getEntry(pi.elemento, "");
        if (!e.volUnit && Number(pi.m3_un) > 0) e.volUnit = Number(pi.m3_un);
        if (!e.qtdProd && Number(pi.qtd) > 0) e.qtdPlan = (e.qtdPlan || 0) + Number(pi.qtd);
      });
      // marcas de cada unidade (recebida, montada…) somadas de todos os RDOs da obra, em ordem de data: montagem-pecas.js
      const regs = new Map();
      [...(rdosObra || [])].sort((a, b) => iso(a.data).localeCompare(iso(b.data))).forEach(r => {
        const dt = iso(r.data);
        if (dataAtualExcluir && dt === dataAtualExcluir) return;
        ((r.dados && r.dados.pecas) || []).forEach(pc => {
          const e = getEntry(pc.nomePeca, pc.etapa || "");
          if (!e.volUnit && Number(pc.volUnit) > 0) e.volUnit = Number(pc.volUnit);
          if (dt > e.ultimoRdo) e.ultimoRdo = dt;
          if (!regs.has(e.key)) regs.set(e.key, []);
          regs.get(e.key).push({ data: dt, n: pc.n, marcas: pc.marcas, qtd: pc.qtd, motivo: pc.motivo, reforco: pc.reforco, refFoto: pc.refFoto });
        });
      });
      return [...mapa.values()].map(e => {
        const unidades = mpSituacao(e.qtdProd || e.qtdPlan || 0, regs.get(e.key) || []), cont = mpContar(unidades);
        return { ...e, unidades, cont, jaMontada: cont.Montada, saldo: Math.max(0, (e.qtdProd || e.qtdPlan || 0) - cont.Montada) };
      }).sort((a, b) => a.nomePeca.localeCompare(b.nomePeca, "pt-BR", { numeric: true }));
    };

    if (acao === "getMontagemRDO") {
      const [d, obra] = args;
      const [rdoRes, fotosRes, apontRes, qualRes, planRes, rdosObraRes, frotaApRes, obrRes] = await Promise.all([
        sb.from("montagem_rdo").select("*").eq("data", d).eq("obra", obra).maybeSingle(),
        sb.from("montagem_rdo_fotos").select("*").eq("data", d).eq("obra", obra),
        sb.from("apontamentos").select("nome,equipe,funcao,manha,obra_manha,tarde,obra_tarde,observacao").eq("data", d),
        sb.from("qual_pecas").select("id,obra,nome_peca,etapas,qtd,volume_peca,data_envio").ilike("obra", `${obra}%`),
        sb.from("plan_itens").select("id,obra,elemento,qtd,m3_un").eq("obra", obra),
        sb.from("montagem_rdo").select("data,dados").eq("obra", obra),
        sb.from("frota_apontamentos").select("veiculo,obras,motorista,inicio,fim,observacao").eq("data", d),
        sb.from("obras").select("abreviacao,nome,local_obra,contratante,cliente_final").eq("abreviacao", obra).maybeSingle(),
      ]);

      const fotosOcorrencias = {};
      chk(fotosRes).forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });

      const externosDia = chk(apontRes)
        .filter(a => isObraExterna(a.observacao))
        .map(a => {
          const mesmaObra = matchObraCampo(a.obra_manha, obra) || matchObraCampo(a.obra_tarde, obra);
          const obsLimpa = String(a.observacao || "").trim().replace(/^OBRA EXTERNA(?:\s*—\s*)?/i, "").trim();
          return {
            nome: a.nome || "",
            funcao: a.funcao || "",
            equipe: a.equipe || "",
            manha: a.manha || "",
            tarde: a.tarde || "",
            obraManha: a.obra_manha || "",
            obraTarde: a.obra_tarde || "",
            obs: obsLimpa,
            ext: isObraExterna(a.observacao),
            mesmaObra,
          };
        })
        .sort((a, b) => (b.mesmaObra - a.mesmaObra) || a.nome.localeCompare(b.nome, "pt-BR"));

      const qualPecas = chk(qualRes).filter(p => matchObraCampo(p.obra, obra));
      const catalogoPecas = montarCatalogoPecasObra(qualPecas, chk(planRes), chk(rdosObraRes), d);

      const frotaDia = chk(frotaApRes)
        .filter(f => String(f.obras || "").toUpperCase().includes(String(obra || "").toUpperCase()))
        .map(f => ({
          veiculoId: f.veiculo,
          motorista: f.motorista || "",
          inicio: hhmm(f.inicio),
          fim: hhmm(f.fim),
          obs: f.observacao || "",
        }));

      const row = rdoRes.data;
      const dd = (row && row.dados) || {};
      const ob = obrRes.data || {};
      return {
        existe: !!row,
        id: row?.id || "",
        data: d,
        obra,
        frente: row?.frente || ob.local_obra || "",
        empresa: row?.empresa || ob.contratante || ob.cliente_final || "RB PRÉ-FABRICADOS",
        responsavel: row?.responsavel || "",
        climaManha: row?.clima_manha || "Tempo bom",
        climaTarde: row?.clima_tarde || "Tempo bom",
        horarioPadrao: row?.horario_padrao || "07:00 - 17:00",
        status: row?.status || "ABERTO",
        atualizadoPor: row?.atualizado_por || "", atualizadoEm: row?.atualizado_em || "", // o modo offline compara para achar conflito
        pessoas: Array.isArray(dd.pessoas) ? dd.pessoas : [],
        pecas: Array.isArray(dd.pecas) ? dd.pecas : [],
        equipamentos: Array.isArray(dd.equipamentos) ? dd.equipamentos : [],
        atividades: Array.isArray(dd.atividades) ? dd.atividades : [],
        ocorrencias: Array.isArray(dd.ocorrencias) ? dd.ocorrencias : [],
        pendencias: Array.isArray(dd.pendencias) ? dd.pendencias : [],
        fotos: dd.fotos || { enviados: false, naoSeAplica: false, pendentes: false },
        observacoesGerais: dd.observacoesGerais || "",
        semParada: !!dd.semParada, // respondeu "Não parou" no RDO
        fiscalizacaoCliente: dd.fiscalizacaoCliente || "",
        assinaturaCliente: dd.assinaturaCliente || {},
        fotosOcorrencias,
        auto: {
          externosDia,
          catalogoPecas,
          frotaDia,
        },
      };
    }

    if (acao === "salvarMontagemRDO") {
      const [d, obra, body] = args;
      const pessoas = (body.pessoas || []).filter(p => p.nome).map(p => ({
        nome: txt(p.nome) || "",
        funcao: txt(p.funcao) || "",
        equipe: txt(p.equipe) || "",
        origemApont: !!p.origemApont,
        turno: txt(p.turno) || "Integral",
        horaInicio: txt(p.horaInicio) || "",
        horaFim: txt(p.horaFim) || "",
        horasExtra: Number(p.horasExtra) || 0,
        tipoHE: Number(p.horasExtra) > 0 && (txt(p.tipoHE) || "—") === "—" ? "50%" : txt(p.tipoHE) || "—", // hora extra sem tipo = 50%
        atividade: txt(p.atividade) || "",
        obs: txt(p.obs) || "",
      }));
      const pecas = (body.pecas || []).filter(p => p.nomePeca).map(p => {
        const qtd = Number(p.qtd) || 0, volUnit = Number(p.volUnit) || 0;
        return {
          idQual: txt(p.idQual) || "",
          nomePeca: txt(p.nomePeca) || "",
          etapa: txt(p.etapa) || "",
          qtd,
          volUnit,
          volTotal: Number(p.volTotal ?? (qtd * volUnit)) || 0,
          status: txt(p.status) || "Montada",
          obs: txt(p.obs) || "",
          ...(Array.isArray(p.marcas) ? { // peça lançada uma a uma (montagem-pecas.js)
            uid: txt(p.uid) || "", n: Number(p.n) || 1, marcas: p.marcas.filter(m => MP_MARCAS.includes(m)),
            motivo: txt(p.motivo) || "", ...(p.ocId ? { ocId: txt(p.ocId) } : {}),
            ...(p.reforco ? { reforco: txt(p.reforco) } : {}), ...(p.refFoto ? { refFoto: txt(p.refFoto) } : {}),
          } : {}),
        };
      });
      const equipamentos = (body.equipamentos || []).filter(e => e.nome || e.veiculoId).map(e => ({
        veiculoId: txt(e.veiculoId) || "",
        nome: txt(e.nome) || "",
        origem: txt(e.origem) || "Frota Própria",
        operador: txt(e.operador) || "",
        inicio: txt(e.inicio) || "",
        fim: txt(e.fim) || "",
        horasTrab: Number(e.horasTrab) || 0, ...(e.trabAuto ? { trabAuto: true } : {}), // trabAuto: calculada; sem ele, digitada
        horasParadas: Number(e.horasParadas) || 0,
        status: txt(e.status) || "Operando",
        obs: txt(e.obs) || "",
      }));
      const atividades = (body.atividades || []).filter(a => a.frente || a.descricao);
      const ocorrencias = (body.ocorrencias || []).filter(mpTemConteudo);
      const pendencias = (body.pendencias || []).filter(p => p.atividade || p.responsavel);
      // assinatura do cliente na tela (assinatura.js): só fica com imagem se nome, CPF e função estiverem certos
      const ac = body.assinaturaCliente || {};
      const assinaturaCliente = { nome: txt(ac.nome) || "", cpf: asDigitos(ac.cpf).slice(0, 11), funcao: txt(ac.funcao) || "" };
      if (ac.img) {
        if (ocorrencias.some(mpAberta)) throw new Error("Há uma parada sem o horário de fim. Informe o fim antes de o cliente assinar.");
        if (!asImgOk(ac.img) || asFalta(assinaturaCliente) || isNaN(Date.parse(ac.em))) throw new Error("Assinatura do cliente inválida: confira nome, CPF e função e assine de novo.");
        Object.assign(assinaturaCliente, { img: ac.img, em: new Date(ac.em).toISOString() });
      }
      const dados = {
        pessoas, pecas, equipamentos, atividades, ocorrencias, pendencias,
        fotos: body.fotos || {},
        observacoesGerais: txt(body.observacoesGerais) || "",
        semParada: !!body.semParada && !ocorrencias.length,
        fiscalizacaoCliente: txt(body.fiscalizacaoCliente) || "",
        assinaturaCliente,
      };
      const perf = await meuPerfil();
      chk(await sb.from("montagem_rdo").upsert({
        id: body.id || uid("mrdo"),
        data: d,
        obra,
        frente: txt(body.frente),
        empresa: txt(body.empresa),
        responsavel: txt(body.responsavel),
        clima_manha: txt(body.climaManha),
        clima_tarde: txt(body.climaTarde),
        horario_padrao: txt(body.horarioPadrao) || "07:00 - 17:00",
        status: txt(body.status) || "ABERTO",
        dados,
        atualizado_por: perf?.usuario || "",
        atualizado_em: new Date().toISOString(),
      }, { onConflict: "data,obra" }));
      const fotos = chk(await sb.from("montagem_rdo_fotos").select("*").eq("data", d).eq("obra", obra));
      const fotosOcorrencias = {};
      fotos.forEach(f => { (fotosOcorrencias[f.ocorrencia] ||= []).push({ id: f.id, foto: f.foto }); });
      const [, dm, dd] = d.split("-");
      await registrarLog("Montagem", "salvarMontagemRDO", `salvou RDO ${obra} de ${dd}/${dm}`);
      return { ...dados, fotosOcorrencias };
    }

    if (acao === "salvarFotoMontagemRDO") {
      const [d, obra, ocId, foto] = args;
      if (!obra || !ocId || !(_RDA_JPG.test(foto) || mfOk(foto))) throw new Error("Foto inválida. Tente tirar de novo.");
      if (ocId === MF_OC) { // fotos do RDO (montagem-fotos.js): no máximo MF_MAX por dia e obra
        const ja = chk(await sb.from("montagem_rdo_fotos").select("id").eq("data", d).eq("obra", obra).eq("ocorrencia", MF_OC));
        if (ja.length >= MF_MAX) throw new Error(`Este RDO já tem ${MF_MAX} fotos, o máximo.`);
      }
      const id = uid("mrf");
      chk(await sb.from("montagem_rdo_fotos").insert({ id, data: d, obra, ocorrencia: ocId, foto }));
      return id;
    }

    if (acao === "excluirFotoMontagemRDO") {
      chk(await sb.from("montagem_rdo_fotos").delete().eq("id", args[0]));
      return true;
    }

    if (acao === "getFotosReforco") { // só as fotos da peça aberta
      const [obra, ids] = args;
      return ids.length ? chk(await sb.from("montagem_rdo_fotos").select("id,ocorrencia,foto").eq("obra", obra).in("ocorrencia", ids)) : [];
    }

    if (acao === "getMontagemPecas") {
      const obra = args[0];
      const [qualRes, planRes, rdosRes] = await Promise.all([
        sb.from("qual_pecas").select("id,obra,nome_peca,etapas,qtd,volume_peca,data_envio").ilike("obra", `${obra}%`),
        sb.from("plan_itens").select("id,obra,elemento,qtd,m3_un").eq("obra", obra),
        sb.from("montagem_rdo").select("data,dados").eq("obra", obra).order("data"),
      ]);
      const qualPecas = chk(qualRes).filter(p => matchObraCampo(p.obra, obra));
      const lista = montarCatalogoPecasObra(qualPecas, chk(planRes), chk(rdosRes), null);
      return { obra, lista };
    }

    if (acao === "getMontagemParadas") { // horas paradas de toda a obra (sugestão de pleito em Medições e pleitos)
      const [rdos, cob] = await Promise.all([sb.from("montagem_rdo").select("data,obra,dados").eq("obra", args[0]), sb.rpc("rdo_cobrados", { p_obra: args[0] })]);
      const usados = new Set(cob.error && ["PGRST202", "42883"].includes(cob.error.code) ? [] : chk(cob).map(c => iso(c.dia))); // comercial_ciclo.sql ainda não rodado: sem a lista
      return mpParadas(chk(rdos)).filter(x => !usados.has(x.data));
    }

    if (acao === "getMontagemApropriacao") {
      const [de, ate, obraFiltro] = args;
      let qRdo = sb.from("montagem_rdo").select("data,obra,dados").gte("data", de).lte("data", ate).order("data");
      if (obraFiltro) qRdo = qRdo.eq("obra", obraFiltro);
      const [rdosRes, apontRes] = await Promise.all([
        qRdo,
        sb.from("apontamentos").select("data,nome,funcao,equipe,manha,obra_manha,tarde,obra_tarde,observacao").gte("data", de).lte("data", ate).ilike("observacao", "%OBRA EXTERNA%"),
      ]);
      const rdos = chk(rdosRes);
      const pesMap = new Map();
      const eqpMap = new Map();
      const pecMap = new Map();
      const vinculadosDia = new Set();

      const getPes = nome => {
        const k = String(nome || "").trim().toUpperCase();
        if (!pesMap.has(k)) pesMap.set(k, { nome, funcao: "", equipe: "", diasRdo: 0, horasExtraTotal: 0, he50: 0, he100: 0, heNot: 0, diasExternoSemRdo: 0, obras: new Set() });
        return pesMap.get(k);
      };

      rdos.forEach(r => {
        const dd = r.dados || {}, dt = iso(r.data);
        (dd.pessoas || []).forEach(p => {
          if (!p.nome) return;
          vinculadosDia.add(`${dt}|${String(p.nome).trim().toUpperCase()}`);
          const x = getPes(p.nome);
          x.funcao = x.funcao || p.funcao || "";
          x.equipe = x.equipe || p.equipe || "";
          if (!mpFaltou(p)) { x.diasRdo++; x.obras.add(r.obra); } // quem faltou não conta como dia trabalhado
          const he = Number(p.horasExtra) || 0;
          x.horasExtraTotal += he;
          if (/100/.test(p.tipoHE || "")) x.he100 += he;
          else if (/not/i.test(p.tipoHE || "")) x.heNot += he;
          else x.he50 += he;
        });
        (dd.equipamentos || []).forEach(e => {
          const nome = e.nome || e.veiculoId || "Equipamento";
          const k = `${r.obra}|${nome.toUpperCase()}`;
          if (!eqpMap.has(k)) eqpMap.set(k, { obra: r.obra, nome, origem: e.origem || "", dias: 0, horasTrab: 0, horasParadas: 0 });
          const x = eqpMap.get(k);
          x.dias++;
          x.horasTrab += Number(e.horasTrab) || 0;
          x.horasParadas += Number(e.horasParadas) || 0;
        });
        (dd.pecas || []).forEach(pc => {
          const k = `${r.obra}|${String(pc.nomePeca || "").toUpperCase()}|${String(pc.etapa || "").toUpperCase()}`;
          if (!pecMap.has(k)) pecMap.set(k, { obra: r.obra, nomePeca: pc.nomePeca, etapa: pc.etapa || "", qtd: 0, volTotal: 0 });
          const x = pecMap.get(k);
          const q = Number(pc.qtd) || 0;
          x.qtd += q;
          x.volTotal += Number(pc.volTotal ?? (q * (Number(pc.volUnit) || 0))) || 0;
        });
      });

      chk(apontRes).forEach(a => {
        if (obraFiltro && !matchObraCampo(a.obra_manha, obraFiltro) && !matchObraCampo(a.obra_tarde, obraFiltro)) return;
        const dt = iso(a.data), kDia = `${dt}|${String(a.nome || "").trim().toUpperCase()}`;
        const x = getPes(a.nome);
        x.funcao = x.funcao || a.funcao || "";
        x.equipe = x.equipe || a.equipe || "";
        if (!vinculadosDia.has(kDia)) x.diasExternoSemRdo++;
      });

      return {
        pessoas: [...pesMap.values()].map(p => ({ ...p, obras: [...p.obras].sort().join(", ") })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
        equipamentos: [...eqpMap.values()].sort((a, b) => a.obra.localeCompare(b.obra) || a.nome.localeCompare(b.nome)),
        pecas: [...pecMap.values()].sort((a, b) => a.obra.localeCompare(b.obra) || a.nomePeca.localeCompare(b.nomePeca)),
        paradas: mpParadas(rdos), paradasQuem: mpParadasQuem(rdos),
        totalRdos: rdos.length,
      };
    }

    throw err("Ação não implementada: " + acao);
  };
})();
