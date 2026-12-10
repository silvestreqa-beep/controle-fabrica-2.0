// Edge Function caixa-drive: guarda os comprovantes do caixa no Google Drive da empresa (Controle Fábrica 2.0).
// Publicar no Supabase com "Verify JWT" DESLIGADO: o retorno do Google chega sem login; cada ação confere o usuário aqui dentro.
// Segredos necessários (Edge Functions > Secrets): GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET.
// Permissão pedida ao Google: drive.file — só enxerga os arquivos criados por este app, nunca o resto do Drive.
const BASE = Deno.env.get("SUPABASE_URL"), ANON = Deno.env.get("SUPABASE_ANON_KEY"), SERVICO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const CID = Deno.env.get("GOOGLE_CLIENT_ID"), CSEG = Deno.env.get("GOOGLE_CLIENT_SECRET");
const RETORNO = BASE + "/functions/v1/caixa-drive";
const DRIVE = "https://www.googleapis.com/drive/v3", ENVIO = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
const MAX = 5 * 1024 * 1024, PASTA = "Controle Fábrica - Comprovantes do caixa", ESTADO_MS = 10 * 60 * 1000;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

class Aviso extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const json = (dados, status = 200) => new Response(JSON.stringify(dados), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const texto = (t, status = 200) => new Response(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

async function banco(caminho, opcoes = {}, chave = SERVICO, jwt = SERVICO) {
  const r = await fetch(BASE + "/rest/v1/" + caminho, { ...opcoes, headers: { apikey: chave, Authorization: "Bearer " + jwt, "Content-Type": "application/json", ...opcoes.headers } });
  if (!r.ok) { console.error("banco", caminho.split("?")[0], r.status, await r.text()); throw new Aviso("Não foi possível falar com o banco de dados.", 502); }
  const t = await r.text(); // "return=minimal" responde sem corpo
  return t ? JSON.parse(t) : null;
}
const gravarDrive = dados => banco("caixa_drive?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id: true, ...dados }) });
const lerDrive = async () => (await banco("caixa_drive?select=*"))[0] || {};

async function exigir(req, funcao) { // confere no banco, com o login de quem chamou
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) throw new Aviso("SESSAO_EXPIRADA", 401);
  const r = await fetch(BASE + "/rest/v1/rpc/" + funcao, { method: "POST", headers: { apikey: ANON, Authorization: "Bearer " + jwt, "Content-Type": "application/json" }, body: "{}" });
  if (r.status === 401) throw new Aviso("SESSAO_EXPIRADA", 401);
  if (!r.ok || (await r.json()) !== true) throw new Aviso("Sem permissão no caixa.", 403);
}

async function tokenGoogle(campos) {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: CID, client_secret: CSEG, ...campos }) });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  console.error("google token", r.status, j.error);
  if (j.error === "invalid_grant") throw new Aviso("A conexão com o Google Drive venceu. O ADMIN precisa conectar de novo.", 409);
  throw new Aviso("O Google não aceitou a conexão. Tente de novo.", 502);
}
async function google(url, acesso, opcoes = {}) {
  const r = await fetch(url, { ...opcoes, headers: { Authorization: "Bearer " + acesso, ...opcoes.headers } });
  if (!r.ok) { console.error("google drive", r.status, (await r.clone().text()).slice(0, 300)); }
  return r;
}
async function acessoDrive() {
  const d = await lerDrive();
  if (!d.refresh_token) throw new Aviso("Google Drive ainda não conectado. O ADMIN conecta em Caixa › Google Drive.", 409);
  return { d, acesso: (await tokenGoogle({ grant_type: "refresh_token", refresh_token: d.refresh_token })).access_token };
}
async function criarPasta(acesso) {
  const r = await google(DRIVE + "/files?fields=id", acesso, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: PASTA, mimeType: "application/vnd.google-apps.folder" }) });
  if (!r.ok) throw new Aviso("Não foi possível criar a pasta no Google Drive.", 502);
  return (await r.json()).id;
}

// tipo real pelos primeiros bytes: não confia no que o navegador declara
function tipoReal(b) {
  const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return ["image/webp", "webp"];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["image/jpeg", "jpg"];
  if (s(0, 5) === "%PDF-") return ["application/pdf", "pdf"];
  return null;
}
async function lancamento(id) {
  if (!/^\d{1,15}$/.test(id || "")) throw new Aviso("Lançamento inválido.");
  const l = (await banco("caixa_lancamentos?select=*&id=eq." + id))[0];
  if (!l) throw new Aviso("Lançamento não encontrado.", 404);
  return l;
}

