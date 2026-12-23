const CACHE = "cf2-v234"; // prefixo próprio: a 1.0 está no mesmo domínio (github.io) e divide o Cache Storage
// biblioteca do Supabase (outro site): sem ela no aparelho, o programa não abre sem internet
const SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.min.js";
const ARQUIVOS = ["./", "index.html", "config.js", "supabase-api.js", "comercial-regras.js", "comercial-servicos.js", "comercial-proposta.js", "comercial-itens.js", "comercial-horas.js", "comercial-ciclo.js", "obra-documentos.js", "kickoff-inicio.js", "xlsx.js", "obras.js", "concreto.js", "frota.js", "frota-mapa.js", "caixa.js", "caixa-mais.js", "caixa-pedidos.js", "ferias.js", "ferias-tela.js", "empresas-grupo.js", "equipes-a2.js", "equipes-dia.js", "so-leitura.js", "ferias-janelas.js", "ferias-folha.js", "ferias-folha-janela.js", "seguranca.js", "seguranca-janela.js", "seguranca-agenda.js", "seguranca-itens.js", "seguranca-fichas.js", "seguranca-dds.js", "financeiro.js", "concreto-cargas.js", "planejamento-gantt.js", "calendario.js", "medicoes.js", "medicoes-janelas.js", "offline.js", "alojamentos-arte.js", "alojamentos.js", "avisos.js", "pessoas-sinais.js", "janelas.js", "rascunho.js", "montagem-pecas.js", "assinatura.js", "montagem-fotos.js", "montagem-impressao.js", "montagem-rdo-janelas.js", "montagem-rdo-etapas.js", "montagem-rdo-paradas.js", "montagem-rdo.js", "montagem-rdo.css", "qualidade.js", "atividade.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.png", "modulo-apontamento.png", "modulo-concreto.png", "modulo-logistica.png", "modulo-qualidade.png", "modulo-comercial.png", "modulo-engenharia.png", "modulo-montagem.png", "modulo-administracao.png", "modulo-planejamento.png", "modulo-financeiro.png", "modulo-seguranca.png"];

addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS).then(() => c.add(SDK).catch(() => {}))).then(() => skipWaiting()));
});

addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("cf2-") && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim()));
});

// Rede primeiro (atualizações chegam logo); o cache só vale offline. A API (outro origin) nem passa por aqui.
addEventListener("fetch", e => {
  const r = e.request;
  if (r.url === SDK) return e.respondWith(caches.match(SDK).then(x => x || fetch(r).then(res => { // versão fixa: pode vir do aparelho primeiro
    if (res.ok || res.type === "opaque") { const copia = res.clone(); caches.open(CACHE).then(c => c.put(SDK, copia)); }
    return res;
  })));
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  // guarda sem a query: links ?convite= / ?ver= trazem tokens que não devem ficar no cache do aparelho
  const u = new URL(r.url); u.search = "";
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(u.href, copia)); }
    return res;
  }).catch(() => caches.match(u.href).then(x => x || caches.match("index.html"))));
});
