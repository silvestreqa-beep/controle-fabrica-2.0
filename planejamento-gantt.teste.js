// node planejamento-gantt.teste.js  →  "ok"
const assert = require("assert");
const { plCabe, plMeses, plCurto, plEstado, plPontas } = require("./planejamento-gantt.js");
assert.strictEqual(plCabe(1366, 332, 24), 43); // computador, dias estreitos
assert.strictEqual(plCabe(360, 114, 32), 7); // celular: nunca menos de uma semana
assert.strictEqual(plCabe(9999, 0, 24), 120);
assert.deepStrictEqual(plMeses(["2026-11-29", "2026-11-30", "2026-12-01"]).map(m => [m.mes, m.n]), [["2026-11", 2], ["2026-12", 1]]);
assert.strictEqual(plCurto(850), "850");
assert.strictEqual(plCurto(12340), "12,3k");
assert.strictEqual(plCurto(1250000), "1,3M");
assert.strictEqual(plEstado(3, 3, "2026-12-01", "2026-12-17"), "ok");
assert.strictEqual(plEstado(3, 1, "2026-12-01", "2026-12-17"), "parcial");
assert.strictEqual(plEstado(3, 0, "2026-12-01", "2026-12-17"), "atrasado");
assert.strictEqual(plEstado(3, 0, "2026-12-20", "2026-12-17"), "futuro");
assert.strictEqual(plEstado(0, 2, "2026-12-01", "2026-12-17"), "extra");
assert.strictEqual(plEstado(0, 0, "2026-12-01", "2026-12-17"), "");
assert.deepStrictEqual(plPontas([0, 2, 2, 0, 1]), ["", "ini", "fim", "", "ini fim"]);
console.log("ok");
