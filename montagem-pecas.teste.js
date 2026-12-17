// Confere as contas de montagem-pecas.js: node montagem-pecas.teste.js
const assert = require("assert");
global.br = s => s;
const { mpSituacao, mpContar, mpParadas } = require("./montagem-pecas.js");

// RDO antigo (3 montadas) + marcas novas por unidade
const un = mpSituacao(4, [
  { data: "2026-12-01", qtd: 3 },
  { data: "2026-12-02", n: 1, marcas: ["Solidarizada"] },
  { data: "2026-12-02", n: 4, marcas: ["Recebida", "Reprovada"], motivo: "trinca" },
  { data: "2026-12-03", n: 4, marcas: ["Resolvida", "Montada"] },
  { data: "2026-12-03", n: 2, marcas: ["Reprovada"], motivo: "furo fora" },
]);
assert.deepStrictEqual(mpContar(un), { Recebida: 1, Montada: 4, Solidarizada: 1, Acabamento: 0, Reprovada: 1 });
assert.strictEqual(un[3].m.Montada, "2026-12-03");
assert.strictEqual(un[1].rep.motivo, "furo fora");
// RDO antigo com mais montadas que o cadastro cria unidades a mais
assert.strictEqual(mpSituacao(1, [{ data: "2026-12-01", qtd: 2 }]).length, 2);

// horas paradas: pessoas paradas informadas ou, em ocorrência antiga, a equipe do RDO
const p = mpParadas([{ data: "2026-12-05", obra: "X", dados: { pessoas: [{}, {}, {}], ocorrencias: [
  { tipo: "Chuva", impactoHoras: 2, responsavel: "Clima", pessoasParadas: 6 },
  { tipo: "Frente", impactoHoras: 1.5 },
  { tipo: "Outros", impactoHoras: 0 },
] } }]);
assert.deepStrictEqual(p.map(x => [x.responsavel, x.hh]), [["Clima", 12], ["Não informado", 4.5]]);
console.log("ok");
