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
      const cols = t.rows[0].cells.length;
      const col = [...t.rows[0].cells].findIndex((c) => /total|monto|valor|cobrado/i.test(c.textContent));
      [...grupos.keys()].sort().forEach((k) => {
        const filas = grupos.get(k);
        const total = col < 0 ? null : filas.reduce((a, r) => a + (parseFloat((r.cells[col]?.textContent || "").replace(/[^0-9.\-]/g, "")) || 0), 0);
        const h = document.createElement("tr");
        h.className = "nx-mes";
        h.innerHTML = `<td colspan="${cols}">▸ ${MES[+k.slice(5) - 1]} ${k.slice(0, 4)} · ${filas.length} movimientos${total === null ? "" : " · " + money(total)}</td>`;
        t.tBodies[0].appendChild(h);
        filas.forEach((r) => { r.classList.add("nx-oculta"); t.tBodies[0].appendChild(r); });
        h.onclick = () => filas.forEach((r) => r.classList.toggle("nx-oculta"));
      });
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
