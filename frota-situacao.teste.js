// node frota-situacao.teste.js — só a situação MANUTENÇÃO conta como oficina; a etapa "RB — MANUTENÇÃO" é serviço em obra
const assert = require("assert"), { resumoFrotaDia } = require("./frota.js");
const st = obras => { const r = resumoFrotaDia([{ ID: "v1", "CÓDIGO": "V1", CATEGORIA: "CAMINHÃO", ATIVO: "SIM" }], [{ "VEÍCULO": "v1", OBRAS: obras, ATIVIDADES: "" }], "2026-12-22"); return Object.values(r.grupos || r).flat().find(x => x && x.id === "v1").status; };
assert.equal(st("RB — MANUTENÇÃO"), "EM OPERAÇÃO");
assert.equal(st("RB — MANUTENÇÃO; RB — DIVERSOS"), "EM OPERAÇÃO");
assert.equal(st("MANUTENÇÃO"), "MANUTENÇÃO");
assert.equal(st("RB; MANUTENÇÃO"), "MANUTENÇÃO");
assert.equal(st("MANUTENÇÃO,RB"), "MANUTENÇÃO");
assert.equal(st("PÁTIO / PARADO"), "PARADO");
console.log("frota-situacao ok");
