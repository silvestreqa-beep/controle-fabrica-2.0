// node comercial-horas.teste.js  →  "ok"  (números fictícios)
const assert = require("assert");
const { cmHorasSomar, cmHorasMemoria, cmHoraPreco } = require("./comercial-horas.js");
const q = (tipo, nome, qtd, horas) => ({ tipo, nome, qtd, horas });
const dias = [{ data: "2026-01-05", motivo: "Frente", quem: [q("Função", "Montador", 2, 1 / 3), q("Máquina", "Guindaste", 1, 2)] }, { data: "2026-01-06", motivo: "Frente", quem: [q("Função", "MONTADOR", 1, 1 / 3)] }];
assert.deepStrictEqual(cmHorasSomar(dias).map(x => [x.nome, x.horas]), [["Montador", 0.66], ["Guindaste", 2]]); // soma das linhas impressas (0,33 + 0,33)
assert.deepStrictEqual(cmHorasMemoria(dias, String, String).l[0], ["2026-01-05", "Frente", "Montador", "2", "0.33"]);
const p = (REF, ADITIVO_DE, DATA_EMISSAO, preco, STATUS = "EM ABERTO") => ({ REF, ADITIVO_DE, DATA_EMISSAO, STATUS, ITENS: [{ d: "Hora parada: Montador", q: 1, u: "h", p: preco }] });
const props = [p("A", "X", "2026-01-01", 40), p("B", "Y", "2026-03-01", 50), p("C", "X", "2026-02-01", 45), p("D", "X", "2026-04-01", 9, "PERDIDA")];
assert.deepStrictEqual([cmHoraPreco(props, "x", "montador"), cmHoraPreco(props, "Z", "Montador"), cmHoraPreco(props, "X", "Soldador")], [{ p: 45, ref: "C" }, { p: 50, ref: "B" }, null]);
console.log("ok");
