// BIBLIOTECA DE DESENHOS do módulo Alojamentos: casas por tipo, manutenção, itens e morador, no mesmo traço
// (plano, cores quentes, sombra cinza embaixo). Desenhos fixos, sem dado do usuário: podem entrar como innerHTML.
// Sem degradê de propósito: o mesmo id de degradê repetido na página quebra no Chrome quando a primeira cópia some.
const ALA_SOMBRA = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="4.5" fill="#dfe3e8"/>`;
const ALA_CASA = "0 0 120 92", ALA_ITEM = "0 0 64 64";
const ALA_JANELA = (x, y, w, hh) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="1" fill="#3e4752"/><rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${hh - 3}" fill="#9fd6f2"/><path d="M${x + w / 2} ${y + 1.5}v${hh - 3}M${x + 1.5} ${y + hh / 2}h${w - 3}" stroke="#3e4752" stroke-width="1.4"/><path d="M${x + 3} ${y + hh - 4}l${w / 3} -${hh / 2.2}" stroke="#fff" stroke-width="1.2" opacity=".7"/>`;

const AL_ARTE = {
  // ---- casas (os 4 modelos e os outros tipos) ----
  CASA_SUITE: [ALA_CASA, "Casa tradicional", ALA_SOMBRA(60, 86, 50)
    + `<rect x="22" y="46" width="76" height="38" fill="#f7e8c9"/><rect x="22" y="78" width="76" height="6" fill="#e3c99a"/>`
    + `<path d="M10 48 33 22h54l23 26z" fill="#d0603f"/><path d="M16 41h88M22 34h76M28 28h64" stroke="#b44a30" stroke-width="1.6"/>`
    + [30, 40, 50, 60, 70, 80, 90].map(x => `<path d="M${x} 23v24" stroke="#b44a30" stroke-width=".9" opacity=".55"/>`).join("")
    + `<rect x="31" y="19.5" width="58" height="4" rx="2" fill="#a63f28"/><rect x="8" y="46" width="104" height="4" rx="2" fill="#a63f28"/>`
    + `<path d="M51 84V64a9 9 0 0 1 18 0v20z" fill="#7b4a2c"/><path d="M60 55v29" stroke="#5e3720" stroke-width="1.4"/><circle cx="57.5" cy="71" r="1.3" fill="#f0b23e"/><circle cx="62.5" cy="71" r="1.3" fill="#f0b23e"/>`
    + `<rect x="25" y="57" width="5" height="14" fill="#3d8a4c"/><rect x="45" y="57" width="5" height="14" fill="#3d8a4c"/>` + ALA_JANELA(30, 57, 15, 14)
    + `<rect x="70" y="57" width="5" height="14" fill="#3d8a4c"/><rect x="90" y="57" width="5" height="14" fill="#3d8a4c"/>` + ALA_JANELA(75, 57, 15, 14)],
  CONTAINER: [ALA_CASA, "Casa container", ALA_SOMBRA(60, 86, 48)
    + `<rect x="15" y="36" width="90" height="46" fill="#ec8a2e"/>`
    + Array.from({ length: 21 }, (_, i) => `<rect x="${17 + i * 4.2}" y="40" width="1.8" height="38" fill="#d6741c"/>`).join("")
    + `<rect x="15" y="36" width="90" height="4" fill="#c8641a"/><rect x="15" y="78" width="90" height="4" fill="#c8641a"/>`
    + `<rect x="15" y="36" width="5" height="5" fill="#6e3610"/><rect x="100" y="36" width="5" height="5" fill="#6e3610"/><rect x="15" y="77" width="5" height="5" fill="#6e3610"/><rect x="100" y="77" width="5" height="5" fill="#6e3610"/>`
    + `<rect x="11" y="29" width="98" height="6" rx="1" fill="#46505b"/><rect x="13" y="35" width="94" height="1.6" fill="#2d343c"/>`
    + `<rect x="24" y="45" width="17" height="33" fill="#2f3b47"/><rect x="26" y="47" width="6" height="29" fill="#9fd6f2"/><rect x="33" y="47" width="6" height="29" fill="#9fd6f2"/><path d="M34.5 58v6" stroke="#2f3b47" stroke-width="1.4"/>`
    + `<rect x="50" y="45" width="46" height="22" fill="#2f3b47"/><rect x="52" y="47" width="13" height="18" fill="#9fd6f2"/><rect x="66.5" y="47" width="13" height="18" fill="#9fd6f2"/><rect x="81" y="47" width="13" height="18" fill="#9fd6f2"/>`
    + `<path d="M55 62l8-12M69 62l8-12" stroke="#fff" stroke-width="1.3" opacity=".75"/>`],
  PREMOLDADA: [ALA_CASA, "Casa pré-moldada", ALA_SOMBRA(60, 86, 48)
    + `<rect x="10" y="27" width="100" height="7" fill="#b9c0c8"/><rect x="10" y="27" width="100" height="2" fill="#d9dee3"/><rect x="18" y="34" width="84" height="5" fill="#99a2ac"/>`
    + `<rect x="19" y="34" width="8" height="48" fill="#8b95a0"/><rect x="93" y="34" width="8" height="48" fill="#8b95a0"/>`
    + `<rect x="27" y="39" width="66" height="43" fill="#d5dade"/><path d="M49 39v43M71 39v43" stroke="#b4bbc3" stroke-width="2"/>`
    + [33, 43, 55, 65, 77, 87].map(x => `<circle cx="${x}" cy="44" r="1.4" fill="#8b95a0"/>`).join("")
    + ALA_JANELA(31, 52, 13, 12) + ALA_JANELA(76, 52, 13, 12)
    + `<rect x="54" y="58" width="12" height="24" fill="#8e5b34"/><circle cx="63.5" cy="70" r="1.2" fill="#f0b23e"/>`],
  KITNET: [ALA_CASA, "Kitnet", ALA_SOMBRA(60, 86, 50)
    + `<rect x="50" y="22" width="20" height="10" rx="3" fill="#3f8fd8"/><rect x="50" y="25" width="20" height="2" fill="#6eaee6"/>`
    + `<rect x="12" y="38" width="96" height="44" fill="#f8dcad"/><rect x="9" y="33" width="102" height="5.5" rx="1" fill="#d99c5c"/>`
    + `<rect x="43" y="38" width="2.5" height="44" fill="#e3bd85"/><rect x="75" y="38" width="2.5" height="44" fill="#e3bd85"/>`
    + [27, 59, 91].map((c, i) => `<path d="M${c - 13} 52h13l-2 -4h-9z" fill="#d64b3a"/><rect x="${c - 10.5}" y="54.5" width="7" height="3.4" rx=".6" fill="#4a3020"/><text x="${c - 7}" y="57.4" font-size="3" font-family="Arial, sans-serif" font-weight="700" fill="#fff" text-anchor="middle">0${i + 1}</text>`
      + `<rect x="${c - 12}" y="59" width="10" height="23" fill="#7b4a2c"/><circle cx="${c - 4.3}" cy="71" r="1" fill="#f0b23e"/>` + ALA_JANELA(c + 1, 62, 10, 8)).join("")],
  VAGA: [ALA_CASA, "Vaga individual", ALA_SOMBRA(62, 84, 48)
    + `<rect x="14" y="34" width="10" height="44" rx="2.5" fill="#8a5a35"/><rect x="102" y="52" width="7" height="26" rx="2" fill="#8a5a35"/>`
    + `<rect x="18" y="66" width="90" height="8" fill="#a8703f"/><rect x="20" y="74" width="5" height="8" fill="#7b4a2c"/><rect x="100" y="74" width="5" height="8" fill="#7b4a2c"/>`
    + `<rect x="23" y="55" width="80" height="12" rx="3" fill="#f3f5f8"/><rect x="25" y="47" width="21" height="10" rx="4.5" fill="#fff" stroke="#d6dbe1"/>`
    + `<rect x="48" y="53" width="55" height="14" rx="3" fill="#4f7fd1"/><rect x="48" y="53" width="9" height="14" rx="2" fill="#7099e0"/><path d="M62 60h36" stroke="#3d68b5" stroke-width="1.2"/>`],
  LOCACAO: [ALA_CASA, "Casa de locação", ALA_SOMBRA(58, 86, 50)
    + `<rect x="16" y="46" width="66" height="38" fill="#dcebf7"/><path d="M8 48 49 20l41 28z" fill="#4c72a8"/><rect x="6" y="46" width="86" height="4" rx="2" fill="#3b5d8c"/>`
    + `<rect x="42" y="60" width="14" height="24" fill="#7b4a2c"/><circle cx="53" cy="72" r="1.3" fill="#f0b23e"/>` + ALA_JANELA(22, 57, 14, 13) + ALA_JANELA(62, 57, 14, 13)
    + `<rect x="101" y="50" width="3" height="34" fill="#7b4a2c"/><rect x="88" y="44" width="29" height="17" rx="2" fill="#f0b23e" stroke="#c48a1c"/>`
    + `<circle cx="96" cy="52.5" r="3.4" fill="none" stroke="#5a3a12" stroke-width="2"/><path d="M99.4 52.5h11M107 52.5v3.5M110 52.5v3" stroke="#5a3a12" stroke-width="2"/>`],
  SITIO: [ALA_CASA, "Local sítio", ALA_SOMBRA(60, 86, 52)
    + `<rect x="34" y="46" width="46" height="38" fill="#c9503f"/><path d="M29 48 57 24l28 24z" fill="#7f3328"/><rect x="27" y="46" width="60" height="4" rx="2" fill="#6a2a21"/>`
    + `<rect x="48" y="60" width="18" height="24" fill="#f4efe6"/><path d="M48 60l18 24M66 60 48 84" stroke="#c9503f" stroke-width="2"/><rect x="52" y="51" width="10" height="6" fill="#f4efe6"/>`
    + `<rect x="98" y="58" width="5" height="26" fill="#7b4a2c"/><circle cx="100" cy="48" r="13" fill="#4f9d52"/><circle cx="91" cy="56" r="8" fill="#5bab5d"/><circle cx="109" cy="56" r="8" fill="#468c49"/>`
    + `<path d="M6 70h24M6 77h24" stroke="#b98a58" stroke-width="2.4"/>` + [8, 16, 24].map(x => `<rect x="${x}" y="66" width="3" height="18" rx="1" fill="#a57647"/>`).join("")],
  SEM: [ALA_CASA, "Tipo a definir", ALA_SOMBRA(60, 86, 46)
    + `<rect x="24" y="46" width="72" height="38" fill="#eef1f4" stroke="#b5bcc4" stroke-width="1.6" stroke-dasharray="5 4"/><path d="M14 48 60 20l46 28z" fill="#dfe3e8" stroke="#b5bcc4" stroke-width="1.6" stroke-dasharray="5 4"/>`
    + `<text x="60" y="76" font-size="28" font-family="Arial, sans-serif" font-weight="700" fill="#7b8794" text-anchor="middle">?</text>`],
  // ---- manutenção ----
  ELETRICA: [ALA_ITEM, "Elétrica", ALA_SOMBRA(32, 59, 20)
    + `<rect x="13" y="8" width="38" height="46" rx="7" fill="#f4f6f9" stroke="#c9d0d8" stroke-width="2"/><path d="M35 13 22 34h9l-4 16 15-22h-9l4-15z" fill="#f5b83d" stroke="#c98a14" stroke-width="1.6" stroke-linejoin="round"/>`],
  HIDRAULICA: [ALA_ITEM, "Hidráulica", ALA_SOMBRA(32, 59, 20)
    + `<rect x="6" y="14" width="10" height="16" rx="2" fill="#8b95a0"/><path d="M16 18h22a10 10 0 0 1 10 10v6h-8v-5a3 3 0 0 0-3-3H16z" fill="#a3acb6"/><rect x="24" y="9" width="6" height="9" fill="#8b95a0"/><rect x="18" y="6" width="18" height="4" rx="2" fill="#d6413b"/>`
    + `<path d="M44 40c-4 6-6 9-6 12a6 6 0 0 0 12 0c0-3-2-6-6-12z" fill="#3f8fd8"/><path d="M41.5 51a3 3 0 0 0 2.5 3" stroke="#fff" stroke-width="1.3" fill="none"/>`],
  LIMPEZA: [ALA_ITEM, "Limpeza", ALA_SOMBRA(32, 59, 22)
    + `<path d="M40 4 26 40" stroke="#a8703f" stroke-width="4" stroke-linecap="round"/><path d="M19 38h16l4 14H13z" fill="#f0b23e"/><path d="M17 44l-2 8M22 44l-1 8M27 44v8M32 44l1 8M36 44l2 8" stroke="#c98a14" stroke-width="1.3"/>`
    + `<path d="M40 34h16l-2 20H42z" fill="#3f8fd8"/><path d="M41 38h14" stroke="#6eaee6" stroke-width="2"/><path d="M41 34a7 6 0 0 1 14 0" stroke="#2f6fb0" stroke-width="2" fill="none"/>`],
  // ---- itens obrigatórios ----
  ARMARIO: [ALA_ITEM, "Armário", ALA_SOMBRA(32, 59, 20)
    + `<rect x="14" y="6" width="36" height="50" rx="2" fill="#a8703f"/><rect x="17" y="9" width="14" height="44" fill="#c08550"/><rect x="33" y="9" width="14" height="44" fill="#c08550"/><circle cx="29" cy="31" r="1.6" fill="#f0b23e"/><circle cx="35" cy="31" r="1.6" fill="#f0b23e"/><rect x="16" y="56" width="4" height="3" fill="#7b4a2c"/><rect x="44" y="56" width="4" height="3" fill="#7b4a2c"/>`],
  CAMA: [ALA_ITEM, "Cama", ALA_SOMBRA(32, 58, 26)
    + `<rect x="6" y="22" width="6" height="30" rx="2" fill="#8a5a35"/><rect x="54" y="32" width="5" height="20" rx="2" fill="#8a5a35"/><rect x="8" y="44" width="50" height="6" fill="#a8703f"/>`
    + `<rect x="12" y="36" width="44" height="9" rx="2.5" fill="#f3f5f8"/><rect x="13" y="30" width="13" height="8" rx="3.5" fill="#fff" stroke="#d6dbe1"/><rect x="28" y="34" width="28" height="11" rx="2.5" fill="#4f7fd1"/><rect x="28" y="34" width="6" height="11" rx="2" fill="#7099e0"/>`],
  COLCHAO: [ALA_ITEM, "Colchão", ALA_SOMBRA(32, 56, 27)
    + `<rect x="6" y="30" width="52" height="22" rx="6" fill="#4f7fd1"/><rect x="6" y="30" width="52" height="8" rx="6" fill="#7099e0"/><rect x="6" y="35" width="52" height="3" fill="#7099e0"/>`
    + `<path d="M8 44h48" stroke="#3d68b5" stroke-width="1.4" stroke-dasharray="3 2.5"/>` + [16, 26, 38, 48].map(x => `<circle cx="${x}" cy="44" r="1.3" fill="#2f5aa3"/>`).join("")
    + `<rect x="40" y="46" width="10" height="4" rx="1" fill="#f3f5f8"/>`],
  VENTILADOR: [ALA_ITEM, "Ventilador", ALA_SOMBRA(32, 59, 16)
    + `<rect x="30" y="38" width="4" height="16" fill="#8b95a0"/><rect x="20" y="52" width="24" height="5" rx="2.5" fill="#46505b"/><circle cx="32" cy="24" r="19" fill="#eef1f4" stroke="#9aa5b1" stroke-width="2"/>`
    + [0, 120, 240].map(a => `<ellipse cx="32" cy="15" rx="5.5" ry="9" fill="#3f8fd8" transform="rotate(${a} 32 24)"/>`).join("") + `<circle cx="32" cy="24" r="3.5" fill="#46505b"/>`],
  ROUPA_CAMA: [ALA_ITEM, "Roupa de cama", ALA_SOMBRA(32, 59, 22)
    + `<rect x="10" y="44" width="44" height="10" rx="2" fill="#4f7fd1"/><rect x="12" y="34" width="40" height="10" rx="2" fill="#f3f5f8" stroke="#d6dbe1"/><rect x="11" y="24" width="42" height="10" rx="2" fill="#9fd6f2"/>`
    + `<path d="M10 49h44M12 39h40M11 29h42" stroke="#fff" stroke-width="1" opacity=".6"/><rect x="18" y="12" width="28" height="12" rx="5" fill="#fff" stroke="#d6dbe1"/>`],
  TAMPA_PRIVADA: [ALA_ITEM, "Tampa da privada", ALA_SOMBRA(30, 59, 18)
    + `<rect x="14" y="8" width="24" height="16" rx="3" fill="#f4f6f9" stroke="#c9d0d8" stroke-width="1.6"/><rect x="21" y="5" width="10" height="3" rx="1.5" fill="#9aa5b1"/>`
    + `<path d="M12 28h32c0 10-6 16-12 18v8H22v-8c-6-2-10-8-10-18z" fill="#fff" stroke="#c9d0d8" stroke-width="1.6"/><rect x="10" y="24" width="38" height="5" rx="2.5" fill="#3f8fd8"/>`],
  // ---- pessoas ----
  MORADOR: [ALA_ITEM, "Morador", ALA_SOMBRA(32, 59, 18)
    + `<path d="M14 56c0-12 8-18 18-18s18 6 18 18z" fill="#4f7fd1"/><path d="M28 38h8l-4 8z" fill="#f3f5f8"/><circle cx="32" cy="26" r="10" fill="#f2c29b"/>`
    + `<path d="M20 24a12 11 0 0 1 24 0z" fill="#f5b83d"/><rect x="18" y="22" width="28" height="3.5" rx="1.75" fill="#d99a1e"/><rect x="30" y="13" width="4" height="9" rx="2" fill="#ffd166"/>`],
};
// desenho da biblioteca como elemento; quem chama escolhe o tamanho pela classe
function alArte(chave, cls = "alarte") {
  const [vb, nome, corpo] = AL_ARTE[chave] || AL_ARTE.SEM, s = h("span", { className: cls, "aria-hidden": "true", title: nome });
  s.innerHTML = `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${corpo}</svg>`;
  return s;
}

if (typeof module !== "undefined") module.exports = { AL_ARTE };
