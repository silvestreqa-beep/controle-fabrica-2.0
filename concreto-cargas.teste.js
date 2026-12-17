// node concreto-cargas.teste.js  →  "ok"
const assert = require("assert");
const { ccNotas, ccSomar, ccParaDia } = require("./concreto-cargas.js");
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
console.log("ok");
