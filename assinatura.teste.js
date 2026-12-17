// Confere o CPF e o que falta para assinar: node assinatura.teste.js
const assert = require("assert");
const { asCpfOk, asCpfFmt, asFalta } = require("./assinatura.js");
assert.ok(asCpfOk("529.982.247-25"));
assert.ok(!asCpfOk("529.982.247-24")); // dígito errado
assert.ok(!asCpfOk("111.111.111-11")); // todos iguais
assert.ok(!asCpfOk("1234"));
assert.strictEqual(asCpfFmt("52998224725"), "529.982.247-25");
assert.strictEqual(asCpfFmt("5299"), "529.9");
assert.strictEqual(asFalta({ nome: "Ana", cpf: "52998224725", funcao: "Fiscal" }), "Escreva o nome e o sobrenome de quem assina.");
assert.strictEqual(asFalta({ nome: "Ana Souza", cpf: "52998224725", funcao: " " }), "Escreva a função de quem assina (ex.: fiscal de obra).");
assert.strictEqual(asFalta({ nome: "Ana Souza", cpf: "529.982.247-25", funcao: "Fiscal" }), "");
console.log("ok");
