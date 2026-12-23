// MONTAGEM · fotos do RDO do dia (até 10), guardadas em montagem_rdo_fotos com ocorrencia = MF_OC.
// Reduzidas no celular antes de enviar: lado maior até 1280 px, WebP (JPEG onde o navegador não gera WebP), cerca de 100 KB cada.
const MF_MAX = 10, MF_OC = "_rdo";
const MF_LADOS = [1280, 1024, 800], MF_QUALIDADES = [0.6, 0.5, 0.4];
const MF_LIMITE = 150000; // caracteres do data URL (~110 KB de imagem); o servidor confere o mesmo
const MF_IMG = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const mfOk = f => typeof f === "string" && f.length <= MF_LIMITE && MF_IMG.test(f);

function mfAbrirImagem(arq) {
  return new Promise((ok, falha) => {
    const img = new Image(), url = URL.createObjectURL(arq);
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error("Não foi possível ler essa imagem.")); };
    img.src = url;
  });
}
// tenta do maior para o menor: a primeira que couber no limite é a de melhor qualidade
async function mfReduzir(arq) {
  const img = await mfAbrirImagem(arq);
  for (const lado of MF_LADOS) {
    const e = Math.min(1, lado / Math.max(img.width, img.height));
    const c = h("canvas", { width: Math.max(1, Math.round(img.width * e)), height: Math.max(1, Math.round(img.height * e)) });
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); // PNG transparente viraria fundo preto em JPEG
    g.drawImage(img, 0, 0, c.width, c.height);
    for (const mime of ["image/webp", "image/jpeg"]) {
      for (const q of MF_QUALIDADES) {
        const d = c.toDataURL(mime, q);
        if (!d.startsWith("data:" + mime)) break; // navegador sem WebP devolve PNG: passa para JPEG
        if (d.length <= MF_LIMITE) return d;
      }
    }
  }
  throw new Error("Foto grande demais mesmo reduzida. Tente outra.");
}

// Seção de fotos do RDO. r: RDO aberto (r.fotosOcorrencias[MF_OC]). ativo(): o RDO ainda é o mesmo na tela.
function mfSecao(r, ro, ativo) {
  const box = h("div", { className: "mffotos" });
  const lista = () => (r.fotosOcorrencias ||= {})[MF_OC] ||= [];
  const escolher = galeria => {
    if (!r.existe) return aviso("Salve o RDO antes de anexar fotos.", true);
    const inp = h("input", { type: "file", accept: "image/*", ...(galeria ? { multiple: true } : { capture: "environment" }) });
    inp.onchange = () => enviar([...inp.files]);
    inp.click();
  };
  const enviar = async arqs => {
    const cabe = MF_MAX - lista().length;
    if (arqs.length > cabe) aviso(`Cabem só mais ${cabe} foto(s) neste RDO (máximo ${MF_MAX}). As outras ficaram de fora.`, true);
    for (const [i, arq] of arqs.slice(0, cabe).entries()) {
      try {
        aviso(`Reduzindo e salvando foto ${i + 1} de ${Math.min(arqs.length, cabe)}...`);
        const foto = await mfReduzir(arq);
        const id = await api("salvarFotoMontagemRDO", r.data, r.obra, MF_OC, foto);
        lista().push({ id, foto });
        if (ativo(r)) desenha();
        aviso(`Foto salva (${lgKB(foto)} KB).`);
      } catch (x) { aviso(x.message || "Não foi possível salvar a foto.", true); return; }
    }
  };
  const excluir = async f => {
    if (!(await confirmar("Remover esta foto do RDO?"))) return;
    try { await api("excluirFotoMontagemRDO", f.id); r.fotosOcorrencias[MF_OC] = lista().filter(x => x.id !== f.id); desenha(); aviso("Foto removida."); } catch (x) { /* api() já avisou */ }
  };
  const desenha = () => {
    const fs = lista();
    box.replaceChildren(
      h("p", { className: "dica" }, `${fs.length} de ${MF_MAX} fotos. Saem numa folha de anexo do RDO impresso.` + (fs.length ? ` Total: ${fs.reduce((s, f) => s + lgKB(f.foto), 0)} KB.` : "")),
      h("div", { className: "mfgrade" }, ...fs.map((f, i) => h("span", { className: "ocfoto" },
        h("img", { src: f.foto, alt: `Foto ${i + 1} do RDO (toque para ampliar)`, onclick: () => lgFotoVer(f.foto) }), h("small", {}, `foto ${i + 1} · ${lgKB(f.foto)} KB`),
        ...(ro ? [] : [h("button", { type: "button", className: "sec", "aria-label": `Remover foto ${i + 1}`, onclick: () => excluir(f) }, "×")])))),
      ...(ro || fs.length >= MF_MAX ? [] : [h("div", { className: "barra" },
        h("button", { type: "button", className: "sec", onclick: () => escolher(false) }, "📷 Tirar foto"),
        h("button", { type: "button", className: "sec", onclick: () => escolher(true) }, "Galeria"))]));
  };
  desenha();
  return box;
}
