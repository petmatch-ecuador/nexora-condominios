// Guías por módulo, segundo usuario, historial por usuario y estilo
(function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const GUIA = {
    "Panel Financiero": "Aquí solo se consulta. Revisa saldos, ingresos, egresos y deudas del año elegido arriba.",
    "Caja, Bancos": "El primer año ingresa el saldo con el que cerró cada caja o banco. En los años siguientes llega solo con el cierre.",
    "Unidades": "Registra cada departamento o local, su propietario y su cuota. Para registrar un cobro elige la unidad y el mes.",
    "Cuentas por Cobrar": "Consulta quién debe y cuánto. No se digita: se calcula con las cuotas y los cobros.",
    "Ingresos y Egresos": "Registra el dinero que entra y sale. No vuelvas a registrar un cobro que ya hiciste en Unidades.",
    "Plan de Cuentas": "Lista de cuentas para clasificar los movimientos. Define las cuentas antes de registrar.",
    "Cuentas por Pagar": "Registra facturas que el condominio aún no paga. Al pagarlas, márcalas aquí para que salga el dinero del banco.",
    "Conciliación": "Escribe el saldo del extracto bancario. Si la diferencia no es cero, busca movimientos faltantes o repetidos.",
    "Estados Financieros": "Imprime o descarga los reportes. Cierra el año solo después de conciliar y revisar con la contadora.",
    "Importar": "Carga archivos con la plantilla indicada. Revisa la vista previa antes de guardar y no subas dos veces el mismo.",
    "Mi Cuenta": "Actualiza tus datos y autoriza a otra persona a trabajar en este condominio.",
    "Bitácora": "Muestra quién creó, cambió o borró registros."
  };
  const css = document.createElement("style");
  css.textContent = `.nx-guia{margin-top:18px;padding:14px 16px;border-left:4px solid #0f766e;background:#ecfdf5;color:#134e4a;border-radius:8px;line-height:1.5}
.nx-extra{margin-top:16px}.nx-extra td,.nx-extra th{padding:6px 10px;text-align:left}
#moduleContent .panel-box,#moduleContent .kpi-card{border-radius:14px;box-shadow:0 4px 16px #0f172a0f;transition:transform .2s,box-shadow .2s}
#moduleContent .kpi-card:hover{transform:translateY(-3px);box-shadow:0 10px 24px #0f172a1f}
#clientNav .nav-item{border-radius:10px;transition:background .2s,padding .2s}#clientNav .nav-item:hover{padding-left:18px}`;
  document.head.appendChild(css);

  async function equipo(box) {
    const ws = state.activeWorkspaceId;
    const { data, error } = await sb.from("nx_colaboradores").select("email").eq("workspace_id", ws);
    if (error) return void (box.innerHTML = "<p>Para activar el segundo usuario ejecuta equipo_y_auditoria.sql en Supabase.</p>");
    const dueno = state.workspaces.find((w) => w.id === ws)?.owner_id === state.user.id;
    const personas = data.filter((c) => !(dueno && c.email === state.user.email.toLowerCase()));
    box.innerHTML = `<h3>Personas con acceso (${personas.length} de 3)</h3>${personas.map((c) => `<p>${esc(c.email)} ${dueno ? `<button type="button" data-q="${esc(c.email)}">Quitar</button>` : ""}</p>`).join("") || "<p>Solo el propietario.</p>"}
      ${!dueno ? "" : personas.length >= 3 ? "<p>Llegaste al máximo de 3 personas. Quita una para autorizar otra.</p>" : '<input type="email" placeholder="correo de la otra persona"> <button type="button" class="btn btn-success">Autorizar</button><p>Recibirá un enlace en ese correo para crear su contraseña.</p>'}`;
    const fin = (r) => (r.error ? alert(r.error.message) : equipo(box));
    box.querySelectorAll("[data-q]").forEach((b) => (b.onclick = async () => fin(await sb.from("nx_colaboradores").delete().eq("workspace_id", ws).eq("email", b.dataset.q))));
    const add = box.querySelector(".btn-success");
    if (add) add.onclick = async () => {
      const email = box.querySelector("input").value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return alert("Escribe un correo válido.");
      if (email === state.user.email.toLowerCase()) return alert("Ese es tu propio correo; ya tienes acceso.");
      add.disabled = true;
      const r = await sb.from("nx_colaboradores").insert({ workspace_id: ws, email });
      if (!r.error) await window.nxEnviar?.(email);
      fin(r);
    };
  }

  async function historial(box) {
    const { data, error } = await sb.from("nx_bitacora").select("*").eq("workspace_id", state.activeWorkspaceId).order("id", { ascending: false }).limit(100);
    if (error) return void (box.innerHTML = "<p>El historial por usuario se activa con equipo_y_auditoria.sql.</p>");
    const accion = { INSERT: "Creó", UPDATE: "Modificó", DELETE: "Borró" };
    box.innerHTML = `<h3>Historial por usuario (últimos 100)</h3><div style="overflow-x:auto"><table><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Registro</th></tr>${data.map((r) => `<tr><td>${esc(new Date(r.fecha).toLocaleString("es-EC"))}</td><td>${esc(r.usuario)}</td><td>${accion[r.accion]}</td><td>${esc(r.tabla.replace("condo_", ""))} ${esc(r.detalle)}</td></tr>`).join("")}</table></div>`;
  }

  let espera;
  function pintar() {
    const root = document.getElementById("moduleContent");
    const nombre = document.querySelector("#clientNav .nav-item.active")?.textContent || "";
    const clave = Object.keys(GUIA).find((k) => nombre.includes(k));
    if (!root || !clave || !state.activeWorkspaceId || root.querySelector(".nx-guia")) return;
    const extra = clave === "Mi Cuenta" ? equipo : clave === "Bitácora" ? historial : null;
    if (extra) {
      const box = document.createElement("div");
      box.className = "panel-box nx-extra";
      root.appendChild(box);
      extra(box);
    }
    root.insertAdjacentHTML("beforeend", `<div class="nx-guia"><b>¿Qué hacer aquí?</b><br>${GUIA[clave]}</div>`);
  }
  new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(pintar, 200); }).observe(document.body, { childList: true, subtree: true });
})();
