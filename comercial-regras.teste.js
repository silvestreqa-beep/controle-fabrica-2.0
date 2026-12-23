// node comercial-regras.teste.js  →  "ok"  (números fictícios)
const assert = require("assert");
const { cmEscopoLer, cmEscopoMarcar, cmTemServico, cmTemAlgumServico, cmEscopoServicos, cmEscopoResumo, cmKickoffPadrao, cmConferirUnitario, cmNumerarLista, cmProximaRef, cmEtapaDe, cmConferencia, cmItemTipo, cmItensTotal, CM_SETORES } = require("./comercial-regras.js");

// kick-off: só o que o escopo pede, sempre com setor conhecido
const base = cmKickoffPadrao({ fab: true, transp: true, mont: false, adiPct: 0 });
assert.ok(base.every(([s]) => CM_SETORES[s]));
assert.ok(!base.some(([s]) => s === "MONTAGEM" || s === "SEGURANCA"));
assert.ok(!base.some(([, i]) => /Adiantamento/.test(i)));
const comMont = cmKickoffPadrao({ fab: false, transp: false, mont: true, adiPct: 12.5 });
assert.ok(comMont.some(([s]) => s === "MONTAGEM") && comMont.some(([s]) => s === "SEGURANCA"));
assert.ok(!comMont.some(([s]) => s === "QUALIDADE" || s === "LOGISTICA"));
assert.ok(comMont.some(([, i]) => i === "Adiantamento de 12,5% recebido"));

// valor unitário: arredondamento tolerado, erro de quantidade apontado
assert.deepStrictEqual(cmConferirUnitario(10, 333.33, 3333.3), { calc: 3333.3, dif: 0, ok: true });
assert.strictEqual(cmConferirUnitario(7, 142.86, 1000).ok, true);    // 7 × 142,86 = 1000,02
assert.strictEqual(cmConferirUnitario(12, 142.86, 1000).ok, false);  // quantidade errada
assert.strictEqual(cmConferirUnitario(0, 10, 100), null);
assert.deepStrictEqual(cmConferirUnitario(4, 25, ""), { calc: 100, dif: 0, ok: true });

// numeração 2.1 / 2.1.1
assert.deepStrictEqual(cmNumerarLista("Primeiro\n- detalhe a\n- detalhe b\nSegundo\n\n", 2).map(x => x.num + " " + x.txt),
  ["2.1 Primeiro", "2.1.1 detalhe a", "2.1.2 detalhe b", "2.2 Segundo"]);
