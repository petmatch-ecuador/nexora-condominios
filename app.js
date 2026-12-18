// ============================================================================
// NEXORA-CONDOMINIOS - MÓDULO CONTABLE MULTI-CONDOMINIO Y MULTI-AÑO (PASO 2)
// ============================================================================

const PROJECT_SLUG = "nexora-condominios";
const SUPABASE_URL = "https://xnujorpjfmzzclirirtg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_62Q8bmjIM0c94VXJlOUXjg_7VVdOBXL";
const SUPER_ADMIN_EMAIL = "nexoraec@yahoo.com";
const WHATSAPP_PHONE = "593999140028";
const INACTIVITY_LIMIT_MS = 60 * 60 * 1000;
const FISCAL_YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027];

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage }
});

const state = {
  user: null,
  isSuperAdmin: false,
  workspaces: [],
  activeWorkspaceId: null,
  activeLicense: null,
  activeModule: "dashboard",
  activeAdminView: "licenses",
  fiscalYear: 2021,
  reportTab: "consolidado",
  accounts: [],
  units: [],
  unitYears: [],
  transactions: [],
  payables: [],
  closures: [],
  adminLicenses: [],
  bankStatementEnding: null,
  importType: "transactions",
  importYear: 2021,
  importPreview: { valid: [], errors: [], totalDebit: 0, totalCredit: 0 },
  lastActivityAt: Date.now()
};

function fmtMoney(val) {
  const n = Number(val || 0);
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getYearTransactions() {
  return state.transactions.filter((t) => Number(t.fiscal_year) === Number(state.fiscalYear));
}

function getYearClosure() {
  return state.closures.find((c) => Number(c.fiscal_year) === Number(state.fiscalYear)) || null;
}

function clearSupabaseLocalStorageTokens() {
  Object.keys(window.localStorage).forEach((k) => {
    if (k.startsWith("sb-") || k.includes("supabase")) window.localStorage.removeItem(k);
  });
}

function recordUserActivity() { state.lastActivityAt = Date.now(); }

async function enforceInactivityTimeout() {
  if (!state.user) return;
  if (Date.now() - state.lastActivityAt >= INACTIVITY_LIMIT_MS) {
    try { await sb.auth.signOut(); } catch (_) {}
    clearSupabaseLocalStorageTokens();
    state.user = null;
    showLandingView();
    openAuthModal("login", "Sesión cerrada automáticamente tras 60 minutos de inactividad.");
  }
}

function initInactivityMonitor() {
  ["click", "mousemove", "pointerdown", "keydown", "input", "change", "wheel", "scroll", "touchstart"].forEach((ev) => {
    window.addEventListener(ev, recordUserActivity, { passive: true });
  });
  setInterval(enforceInactivityTimeout, 30000);
}

function showAuthMessage(msg) {
  const box = document.getElementById("authMessage");
  if (!box) return;
  box.textContent = msg;
  box.classList.remove("hidden");
}

function switchAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.toggle("active", b.dataset.authTab === tab));
  document.getElementById("loginForm")?.classList.toggle("hidden", tab !== "login");
  document.getElementById("demoForm")?.classList.toggle("hidden", tab !== "demo");
  const title = document.getElementById("authModalTitle");
  if (title) title.textContent = tab === "demo" ? "Crear Demo Gratuita (3 Días)" : "Iniciar Sesión";
}

function openAuthModal(tab = "login", message = "") {
  if (state.user) return;
  switchAuthTab(tab);
  const msgBox = document.getElementById("authMessage");
  if (message) showAuthMessage(message);
  else msgBox?.classList.add("hidden");
  document.getElementById("authModal")?.classList.remove("hidden");
}

function closeAuthModal() { document.getElementById("authModal")?.classList.add("hidden"); }

function showLandingView() {
  document.getElementById("appShell")?.classList.add("hidden");
  document.getElementById("landingPage")?.classList.remove("hidden");
}

function syncGlobalYearSelect() {
  const sel = document.getElementById("globalFiscalYearSelect");
  if (!sel) return;
  sel.innerHTML = FISCAL_YEARS.map((y) => `<option value="${y}" ${Number(state.fiscalYear) === y ? "selected" : ""}>${y}</option>`).join("");
  sel.value = String(state.fiscalYear);
}

function renderAppShell() {
  closeAuthModal();
  document.getElementById("landingPage")?.classList.add("hidden");
  document.getElementById("appShell")?.classList.remove("hidden");
  document.getElementById("userEmailLabel").textContent = state.user.email || "";
  const isAdmin = (state.user.email || "").toLowerCase() === SUPER_ADMIN_EMAIL;
  state.isSuperAdmin = isAdmin;
  document.getElementById("clientNav")?.classList.toggle("hidden", isAdmin);
  document.getElementById("adminSidebarSection")?.classList.toggle("hidden", !isAdmin);
  document.getElementById("adminTopCounters")?.classList.toggle("hidden", !isAdmin);
  syncGlobalYearSelect();
}

