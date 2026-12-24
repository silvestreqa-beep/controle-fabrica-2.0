// node pessoas-sinais.teste.js — falta abonada só passa com justificativa de verdade na observação
const assert = require("assert"), { psSemJustificativa } = require("./pessoas-sinais.js");
const falta = (obs, padrao, turnos = { "MANHÃ": "FALTA ABONADA" }) => psSemJustificativa({ ...turnos, "OBSERVAÇÃO": obs }, padrao);
assert.equal(falta(undefined), true);
assert.equal(falta(" . "), true);
assert.equal(falta("OBRA EXTERNA"), true, "a marca de obra externa não é justificativa");
assert.equal(falta("Fica no alojamento", "Fica no alojamento"), true, "a observação padrão entra sozinha");
assert.equal(falta("Consulta do filho"), false);
assert.equal(falta("OBRA EXTERNA — luto na família"), false);
assert.equal(falta("", "", { TARDE: "FALTA ABONADA" }), true);
assert.equal(falta("", "", { "MANHÃ": "FALTA", TARDE: "PRESENTE" }), false);
console.log("pessoas-sinais ok");
