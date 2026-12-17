// JANELAS: toda janela (dialog) aberta ganha um X no canto. O X faz o mesmo que o ESC: dispara "cancel" (cada janela já trata o seu) e fecha.
// Para uma janela sem X, ponha data-semx nela.
function janelaFecharComoEsc(d) {
  if (d.dispatchEvent(new Event("cancel", { cancelable: true })) && d.open) d.close();
}
function janelaPorX(d) {
  if (!d.open || d.hasAttribute("data-semx") || d.querySelector(":scope > .dlgx")) return;
  d.prepend(h("button", { type: "button", className: "dlgx", title: "Fechar (Esc)", "aria-label": "Fechar", onclick: () => janelaFecharComoEsc(d) }, "×"));
}
document.querySelectorAll("dialog[open]").forEach(janelaPorX);
new MutationObserver(ms => ms.forEach(m => m.target.tagName === "DIALOG" && janelaPorX(m.target)))
  .observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