function openSupportFormInNewTab() {
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Soporte Nexora Condominios</title>
  <style>body{font-family:system-ui,sans-serif;background:#f3f8ff;padding:32px}.box{max-width:520px;margin:0 auto;background:#fff;padding:24px;border-radius:16px;border:1px solid #e2e8f0}label{display:flex;flex-direction:column;gap:6px;margin-bottom:12px;font-weight:700;font-size:13px}input,select,textarea{padding:10px;border:1px solid #cbd5e1;border-radius:8px}button{width:100%;padding:12px;background:#0066cc;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer}</style></head>
  <body><div class="box"><h2>Contactar con soporte · Nexora Condominios</h2>
  <form onsubmit="event.preventDefault();const m='Soporte '+prio.value+': '+tit.value+' ('+em.value+') - '+msg.value;window.open('https://wa.me/${WHATSAPP_PHONE}?text='+encodeURIComponent(m),'_blank');">
  <label>Correo*<input id="em" type="email" required></label>
  <label>Prioridad*<select id="prio" required><option value="Media">Media</option><option value="Alta">Alta</option><option value="Baja">Baja</option></select></label>
  <label>Título*<input id="tit" required></label>
  <label>Requerimiento*<textarea id="msg" rows="4" required></textarea></label>
  <button type="submit">Enviar por WhatsApp</button></form></div></body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  window.open(URL.createObjectURL(blob), "_blank");
}

function initLandingAndAuthEvents() {
  document.getElementById("openLoginBtn")?.addEventListener("click", () => openAuthModal("login"));
  document.getElementById("openDemoHeaderBtn")?.addEventListener("click", () => openAuthModal("demo"));
  document.getElementById("openDemoHeroBtn")?.addEventListener("click", () => openAuthModal("demo"));
  document.getElementById("openDemoSupportBtn")?.addEventListener("click", () => openAuthModal("demo"));
  document.getElementById("chatOpenDemoBtn")?.addEventListener("click", () => openAuthModal("demo"));
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", closeAuthModal);

  document.getElementById("toggleSupportFormBtn")?.addEventListener("click", () => {
    document.getElementById("supportForm")?.scrollIntoView({ behavior: "smooth" });
    document.getElementById("supportEmail")?.focus();
  });
  document.getElementById("openSupportNewTabBtn")?.addEventListener("click", openSupportFormInNewTab);

  document.getElementById("supportForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("supportEmail").value.trim();
    const priority = document.getElementById("supportPriority").value;
    const title = document.getElementById("supportTitle").value.trim();
    const message = document.getElementById("supportMessage").value.trim();
    const fileName = document.getElementById("supportFile")?.files?.[0]?.name || "Sin adjunto";
    const status = document.getElementById("supportStatus");
    status.textContent = `Requerimiento preparado (${priority}) · Adjunto: ${fileName}. Abriendo WhatsApp de soporte...`;
    status.classList.remove("hidden");
    const text = `Soporte Nexora Condominios\nCorreo: ${email}\nPrioridad: ${priority}\nAsunto: ${title}\nDetalle: ${message}\nAdjunto: ${fileName}`;
    window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(text)}`, "_blank");
  });

  document.getElementById("chatFabBtn")?.addEventListener("click", () => document.getElementById("chatWidget")?.classList.toggle("hidden"));
  document.getElementById("closeChatBtn")?.addEventListener("click", () => document.getElementById("chatWidget")?.classList.add("hidden"));

  document.querySelectorAll("[data-auth-tab]").forEach((btn) => btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab)));
  document.querySelectorAll("[data-whatsapp-msg]").forEach((btn) => {
    btn.addEventListener("click", () => window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(btn.dataset.whatsappMsg)}`, "_blank"));
  });

  document.getElementById("globalFiscalYearSelect")?.addEventListener("change", (e) => {
    state.fiscalYear = Number(e.target.value);
    state.bankStatementEnding = null;
    updateLicenseBanner();
    renderClientModule();
  });

  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { data, error } = await sb.auth.signInWithPassword({
      email: document.getElementById("loginEmail").value.trim(),
      password: document.getElementById("loginPassword").value
    });
    if (error) { showAuthMessage(`Error al iniciar sesión: ${error.message}`); return; }
    state.user = data.user;
    recordUserActivity();
    await bootstrapSession();
  });

  document.getElementById("demoForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const condoName = document.getElementById("demoCondoName").value.trim();
    const ruc = document.getElementById("demoRuc").value.trim();
    const email = document.getElementById("demoEmail").value.trim();
    const password = document.getElementById("demoPassword").value;
    const openingBank = parseFloat(document.getElementById("demoOpeningBank").value || "0");
    const { data: signUpData, error: signUpError } = await sb.auth.signUp({ email, password });
    if (signUpError) { showAuthMessage(`Error demo: ${signUpError.message}`); return; }
    if (!signUpData.session) { showAuthMessage("Cuenta creada. Revisa tu correo para confirmar."); return; }
    state.user = signUpData.user;
    const { error: rpcError } = await sb.rpc("create_condo_workspace_with_demo", {
      p_name: condoName, p_ruc: ruc, p_address: "", p_opening_bank: openingBank
    });
    if (rpcError) { showAuthMessage(`Error inicializando demo: ${rpcError.message}`); return; }
    recordUserActivity();
    await bootstrapSession();
  });

  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await sb.auth.signOut();
    clearSupabaseLocalStorageTokens();
    state.user = null;
    showLandingView();
  });
}

