// Balances: calculados sobre los datos ya cargados por app.js (no modifica nada en la base)
(function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  function build() {
    const f = computeFinancials();
    const now = new Date();
    const months = f.year < now.getFullYear() ? 12 : f.year === now.getFullYear() ? now.getMonth() + 1 : 0;
    let cxc = 0, ant = 0, prior = 0;
    f.cxcRows.forEach((u) => {
      // solo el saldo anterior es patrimonio inicial; los cargos extra del año son ingreso del año
      const p = r2(u.opening_receivable);
      const extra = r2(u.total_facturable - u.annual_fee - p);
      const net = r2(p + extra + u.monthly_fee * months - u.paid_year);
      prior += p;
      if (net > 0) cxc += net; else ant -= net;
    });
    const cxp = f.totalPayables, banco = f.currentBankBalance;
    const devengo = r2(cxc - ant - prior);
    const group = (rows, key, val) => rows.reduce((m, x) => m.set(key(x), (m.get(key(x)) || 0) + Number(val(x) || 0)), new Map());
    const rub = (t) => t.rubric_group || t.account_label || "General";
    const ing = [...group(f.yearTx.filter((t) => (t.category || "").toUpperCase() === "INGRESOS"), rub, (t) => t.credit)];
    const otrosCred = r2(f.totalCredits - ing.reduce((a, x) => a + x[1], 0));
    if (otrosCred) ing.push(["Otros depósitos (revisar categoría)", otrosCred]);
    ing.push(["Ajuste por cuotas devengadas", devengo]);
    const gas = [...group(f.yearTx.filter((t) => (t.category || "").toUpperCase() === "GASTOS"), rub, (t) => t.debit)];
    const otrosDeb = r2(f.totalDebits - gas.reduce((a, x) => a + x[1], 0));
    if (otrosDeb) gas.push(["Otros egresos (revisar categoría)", otrosDeb]);
    group(f.pendingPayables, (p) => `Por pagar: ${p.rubro || "General"}`, (p) => p.amount).forEach((v, k) => gas.push([k, v]));
    // deudas que vienen de años anteriores: ya fueron gasto en su año, no se cuentan otra vez
    const anteriores = r2(f.yearPayables.filter((p) => Number(String(p.tx_date).slice(0, 4)) < f.year).reduce((a, p) => a + Number(p.amount || 0), 0));
    if (anteriores) gas.push(["Menos: deudas de años anteriores", -anteriores]);
    const totIng = r2(ing.reduce((a, x) => a + x[1], 0)), totGas = r2(gas.reduce((a, x) => a + x[1], 0));
    const res = r2(totIng - totGas), patIni = r2(f.cashOpening + prior - anteriores);

    return { year: f.year, name: f.ws?.name || "Condominio", sections: [
      ["Estado de situación financiera", [["Bancos y caja", banco], ["Cuotas por cobrar", cxc], ["TOTAL ACTIVO", banco + cxc],
        ["Cuentas por pagar", cxp], ["Cuotas cobradas por anticipado", ant], ["TOTAL PASIVO", cxp + ant],
        ["Patrimonio inicial", patIni], ["Resultado del ejercicio", res], ["TOTAL PASIVO + PATRIMONIO", cxp + ant + patIni + res]]],
      ["Estado de resultados", [...ing, ["TOTAL INGRESOS", totIng], ...gas, ["TOTAL GASTOS", totGas], ["SUPERÁVIT / (DÉFICIT)", res]]],
      ["Flujo de caja", [["Saldo inicial", f.cashOpening], ["Entradas", f.totalCredits], ["Salidas", f.totalDebits], ["SALDO FINAL", banco]]]
    ] };
  }

  // Libros contables generados por partida doble a partir de los registros
  function asientos() {
    const f = computeFinancials(), y = f.year, out = [];
    const principal = cuentaPrincipal(f.yearCash);
    const banco = (t) => (f.yearCash.some((x) => x.name === t.cuenta_caja) ? t.cuenta_caja : principal) || "Bancos y caja";
    const CXC = "Cuotas por cobrar", CXP = "Cuentas por pagar", RET = "Retenciones por pagar SRI", PAT = "Patrimonio";
    const add = (fecha, glosa, lineas) => {
      const l = [];
      lineas.forEach(([cuenta, debe, haber]) => {
        let d = r2(debe || 0), h = r2(haber || 0);
        if (d < 0) { h = r2(h - d); d = 0; }
        if (h < 0) { d = r2(d - h); h = 0; }
        if (d || h) l.push([cuenta, d, h]);
      });
      if (l.length) out.push({ fecha, glosa, lineas: l });
    };
    const cxpDe = (p) => (p.vendor === "SRI" ? RET : CXP);
    const gastoDe = (p) => (p.vendor === "SRI" ? state.expenseEntries.find((g) => String(g.id) === String(p.gasto_id))?.cuenta_contable_gasto || p.rubro : p.rubro) || "Gastos generales";
    const esPago = (t) => t.rubric_sub === "Pago CxP";
    const pagado = (p) => f.yearTx.some((t) => esPago(t) && Number(t.debit) === Number(p.amount) && String(t.doc_number || "") === String(p.invoice_no || "") && String(t.concept || "").includes(p.vendor || ""));
    const anterior = (p) => Number(String(p.tx_date).slice(0, 4)) < y;

    const inicio = [];
    f.yearCash.forEach((x) => inicio.push([x.name, Number(x.opening_balance || 0), 0]));
    if (!f.yearCash.length) inicio.push(["Bancos y caja", f.cashOpening, 0]);
    f.cxcRows.forEach((u) => inicio.push([CXC, u.opening_receivable, 0]));
    f.yearPayables.filter(anterior).forEach((p) => inicio.push([cxpDe(p), 0, Number(p.amount)]));
    add(`${y}-01-01`, "Asiento de apertura", [...inicio, [PAT, 0, inicio.reduce((a, l) => a + l[1] - l[2], 0)]]);

    f.cxcRows.forEach((u) => {
      const extra = r2(u.total_facturable - u.annual_fee - u.opening_receivable);
      add(`${y}-01-01`, `Otros cargos ${u.unit_code}`, [[CXC, extra, 0], ["Otros cargos a copropietarios", 0, extra]]);
    });
    const now = new Date(), meses = y < now.getFullYear() ? 12 : y === now.getFullYear() ? now.getMonth() + 1 : 0;
    const cuotaMes = r2(f.cxcRows.reduce((a, u) => a + u.monthly_fee, 0));
    for (let m = 1; m <= meses; m++) add(`${y}-${String(m).padStart(2, "0")}-01`, `Cuotas del mes ${MONTHS[m - 1]}`, [[CXC, cuotaMes, 0], ["4.1.01 Alícuotas ordinarias", 0, cuotaMes]]);

    f.yearPayables.filter((p) => !anterior(p) && (p.status !== "pagada" || pagado(p)))
      .forEach((p) => add(p.tx_date, `Factura por pagar ${p.vendor} ${p.invoice_no || ""}`, [[gastoDe(p), Number(p.amount), 0], [cxpDe(p), 0, Number(p.amount)]]));

    let cobrado = 0;
    f.yearTx.forEach((t) => {
      const cr = Number(t.credit || 0), db = Number(t.debit || 0), glosa = `${t.concept || ""} ${t.doc_number || ""}`.trim();
      if (cr) {
        const cuota = /alicuota ordinaria|alícuota ordinaria|^alicuota /i.test(`${t.rubric_sub || ""}`) || /^alicuota /i.test(t.concept || "");
        if (cuota) cobrado = r2(cobrado + cr);
        add(t.tx_date, glosa, [[banco(t), cr, 0], [cuota ? CXC : t.rubric_group || "Otros ingresos", 0, cr]]);
      }
      if (db) add(t.tx_date, glosa, [[esPago(t) ? (/SRI/.test(t.concept || "") ? RET : CXP) : t.rubric_group || "Gastos generales", db, 0], [banco(t), 0, db]]);
    });
    // lo que la cartera registra como cobrado y no está identificado en el movimiento
    const ajuste = r2(f.totalPaidAlicuotas - cobrado);
    add(`${y}-12-31`, "Ajuste de cobros de cuotas según cartera", [["4.1.01 Alícuotas ordinarias", ajuste, 0], [CXC, 0, ajuste]]);
    f.transfers.filter((t) => Number(t.credit)).forEach((t) => {
      const sale = f.transfers.find((x) => x.transferencia_id === t.transferencia_id && Number(x.debit));
      if (sale) add(t.tx_date, `Transferencia: ${t.concept}`, [[banco(t), Number(t.credit), 0], [banco(sale), 0, Number(sale.debit)]]);
    });
    return out.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  }

  function libros() {
    const lista = asientos();
    const diario = [["N.º", "Fecha", "Cuenta", "Detalle", "Debe", "Haber"]];
    const cuentas = new Map();
    lista.forEach((a, i) => a.lineas.forEach(([cta, d, h]) => {
      diario.push([i + 1, a.fecha, cta, a.glosa, d, h]);
      if (!cuentas.has(cta)) cuentas.set(cta, []);
      cuentas.get(cta).push([a.fecha, a.glosa, d, h]);
    }));
    const mayor = [["Cuenta", "Fecha", "Detalle", "Debe", "Haber", "Saldo"]];
    const comp = [["Cuenta", "Debe", "Haber", "Saldo deudor", "Saldo acreedor"]];
    let td = 0, th = 0, sd = 0, sa = 0;
    [...cuentas.keys()].sort().forEach((cta) => {
      let saldo = 0, d = 0, h = 0;
      cuentas.get(cta).forEach(([fe, g, x, z]) => { saldo = r2(saldo + x - z); d = r2(d + x); h = r2(h + z); mayor.push([cta, fe, g, x, z, saldo]); });
      comp.push([cta, d, h, saldo > 0 ? saldo : 0, saldo < 0 ? -saldo : 0]);
      td = r2(td + d); th = r2(th + h); sd = r2(sd + Math.max(saldo, 0)); sa = r2(sa + Math.max(-saldo, 0));
    });
    diario.push(["", "", "TOTALES", "", td, th]);
    comp.push(["TOTALES", td, th, sd, sa]);
    return { diario: ["Libro diario", diario], mayor: ["Libro mayor", mayor], comprobacion: ["Balance de comprobación", comp] };
  }

  function descargar(nombre, rows) {
    const celda = (c) => (typeof c === "number" && !Number.isInteger(c) ? c.toFixed(2) : String(c).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""'));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map((c) => `"${celda(c)}"`).join(";")).join("\r\n")], { type: "text/csv" }));
    a.download = `${nombre}.csv`;
    a.click();
  }

  function csv(d) {
    const rows = [["Reporte", "Cuenta", "Valor"]];
    d.sections.forEach(([t, l]) => l.forEach(([n, v]) => rows.push([t, n, r2(v).toFixed(2)])));
    const text = "\ufeff" + rows.map((r) => r.map((c) => `"${String(c).replace(/^[=+\-@](?!\d)/, "'$&").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = `balances_${d.year}.csv`;
    a.click();
  }

  function open() {
    if (!state.user || !state.activeWorkspaceId) return alert("Inicia sesión y elige un condominio.");
    const d = build();
    const box = document.createElement("div");
    box.id = "balancesBox";
    box.style.cssText = "position:fixed;inset:0;z-index:99999;overflow:auto;background:#fff;color:#111;padding:24px";
    box.innerHTML = `<div style="max-width:960px;margin:auto"><p class="noprint"><button id="bClose">Cerrar</button> <button id="bCsv">Descargar CSV</button> <button id="bPrint">Imprimir / PDF</button> <select id="bVista"><option value="">Estados financieros</option><option value="diario">Libro diario</option><option value="mayor">Libro mayor</option><option value="comprobacion">Balance de comprobación</option></select></p>
      <h2>${esc(d.name)} · Ejercicio ${d.year}</h2><div id="bCuerpo">` + d.sections.map(([t, l]) => `<h3>${t}</h3><table style="width:100%;border-collapse:collapse">` +
      l.map(([n, v]) => `<tr style="border-bottom:1px solid #ddd;${n === n.toUpperCase() ? "font-weight:bold" : ""}"><td style="color:#111">${esc(n)}</td><td style="text-align:right;color:#111">${r2(v).toFixed(2)}</td></tr>`).join("") + "</table>").join("") + "</div></div>";
    document.body.appendChild(box);
    box.querySelector("#bClose").onclick = () => box.remove();
    const estados = box.querySelector("#bCuerpo").innerHTML;
    let actual = null;
    box.querySelector("#bCsv").onclick = () => (actual ? descargar(`${actual[0].replace(/ /g, "_")}_${d.year}`, actual[1]) : csv(d));
    box.querySelector("#bVista").onchange = (e) => {
      actual = e.target.value ? libros()[e.target.value] : null;
      box.querySelector("#bCuerpo").innerHTML = !actual ? estados : `<h3>${actual[0]}</h3><div style="overflow:auto"><table data-nx="1" style="width:100%;border-collapse:collapse;font-size:12px">` +
        actual[1].map((r, i) => `<tr style="border-bottom:1px solid #ddd;${!i || r.includes("TOTALES") ? "font-weight:bold" : ""}">` + r.map((v, col) => {
          const entero = actual[0] === "Libro diario" && col === 0;
          return `<td style="color:#111;padding:3px 6px;${typeof v === "number" && !entero ? "text-align:right" : ""}">${typeof v === "number" && !entero ? v.toFixed(2) : esc(v)}</td>`;
        }).join("") + "</tr>").join("") + "</table></div>";
    };
    box.querySelector("#bPrint").onclick = () => window.print();
  }

  const style = document.createElement("style");
  style.textContent = "@media print{body:has(#balancesBox)>*:not(#balancesBox){display:none!important}#balancesBox{position:static!important}.noprint,#balancesBtn{display:none!important}}";
  document.head.appendChild(style);
  const btn = document.createElement("button");
  btn.id = "balancesBtn";
  btn.textContent = "📊 Balances";
  btn.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;padding:12px 18px;border:0;border-radius:24px;background:#0f766e;color:#fff;cursor:pointer";
  btn.onclick = open;
  document.body.appendChild(btn);
})();