assert.deepStrictEqual(cmNumerarLista("> Frase de abertura:\nItem", 1).map(x => [x.num, x.txt, !!x.par]), [["", "Frase de abertura:", true], ["1.1", "Item", false]]);
assert.deepStrictEqual(cmNumerarLista("- solto", 3).map(x => x.num), ["3.1"]); // subitem sem item antes vira item
// serviços do contrato
const antiga = ["Fabricação", "Transporte", "ART / DataBook"];
assert.ok(cmTemServico(antiga, "Produção e Concreto") && !cmTemServico(antiga, "Montagem"));
assert.deepStrictEqual(cmEscopoResumo(antiga), ["Transporte", "Produção e Concreto", "ART / DataBook"]);
assert.ok(!cmTemAlgumServico(["ART / DataBook", "Cliente fornece: Aço"]) && !cmTemAlgumServico(null));
let esc = cmEscopoMarcar([], "Produção e Concreto", true);
assert.strictEqual(esc.length, 7); // o serviço e as 6 sub-etapas já marcadas
for (const s of ["Corte e dobra", "Instalação de inseridos", "Forma", "Concreto", "Acabamento"]) esc = cmEscopoMarcar(esc, "Produção: " + s, false);
assert.deepStrictEqual(cmEscopoResumo(cmEscopoMarcar(esc, "Cliente fornece: Aço", true)), ["Produção e Concreto (só armação)", "Cliente fornece: aço"]);
assert.deepStrictEqual(cmEscopoMarcar(esc, "Produção: Armação", false), []);
assert.deepStrictEqual(cmEscopoServicos(cmEscopoMarcar([], "Produção: Forma", true)), ["Produção e Concreto"]);
assert.deepStrictEqual(cmEscopoMarcar(["Montagem", ...esc], "Produção e Concreto", false), ["Montagem"]);
assert.deepStrictEqual(cmEscopoLer(cmEscopoLer(antiga)), cmEscopoLer(antiga));
// próximo número da proposta
const refs = [{ REF: "0099-25XYZ", EMPRESA: "Xis" }, { REF: "0007-26ABC", EMPRESA: "Abc Pré" }, { REF: "0012-26XYZ", EMPRESA: "Xis" }, { REF: "sem padrão", EMPRESA: "Xis" }];
assert.strictEqual(cmProximaRef(refs, "Abc Pré", "26"), "0013-26ABC");
assert.strictEqual(cmProximaRef(refs, "Ômega Mix", "27"), "0100-27OMEGA");
assert.strictEqual(cmProximaRef([], "Abc Pré", "26"), "0001-26ABC");
// ciclo da proposta
const prop = { STATUS: "EM ABERTO", ETAPA: "ACEITA", REV: "01", VALOR_TOTAL: 1000, ESCOPO_BASE: ["Transporte"], KICKOFF_EM: "2030-01-05" }, oc = { TIPO: "PEDIDO / OC", REV: "01", ARQUIVO: "oc.pdf", VALOR: "1000" };
assert.strictEqual(cmEtapaDe(prop, []), "ACEITA");
assert.strictEqual(cmEtapaDe(prop, [oc]), "CONFERENCIA");
assert.strictEqual(cmEtapaDe(prop, [{ ...oc, REV: "00" }, { ...oc, ARQUIVO: "" }, { ...oc, TIPO: "ART" }]), "ACEITA"); // documento de outra revisão, sem arquivo ou de outro tipo não prova
assert.strictEqual(cmEtapaDe({ ...prop, STATUS: "PERDIDA" }, [oc]), "PERDIDA");
assert.strictEqual(cmEtapaDe({ ...prop, STATUS: "APROVADA", ETAPA: "ELABORANDO" }, []), "OBRA"); // aprovada antes do ciclo
assert.deepStrictEqual(cmConferencia(prop, [oc]).map(x => x.ok), [true, true, true, true]);
assert.deepStrictEqual(cmConferencia(prop, [{ ...oc, VALOR: "999" }]).map(x => x.ok), [true, false, true, true]);
assert.deepStrictEqual(cmConferencia({ ...prop, ESCOPO_BASE: [], KICKOFF_EM: "" }, []).map(x => x.ok), [false, false, false, false]);
// itens de preço: soma em centavos, desconto, preço conforme o uso fora do total e item incluso
const itens = [{ d: "Aço", q: 1234.5, u: "kg", p: 10.1 }, { d: "Tampa", q: 3, u: "un", p: 0.1 }, { d: "Diária parada", q: null, u: "dia", p: 200 }, { d: "Frete", q: null, u: "", p: null }];
assert.deepStrictEqual(itens.map(cmItemTipo), ["SOMA", "SOMA", "USO", "INCLUSO"]);
assert.strictEqual(cmItensTotal(itens, 68.75).total, 12400);
assert.strictEqual(cmItensTotal([{ q: 1, p: 1.005 }], 0).total, 1.01); // igual ao round() do banco
assert.deepStrictEqual([cmItensTotal([itens[2]], "").total, cmItensTotal([itens[2]], "").abertos.length], [0, 1]);
// aditivo: sem kick-off nem serviços; preço por dia não tem total para comparar, mas pede o documento
const adt = { ...prop, ADITIVO_DE: "OBRA X", ESCOPO_BASE: [], KICKOFF_EM: "" };
assert.deepStrictEqual(cmConferencia(adt, [oc]).map(x => x.ok), [true, true, true]);
assert.deepStrictEqual(cmConferencia({ ...adt, VALOR_TOTAL: "", ITENS: [itens[2]] }, [{ ...oc, VALOR: "" }]).map(x => x.ok), [true, true, true]);
assert.deepStrictEqual(cmConferencia({ ...adt, VALOR_TOTAL: "", ITENS: [itens[2]] }, []).map(x => x.ok), [false, false, true]);

console.log("ok");
