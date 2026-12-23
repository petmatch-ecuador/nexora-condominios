(function () {
  const money = (n) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const MES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  const css = document.createElement("style");
  css.textContent = `.nx-bar{height:8px;border-radius:8px;background:#e2e8f0;margin-top:10px;overflow:hidden}.nx-bar i{display:block;height:100%;background:linear-gradient(90deg,#0f766e,#38bdf8);animation:nxg 1.2s ease-out}@keyframes nxg{from{width:0}}
.nx-mes{cursor:pointer;background:#f1f5f9;font-weight:700}.nx-oculta{display:none}
#nxBox{position:fixed;inset:0;z-index:99998;overflow:auto;background:#fff;color:#111;padding:24px}#nxBox td{color:#111;padding:4px;border-bottom:1px solid #ddd}#nxBox table{width:100%;max-width:760px}
#nxBtn{position:fixed;right:16px;bottom:72px;z-index:9999;padding:12px 18px;border:0;border-radius:24px;background:#1e3a8a;color:#fff;cursor:pointer}
@media print{body:has(#nxBox)>*:not(#nxBox){display:none!important}#nxBox{position:static}#nxBox .np{display:none}}`;
  css.textContent += `#clientNav [data-module="reconciliation"]{display:none!important}
#nxBtn,#balancesBtn{display:none!important}
.nx-rep{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}.nx-rep button{padding:12px 18px;border:0;border-radius:8px;background:#1e3a8a;color:#fff;font-weight:600;cursor:pointer}
.nx-tabla td,.nx-tabla th{white-space:nowrap;padding:8px 12px}.nx-mes td{background:#e8eef7;border-top:2px solid #fff;font-size:15px}.nx-mes small{color:#64748b;font-weight:400;margin-left:8px}
.nx-tabla tr.nx-sub>*{background:#1e3a8a;color:#fff;font-size:12px;text-align:left}.nx-tabla tr.nx-oculta{display:none}
#balancesBox h3{background:#1e3a8a;color:#fff;padding:8px 12px;border-radius:6px}#balancesBox td{padding:6px 12px}`;
  document.head.appendChild(css);

  const TITULOS = [[/Listado Exclusivo de INGRESOS\s*\(\d+\)/i, "Detalle de Ingresos por Mes"], [/Listado Exclusivo de (GASTOS|EGRESOS)\s*\(\d+\)/i, "Detalle de Gastos por Mes"],
    [/Registro Contable Separado/i, "Gestión de Ingresos y Gastos"], [/Pantalla de Registro de INGRESOS.*/i, "Nuevo Ingreso"], [/Pantalla de Registro de (GASTOS|EGRESOS).*/i, "Nuevo Gasto"],
    [/Pantalla \d:\s*(INGRESOS|GASTOS)\s*\(\d+\)/i, (m, t) => t[0] + t.slice(1).toLowerCase()]];

  function decorar() {
    const root = document.getElementById("moduleContent");
    if (!root) return;
    root.querySelectorAll("h2,h3,h4,button").forEach((el) => el.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return;
      TITULOS.forEach(([a, b]) => { if (a.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(a, b); });
    }));
    aprobaciones(root);
    claridad(root);
    ordenar(root);
    // barras animadas: tamaño relativo al mayor indicador
    const cards = [...root.querySelectorAll(".kpi-card")].filter((c) => !c.dataset.nx);
    const val = (c) => Math.abs(parseFloat((c.querySelector(".kpi-value")?.textContent || "").replace(/[^0-9.\-]/g, "")) || 0);
    const max = Math.max(1, ...cards.map(val));
    cards.forEach((c) => { c.dataset.nx = 1; c.insertAdjacentHTML("beforeend", `<div class="nx-bar"><i style="width:${(val(c) / max) * 100}%"></i></div>`); });
    // tablas con fecha en la primera columna: agrupar por mes
    root.querySelectorAll("table").forEach((t) => {
      if (t.dataset.nx || !t.tBodies[0]) return;
      const grupos = new Map();
      [...t.tBodies[0].rows].forEach((r) => {
        const m = r.cells[0]?.textContent.trim().match(/^(\d{4})-(\d{2})-\d{2}$/);
        if (m) { const k = m[1] + "-" + m[2]; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); }
      });
      if (!grupos.size) return;
      t.dataset.nx = 1;
      t.classList.add("nx-tabla");
      t.parentElement.style.overflowX = "auto";
      const head = t.rows[0], cols = head.cells.length;
      const col = [...head.cells].findIndex((c) => /total|monto|valor|cobrado/i.test(c.textContent));
      [...grupos.keys()].sort().forEach((k) => {
        const filas = grupos.get(k);
        const total = filas.reduce((x, r) => x + (parseFloat((r.cells[col]?.textContent || "").replace(/[^0-9.\-]/g, "")) || 0), 0);
        const h = document.createElement("tr");
        h.className = "nx-mes";
        const titulo = `<span class="nx-f">▸</span> ${MES[+k.slice(5) - 1]} ${k.slice(0, 4)} <small>${filas.length} mov.</small>`;
        h.innerHTML = col > 0 ? `<td colspan="${col}">${titulo}</td><td style="text-align:right">${money(total)}</td>${cols - col > 1 ? `<td colspan="${cols - col - 1}"></td>` : ""}` : `<td colspan="${cols}">${titulo}</td>`;
        const sub = head.cloneNode(true);
        sub.className = "nx-sub nx-oculta";
        t.tBodies[0].append(h, sub);
        filas.forEach((r) => { r.classList.add("nx-oculta"); t.tBodies[0].appendChild(r); });
        h.onclick = () => {
          [sub, ...filas].forEach((r) => r.classList.toggle("nx-oculta"));
          h.querySelector(".nx-f").textContent = sub.classList.contains("nx-oculta") ? "▸" : "▾";
        };
      });
      if (head.parentElement.tagName === "THEAD") head.parentElement.style.display = "none";
    });
    // reportes reunidos en el módulo Balance y Reportes
    const tit = [...root.querySelectorAll("h2,h3")].find((h) => /Reportes Contables/i.test(h.textContent));
    if (tit && !root.querySelector(".nx-rep")) {
      const bar = document.createElement("div");
      bar.className = "nx-rep";
      [["📊 Estado financiero", () => document.getElementById("balancesBtn").click()], ["🗓️ Informe económico mensual", abrir], ["📝 Informe de actividades", actividades]].forEach(([n, fn]) => {
        const x = document.createElement("button");
        x.type = "button"; x.textContent = n; x.onclick = fn; bar.appendChild(x);
      });
      tit.after(bar);
    }
  }

  // Títulos claros y columna de saldo anterior
  const NOMBRES = { "Cuota Mes": "Cuota mensual", "Monto Anual": "Cuotas del año", "Monto Anual (x12)": "Cuotas del año", "Pagado Año": "Cobrado en el año", "Saldo Pendiente": "Deuda total", "Cuota": "Cuota del mes", "Cuota Estimada": "Cuota del mes", "Pagado": "Cobrado en el mes", "Pendiente": "Por cobrar", "Ref.": "Comprobante", "Cartera Pendiente (CxC)": "Total por cobrar", "Desglose / Acciones": "Detalle y acciones" };
  const MENU = [["Resumen y KPIs", "Panel Financiero"], ["Cajas y Reservas", "Caja, Bancos y Reservas"], ["Cartera (CxC)", "Cuentas por Cobrar"], ["Ingresos y Gastos", "Ingresos y Egresos"], ["Catálogo de Cuentas", "Plan de Cuentas"], ["Cuadre de Banco", "Conciliación Bancaria"], ["Balance y Reportes", "Estados Financieros"], ["Importar Matrices", "Importar desde Excel"], ["Auditoría", "Bitácora de Cambios"]];
  function claridad(root) {
    document.querySelectorAll("#clientNav .nav-item, #moduleContent h2, #moduleContent h3").forEach((e) => e.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return;
      const par = MENU.find(([a]) => n.nodeValue.includes(a));
      if (par) n.nodeValue = n.nodeValue.replace(par[0], par[1]);
    }));
    root.querySelectorAll("table").forEach((t) => {
      const h = t.rows[0], i = h ? [...h.cells].findIndex((c) => c.textContent.trim() === "Monto Anual") : -1;
      if (i < 0 || t.dataset.ant) return;
      t.dataset.ant = 1;
      const filas = computeFinancials().cxcRows;
      const th = document.createElement("th");
      th.className = "num"; th.textContent = "Saldo anterior";
      h.insertBefore(th, h.cells[i]);
      [...t.tBodies[0].rows].forEach((r) => {
        if (r.cells.length === 1) return void (r.cells[0].colSpan += 1);
        const u = filas.find((x) => x.unit_code === r.cells[0].textContent.trim());
        const c = r.insertCell(i);
        c.className = "num"; c.textContent = u ? money(u.opening_receivable) : "—";
      });
    });
    root.querySelectorAll("th,.kpi-label").forEach((e) => {
      const n = NOMBRES[e.textContent.trim()];
      if (n) e.textContent = n;
    });
    root.querySelectorAll("h2,h3,h4,button").forEach((e) => e.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return;
      const v = n.nodeValue
        .replace(/^\s*2\.\s*Registrar Pago Mensual \((.*?)\).*$/, "2. Registrar cobro · $1")
        .replace("Cobrar y Descontar Anual", "Registrar cobro")
        .replace("Cartera por Cobrar (CxC)", "Cuentas por Cobrar a Condóminos")
        .replace("Desglose Mensual", "Detalle mes a mes");
      if (v !== n.nodeValue) n.nodeValue = v;
    }));
  }

  function ordenar(root) {
    const titulo = root.querySelector("h2")?.textContent || "";
    // el saldo inicial se digita solo el primer año; los demás vienen del cierre
    if (state.activeModule === "cashAccounts" && !root.dataset.x && state.closures.some((c) => Number(c.fiscal_year) === Number(state.fiscalYear) - 1 && c.is_closed)) {
      const campo = root.querySelector("input[type=number]");
      const panel = campo?.closest("form") || campo?.closest(".panel-box");
      if (panel && !panel.dataset.nxc) {
        panel.dataset.nxc = 1;
        panel.style.display = "none";
        panel.insertAdjacentHTML("afterend", `<p>Los saldos iniciales de ${Number(state.fiscalYear)} provienen del cierre de ${state.fiscalYear - 1}.</p>`);
      }
    }
    const h = root.querySelector("h2");
    if (h && state.activeModule === "payables" && !root.querySelector(".nx-nota")) h.insertAdjacentHTML("afterend", `<p class="nx-nota">Facturas y pagos que el condominio debe a proveedores y empleados. Lo que deben propietarios o inquilinos está en Cuentas por Cobrar.</p>`);
    // conciliación bancaria integrada en el panel
    if (state.activeModule === "dashboard" && titulo && !root.querySelector(".nx-conc")) {
      const caja = document.createElement("div");
      caja.className = "panel-box nx-conc";
      caja.innerHTML = `<h3>Conciliación bancaria</h3><label>Saldo según extracto ($) <input type="number" step="0.01"></label> <p></p>`;
      caja.querySelector("input").oninput = (e) => {
        const libros = computeFinancials().currentBankBalance, p = caja.querySelector("p");
        if (e.target.value === "") return void (p.textContent = "");
        const d = Math.round((Number(e.target.value) - libros) * 100) / 100;
        p.textContent = `Saldo en libros ${money(libros)} · Diferencia ${money(d)} ${d === 0 ? "✅ Cuadrado" : "⚠️ Revisar"}`;
      };
      root.appendChild(caja);
    }
  }

  // Aprobación de licencias (solo panel de administrador; la base también lo exige por RLS)
  function aprobaciones(root) {
    const t = root.querySelector("table");
    if (!state.isSuperAdmin || !t || !/License Management/i.test(root.textContent) || t.dataset.lic) return;
    t.dataset.lic = 1; t.dataset.nx = 1;
    t.rows[0].insertAdjacentHTML("beforeend", "<th>Aprobar compra</th>");
    state.adminLicenses.forEach((l, i) => {
      const c = t.rows[i + 1].insertCell();
      c.innerHTML = `<select><option value="1">1 mes</option><option value="12">12 meses</option></select> <input type="number" min="0" step="0.01" placeholder="USD pagado" style="width:110px"> <button type="button">Aprobar</button>`;
      const [sel, inp, btn] = c.children;
      sel.onchange = inp.oninput = () => { btn.textContent = "Aprobar"; };
      btn.onclick = async () => {
        const monto = Number(inp.value);
        if (!l.workspace_id) return alert("La lista no trae el identificador del condominio (workspace_id).");
        if (!(monto > 0)) return alert("Escribe el valor pagado.");
        const base = new Date(Math.max(Date.now(), l.status === "active" ? Date.parse(l.expires_at) || 0 : 0));
        base.setMonth(base.getMonth() + Number(sel.value));
        if (btn.textContent === "Aprobar") { btn.textContent = `Confirmar hasta ${base.toISOString().slice(0, 10)}`; return; }
        btn.disabled = true;
        const { data, error } = await sb.from("condo_licenses").update({ status: "active", expires_at: base.toISOString(), amount_usd: monto }).eq("workspace_id", l.workspace_id).select();
        if (error || !data?.length) { btn.disabled = false; return alert("No se aprobó: " + (error?.message || "sin permiso o sin licencia registrada.")); }
        await loadAdminLicenses(); renderAdminView();
      };
    });
  }

  function actividades() {
    const box = document.createElement("div");
    box.id = "nxBox";
    const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
    box.innerHTML = `<p class="np"><button id="x">Cerrar</button> <button id="p">Imprimir / PDF</button> <label>Fotos <input type="file" id="ft" accept="image/*" multiple></label><br><small>Escribe sobre el texto. Este informe no se guarda: imprímelo o guárdalo en PDF antes de cerrar.</small></p>
      <div style="max-width:760px;margin:auto"><h2>${esc(ws?.name)}</h2><div contenteditable="true"><h3>Informe de actividades · [mes y año]</h3><p>Presentamos las actividades realizadas por la administración y la directiva durante el mes:</p><ul><li><b>Mantenimiento:</b> detalle y fechas</li><li><b>Limpieza:</b> detalle y fechas</li><li><b>Cobro de expensas:</b> novedades</li></ul><p>Atentamente,<br><br><br>Administración</p></div><div id="gal" style="display:grid;grid-template-columns:1fr 1fr;gap:12px"></div></div>`;
    document.body.appendChild(box);
    box.querySelector("#x").onclick = () => box.remove();
    box.querySelector("#p").onclick = () => window.print();
    box.querySelector("#ft").onchange = (e) => [...e.target.files].forEach((f) => {
      const img = new Image();
      img.src = URL.createObjectURL(f);
      img.style.cssText = "width:100%;max-height:320px;object-fit:contain;break-inside:avoid";
      box.querySelector("#gal").appendChild(img);
    });
  }
  let espera;
  new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(decorar, 80); }).observe(document.body, { childList: true, subtree: true });

  // ---- Informe mensual y conciliación con Excel ----
  const suma = (l, k) => l.reduce((a, x) => a + Number(x[k] || 0), 0);
  function informe(mes) {
    const f = computeFinancials();
    const de = (t) => Number(String(t.tx_date).slice(5, 7));
    const previos = f.yearTx.filter((t) => de(t) < mes), del = f.yearTx.filter((t) => de(t) === mes);
    const ini = f.cashOpening + suma(previos, "credit") - suma(previos, "debit");
    const bloque = (titulo, k) => {
      const g = new Map();
      del.filter((t) => Number(t[k])).forEach((t) => { const n = t.rubric_group || t.account_label || "Sin rubro"; g.set(n, (g.get(n) || 0) + Number(t[k])); });
      return `<tr><td><b>${titulo}</b></td><td></td></tr>` + [...g].map(([n, v]) => `<tr><td>${esc(n)}</td><td align="right">${money(v)}</td></tr>`).join("") + `<tr><td><b>Total ${titulo.toLowerCase()}</b></td><td align="right"><b>${money(suma(del, k))}</b></td></tr>`;
    };
    return `<h2>${esc(f.ws?.name)}</h2><h3>Informe económico · ${MES[mes - 1]} ${f.year}</h3><table><tr><td><b>Saldo inicial</b></td><td align="right">${money(ini)}</td></tr>${bloque("Ingresos", "credit")}${bloque("Egresos", "debit")}<tr><td><b>Saldo final</b></td><td align="right"><b>${money(ini + suma(del, "credit") - suma(del, "debit"))}</b></td></tr></table>`;
  }

  async function faltantes(file) {
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const hay = new Map(), clave = (d, doc, v) => `${d}|${String(doc || "").trim()}|${Number(v).toFixed(2)}`;
    state.transactions.forEach((t) => { const k = clave(String(t.tx_date).slice(0, 10), t.doc_number, t.debit); hay.set(k, (hay.get(k) || 0) + 1); });
    const out = []; let total = 0;
    wb.SheetNames.forEach((s) => XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, raw: true }).forEach((r) => {
      if (!(r[0] instanceof Date) || !(Number(r[5]) > 0)) return;
      const d = new Date(r[0].getTime() + 43200000).toISOString().slice(0, 10), v = Math.round(Number(r[5]) * 100) / 100;
      total += v;
      const k = clave(d, r[4], v);
      if (hay.get(k) > 0) return hay.set(k, hay.get(k) - 1);
      out.push({ workspace_id: state.activeWorkspaceId, created_by: state.user.id, tx_date: d, month_label: MONTHS[+d.slice(5, 7) - 1], fiscal_year: +d.slice(0, 4), category: "GASTOS", rubric_group: String(r[9] || "Sin cuenta").trim(), rubric_sub: String(r[7] || "").trim(), account_label: "Banco", concept: String(r[3] || "").trim(), detail: String(r[7] || "").trim(), doc_number: String(r[4] || ""), debit: v, credit: 0 });
    }));
    return { out, total };
  }

  function abrir() {
    if (!state.user || !state.activeWorkspaceId) return;
    const box = document.createElement("div");
    box.id = "nxBox";
    box.innerHTML = `<p class="np"><button id="x">Cerrar</button> Mes <select id="m">${MES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("")}</select> <button id="p">Imprimir / PDF</button></p><div id="inf"></div>
      <div class="np"><hr><h3>Conciliar gastos con Excel</h3><p>Elige tu archivo de gastos. Primero solo compara; no guarda nada.</p><input type="file" id="f" accept=".xlsx"><div id="res"></div></div>`;
    document.body.appendChild(box);
    const $ = (s) => box.querySelector(s);
    const pintar = () => { $("#inf").innerHTML = informe(+$("#m").value); };
    pintar();
    $("#m").onchange = pintar;
    $("#x").onclick = () => box.remove();
    $("#p").onclick = () => window.print();
    $("#f").onchange = async (e) => {
      try {
        const ws = state.activeWorkspaceId, { out, total } = await faltantes(e.target.files[0]);
        $("#res").innerHTML = `<p>Total del Excel: <b>${money(total)}</b> · No encontrados en el sistema: <b>${out.length}</b> (${money(suma(out, "debit"))})</p><table>${out.map((t) => `<tr><td>${t.tx_date}</td><td>${esc(t.concept)}</td><td>${esc(t.doc_number)}</td><td align="right">${money(t.debit)}</td></tr>`).join("")}</table>${out.length ? '<button id="g">Guardar estos gastos</button>' : ""}`;
        const g = $("#g");
        if (g) g.onclick = async () => {
          if (ws !== state.activeWorkspaceId) return;
          g.disabled = true;
          const { error } = await sb.from("condo_transactions").insert(out);
          if (error) { g.disabled = false; g.textContent = "Error: " + error.message; return; }
          g.textContent = "Guardados. Cierra esta ventana.";
          await loadWorkspaceData(); renderClientModule(); pintar();
        };
      } catch (err) { $("#res").textContent = "No se pudo leer: " + err.message; }
    };
  }
  const b = document.createElement("button");
  b.id = "nxBtn"; b.textContent = "🗓️ Informe mensual"; b.onclick = abrir;
  document.body.appendChild(b);
})();
