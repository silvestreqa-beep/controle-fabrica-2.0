// node medicoes.teste.js  →  "ok"  (números fictícios)
const assert = require("assert");
const { medResumo, medAlertas } = require("./medicoes.js");
const adt = (ref, valor, abertos = []) => ({ ref, titulo: ref, valor, abertos, aceitaEm: "2026-01-10" });
const d = (o = {}) => ({ contratos: [], medicoes: [], pleitos: [], propostas: [{ obra: "X", cliente: "C", valor: 1000, aditivos: [adt("A1", 200.1), adt("A2", null, [{ u: "dia", p: 50 }])] }], ...o });
const med = bruto => ({ obra: "X", numero: 1, status: "PAGA", bruto, glosa: 0, amortizacao: 0, retencao: 0, liquido: bruto });

// o aditivo soma no contrato, venha o valor original da proposta ou dos Dados do contrato
assert.strictEqual(medResumo("X", d()).total, 1200.1);
assert.strictEqual(medResumo("X", d({ contratos: [{ obra: "X", valor: 5000 }] })).total, 5200.1);
// só aditivos no programa: o contrato fica sem valor, sem virar zero
assert.deepStrictEqual((r => [r.contrato, r.total])(medResumo("X", d({ propostas: [{ obra: "X", valor: null, aditivos: [adt("A1", 200)] }] }))), [null, 200]);
// programa novo com o banco antigo (sem aditivos na resposta)
assert.strictEqual(medResumo("X", d({ propostas: [{ obra: "X", valor: 1000 }] })).total, 1000);
// medido acima do fechado com preço por dia é aviso, não erro
assert.strictEqual(medAlertas(d({ medicoes: [med(1300)] }), "2026-02-01")[0].nivel, "alerta");
// a mesma cobrança como pleito e como aditivo
const ple = { obra: "X", titulo: "Horas", status: "APROVADO", valorAprovado: 200.1, rdoDatas: [] };
assert.ok(medAlertas(d({ pleitos: [ple] }), "2026-02-01").some(a => /duas vezes/.test(a.texto)));
assert.ok(!medAlertas(d({ pleitos: [{ ...ple, valorAprovado: 199 }] }), "2026-02-01").length);
console.log("ok");
