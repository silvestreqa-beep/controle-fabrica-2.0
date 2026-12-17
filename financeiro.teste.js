// node financeiro.teste.js  →  "ok"
const assert = require("assert");
global.brl = n => "R$ " + Number(n).toFixed(2).replace(".", ",");
const { finVigente, finProdutos, finVariacao, finIss, finInss, finRegras } = require("./financeiro.js");
const P = [
  { fornecedorId: 1, produto: "FCK 40 430KG", preco: 500, vigencia: "2026-01-01" },
  { fornecedorId: 1, produto: "FCK 40 430KG", preco: 512.5, vigencia: "2026-10-15" },
  { fornecedorId: 1, produto: "FCK 40 430KG", preco: 570, vigencia: "2027-01-01" },
  { fornecedorId: 1, produto: "FCK 10", preco: 380, vigencia: "2026-01-01" },
  { fornecedorId: 2, produto: "FCK 40 430KG", preco: 999, vigencia: "2026-01-01" },
];
// preço do dia: o mais recente até a data, nunca o futuro nem o de outro fornecedor
assert.strictEqual(finVigente(P, 1, "FCK 40 430KG", "2026-10-14").preco, 500);
assert.strictEqual(finVigente(P, 1, "FCK 40 430KG", "2026-10-15").preco, 512.5);
assert.strictEqual(finVigente(P, 1, "FCK 40 430KG", "2026-12-17").preco, 512.5);
assert.strictEqual(finVigente(P, 1, "FCK 40 430KG", "2025-12-31"), null);
const prods = finProdutos(P, 1, "2026-12-17");
assert.deepStrictEqual(prods.map(p => p.produto), ["FCK 10", "FCK 40 430KG"]);
assert.strictEqual(prods[1].anterior.preco, 500);
assert.strictEqual(prods[1].futuro.preco, 570);
assert.strictEqual(prods[0].anterior, null);
assert.strictEqual(finVariacao(500, 512.5), 2.5);
// exemplo: ISS de 5% sobre 50% de uma nota de R$ 10.000,00 = R$ 250,00
const exemplo = { issPct: 5, issBasePct: 50, inssPct: 0, descFreteM3: 100 };
assert.strictEqual(finIss(10000, exemplo), 250);
assert.strictEqual(finInss(10000, exemplo), 0);
assert.ok(finRegras(exemplo).includes("ISS 5% sobre 50% da nota") && finRegras(exemplo).includes("R$ 100,00/m³"));
console.log("ok");
// caminhão: preço do dia menos R$ 100/m³ quando o frete é nosso (exemplo: 700,00 na tabela, 600,00 com o frete nosso)
{
  const { finValorCarga, finMes } = require("./financeiro.js");
  const f = { id: 1, descFreteM3: 100 }, tab = [{ fornecedorId: 1, produto: "460KG", preco: 700, vigencia: "2026-10-15" }];
  assert.strictEqual(finValorCarga({ fornecedorId: 1, produto: "460KG", data: "2026-11-03", volume: 5.04, frete: "NOSSO" }, tab, f), 3024);
  assert.strictEqual(finValorCarga({ fornecedorId: 1, produto: "460KG", data: "2026-11-03", volume: 2, frete: "FORNECEDOR" }, tab, f), 1400);
  assert.strictEqual(finValorCarga({ fornecedorId: 1, produto: "460KG", data: "2026-10-01", volume: 2, frete: "NOSSO" }, tab, f), null);
  const m = finMes([{ fornecedorId: 1, produto: "460KG", data: "2026-11-03", nota: "4854", volume: 5.04, frete: "NOSSO" }, { fornecedorId: 1, produto: "460KG", data: "2026-11-03", nota: "4854", volume: 0.46, frete: "NOSSO" },
    { fornecedorId: 1, produto: "X", data: "2026-11-03", nota: "4855", volume: 1, frete: "NOSSO" }, { fornecedorId: 2, produto: "460KG", data: "2026-11-03", nota: "1", volume: 9, frete: "NOSSO" }], tab, f);
  assert.deepStrictEqual(m, { volume: 6.5, notas: 2, valor: 3300, semPreco: 1 });
  console.log("ok caminhões");
}
