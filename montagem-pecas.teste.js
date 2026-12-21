// Confere as contas de montagem-pecas.js: node montagem-pecas.teste.js
const assert = require("assert");
global.br = s => s;
const { mpSituacao, mpContar, mpParadas, mpHH, mpHorasEntre, mpAcertarParada, mpTemConteudo } = require("./montagem-pecas.js");

// RDO antigo (3 montadas) + marcas novas por unidade
const un = mpSituacao(4, [
  { data: "2026-12-01", qtd: 3 },
  { data: "2026-12-02", n: 1, marcas: ["Solidarizada"] },
  { data: "2026-12-02", n: 4, marcas: ["Recebida", "Reprovada"], motivo: "trinca" },
  { data: "2026-12-03", n: 4, marcas: ["Resolvida", "Montada"] },
  { data: "2026-12-03", n: 2, marcas: ["Reprovada"], motivo: "furo fora" },
]);
assert.deepStrictEqual(mpContar(un), { Recebida: 1, Montada: 4, Solidarizada: 1, Acabamento: 0, Reprovada: 1, Devolvida: 0 });
assert.strictEqual(un[3].m.Montada, "2026-12-03");
assert.strictEqual(un[1].rep.motivo, "furo fora");
// reparada tira a reprovação; devolvida volta para a fábrica (zera as etapas) até ser recebida de novo
const dv = mpSituacao(2, [
  { data: "2026-12-01", n: 1, marcas: ["Recebida", "Montada"] },
  { data: "2026-12-01", n: 2, marcas: ["Recebida", "Reprovada"], motivo: "trinca" },
  { data: "2026-12-02", n: 1, marcas: ["Reparada"] },
  { data: "2026-12-02", n: 2, marcas: ["Devolvida"], motivo: "trinca grande" },
]);
assert.deepStrictEqual(mpContar(dv), { Recebida: 1, Montada: 1, Solidarizada: 0, Acabamento: 0, Reprovada: 0, Devolvida: 1 });
assert.strictEqual(dv[1].dev.motivo, "trinca grande");
const dv2 = mpSituacao(2, [{ data: "2026-12-01", n: 2, marcas: ["Recebida", "Devolvida"], motivo: "x" }, { data: "2026-12-09", n: 2, marcas: ["Recebida"] }]);
assert.deepStrictEqual([dv2[1].dev, dv2[1].m.Recebida], [null, "2026-12-09"]);
// RDO antigo com mais montadas que o cadastro cria unidades a mais
assert.strictEqual(mpSituacao(1, [{ data: "2026-12-01", qtd: 2 }]).length, 2);

// horas paradas: pessoas paradas informadas ou, em ocorrência antiga, a equipe do RDO
const p = mpParadas([{ data: "2026-12-05", obra: "X", dados: { pessoas: [{}, {}, {}], ocorrencias: [
  { tipo: "Chuva", impactoHoras: 2, responsavel: "Clima", pessoasParadas: 6 },
  { tipo: "Frente", impactoHoras: 1.5 },
  { tipo: "Outros", impactoHoras: 0 },
] } }]);
assert.deepStrictEqual(p.map(x => [x.responsavel, x.hh]), [["Clima", 12], ["Não informado", 4.5]]);
// parada com início, fim e pessoas
assert.strictEqual(mpHorasEntre("08:00", "09:30"), 1.5);
assert.strictEqual(mpHorasEntre("13:10", "13:30"), 0.33);
assert.strictEqual(mpHorasEntre("10:00", "09:00"), null);
assert.strictEqual(mpHorasEntre("", "09:00"), null);
const par = mpAcertarParada({ inicio: "07:00", fim: "10:00", pessoasNomes: ["A", "B", "C", "D"], impactoHoras: 0 });
assert.strictEqual(par.impactoHoras, 3); assert.strictEqual(par.pessoasParadas, 4); assert.strictEqual(mpHH(par, 9), 12);
const antiga = mpAcertarParada({ impactoHoras: 2, pessoasParadas: 5 }); // RDO antigo, sem horário
assert.strictEqual(antiga.impactoHoras, 2); assert.strictEqual(antiga.pessoasParadas, 5);
// parada sem descrição não pode sumir ao salvar; linha em branco sai
assert.ok(mpTemConteudo({ tipo: "Outros", inicio: "08:00", fim: "09:30", impactoHoras: 1.5 })); assert.ok(mpTemConteudo({ impactoHoras: 2 })); assert.ok(mpTemConteudo({ acao: "x" }));
assert.ok(!mpTemConteudo({ tipo: "Outros", descricao: "", acao: "", inicio: "", fim: "", pessoasNomes: [], impactoHoras: 0 }));
console.log("ok");