function updateLicenseBanner() {
  const badge = document.getElementById("licenseBadge");
  const banner = document.getElementById("licenseBanner");
  const lic = state.activeLicense;
  const closure = getYearClosure();
  if (lic && badge && banner) {
    const expDate = new Date(lic.expires_at);
    const expired = expDate < new Date() || ["expired", "suspended"].includes(lic.status);
    badge.textContent = expired ? "Vencida" : `Plan: ${lic.plan_code} (${lic.status})`;
    banner.classList.remove("hidden");
    const estadoAnio = closure?.is_closed ? "CERRADO" : "ABIERTO";
    banner.innerHTML = expired
      ? `Licencia/demo vencida (${expDate.toLocaleDateString()}). Contacta por <a href="https://wa.me/${WHATSAPP_PHONE}" target="_blank">WhatsApp</a>.`
      : `Cuenta activa hasta <strong>${expDate.toLocaleString()}</strong> · Año fiscal: <strong>${state.fiscalYear}</strong> (${estadoAnio}).`;
  }
}

async function bootstrapSession() {
  renderAppShell();
  if (state.isSuperAdmin) {
    await loadAdminLicenses();
    renderAdminView();
    return;
  }

  const { data: wsList, error: wsErr } = await sb.from("condo_workspaces").select("*").order("created_at", { ascending: true });
  if (wsErr) {
    document.getElementById("moduleContent").innerHTML = `<div class="status-msg status-err">Error cargando condominios: ${wsErr.message}</div>`;
    return;
  }

  state.workspaces = wsList || [];
  const selector = document.getElementById("workspaceSelector");
  selector.innerHTML = "";
  state.workspaces.forEach((ws) => {
    const opt = document.createElement("option");
    opt.value = ws.id;
    opt.textContent = ws.name;
    selector.appendChild(opt);
  });

  state.activeWorkspaceId = state.workspaces[0]?.id || null;
  if (state.activeWorkspaceId) selector.value = state.activeWorkspaceId;
  selector.onchange = async () => {
    state.activeWorkspaceId = selector.value;
    state.bankStatementEnding = null;
    state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
    await loadWorkspaceData();
    renderClientModule();
  };

  await loadWorkspaceData();
  renderClientModule();
}

async function loadWorkspaceData() {
  const wsId = state.activeWorkspaceId;
  if (!wsId) return;

  const [licRes, accRes, unitsRes, uyRes, txRes, cxpRes, cloRes] = await Promise.all([
    sb.from("condo_licenses").select("*").eq("workspace_id", wsId).maybeSingle(),
    sb.from("condo_accounts").select("*").eq("workspace_id", wsId).order("code"),
    sb.from("condo_units").select("*").eq("workspace_id", wsId).order("unit_code"),
    sb.from("condo_unit_years").select("*").eq("workspace_id", wsId),
    sb.from("condo_transactions").select("*").eq("workspace_id", wsId).order("tx_date", { ascending: false }),
    sb.from("condo_payables").select("*").eq("workspace_id", wsId).order("tx_date", { ascending: false }),
    sb.from("condo_fiscal_closures").select("*").eq("workspace_id", wsId).order("fiscal_year", { ascending: true })
  ]);

  state.activeLicense = licRes.data || null;
  state.accounts = accRes.data || [];
  state.units = unitsRes.data || [];
  state.unitYears = uyRes.data || [];
  state.transactions = txRes.data || [];
  state.payables = cxpRes.data || [];
  state.closures = cloRes.data || [];

  updateLicenseBanner();
}

function parseCSVRows(text) {
  const sep = text.includes(";") && !text.includes(",") ? ";" : ",";
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(sep).map((h) => h.trim().toUpperCase());
  const rows = lines.slice(1).map((line, idx) => {
    const cells = line.split(sep).map((c) => c.trim());
    const obj = { _line: idx + 2 };
    headers.forEach((h, i) => { obj[h] = cells[i] ?? ""; });
    return obj;
  });
  return { headers, rows };
}

