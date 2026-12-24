// Funciones añadidas: cuentas de caja en formularios, transferencias, recibos, cuotas por alícuota y respaldo
(() => {
  const original = window.renderClientModule;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const panel = (html) => {
    const d = document.createElement("div");
    d.className = "panel-box";
    d.innerHTML = html;
    return d;
  };

  function cuentasEnFormularios(fin) {
    ["qcBank", "incBanco", "expBanco"].forEach((id) => {
      const s = $(id);
      if (!s || s.tagName !== "SELECT") return;
      s.innerHTML = "";
      fin.yearCash.forEach((c) => s.add(new Option(c.name, c.name)));
      if (!s.options.length) s.add(new Option("Cuenta principal", ""));
      s.value = cuentaPrincipal(fin.yearCash);
    });
  }

  function retenciones() {
    if (getLocalCondoProfile().agente_retencion) return;
    const campos = ["expRetIrRate", "expRetIvaRate", "expNumRet"].map($).filter(Boolean);
    if (!campos.length) return;
    campos.forEach((c) => (c.closest("label").style.display = "none"));
    const nota = document.createElement("p");
    nota.style.cssText = "grid-column:1/-1;font-size:12px;color:#64748b";
    nota.textContent = "Retenciones desactivadas. Si el condominio es agente de retención, actívalo en Mi Cuenta.";
    $("expenseCondoForm").prepend(nota);
  }

  function transferencias(cont, fin) {
    const cajas = fin.yearCash;
    if (cajas.length < 2) return;
    const op = cajas.map((c) => `<option>${c.name}</option>`).join("");
    const lista = fin.transfers.filter((t) => Number(t.credit) > 0);
    const p = panel(`<h3>Transferencia entre cuentas (${fin.year})</h3>
      <form id="nxTransfer" class="form-grid">
        <label>Fecha <input type="date" id="trFecha" required></label>
        <label>Sale de <select id="trDe">${op}</select></label>
        <label>Entra a <select id="trA">${op}</select></label>
        <label>Valor ($) <input type="number" step="0.01" min="0.01" id="trValor" required></label>
        <label>Detalle <input type="text" id="trGlosa" required></label>
        <button type="submit" class="btn btn-success">Transferir</button>
      </form>
      ${lista.length ? `<div class="table-wrap"><table data-nx="1"><thead><tr><th>Fecha</th><th>Detalle</th><th class="num">Valor</th><th>Acción</th></tr></thead><tbody>
      ${lista.map((t) => `<tr><td>${t.tx_date}</td><td>${t.concept}</td><td class="num">${fmtMoney(t.credit)}</td><td><button type="button" class="btn btn-dark btn-sm" data-tr="${t.transferencia_id}">Anular</button></td></tr>`).join("")}</tbody></table></div>` : ""}`);
    cont.appendChild(p);
    $("trA").selectedIndex = 1;
    const listo = async (r) => {
      if (r.error) { alert(r.error.message); return; }
      await loadWorkspaceData();
      window.renderClientModule();
    };
    $("nxTransfer").onsubmit = async (e) => {
      e.preventDefault();
      if ($("trDe").value === $("trA").value) { alert("Elige dos cuentas distintas."); return; }
      if (!$("trFecha").value.startsWith(`${fin.year}-`)) { alert(`La fecha debe ser de ${fin.year}.`); return; }
      await listo(await sb.rpc("nx_transferir", { p_ws: state.activeWorkspaceId, p_fecha: $("trFecha").value,
        p_origen: $("trDe").value, p_destino: $("trA").value, p_valor: Number($("trValor").value), p_glosa: $("trGlosa").value.trim() }));
    };
    p.querySelectorAll("[data-tr]").forEach((b) => (b.onclick = async () => {
      const motivo = await nxPedir("¿Por qué se anula la transferencia?");
      if (motivo) await listo(await sb.rpc("nx_anular_transferencia", { p_grupo: b.dataset.tr, p_motivo: motivo }));
    }));
  }

  function ventanaImpresion(html) {
    const caja = document.createElement("div");
    caja.id = "balancesBox"; // reutiliza la regla de impresión de Balances
    caja.style.cssText = "position:fixed;inset:0;z-index:99999;overflow:auto;background:#fff;color:#111;padding:24px";
    caja.innerHTML = `<div style="max-width:640px;margin:auto"><p class="noprint"><button id="rCerrar">Cerrar</button> <button id="rImprimir">Imprimir / PDF</button></p>${html}</div>`;
    document.body.appendChild(caja);
    caja.querySelector("#rCerrar").onclick = () => caja.remove();
    caja.querySelector("#rImprimir").onclick = () => window.print();
  }

  function recibo(r) {
    const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
    const p = getLocalCondoProfile();
    const fila = (a, b) => `<tr style="border-bottom:1px solid #ddd"><td style="padding:6px 0;color:#111"><strong>${a}</strong></td><td style="color:#111">${b || "-"}</td></tr>`;
    ventanaImpresion(`<h2 style="margin:0">${p.razon_social || ws?.name || "Condominio"}</h2>
      <p>${p.ruc ? `RUC: ${p.ruc}<br>` : ""}${p.direccion || ""} ${p.telefono || ""}</p>
      <h3>RECIBO DE PAGO N.º ${String(r.recibo_num || 0).padStart(6, "0")}</h3>
      <table style="width:100%;border-collapse:collapse">${fila("Fecha de pago", r.fecha_cobro)}${fila("Unidad", r.unit_code)}
      ${fila("Propietario", r.owner_name)}${fila("Pagado por", r.payer_info)}${fila("Concepto", `${r.tipo_ingreso || ""} ${r.periodo_facturado || ""}`)}
      ${fila("Detalle", r.glosa)}${fila("Forma de pago", `${r.forma_pago || ""} ${r.numero_referencia_bancaria || ""}`)}
      ${fila("TOTAL RECIBIDO", `<strong>${fmtMoney(r.total_cobrado)}</strong>`)}</table>
      <p style="margin-top:56px">______________________________<br>${p.administrador || "Administración"}</p>
      <p style="font-size:12px">Comprobante interno de la administración. No es factura autorizada por el SRI.</p>`);
  }

  function botonesRecibo(cont) {
    cont.querySelectorAll('[data-tipo="ingreso"][data-anular]').forEach((b) => {
      const r = state.incomeEntries.find((x) => String(x.id) === b.dataset.anular);
      if (!r) return;
      const nuevo = document.createElement("button");
      nuevo.type = "button";
      nuevo.className = "btn btn-primary btn-sm";
      nuevo.textContent = "Recibo";
      nuevo.onclick = () => recibo(r);
      b.parentElement.append(" ", nuevo);
    });
  }

  function cuotasPorAlicuota(cont, fin) {
    if (!state.units.length) return;
    const p = panel(`<h3>Calcular cuotas según alícuota (${fin.year})</h3>
      <form id="nxCuotas" class="form-grid">
        <label>Presupuesto mensual del condominio ($) <input type="number" step="0.01" min="0.01" id="cuotaTotal" required></label>
        <button type="submit" class="btn btn-primary">Repartir por alícuota</button>
      </form><p style="font-size:12px;color:#64748b">Si la cuota es fija, no uses esta opción: escríbela en cada unidad.</p>`);
    cont.appendChild(p);
    $("nxCuotas").onsubmit = async (e) => {
      e.preventDefault();
      const total = Number($("cuotaTotal").value);
      const suma = fin.cxcRows.reduce((a, r) => a + r.alicuota_percentage, 0);
      if (Math.abs(suma - 100) > 0.05) { alert(`Las alícuotas suman ${suma.toFixed(4)}% y deben sumar 100%. Revísalas antes de repartir.`); return; }
      if (!await nxConfirmar(`¿Cambiar la cuota mensual de ${fin.cxcRows.length} unidades en ${fin.year}?`)) return;
      const filas = fin.cxcRows.map((r) => ({ workspace_id: state.activeWorkspaceId, unit_id: r.unit_id, fiscal_year: fin.year,
        monthly_fee: Number((total * r.alicuota_percentage / 100).toFixed(2)), alicuota_percentage: r.alicuota_percentage }));
      const { error } = await sb.from("condo_unit_years").upsert(filas, { onConflict: "workspace_id,unit_id,fiscal_year" });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      window.renderClientModule();
    };
  }

  function respaldo(cont) {
    const p = panel(`<h3>Respaldo de la información</h3><p>Descarga una copia de los registros de este condominio. Guárdala cada mes. No incluye las fotos ni los PDF adjuntos.</p>
      <button type="button" class="btn btn-primary" id="nxRespaldo">Descargar respaldo</button>`);
    cont.appendChild(p);
    $("nxRespaldo").onclick = () => {
      const datos = { Unidades: state.units, Unidades_por_anio: state.unitYears, Cajas: state.cashAccounts, Cobros_cuotas: state.alicuotaPayments,
        Movimientos: state.transactions, Ingresos: state.incomeEntries, Gastos: state.expenseEntries, Cuentas_por_pagar: state.payables,
        Anulados: state.anulados, Cierres: state.closures };
      const nombre = `respaldo_nexora_${new Date().toISOString().slice(0, 10)}`;
      if (window.XLSX) {
        const libro = XLSX.utils.book_new();
        Object.entries(datos).forEach(([hoja, filas]) => XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas || []), hoja));
        XLSX.writeFile(libro, `${nombre}.xlsx`);
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(datos)], { type: "application/json" }));
      a.download = `${nombre}.json`;
      a.click();
    };
  }

  window.renderClientModule = function (...args) {
    const salida = original.apply(this, args);
    const cont = $("moduleContent");
    if (!cont || !state.activeWorkspaceId) return salida;
    const fin = computeFinancials();
    cuentasEnFormularios(fin);
    retenciones();
    botonesRecibo(cont);
    if (state.activeModule === "cashAccounts") transferencias(cont, fin);
    if (state.activeModule === "units") cuotasPorAlicuota(cont, fin);
    if (state.activeModule === "myAccount") respaldo(cont);
    return salida;
  };
})();