async function enviar(req, id) {
  if (Number(req.headers.get("content-length") || 0) > MAX) throw new Aviso("Comprovante acima de 5 MB.", 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX) throw new Aviso("Comprovante acima de 5 MB.", 413);
  const tipo = tipoReal(bytes);
  if (!tipo) throw new Aviso("Envie uma foto ou um PDF.");
  const l = await lancamento(id);
  if (l.cancelado_em) throw new Aviso("Lançamento cancelado não recebe comprovante.");
  if (l.comprovante_id) throw new Aviso("Este lançamento já tem comprovante.");
  const { d, acesso } = await acessoDrive();
  const nome = `${l.data} ${l.tipo === "SAIDA" ? "Saída" : "Entrada"} R$ ${Number(l.valor).toFixed(2).replace(".", ",")} ${l.favorecido}${l.obra ? " - " + l.obra : ""} (nº ${l.id}).${tipo[1]}`;
  const mandar = pasta => {
    const lim = "cf2" + crypto.randomUUID();
    const corpo = new Blob([`--${lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: nome, parents: [pasta] })}\r\n--${lim}\r\nContent-Type: ${tipo[0]}\r\n\r\n`, bytes, `\r\n--${lim}--`]);
    return google(ENVIO, acesso, { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + lim }, body: corpo });
  };
  let pasta = d.pasta_id, r = pasta ? await mandar(pasta) : null;
  if (!r || r.status === 404) { // primeira vez, ou a pasta foi apagada no Drive
    pasta = await criarPasta(acesso); await gravarDrive({ pasta_id: pasta }); r = await mandar(pasta);
  }
  if (!r.ok) throw new Aviso(r.status === 403 ? "O Google Drive recusou o arquivo (sem espaço ou sem permissão)." : "Não foi possível enviar ao Google Drive. Tente de novo.", 502);
  const kb = Math.max(1, Math.round(bytes.length / 1024));
  await banco("caixa_lancamentos?id=eq." + l.id, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ comprovante_id: (await r.json()).id, comprovante_tipo: tipo[0], comprovante_kb: kb }) });
  return json({ ok: true, kb });
}

async function ver(id) {
  const l = await lancamento(id);
  if (!l.comprovante_id) throw new Aviso("Este lançamento não tem comprovante.", 404);
  const { acesso } = await acessoDrive();
  const r = await google(`${DRIVE}/files/${encodeURIComponent(l.comprovante_id)}?alt=media`, acesso);
  if (!r.ok) throw new Aviso(r.status === 404 ? "Arquivo não encontrado: foi apagado no Drive ou está na conta Google conectada antes." : "Não foi possível abrir o comprovante.", r.status === 404 ? 404 : 502);
  return new Response(r.body, { headers: { ...CORS, "Content-Type": l.comprovante_tipo, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

async function autorizar() {
  if (!CID || !CSEG) throw new Aviso("Faltam GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nos Secrets do Supabase.", 409);
  const estado = crypto.randomUUID() + crypto.randomUUID();
  await gravarDrive({ estado, estado_em: new Date().toISOString() });
  return json({ ok: true, url: "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: CID, redirect_uri: RETORNO, response_type: "code", scope: "https://www.googleapis.com/auth/drive.file", access_type: "offline", prompt: "select_account consent", state: estado }) });
}

async function retornoGoogle(p) { // aberto pelo Google, sem login: vale só com o código de uso único gerado para o ADMIN
  const d = await lerDrive();
  if (!d.estado || p.get("state") !== d.estado || Date.now() - new Date(d.estado_em).getTime() > ESTADO_MS) return texto("Este pedido de conexão venceu. Volte ao Controle Fábrica e clique em Conectar de novo.", 400);
  await gravarDrive({ estado: null, estado_em: null });
  if (!p.get("code")) return texto("Conexão cancelada. Pode fechar esta aba.");
  const t = await tokenGoogle({ grant_type: "authorization_code", code: p.get("code"), redirect_uri: RETORNO });
  if (!t.refresh_token || !String(t.scope || "").includes("drive.file")) return texto("A permissão do Google Drive não foi marcada. Conecte de novo e deixe a caixinha do Drive marcada.", 400);
  const quem = await google(DRIVE + "/about?fields=user(emailAddress)", t.access_token);
  const email = quem.ok ? (await quem.json()).user?.emailAddress || null : null;
  const pasta = email && email === d.email && d.pasta_id ? d.pasta_id : await criarPasta(t.access_token);
  await gravarDrive({ refresh_token: t.refresh_token, email, pasta_id: pasta, conectado_em: new Date().toISOString() });
  return texto("Google Drive conectado" + (email ? " (" + email + ")" : "") + ". Pode fechar esta aba e voltar ao Controle Fábrica.");
}

async function desconectar() {
  const d = await lerDrive();
  if (d.refresh_token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: d.refresh_token }) }).catch(e => console.error("revoke", e.message));
  await gravarDrive({ refresh_token: null, conectado_em: null }); // e-mail e pasta ficam: reconectar a mesma conta reaproveita a pasta
  return json({ ok: true });
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const p = new URL(req.url).searchParams, acao = p.get("acao"), metodo = req.method;
  try {
    if (!acao && metodo === "GET" && p.has("state")) return await retornoGoogle(p);
    if (acao === "estado" && metodo === "GET") { await exigir(req, "caixa_pode"); const d = await lerDrive(); return json({ ok: true, conectado: !!d.refresh_token, email: d.refresh_token ? d.email || "" : "", configurado: !!(CID && CSEG) }); }
    if (acao === "ver" && metodo === "GET") { await exigir(req, "caixa_pode"); return await ver(p.get("id")); }
    if (acao === "enviar" && metodo === "POST") { await exigir(req, "caixa_pode"); return await enviar(req, p.get("id")); }
    if (acao === "autorizar" && metodo === "POST") { await exigir(req, "caixa_admin"); return await autorizar(); }
    if (acao === "desconectar" && metodo === "POST") { await exigir(req, "caixa_admin"); return await desconectar(); }
    throw new Aviso("Ação desconhecida.", 404);
  } catch (e) {
    if (!(e instanceof Aviso)) console.error(e);
    const msg = e instanceof Aviso ? e.message : "Erro no servidor do comprovante.";
    return acao ? json({ ok: false, erro: msg }, e.status || 500) : texto(msg, e.status || 500);
  }
});