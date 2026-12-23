// Testes das contas do agendamento de exames e treinamentos. Rodar: node seguranca-agenda.teste.js
const t = require("node:assert/strict"), S = require("./seguranca.js"), A = require("./seguranca-agenda.js"), C = require("./calendario.js");
const HOJE = "2026-12-23", ef = [{ nome: "ANA TESTE", ativo: true }, { nome: "BETO TESTE", ativo: true }, { nome: "CAIO TESTE", ativo: false }];
const reg = x => ({ id: 1, tipo: "ASO", nome: "ANA TESTE", item: "PERIÓDICO", realizado: "2025-12-01", vencimento: "2026-12-01", agendado: "", obs: "", ...x });
const calc = l => S.segCalc(l, ef, HOJE);

// a nota do agendamento convive com a observação que já existia
t.equal(S.segPoeNota("Restrição para altura", "PERIÓDICO, 08:00"), "Restrição para altura · Agenda: PERIÓDICO, 08:00");
t.equal(S.segPoeNota("Restrição · Agenda: 07:00", "09:00"), "Restrição · Agenda: 09:00");
t.equal(S.segPoeNota("Agenda: 07:00", ""), "");
t.equal(S.segNota("Restrição · Agenda: PERIÓDICO, 08:00"), "PERIÓDICO, 08:00");
t.equal(S.segNota("Restrição"), "");

// quem já tem registro: só muda a data marcada; o vencimento e o resto ficam
let [m] = A.segMontarAgenda({ tipo: "ASO", item: "MUDANÇA DE FUNÇÃO", nomes: ["Ana Teste"], data: "2027-01-05", texto: "08:00, clínica" }, calc([reg({ obs: "Restrição" })]));
t.deepEqual(m, { id: 1, agendado: "2027-01-05", obs: "Restrição · Agenda: MUDANÇA DE FUNÇÃO, 08:00, clínica" });
// quem não tem: nasce um registro que vence no dia marcado (o banco exige uma das datas)
[m] = A.segMontarAgenda({ tipo: "TREINAMENTO", item: "NR-35 · Trabalho em altura", nomes: ["BETO TESTE"], data: "2027-01-05", texto: "" }, calc([reg()]));
t.deepEqual(m, { tipo: "TREINAMENTO", nome: "BETO TESTE", item: "NR-35 · Trabalho em altura", realizado: "", vencimento: "2027-01-05", agendado: "2027-01-05", obs: "Agenda: primeira vez" });
// remarcar o primeiro exame muda também o vencimento
[m] = A.segMontarAgenda({ tipo: "ASO", item: "ADMISSIONAL", nomes: ["BETO TESTE"], data: "2027-01-09", texto: "" }, calc([reg({ id: 7, nome: "BETO TESTE", realizado: "", vencimento: "2027-01-05", agendado: "2027-01-05", obs: "Agenda: ADMISSIONAL" })]));
t.deepEqual(m, { id: 7, agendado: "2027-01-09", obs: "Agenda: ADMISSIONAL", vencimento: "2027-01-09" });
// observação que passaria do limite do banco avisa de quem é
t.throws(() => A.segMontarAgenda({ tipo: "ASO", item: "PERIÓDICO", nomes: ["ANA TESTE"], data: "2027-01-05", texto: "x".repeat(80) }, calc([reg({ obs: "y".repeat(280) })])), /ANA TESTE/);

// agenda: só o que vale, sem desligado, sem o que já foi feito, da data mais próxima para a mais distante
const l = calc([reg({ agendado: "2027-01-05" }), reg({ id: 2, nome: "BETO TESTE", agendado: "2026-12-20" }), reg({ id: 3, nome: "CAIO TESTE", agendado: "2027-01-05" }),
  reg({ id: 4, tipo: "TREINAMENTO", item: "NR-06 · EPI", agendado: "2025-12-01" }),
  reg({ id: 5, tipo: "TREINAMENTO", item: "NR-35", agendado: "2027-01-06" }), reg({ id: 6, tipo: "TREINAMENTO", item: "NR-35", realizado: "2026-12-10", vencimento: "2028-12-10" }),
  reg({ id: 8, tipo: "TREINAMENTO", item: "NR-18", agendado: "2027-01-05" }), reg({ id: 9, tipo: "TREINAMENTO", item: "NR-18", nome: "BETO TESTE", agendado: "2027-01-05" })]);
