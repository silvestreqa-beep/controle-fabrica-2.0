// Mapa da frota: o desenho 3D (Three.js + modelos CC0 da Kenney) fica em mapa3d/ e só é carregado ao abrir a aba MAPA.
// Aqui ficam o tipo do desenho e a cor de cada veículo (usados pelo index.html) e a ponte para o módulo 3D.
// Uso: const m = mapaFrota(canvas, { locais: [{nome, tipo, zona, veiculos: [{id, rotulo, placa, modelo, tipo, cor, reboque}]}], aoSelecionar });
//      m.repetir(); m.selecionar(id); m.parar();
(function () {
  const hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const normal = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[—–]/g, "-").toUpperCase();
  const VERSAO = "v2.091226-2";
  // devolve logo um controle; as chamadas feitas antes de o 3D carregar são repetidas depois
  window.mapaFrota = function (canvas, opcoes) {
    if (canvas._mapa) { // mapa anterior: desmonta e troca o canvas (contexto WebGL novo, sem resto do anterior)
      canvas._mapa.then(m => m && m.destruir()).catch(() => {});
      const novo = canvas.cloneNode(false); canvas.replaceWith(novo); canvas = novo;
    }
    const fila = [];
    const pronto = import("./mapa3d/mapa3d.js?" + VERSAO).then(mod => mod.criar(canvas, opcoes)).then(m => { fila.forEach(([f, a]) => m[f](...a)); return m; })
      .catch(e => { const info = document.getElementById("lgminfo"); if (info) info.textContent = "Não foi possível abrir o mapa 3D neste aparelho (" + (e && e.message || e) + "). A lista abaixo mostra onde está cada veículo."; return null; });
    canvas._mapa = pronto;
    const chamar = f => (...a) => pronto.then(m => (m ? m[f](...a) : fila.push([f, a])));
    return { repetir: chamar("repetir"), selecionar: chamar("selecionar"), parar: chamar("parar") };
  };
  // tipo do desenho pela categoria e pelo texto (descrição, marca, modelo)
  const MODELOS = [
    ["pickup", /strada|saveiro|toro|hilux|\bs-?10\b|ranger|amarok|montana|oroch|frontier|l200|picape|pick-?up|maverick|rampage/],
    ["van", /fiorino|kangoo|master|sprinter|ducato|daily|\bvan\b|furg|kombi|doblo|partner|expert|jumpy/],
    ["suv", /t-?cross|nivus|creta|renegade|compass|tracker|kicks|duster|hr-?v|taos|tiggo|pulse|fastback|ecosport|\bsong\b|yuan|captur|\bsuv\b/],
    ["sedan", /virtus|voyage|cronos|prisma|logan|corolla|civic|versa|sentra|\bcity\b|jetta|siena|hb20s|onix plus|seda/],
    ["mini", /mini|mobi|kwid|\bup\b|dolphin|\bbyd\b/],
    ["hatch", /polo|onix|hb20|argo|yaris|\bfit\b|\b208\b|march|sandero|\bka\b|etios/],
    ["compacto", /\bgol\b|fox|\buno\b|palio|celta|corsa|clio/],
  ];
  const NOMES_COR = [["branc", "#f0f1f3"], ["prat", "#c3c8d0"], ["cinz", "#8e98a4"], ["pret", "#3a3d46"], ["vermelh", "#e0383e"], ["azul", "#4a6fe0"],
    ["verde", "#3fa45c"], ["amarel", "#f0c020"], ["laranj", "#f08030"], ["marrom", "#8a5a38"], ["bege", "#e0d0a8"], ["vinho", "#902040"], ["dourad", "#d0a840"]];
  const SORTEIO = ["#e0443e", "#5470e0", "#3fa45c", "#f08a3c", "#8c5ad8", "#2aa8b0", "#d84888", "#e8b828"];
  window.mapaFrota.tipo = (categoria, texto) => {
    const c = normal(categoria).toLowerCase(), t = normal(texto).toLowerCase();
    if (/cavalo/.test(c)) return "cavalo";
    if (/carreta/.test(c)) return "carreta";
    if (/munck/.test(c) || /munck/.test(t)) return "munck";
    if (/guindaste/.test(c)) return "guindaste";
    if (/empilhadeira/.test(c)) return "empilhadeira";
    if (/retro/.test(c)) return "retro";
    if (/caminh|betoneira/.test(c)) return "caminhao";
    const m = MODELOS.find(([, re]) => re.test(t));
    return m ? m[0] : "compacto";
  };
  window.mapaFrota.cor = (nome, semente) => { const n = normal(nome).toLowerCase(), c = NOMES_COR.find(([k]) => n.includes(k)); return c ? c[1] : SORTEIO[hash(semente) % SORTEIO.length]; };
})();
