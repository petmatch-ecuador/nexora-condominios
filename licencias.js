// Consola de licencias (reemplaza la vista de administrador de app.js)
(function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // Precios publicados en index.html (USD por mes; en anual se cobra x12)
  const PLANES = [{ n: "Plan $39", m: 39, a: 31 * 12 }, { n: "Plan $79", m: 79, a: 63 * 12 }];
  const DIA = 86400000;
  let filtro = "todas", texto = "";

  const css = document.createElement("style");
  css.textContent = `#lic{position:fixed;inset:0;z-index:99990;overflow:auto;background:#f8fafc;color:#0f172a}
#lic .top{background:#0b1426;color:#fff;padding:12px 32px;display:flex;justify-content:space-between;align-items:center}
#lic button{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:8px;padding:9px 14px;font-weight:600;cursor:pointer}
#lic .wrap{max-width:1100px;margin:20px auto;padding:0 16px}
#lic .hero{background:#0f1f3d;color:#fff;border-radius:12px;padding:18px;display:flex;flex-wrap:wrap;gap:20px;justify-content:space-between}
#lic .kpis{display:flex;gap:24px;flex-wrap:wrap}#lic .kpis b{display:block;font-size:20px}#lic .kpis small{color:#94a3b8}
#lic .body{display:flex;gap:16px;margin-top:14px;align-items:flex-start;flex-wrap:wrap}
#lic aside{width:180px;background:#0b1426;border-radius:12px;padding:10px}#lic aside button{display:block;width:100%;text-align:left;background:none;color:#fff;border:0}
#lic aside button.on{background:#1d4ed8}
#lic main{flex:1;min-width:280px}#lic input[type=search]{width:100%;padding:11px;border:1px solid #cbd5e1;border-radius:8px}
#lic .card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin-top:10px}#lic .card p{margin:6px 0;color:#475569}
#lic .tag{float:right;padding:4px 10px;border-radius:20px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:700}
#lic .card select{padding:8px;border-radius:8px}#lic .g{background:#15803d;color:#fff}#lic .d{background:#0f1f3d;color:#fff}`;
  document.head.appendChild(css);

  function estado(l) {
    const vence = Date.parse(l.expires_at) || 0;
    if (/pend/i.test(l.status)) return "pendiente";
    if (vence < Date.now()) return "vencida";
    if (vence - Date.now() <= 3 * DIA) return "porvencer";
    return "activa";
  }
  const NOMBRE = { pendiente: "PENDIENTE DE PAGO", vencida: "VENCIDA", porvencer: "POR VENCER", activa: "ACTIVA" };

  async function aprobar(btn, l, dias, monto) {
    const actual = l.status === "active" ? Date.parse(l.expires_at) || 0 : 0;
    const vence = new Date(Math.max(Date.now(), actual) + dias * DIA).toISOString();
    if (!btn.dataset.ok) { btn.dataset.ok = 1; btn.textContent = `Confirmar $${monto} · hasta ${vence.slice(0, 10)}`; return; }
    btn.disabled = true;
    const { data, error } = await sb.from("condo_licenses").update({ status: "active", expires_at: vence, amount_usd: monto }).eq("workspace_id", l.workspace_id).select();
    if (error || !data?.length) { btn.disabled = false; return alert("No se aprobó: " + (error?.message || "sin permiso o sin licencia registrada.")); }
    await loadAdminLicenses();
    pintar();
  }

  function pintar() {
    const box = document.getElementById("lic");
    const todas = state.adminLicenses || [];
    const n = (e) => todas.filter((l) => estado(l) === e).length;
    const tabs = [["todas", "Todas las licencias"], ["pendiente", "Pendientes de pago"], ["porvencer", "Por vencer (≤ 3 días)"], ["vencida", "Vencidas"]];
    box.querySelector(".kpis").innerHTML = [["Total", todas.length], ["Activas", n("activa") + n("porvencer")], ["Pendientes pago", n("pendiente")], ["Por vencer", n("porvencer")], ["Vencidas", n("vencida")]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join("");
    box.querySelector("aside").innerHTML = tabs.map(([k, t]) => `<button data-f="${k}" class="${filtro === k ? "on" : ""}">${t}</button>`).join("");
    box.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { filtro = b.dataset.f; pintar(); }));
    const lista = box.querySelector("#lista");
    const ver = todas.filter((l) => (filtro === "todas" || estado(l) === filtro) && `${l.workspace_name} ${l.owner_email}`.toLowerCase().includes(texto));
    lista.innerHTML = ver.length ? "" : `<div class="card">No hay licencias en esta vista.</div>`;
    ver.forEach((l) => {
      const c = document.createElement("div"), e = estado(l), verbo = l.status === "active" ? "Renovar" : "Aprobar";
      c.className = "card";
      c.innerHTML = `<span class="tag">${NOMBRE[e]}</span><b>${esc(l.workspace_name)} — ${esc(l.plan_code)} ($${Number(l.amount_usd || 0).toFixed(2)})</b>
        <p>Cliente: ${esc(l.owner_email)}</p><p>Vence: ${esc(String(l.expires_at || "—").slice(0, 10))}</p>
        <select>${PLANES.map((p, i) => `<option value="${i}">${p.n}</option>`).join("")}</select>
        <button class="g">${verbo} Mensual (+30d)</button> <button class="d">${verbo} Anual (+365d)</button> <button class="c">Enviar por correo</button>`;
      const [mes, anio, correo] = c.querySelectorAll("button"), sel = c.querySelector("select");
      mes.onclick = () => aprobar(mes, l, 30, PLANES[sel.value].m);
      anio.onclick = () => aprobar(anio, l, 365, PLANES[sel.value].a);
      if (e === "pendiente") {
        const demo = document.createElement("button");
        demo.textContent = "Activar demo 3 días";
        demo.onclick = async () => {
          demo.disabled = true;
          const { data, error } = await sb.from("condo_licenses").update({ status: "demo", plan_code: "demo_3d", amount_usd: 0, expires_at: new Date(Date.now() + 3 * DIA).toISOString() }).eq("workspace_id", l.workspace_id).select();
          if (error || !data?.length) { demo.disabled = false; return alert("No se activó: " + (error?.message || "sin permiso.")); }
          await loadAdminLicenses(); pintar();
        };
        correo.before(demo);
      }
      sel.onchange = () => [[mes, "Mensual (+30d)"], [anio, "Anual (+365d)"]].forEach(([b, t]) => { delete b.dataset.ok; b.textContent = `${verbo} ${t}`; });
      correo.onclick = () => { location.href = `mailto:${encodeURIComponent(l.owner_email)}?subject=${encodeURIComponent("Licencia Nexora Condominios")}&body=${encodeURIComponent(`Condominio: ${l.workspace_name}\nPlan: ${l.plan_code}\nVence: ${String(l.expires_at || "").slice(0, 10)}`)}`; };
      lista.appendChild(c);
    });
  }

  window.renderAdminView = function () {
    if (!state.isSuperAdmin) return;
    document.getElementById("lic")?.remove();
    const box = document.createElement("div");
    box.id = "lic";
    box.innerHTML = `<div class="top"><div><b>NEXORA SUITE</b><br><small>Software para administración de condominios</small></div><button id="lSalir">Cerrar Sesión</button></div>
      <div class="wrap"><div class="hero"><div><h2 style="margin:0;color:#fff">License Management Console</h2><small>${esc(state.user?.email)} · Control de licencias y activación por pago</small><br><br><button id="lAct">Actualizar lista</button></div><div class="kpis"></div></div>
      <div class="body"><aside></aside><main><input type="search" placeholder="Buscar por condominio o correo..."><div id="lista"></div></main></div></div>`;
    document.body.appendChild(box);
    box.querySelector("#lSalir").onclick = () => { box.remove(); document.getElementById("logoutBtn").click(); };
    box.querySelector("#lAct").onclick = async () => { await loadAdminLicenses(); pintar(); };
    box.querySelector("input").oninput = (ev) => { texto = ev.target.value.toLowerCase(); pintar(); };
    pintar();
  };
})();