function validateAndBuildImportPreview(csvText, type, targetYear) {
  const { rows } = parseCSVRows(csvText);
  const valid = [];
  const errors = [];
  let totalDebit = 0;
  let totalCredit = 0;

  if (!rows.length) {
    return { valid, errors: ["No se encontraron filas de datos."], totalDebit: 0, totalCredit: 0 };
  }

  const months = ["ENERO","FEBRERO","MARZO","ABRIL","MAYO","JUNIO","JULIO","AGOSTO","SEPTIEMBRE","OCTUBRE","NOVIEMBRE","DICIEMBRE"];

  rows.forEach((r) => {
    if (type === "transactions") {
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(r["FECHA"] || "") ? r["FECHA"] : `${targetYear}-01-15`;
      const rowYear = Number(r["AÑO"] || r["ANO"] || dateStr.slice(0, 4) || targetYear);
      const dt = new Date(`${dateStr}T12:00:00`);
      const debit = Number(String(r["DEBITO"] || "0").replace(/[^0-9.-]/g, "")) || 0;
      const credit = Number(String(r["CREDITO"] || "0").replace(/[^0-9.-]/g, "")) || 0;
      const category = (r["CATEGORIA"] || (credit > 0 ? "INGRESOS" : "GASTOS")).toUpperCase();
      const concept = (r["CONCEPTO"] || r["DETALLE"] || `MOVIMIENTO ${rowYear}`).trim();
      if (debit === 0 && credit === 0) {
        errors.push(`Línea ${r._line}: débito y crédito en 0.00.`);
        return;
      }
      totalDebit += debit;
      totalCredit += credit;
      valid.push({
        workspace_id: state.activeWorkspaceId,
        created_by: state.user.id,
        tx_date: dateStr,
        month_label: months[dt.getMonth()] || "ENERO",
        fiscal_year: rowYear,
        category,
        concept,
        detail: (r["DETALLE"] || "").trim(),
        account_label: (r["CUENTA"] || "").trim(),
        debit,
        credit
      });
    } else if (type === "units") {
      const unitCode = (r["UNIDAD"] || r["UNIT_CODE"] || "").trim();
      const ownerName = (r["COPROPIETARIO"] || r["OWNER_NAME"] || "").trim();
      if (!unitCode || !ownerName) {
        errors.push(`Línea ${r._line}: faltan UNIDAD o COPROPIETARIO.`);
        return;
      }
      valid.push({
        workspace_id: state.activeWorkspaceId,
        unit_code: unitCode,
        owner_name: ownerName,
        fiscal_year: Number(r["AÑO"] || r["ANO"] || targetYear),
        monthly_fee: Number(String(r["CUOTA"] || r["MONTHLY_FEE"] || "0").replace(/[^0-9.-]/g, "")) || 0,
        opening_receivable: Number(String(r["SALDO_INICIAL"] || r["OPENING"] || "0").replace(/[^0-9.-]/g, "")) || 0
      });
    } else if (type === "accounts") {
      const code = (r["CODIGO"] || r["CODE"] || "").trim();
      const name = (r["NOMBRE"] || r["NAME"] || "").trim().toUpperCase();
      if (!code || !name) {
        errors.push(`Línea ${r._line}: faltan CODIGO o NOMBRE.`);
        return;
      }
      valid.push({
        workspace_id: state.activeWorkspaceId,
        code,
        name,
        account_type: (r["TIPO"] || "gasto").toLowerCase(),
        nature: (r["NATURALEZA"] || "deudora").toLowerCase()
      });
    }
  });

  return { valid, errors, totalDebit, totalCredit };
}

function computeFinancials() {
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const year = Number(state.fiscalYear);
  const yearTx = getYearTransactions();
  const closure = getYearClosure();

  const openingBank = closure
    ? Number(closure.opening_bank || 0)
    : (year === 2021 ? Number(ws?.opening_bank_balance || 0) : 0);

  const totalCredits = yearTx.reduce((a, t) => a + Number(t.credit || 0), 0);
  const totalDebits = yearTx.reduce((a, t) => a + Number(t.debit || 0), 0);
  const currentBankBalance = openingBank + totalCredits - totalDebits;

  const yearPayables = state.payables.filter((p) => Number(p.fiscal_year) === year);
  const pendingPayables = yearPayables.filter((p) => p.status !== "pagada");
  const totalPayables = pendingPayables.reduce((a, p) => a + Number(p.amount || 0), 0);

  const uyYear = state.unitYears.filter((uy) => Number(uy.fiscal_year) === year && uy.active);
  const cxcRows = uyYear.map((uy) => {
    const unit = state.units.find((u) => u.id === uy.unit_id);
    const unitCode = unit?.unit_code || "";
    const ownerName = unit?.owner_name || "";
    const opening = Number(uy.opening_receivable || 0);
    const payments = yearTx
      .filter((t) => t.category === "INGRESOS" && unitCode && (t.detail || "").toUpperCase().includes(unitCode.toUpperCase()))
      .reduce((a, t) => a + Number(t.credit || 0), 0);
    const balance = Math.max(0, opening - payments);
    return { ...uy, unit_code: unitCode, owner_name: ownerName, opening, payments, balance };
  });
  const totalReceivables = cxcRows.reduce((a, r) => a + r.balance, 0);

  return { ws, year, yearTx, closure, openingBank, totalCredits, totalDebits, currentBankBalance, yearPayables, pendingPayables, totalPayables, cxcRows, totalReceivables };
}

async function closeCurrentFiscalYear() {
  const year = Number(state.fiscalYear);
  if (!confirm(`¿Cerrar el año fiscal ${year} y generar la base inicial para ${year + 1}?`)) return;
  const { data, error } = await sb.rpc("close_condo_fiscal_year", {
    p_workspace_id: state.activeWorkspaceId,
    p_year: year
  });
  if (error) { alert(`Error al cerrar ${year}: ${error.message}`); return; }
  state.fiscalYear = year + 1;
  state.bankStatementEnding = null;
  await loadWorkspaceData();
  renderClientModule();
  alert(`Cierre ${year} completado. Base para ${year + 1} creada (Banco inicial: ${fmtMoney(data?.closing_bank)}).`);
}

