// node concreto-cargas.teste.js  →  "ok"
const assert = require("assert");
const { ccNotas, ccSomar, ccParaDia, ccFck, ccPrecoNaData, ccValores, ccSugerirCentro } = require("./concreto-cargas.js");
// uma nota que foi para quatro aplicações no mesmo dia (dados de exemplo)
const C = [
  { id: 1, data: "2026-11-03", fornecedorId: 1, nota: "1001", produto: "FCK 40", codigo: "40B0", volume: 1.2, aplicacao: "OBRA A", frete: "NOSSO" },
  { id: 2, data: "2026-11-03", fornecedorId: 1, nota: "1001", produto: "FCK 40", codigo: "40B0", volume: 2.5, aplicacao: "OBRA B", frete: "NOSSO" },
  { id: 3, data: "2026-11-03", fornecedorId: 1, nota: "1001", produto: "FCK 40", codigo: "40B0", volume: 0.8, aplicacao: "OBRA C", frete: "NOSSO" },
  { id: 4, data: "2026-11-03", fornecedorId: 1, nota: "1001", produto: "FCK 40", codigo: "40B0", volume: 0.5, aplicacao: "SOBRA", frete: "NOSSO", boletimId: 9 },
  { id: 5, data: "2026-11-05", fornecedorId: 1, nota: "1002", produto: "FCK 40", codigo: "40B0", volume: 3, aplicacao: "OBRA B", frete: "FORNECEDOR" },
  { id: 6, data: "2026-11-05", fornecedorId: 2, nota: "1002", produto: "FCK 30", codigo: "30B0", volume: 5, aplicacao: "OBRA B", frete: "FORNECEDOR" },
];
const n = ccNotas(C);
assert.strictEqual(n.length, 3); // mesma nota de fornecedores diferentes é outro caminhão
assert.strictEqual(n[2].nota, "1001"); // mais recente primeiro
assert.strictEqual(n[2].volume, 5); // 1,2 + 2,5 + 0,8 + 0,5 sem erro de vírgula
assert.strictEqual(n[2].linhas.length, 4);
assert.strictEqual(n[2].travada, true);
assert.strictEqual(n[0].travada, false);
assert.deepStrictEqual(ccSomar(C, "aplicacao")[0], { nome: "OBRA B", volume: 10.5 });
assert.strictEqual(ccParaDia(C).reduce((s, x) => s + x.VOLUME, 0).toFixed(3), "13.000");
// preço na data, valor real com frete nosso e economia (números de exemplo)
assert.strictEqual(ccFck("40B0"), "40 MPa");
const P = [{ fornecedorId: 1, produto: "FCK 40", preco: 500, vigencia: "2026-01-01" }, { fornecedorId: 1, produto: "FCK 40", preco: 550, vigencia: "2026-10-15" }];
assert.strictEqual(ccPrecoNaData(P, 1, "FCK 40", "2026-10-14"), 500);
assert.strictEqual(ccPrecoNaData(P, 1, "FCK 40", "2026-10-15"), 550);
assert.strictEqual(ccPrecoNaData(P, 1, "FCK 40", "2025-12-31"), null);
assert.deepStrictEqual(ccValores(2.5, 550, "NOSSO", 80), { precoM3: 550, total: 1375, realM3: 470, totalReal: 1175, economia: 200 });
assert.strictEqual(ccValores(2.5, 550, "FORNECEDOR", 80).economia, 0);
// centro de custo sugerido (obras de exemplo)
const O = [{ ab: "001-XYZ-2026 - GALPAO NORTE", nome: "NORTE", etapas: ["FASE A", "FASE B"] }, { ab: "002-XYZ-2026 - GALPAO NORTE", nome: "NORTE", etapas: ["PONTE SUL"] },
  { ab: "FABRICA", nome: "FABRICA", etapas: [] }, { ab: "FABRICA BLOCOS", nome: "FABRICA BLOCOS DE CONCRETO", etapas: [] }, { ab: "TECNOVA", nome: "TECNOVA", etapas: [] }];
assert.strictEqual(ccSugerirCentro("GALPÃO NORTE - PONTE SUL", O), "002-XYZ-2026 - GALPAO NORTE — PONTE SUL");
assert.strictEqual(ccSugerirCentro("SOBRA DE BLOCOS FABRICA", O), "FABRICA BLOCOS");
assert.strictEqual(ccSugerirCentro("TEC NOVA", O), "TECNOVA");
assert.strictEqual(ccSugerirCentro("LUGAR NENHUM", O), "");
assert.strictEqual(ccSugerirCentro("lugar nenhum", O, { "LUGAR NENHUM": "FABRICA" }), "FABRICA");
console.log("ok");
