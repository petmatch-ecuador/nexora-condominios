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
    const totIng = r2(ing.reduce((a, x) => a + x[1], 0)), totGas = r2(gas.reduce((a, x) => a + x[1], 0));
    const res = r2(totIng - totGas), patIni = r2(f.cashOpening + prior);

    return { year: f.year, name: f.ws?.name || "Condominio", sections: [
      ["Estado de situación financiera", [["Bancos y caja", banco], ["Cuotas por cobrar", cxc], ["TOTAL ACTIVO", banco + cxc],
        ["Cuentas por pagar", cxp], ["Cuotas cobradas por anticipado", ant], ["TOTAL PASIVO", cxp + ant],
        ["Patrimonio inicial", patIni], ["Resultado del ejercicio", res], ["TOTAL PASIVO + PATRIMONIO", cxp + ant + patIni + res]]],
      ["Estado de resultados", [...ing, ["TOTAL INGRESOS", totIng], ...gas, ["TOTAL GASTOS", totGas], ["SUPERÁVIT / (DÉFICIT)", res]]],
      ["Flujo de caja", [["Saldo inicial", f.cashOpening], ["Entradas", f.totalCredits], ["Salidas", f.totalDebits], ["SALDO FINAL", banco]]]
    ] };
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
    box.innerHTML = `<div style="max-width:720px;margin:auto"><p class="noprint"><button id="bClose">Cerrar</button> <button id="bCsv">Descargar CSV</button> <button id="bPrint">Imprimir / PDF</button></p>
      <h2>${esc(d.name)} · Ejercicio ${d.year}</h2>` + d.sections.map(([t, l]) => `<h3>${t}</h3><table style="width:100%;border-collapse:collapse">` +
      l.map(([n, v]) => `<tr style="border-bottom:1px solid #ddd;${n === n.toUpperCase() ? "font-weight:bold" : ""}"><td style="color:#111">${esc(n)}</td><td style="text-align:right;color:#111">${r2(v).toFixed(2)}</td></tr>`).join("") + "</table>").join("") + "</div>";
    document.body.appendChild(box);
    box.querySelector("#bClose").onclick = () => box.remove();
    box.querySelector("#bCsv").onclick = () => csv(d);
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