function renderClientModule() {
  syncGlobalYearSelect();
  const container = document.getElementById("moduleContent");
  const fin = computeFinancials();
  const { ws, year, yearTx, closure, openingBank, totalCredits, totalDebits, currentBankBalance, yearPayables, totalPayables, cxcRows, totalReceivables } = fin;

  if (state.activeModule === "dashboard") {
    container.innerHTML = `
      <div class="page-header"><h2>Resumen Contable · ${ws?.name || "Condominio"} (${year})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Banco Inicial (${year})</div><div class="kpi-value">${fmtMoney(openingBank)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Ingresos ${year}</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Egresos ${year}</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo Banco Final</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cuentas por Cobrar (CxC)</div><div class="kpi-value">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cuentas por Pagar (CxP)</div><div class="kpi-value">${fmtMoney(totalPayables)}</div></div>
      </div>
      <div class="panel-box">
        <h3>Movimientos del Año ${year} (${yearTx.length} registros)</h3>
        <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Detalle</th><th>Categoría</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead><tbody>
          ${yearTx.slice(0, 25).map((t) => `<tr><td>${t.tx_date}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.category}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>`).join("") || `<tr><td colspan="6">Año ${year} sin movimientos.</td></tr>`}
        </tbody></table></div>
      </div>`;
    return;
  }

  if (state.activeModule === "units") {
    const uyMap = new Map(state.unitYears.filter((uy) => Number(uy.fiscal_year) === year).map((uy) => [uy.unit_id, uy]));
    container.innerHTML = `
      <div class="page-header"><h2>Unidades y Alícuotas · Vigencia ${year} (${uyMap.size} activas / ${state.units.length} maestras)</h2></div>
      <div class="panel-box">
        <h3>Registrar Unidad y Activar en Año ${year}</h3>
        <form id="unitForm" class="form-grid">
          <label>Unidad <input type="text" id="unitCode" required placeholder="Ej. 1A" /></label>
          <label>Copropietario <input type="text" id="unitOwner" required placeholder="Nombre completo" /></label>
          <label>Cuota Mensual ${year} <input type="number" step="0.01" id="unitFee" required value="0.00" /></label>
          <label>Saldo Inicial ${year} <input type="number" step="0.01" id="unitOpening" value="0.00" /></label>
          <button type="submit" class="btn btn-success">Guardar en ${year}</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Cuota ${year}</th><th class="num">Saldo Inicial ${year}</th><th>Estado ${year}</th></tr></thead><tbody>
        ${state.units.map((u) => {
          const uy = uyMap.get(u.id);
          return `<tr><td><strong>${u.unit_code}</strong></td><td>${u.owner_name}</td><td class="num">${uy ? fmtMoney(uy.monthly_fee) : "-"}</td><td class="num">${uy ? fmtMoney(uy.opening_receivable) : "-"}</td><td>${uy ? "Activa" : "Sin vigencia"}</td></tr>`;
        }).join("") || `<tr><td colspan="5">Sin unidades registradas.</td></tr>`}
      </tbody></table></div></div>`;

    document.getElementById("unitForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = document.getElementById("unitCode").value.trim();
      const owner = document.getElementById("unitOwner").value.trim();
      const fee = parseFloat(document.getElementById("unitFee").value || "0");
      const opening = parseFloat(document.getElementById("unitOpening").value || "0");

      let unit = state.units.find((u) => u.unit_code.toUpperCase() === code.toUpperCase());
      if (!unit) {
        const { data, error } = await sb.from("condo_units").insert({
          workspace_id: state.activeWorkspaceId, unit_code: code, owner_name: owner
        }).select().single();
        if (error) { alert(error.message); return; }
        unit = data;
      }

      const { error: uyErr } = await sb.from("condo_unit_years").upsert({
        workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: year,
        monthly_fee: fee, opening_receivable: opening, active: true
      }, { onConflict: "workspace_id,unit_id,fiscal_year" });
      if (uyErr) { alert(uyErr.message); return; }

      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  if (state.activeModule === "transactions") {
    container.innerHTML = `
      <div class="page-header"><h2>Ingresos y Gastos · ${ws?.name || "Condominio"} (${year})</h2></div>
      <div class="panel-box">
        <form id="txForm" class="form-grid">
          <label>Fecha <input type="date" id="txDate" required value="${year}-01-10" /></label>
          <label>Categoría <select id="txCategory"><option value="INGRESOS">INGRESOS</option><option value="GASTOS">GASTOS</option></select></label>
          <label>Concepto <input type="text" id="txConcept" required /></label>
          <label>Detalle / Unidad <input type="text" id="txDetail" /></label>
          <label>Cuenta <input type="text" id="txAccountLabel" list="accountDatalist" /></label>
          <datalist id="accountDatalist">${state.accounts.map((a) => `<option value="${a.code} - ${a.name}"></option>`).join("")}</datalist>
          <label>Débito <input type="number" step="0.01" id="txDebit" value="0.00" /></label>
          <label>Crédito <input type="number" step="0.01" id="txCredit" value="0.00" /></label>
          <button type="submit" class="btn btn-primary">Guardar Movimiento</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Categoría</th><th>Concepto</th><th>Detalle</th><th>Cuenta</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead><tbody>
        ${yearTx.map((t) => `<tr><td>${t.tx_date}</td><td>${t.category}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.account_label || ""}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>`).join("") || `<tr><td colspan="7">Sin movimientos en ${year}.</td></tr>`}
      </tbody></table></div></div>`;

    document.getElementById("txForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const txDate = document.getElementById("txDate").value;
      const dt = new Date(`${txDate}T12:00:00`);
      const months = ["ENERO","FEBRERO","MARZO","ABRIL","MAYO","JUNIO","JULIO","AGOSTO","SEPTIEMBRE","OCTUBRE","NOVIEMBRE","DICIEMBRE"];
      const { error } = await sb.from("condo_transactions").insert({
        workspace_id: state.activeWorkspaceId, created_by: state.user.id, tx_date: txDate,
        month_label: months[dt.getMonth()], fiscal_year: dt.getFullYear(),
        category: document.getElementById("txCategory").value,
        concept: document.getElementById("txConcept").value.trim(),
        detail: document.getElementById("txDetail").value.trim(),
        account_label: document.getElementById("txAccountLabel").value.trim(),
        debit: parseFloat(document.getElementById("txDebit").value || "0"),
        credit: parseFloat(document.getElementById("txCredit").value || "0")
      });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  if (state.activeModule === "receivables") {
    container.innerHTML = `
      <div class="page-header"><h2>Cartera y Cuentas por Cobrar · ${ws?.name || "Condominio"} (${year})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Cartera / CxC (${year})</div><div class="kpi-value">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Unidades con Vigencia ${year}</div><div class="kpi-value">${cxcRows.length}</div></div>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Saldo Inicial</th><th class="num">Pagos ${year}</th><th class="num">Saldo Final</th></tr></thead><tbody>
        ${cxcRows.map((r) => `<tr><td><strong>${r.unit_code}</strong></td><td>${r.owner_name}</td><td class="num">${fmtMoney(r.opening)}</td><td class="num">${fmtMoney(r.payments)}</td><td class="num"><strong>${fmtMoney(r.balance)}</strong></td></tr>`).join("") || `<tr><td colspan="5">Sin vigencia de unidades en ${year}.</td></tr>`}
      </tbody></table></div></div>`;
    return;
  }

  if (state.activeModule === "payables") {
    container.innerHTML = `
      <div class="page-header"><h2>Cuentas por Pagar · ${ws?.name || "Condominio"} (${year})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Adeudo Pendiente ${year}</div><div class="kpi-value">${fmtMoney(totalPayables)}</div></div>
      </div>
      <div class="panel-box">
        <form id="cxpForm" class="form-grid">
          <label>Fecha <input type="date" id="cxpDate" required value="${year}-03-20" /></label>
          <label>Proveedor / Empleado <input type="text" id="cxpVendor" required /></label>
          <label>Rubro <input type="text" id="cxpRubro" required /></label>
          <label>Nro. Factura <input type="text" id="cxpInvoice" /></label>
          <label>Detalle <input type="text" id="cxpDetail" /></label>
          <label>Valor USD <input type="number" step="0.01" id="cxpAmount" required /></label>
          <button type="submit" class="btn btn-primary">Registrar CxP</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Rubro</th><th>Factura</th><th>Detalle</th><th class="num">Valor</th><th>Estado</th><th>Acción</th></tr></thead><tbody>
        ${yearPayables.map((p) => `<tr><td>${p.tx_date}</td><td><strong>${p.vendor}</strong></td><td>${p.rubro}</td><td>${p.invoice_no || ""}</td><td>${p.detail || ""}</td><td class="num">${fmtMoney(p.amount)}</td><td>${p.status}</td>
        <td>${p.status !== "pagada" ? `<button type="button" class="btn btn-success" style="padding:4px 8px;font-size:11px;" data-pay-cxp="${p.id}">Marcar Pagada</button>` : "✓"}</td></tr>`).join("") || `<tr><td colspan="8">Sin cuentas por pagar en ${year}.</td></tr>`}
      </tbody></table></div></div>`;

    document.getElementById("cxpForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const dateVal = document.getElementById("cxpDate").value;
      const { error } = await sb.from("condo_payables").insert({
        workspace_id: state.activeWorkspaceId,
        fiscal_year: Number(dateVal.slice(0, 4)) || year,
        tx_date: dateVal,
        vendor: document.getElementById("cxpVendor").value.trim(),
        rubro: document.getElementById("cxpRubro").value.trim(),
        invoice_no: document.getElementById("cxpInvoice").value.trim(),
        detail: document.getElementById("cxpDetail").value.trim(),
        amount: parseFloat(document.getElementById("cxpAmount").value || "0"),
        status: "pendiente"
      });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      renderClientModule();
    });

    container.querySelectorAll("[data-pay-cxp]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { error } = await sb.from("condo_payables").update({ status: "pagada" }).eq("id", btn.dataset.payCxp);
        if (error) { alert(error.message); return; }
        await loadWorkspaceData();
        renderClientModule();
      });
    });
    return;
  }

  if (state.activeModule === "reconciliation") {
    const stmt = state.bankStatementEnding !== null ? state.bankStatementEnding : currentBankBalance;
    const diff = stmt - currentBankBalance;
    container.innerHTML = `
      <div class="page-header"><h2>Cuadre Bancario · ${ws?.name || "Condominio"} (${year})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Inicial</div><div class="kpi-value">${fmtMoney(openingBank)}</div></div>
        <div class="kpi-card"><div class="kpi-label">(+) Ingresos</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">(-) Egresos</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo en Libros</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
      </div>
      <div class="panel-box">
        <div class="form-grid">
          <label>Saldo Estado de Cuenta Bancario <input type="number" step="0.01" id="bankStmtInput" value="${stmt.toFixed(2)}" /></label>
          <button type="button" class="btn btn-primary" id="calcReconBtn">Conciliar</button>
          <div><strong>Diferencia:</strong> <span style="font-size:18px;font-weight:800;color:${Math.abs(diff) <= 0.01 ? "#15803d" : "#b91c1c"};">${fmtMoney(diff)} ${Math.abs(diff) <= 0.01 ? "✓ Cuadrado" : ""}</span></div>
        </div>
      </div>`;
    document.getElementById("calcReconBtn")?.addEventListener("click", () => {
      state.bankStatementEnding = parseFloat(document.getElementById("bankStmtInput").value || "0");
      renderClientModule();
    });
    return;
  }

  if (state.activeModule === "reports") {
    const projected = currentBankBalance + totalReceivables - totalPayables;
    container.innerHTML = `
      <div class="page-header">
        <h2>Balance y Anexos · ${ws?.name || "Condominio"} (${year})</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-success" id="closeYearBtn">🔒 Cerrar ${year} y Crear Base ${year + 1}</button>
          <button type="button" class="btn btn-dark" onclick="window.print()">🖨️ Imprimir / PDF</button>
        </div>
      </div>
      <div class="panel-box">
        <table><tbody>
          <tr><td>Saldo Inicial en Cajas / Bancos</td><td class="num"><strong>${fmtMoney(openingBank)}</strong></td></tr>
          <tr><td>(+) Total Ingresos del Período</td><td class="num">${fmtMoney(totalCredits)}</td></tr>
          <tr><td>(-) Total Egresos del Período</td><td class="num">${fmtMoney(totalDebits)}</td></tr>
          <tr><td>Saldo Final en Cajas / Bancos</td><td class="num"><strong>${fmtMoney(currentBankBalance)}</strong></td></tr>
          <tr><td>(+) Total Cuotas Pendientes de Cobro (CxC)</td><td class="num">${fmtMoney(totalReceivables)}</td></tr>
          <tr><td>(-) Total Adeudo a Proveedores (CxP)</td><td class="num">${fmtMoney(totalPayables)}</td></tr>
          <tr><td><strong>SALDO PROYECTADO</strong></td><td class="num"><strong>${fmtMoney(projected)}</strong></td></tr>
        </tbody></table>
        <div style="margin-top:10px;font-size:12.5px;color:#475569;">Estado del ejercicio ${year}: <strong>${closure?.is_closed ? "Cerrado" : "Abierto"}</strong></div>
      </div>`;
    document.getElementById("closeYearBtn")?.addEventListener("click", closeCurrentFiscalYear);
    return;
  }

  if (state.activeModule === "importMatrices") {
    const prev = state.importPreview;
    container.innerHTML = `
      <div class="page-header"><h2>Importar Matrices · ${ws?.name || "Condominio"}</h2></div>
      <div class="panel-box">
        <div class="form-grid">
          <label>Tipo <select id="importTypeSelect">
            <option value="transactions" ${state.importType === "transactions" ? "selected" : ""}>Ingresos y Gastos (CSV)</option>
            <option value="units" ${state.importType === "units" ? "selected" : ""}>Unidades y Vigencia Anual (CSV)</option>
            <option value="accounts" ${state.importType === "accounts" ? "selected" : ""}>Plan de Cuentas (CSV)</option>
          </select></label>
          <label>Año por defecto <select id="importYearSelect">
            ${FISCAL_YEARS.map((y) => `<option value="${y}" ${Number(state.importYear) === y ? "selected" : ""}>${y}</option>`).join("")}
          </select></label>
          <label>Archivo CSV <input type="file" id="importFileInput" accept=".csv,.txt" /></label>
          <button type="button" class="btn btn-primary" id="validateImportBtn">Validar Vista Previa</button>
        </div>
        <textarea id="importCsvText" rows="5" style="width:100%;margin-top:12px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-family:monospace;"></textarea>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Filas Válidas</div><div class="kpi-value">${prev.valid.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Errores</div><div class="kpi-value">${prev.errors.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Suma Débitos</div><div class="kpi-value">${fmtMoney(prev.totalDebit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Suma Créditos</div><div class="kpi-value">${fmtMoney(prev.totalCredit)}</div></div>
      </div>
      <button type="button" class="btn btn-success" id="commitImportBtn" ${prev.valid.length ? "" : "disabled"}>Guardar en Supabase</button>`;

    document.getElementById("importTypeSelect")?.addEventListener("change", (e) => { state.importType = e.target.value; renderClientModule(); });
    document.getElementById("importYearSelect")?.addEventListener("change", (e) => { state.importYear = Number(e.target.value); });
    document.getElementById("importFileInput")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const text = await f.text();
      document.getElementById("importCsvText").value = text;
      state.importPreview = validateAndBuildImportPreview(text, state.importType, state.importYear);
      renderClientModule();
    });
    document.getElementById("validateImportBtn")?.addEventListener("click", () => {
      const text = document.getElementById("importCsvText")?.value || "";
      state.importPreview = validateAndBuildImportPreview(text, state.importType, state.importYear);
      renderClientModule();
    });
    document.getElementById("commitImportBtn")?.addEventListener("click", async () => {
      if (!state.importPreview.valid.length) return;
      if (state.importType === "transactions") {
        const { error } = await sb.from("condo_transactions").insert(state.importPreview.valid);
        if (error) { alert(error.message); return; }
      } else if (state.importType === "accounts") {
        const { error } = await sb.from("condo_accounts").insert(state.importPreview.valid);
        if (error) { alert(error.message); return; }
      } else {
        for (const row of state.importPreview.valid) {
          let unit = state.units.find((u) => u.unit_code.toUpperCase() === row.unit_code.toUpperCase());
          if (!unit) {
            const { data, error } = await sb.from("condo_units").insert({
              workspace_id: state.activeWorkspaceId, unit_code: row.unit_code, owner_name: row.owner_name
            }).select().single();
            if (error) { alert(error.message); return; }
            unit = data;
          }
          const { error: uyErr } = await sb.from("condo_unit_years").upsert({
            workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: row.fiscal_year,
            monthly_fee: row.monthly_fee, opening_receivable: row.opening_receivable, active: true
          }, { onConflict: "workspace_id,unit_id,fiscal_year" });
          if (uyErr) { alert(uyErr.message); return; }
        }
      }
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      await loadWorkspaceData();
      renderClientModule();
      alert("Importación guardada en Supabase.");
    });
    return;
  }

  if (state.activeModule === "accounts") {
    container.innerHTML = `
      <div class="page-header"><h2>Plan de Cuentas (${state.accounts.length})</h2></div>
      <div class="panel-box">
        <form id="newAccountForm" class="form-grid">
          <label>Código <input type="text" id="accCode" required /></label>
          <label>Nombre <input type="text" id="accName" required /></label>
          <label>Tipo <select id="accType"><option value="activo">activo</option><option value="pasivo">pasivo</option><option value="ingreso">ingreso</option><option value="gasto">gasto</option></select></label>
          <label>Naturaleza <select id="accNature"><option value="deudora">deudora</option><option value="acreedora">acreedora</option></select></label>
          <button type="submit" class="btn btn-success">Crear Cuenta</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Código</th><th>Cuenta</th><th>Tipo</th><th>Naturaleza</th></tr></thead><tbody>
        ${state.accounts.map((a) => `<tr><td><strong>${a.code}</strong></td><td>${a.name}</td><td>${a.account_type}</td><td>${a.nature}</td></tr>`).join("")}
      </tbody></table></div></div>`;
    document.getElementById("newAccountForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await sb.from("condo_accounts").insert({
        workspace_id: state.activeWorkspaceId,
        code: document.getElementById("accCode").value.trim(),
        name: document.getElementById("accName").value.trim().toUpperCase(),
        account_type: document.getElementById("accType").value,
        nature: document.getElementById("accNature").value
      });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      renderClientModule();
    });
  }
}

