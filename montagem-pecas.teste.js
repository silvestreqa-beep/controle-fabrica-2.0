// Confere as contas de montagem-pecas.js: node montagem-pecas.teste.js
const assert = require("assert");
global.br = s => s;
const { mpSituacao, mpContar, mpParadas, mpHH, mpHorasMaquina, mpApropriar, mpParadasQuem, mpMinEntre, mpTempo, mpAberta, mpFaltou, mpHorasEntre, mpAcertarParada, mpTemConteudo } = require("./montagem-pecas.js");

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
// horas por função e máquina, sem contar em dobro quem está em duas paradas no mesmo horário
const dia = { pessoas: [{ nome: "Ana", funcao: "Soldadora" }, { nome: "Rui", funcao: "Montador" }, { nome: "Leo", funcao: "Montador" }], ocorrencias: [
  { id: "b", inicio: "09:00", fim: "10:00", responsavel: "Clima", pessoasNomes: ["ana", "Leo"], maquinas: [{ nome: "Munck" }] },
  { id: "a", inicio: "08:00", fim: "09:30", responsavel: "Cliente", pessoasNomes: ["Ana", "Rui"], maquinas: [{ nome: "Munck" }] },
  { id: "c", inicio: "15:00", fim: "", responsavel: "Cliente", pessoasNomes: ["Ana"] }] };
const ap = mpApropriar(dia);
assert.deepStrictEqual(ap.tot, { par: 120, hh: 270, hm: 120 });
assert.deepStrictEqual(ap.item, { a: { par: 90, hh: 180, hm: 90 }, b: { par: 30, hh: 90, hm: 30 }, c: { par: 0, hh: 0, hm: 0 } });
assert.strictEqual(ap.quem.reduce((s, q) => s + q.min, 0), 270 + 120);
assert.deepStrictEqual(mpParadasQuem([{ obra: "X", dados: dia }, { obra: "X", dados: dia }]).map(q => [q.responsavel, q.tipo, q.nome, q.qtd, q.horas]),
  [["Cliente", "Função", "Soldadora", 1, 3], ["Cliente", "Função", "Montador", 1, 3], ["Cliente", "Máquina", "Munck", 1, 3], ["Clima", "Função", "Montador", 1, 2], ["Clima", "Função", "Soldadora", 1, 1], ["Clima", "Máquina", "Munck", 1, 1]]);
assert.ok(mpAberta(dia.ocorrencias[2]) && !mpAberta(dia.ocorrencias[0]) && mpFaltou({ turno: "Falta / Chuva" }));
assert.deepStrictEqual([mpTempo(90), mpTempo(20), mpTempo(120), mpTempo(0), mpMinEntre("13:10", "13:30")], ["1h30", "20min", "2h", "0h", 20]);
// máquina: chegada até a saída menos o tempo parado
const mq = (inicio, fim, horasParadas = 0, status = "Operando") => mpHorasMaquina({ inicio, fim, horasParadas, status });
assert.deepStrictEqual([mq("07:00", "17:00", 1.5), mq("07:00", "17:00"), mq("20:00", "02:00", 1), mq("07:00", ""), mq("07:00", "08:00", 2), mq("07:00", "07:00")], [8.5, 10, 5, 0, 0, 0]);
assert.deepStrictEqual([mq("07:00", "17:00", 0, "Chuva"), mq("07:00", "17:00", 4, "Parado / Quebra")], [0, 6]);
console.log("ok");