const ag = A.segAgenda(l);
t.deepEqual(ag.map(g => [g.data, g.tipo, g.regs.map(r => r.id)]), [["2026-12-20", "ASO", [2]], ["2027-01-05", "ASO", [1]], ["2027-01-05", "TREINAMENTO", [8, 9]]]);

// desmarcar: o primeiro exame some; os outros só perdem a data
t.equal(S.segSoAgenda(reg({ realizado: "", vencimento: "2027-01-05", agendado: "2027-01-05", obs: "Agenda: ADMISSIONAL" })), true);
t.equal(S.segSoAgenda(reg({ agendado: "2027-01-05", obs: "Agenda: PERIÓDICO" })), false);
t.equal(S.segSoAgenda(reg({ realizado: "", vencimento: "2027-01-05", agendado: "2027-01-05" })), false);

// calendário: o título (que sai na impressão e na agenda do celular) não leva nomes
const seg = A.segAgendaCal(ag);
t.deepEqual(seg[2], { data: "2027-01-05", titulo: "NR-18 · 2 pessoas", nomes: "ANA TESTE, BETO TESTE" });
const itens = C.calItens({ eventos: [], obras: [], aniversarios: [], seguranca: seg }, "2027-01-05", "2027-01-05");
t.equal(itens.filter(x => x.tipo === "SEGURANCA").length, 2);
t.ok(!/ANA TESTE/.test(C.calIcs(itens, "20261223T000000Z")));

// marcado não é feito: quem nunca fez fica AGENDADO, nunca EM DIA; se a data passar, VENCIDO
const so = x => reg({ id: 20, nome: "BETO TESTE", realizado: "", vencimento: "2027-02-10", agendado: "2027-02-10", obs: "Agenda: ADMISSIONAL", ...x });
t.equal(calc([so()])[0].situacao, "AGENDADO");
t.equal(calc([so({ vencimento: "2026-12-20", agendado: "2026-12-20" })])[0].situacao, "VENCIDO");
t.ok(!S.SEG_ALERTAS.includes("AGENDADO"));
// feito antes da data marcada, lançado à parte: vale o que foi feito, e sai da agenda
const depois = S.segCalc([so(), reg({ id: 21, nome: "BETO TESTE", item: "ADMISSIONAL", realizado: "2027-02-08", vencimento: "2028-02-08" })], ef, "2027-02-11");
t.deepEqual(depois.map(r => r.situacao), ["HISTÓRICO", "EM DIA"]);
t.deepEqual(A.segAgenda(depois), []);
// editar pela janela comum: mudar só a data ou apagar a nota não faz virar "em dia"
const edita = x => calc([S.segAcertaAgenda(so(), { ...so(), ...x })])[0];
t.deepEqual([edita({ agendado: "2027-03-20" }).situacao, edita({ agendado: "2027-03-20" }).vencimento], ["AGENDADO", "2027-03-20"]);
t.deepEqual([edita({ obs: "Usa óculos" }).situacao, edita({ obs: "Usa óculos" }).obs], ["AGENDADO", "Usa óculos · Agenda: PERIÓDICO"]);
t.throws(() => S.segAcertaAgenda(so(), so({ agendado: "" })), /Desmarcar/);
// preencher a realização na mesma janela: vira feito, sem a data marcada nem a nota
const feito = S.segAcertaAgenda(so(), so({ realizado: "2026-12-22", vencimento: "2027-12-22", obs: "Agenda: ADMISSIONAL · Usa óculos" }));
t.deepEqual([feito.vencimento, feito.agendado, feito.obs, calc([feito])[0].situacao], ["2027-12-22", "", "Usa óculos", "EM DIA"]);
t.equal(S.segAcertaAgenda(so(), so({ realizado: "2026-12-22" })).vencimento, "");
t.deepEqual(S.segAcertaAgenda(reg(), reg({ obs: "x" })), reg({ obs: "x" }));
// o que foi escrito depois da nota continua ao desmarcar ou remarcar
t.equal(S.segPoeNota("Agenda: PERIÓDICO, 08:00 · Restrição: altura", ""), "Restrição: altura");
t.equal(S.segPoeNota("Uso de óculos · Agenda: 08:00 · Restrição: altura", "09:00"), "Uso de óculos · Restrição: altura · Agenda: 09:00");
t.equal(S.segPoeNota("Agenda: 08:00\nRestrição", ""), "Restrição");
t.equal(S.segNota(S.segPoeNota("", "08:00 · sala 2")), "08:00, sala 2");
console.log("ok");