async function loadAdminLicenses() {
  const { data } = await sb.rpc("admin_list_condo_licenses");
  state.adminLicenses = data || [];
  const now = Date.now();
  const threeDays = 3 * 24 * 60 * 60 * 1000;
  document.getElementById("cntAll").textContent = `Todas: ${state.adminLicenses.length}`;
  document.getElementById("cntPending").textContent = `Pendientes: ${state.adminLicenses.filter((x) => x.status === "pending_payment").length}`;
  document.getElementById("cntExpiring").textContent = `Por vencer: ${state.adminLicenses.filter((x) => { const d = new Date(x.expires_at).getTime() - now; return d >= 0 && d <= threeDays && x.status !== "expired"; }).length}`;
  document.getElementById("cntExpired").textContent = `Vencidas: ${state.adminLicenses.filter((x) => x.status === "expired" || new Date(x.expires_at).getTime() < now).length}`;
}

function renderAdminView() {
  document.getElementById("moduleContent").innerHTML = `
    <div class="page-header"><h2>License Management Console · ${PROJECT_SLUG}</h2></div>
    <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Condominio</th><th>Correo</th><th>Plan</th><th>Estado</th><th>Vencimiento</th><th class="num">Monto</th></tr></thead><tbody>
      ${state.adminLicenses.map((r) => `<tr><td><strong>${r.workspace_name}</strong></td><td>${r.owner_email}</td><td>${r.plan_code}</td><td>${r.status}</td><td>${(r.expires_at || "").slice(0, 10)}</td><td class="num">${fmtMoney(r.amount_usd)}</td></tr>`).join("")}
    </tbody></table></div></div>`;
}

function initNavigation() {
  document.querySelectorAll("#clientNav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#clientNav .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeModule = btn.dataset.module;
      renderClientModule();
    });
  });
  document.querySelectorAll("#adminSidebarSection .nav-item").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.querySelectorAll("#adminSidebarSection .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      await loadAdminLicenses();
      renderAdminView();
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  if (window.location.hash && window.location.hash.includes("error=")) {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  initLandingAndAuthEvents();
  initNavigation();
  initInactivityMonitor();

  const { data } = await sb.auth.getSession();
  if (data?.session?.user) {
    state.user = data.session.user;
    recordUserActivity();
    await bootstrapSession();
  } else {
    showLandingView();
  }
});