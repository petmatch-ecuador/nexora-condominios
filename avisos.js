// Mensajes dentro de Nexora, en lugar de las ventanas del navegador
(() => {
  const css = document.createElement("style");
  css.textContent = `#nxAviso{border:0;border-radius:16px;padding:0;width:min(440px,92vw);box-shadow:0 24px 70px rgba(2,6,23,.45);font-family:inherit;color:#0f172a;background:#fff}
#nxAviso::backdrop{background:rgba(11,20,38,.6)}
#nxAviso h3{margin:0;padding:14px 22px;background:#0b1426;color:#fff;font-size:15px}
#nxAviso p{margin:0;padding:20px 22px 8px;white-space:pre-wrap;line-height:1.5;font-size:15px}
#nxAviso input,#nxAviso select{display:block;box-sizing:border-box;width:calc(100% - 44px);margin:8px 22px;padding:11px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}
#nxAviso div{display:flex;justify-content:flex-end;gap:10px;padding:16px 22px 20px}
#nxAviso button{border:0;border-radius:8px;padding:10px 22px;font:inherit;font-weight:700;cursor:pointer}
#nxAviso .si{background:#10b981;color:#fff}#nxAviso .no{background:#e2e8f0;color:#0f172a}`;
  document.head.appendChild(css);

  let cola = Promise.resolve();
  function mostrar(texto, tipo, clase = "text") {
    const turno = cola.then(() => new Promise((listo) => {
      const d = document.createElement("dialog");
      d.id = "nxAviso";
      d.innerHTML = `<form method="dialog"><h3>Nexora Condominios</h3><p></p>${tipo === "dato" ? '<input type="${clase}" required autocomplete="off">' : ""}
        ${tipo === "lista" ? "<select></select>" : ""}
        <div>${tipo === "aviso" ? "" : '<button type="button" class="no">Cancelar</button>'}<button class="si" value="si">Aceptar</button></div></form>`;
      d.querySelector("p").textContent = String(texto);
      if (tipo === "lista") clase.forEach((o) => d.querySelector("select").add(new Option(o, o)));
      d.querySelector(".no")?.addEventListener("click", () => d.close("no"));
      d.addEventListener("close", () => {
        const si = d.returnValue === "si";
        const valor = tipo === "dato" || tipo === "lista" ? (si ? d.querySelector("input, select").value : null) : si;
        d.remove();
        listo(valor);
      });
      document.body.appendChild(d);
      d.showModal();
      (d.querySelector("input, select") || d.querySelector(".si")).focus();
    }));
    cola = turno;
    return turno;
  }
  window.alert = (t) => mostrar(t, "aviso");
  window.nxElegir = (t, opciones) => mostrar(t, "lista", opciones);
  window.nxConfirmar = (t) => mostrar(t, "pregunta");
  window.nxPedir = (t, clase) => mostrar(t, "dato", clase === "date" ? "date" : "text");
})();
