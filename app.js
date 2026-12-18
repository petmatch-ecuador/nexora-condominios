// ============================================================================
// NEXORA-CONDOMINIOS - MÓDULO CONTABLE MULTI-CONDOMINIO Y MULTI-AÑO
// - Selector de Año Fiscal GLOBAL en la barra superior
// - Cada año muestra solo sus propios datos (sin inflar CxC en años vacíos)
// - Importar Matrices habilitado para CUALQUIER año fiscal
// - Balance y Anexos completo + Informe de Actividades + Impresión PDF
// ============================================================================

const PROJECT_SLUG = "nexora-condominios";
const SUPABASE_URL = "https://xnujorpjfmzzclirirtg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_62Q8bmjIM0c94VXJlOUXjg_7VVdOBXL";
const SUPER_ADMIN_EMAIL = "nexoraec@yahoo.com";
const WHATSAPP_PHONE = "593999140028";
const INACTIVITY_LIMIT_MS = 60 * 60 * 1000;
const STORAGE_PAYABLES_KEY = "nexora_condo_payables_v1";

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
  fiscalYear: 2026,
  reportTab: "consolidado",
  accounts: [],
  units: [],
  transactions: [],
  payables: [],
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

function loadPayablesLocal(wsId) {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_PAYABLES_KEY) || "{}");
    return Array.isArray(raw[wsId]) ? raw[wsId] : [];
  } catch (_) {
    return [];
  }
}

function savePayablesLocal(wsId, list) {
  const raw = JSON.parse(localStorage.getItem(STORAGE_PAYABLES_KEY) || "{}");
  raw[wsId] = list;
  localStorage.setItem(STORAGE_PAYABLES_KEY, JSON.stringify(raw));
  state.payables = list;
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

function closeAuthModal() {
  document.getElementById("authModal")?.classList.add("hidden");
}

function showLandingView() {
  document.getElementById("appShell")?.classList.add("hidden");
  document.getElementById("landingPage")?.classList.remove("hidden");
}

function syncGlobalYearSelect() {
  const sel = document.getElementById("globalFiscalYearSelect");
  if (sel) sel.value = String(state.fiscalYear);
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
    renderClientModule();
  });

  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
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
    if (signUpError) { showAuthMessage(`Error demo: ${signUpError.message}. Si ya existe, usa Iniciar Sesión.`); return; }
    if (!signUpData.session) { showAuthMessage("Cuenta creada. Revisa tu correo para confirmar y luego inicia sesión."); return; }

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

  const [licRes, accRes, unitsRes, txRes] = await Promise.all([
    sb.from("condo_licenses").select("*").eq("workspace_id", wsId).maybeSingle(),
    sb.from("condo_accounts").select("*").eq("workspace_id", wsId).order("code"),
    sb.from("condo_units").select("*").eq("workspace_id", wsId).order("unit_code"),
    sb.from("condo_transactions").select("*").eq("workspace_id", wsId).order("tx_date", { ascending: false })
  ]);

  state.activeLicense = licRes.data || null;
  state.accounts = accRes.data || [];
  state.units = unitsRes.data || [];
  state.transactions = txRes.data || [];
  state.payables = loadPayablesLocal(wsId);

  const badge = document.getElementById("licenseBadge");
  const banner = document.getElementById("licenseBanner");
  const lic = state.activeLicense;
  if (lic && badge && banner) {
    const expDate = new Date(lic.expires_at);
    const expired = expDate < new Date() || ["expired", "suspended"].includes(lic.status);
    badge.textContent = expired ? "Vencida" : `Plan: ${lic.plan_code} (${lic.status})`;
    banner.classList.remove("hidden");
    banner.innerHTML = expired
      ? `Licencia/demo vencida (${expDate.toLocaleDateString()}). Contacta por <a href="https://wa.me/${WHATSAPP_PHONE}" target="_blank">WhatsApp</a>.`
      : `Cuenta activa hasta <strong>${expDate.toLocaleString()}</strong> · Año fiscal activo: <strong>${state.fiscalYear}</strong> (cámbialo arriba para cuadrar todos los módulos).`;
  }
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
    return { valid, errors: ["No se encontraron filas de datos en el archivo/texto."], totalDebit: 0, totalCredit: 0 };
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
        monthly_fee: Number(String(r["CUOTA"] || r["MONTHLY_FEE"] || "0").replace(/[^0-9.-]/g, "")) || 0,
        opening_receivable: Number(String(r["SALDO_INICIAL"] || r["SALDO_INICIAL_2021"] || r["OPENING"] || "0").replace(/[^0-9.-]/g, "")) || 0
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

function downloadTemplateCSV(type, targetYear) {
  let content = "";
  let filename = `plantilla_${targetYear}.csv`;
  if (type === "transactions") {
    filename = `matriz_ingresos_gastos_${targetYear}.csv`;
    content = `FECHA,AÑO,CATEGORIA,CONCEPTO,DETALLE,CUENTA,DEBITO,CREDITO\n${targetYear}-01-15,${targetYear},INGRESOS,PAGO ALICUOTA,Depto 101,1.1.02 - CXC,0.00,66.88\n${targetYear}-01-20,${targetYear},GASTOS,ENERGIA ELECTRICA,Planilla Enero,5.1.02 - LUZ,420.50,0.00`;
  } else if (type === "units") {
    filename = `matriz_unidades_${targetYear}.csv`;
    content = "UNIDAD,COPROPIETARIO,CUOTA,SALDO_INICIAL\nDepto 101,Juan Perez,66.88,0.00\nDepto 102,Maria Lopez,66.88,133.76";
  } else {
    filename = "plan_cuentas_condominio.csv";
    content = "CODIGO,NOMBRE,TIPO,NATURALEZA\n5.1.04.06.09,MANTENIMIENTO GIMNASIO,gasto,deudora";
  }
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

function computeFinancials() {
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const yearTx = getYearTransactions();
  const hasOpening = Number(state.fiscalYear) === 2021;

  const openingBank = hasOpening ? Number(ws?.opening_bank_balance || 0) : 0;
  const totalCredits = yearTx.reduce((a, t) => a + Number(t.credit || 0), 0);
  const totalDebits = yearTx.reduce((a, t) => a + Number(t.debit || 0), 0);
  const currentBankBalance = openingBank + totalCredits - totalDebits;

  const yearPayables = state.payables.filter((p) => Number(p.year || state.fiscalYear) === Number(state.fiscalYear) && p.status !== "pagada");
  const totalPayables = yearPayables.reduce((a, p) => a + Number(p.amount || 0), 0);

  // NO multiplicar cuota * 12 automáticamente en años vacíos o con pocos movimientos de prueba
  const cxcRows = state.units.map((u) => {
    const opening = hasOpening ? Number(u.opening_receivable || 0) : 0;
    const payments = yearTx
      .filter((t) => t.category === "INGRESOS" && (t.detail || "").toUpperCase().includes(u.unit_code.toUpperCase()))
      .reduce((a, t) => a + Number(t.credit || 0), 0);
    const balance = opening - payments;
    return { ...u, opening, annualCharge: 0, payments, balance: balance > 0 ? balance : 0 };
  });
  const totalReceivables = cxcRows.reduce((a, r) => a + r.balance, 0);

  return { ws, yearTx, openingBank, totalCredits, totalDebits, currentBankBalance, yearPayables, totalPayables, cxcRows, totalReceivables };
}

function renderClientModule() {
  syncGlobalYearSelect();
  const container = document.getElementById("moduleContent");
  const { ws, yearTx, openingBank, totalCredits, totalDebits, currentBankBalance, yearPayables, totalPayables, cxcRows, totalReceivables } = computeFinancials();

  if (state.activeModule === "dashboard") {
    container.innerHTML = `
      <div class="page-header"><h2>Resumen Contable · ${ws?.name || "Condominio"} (${state.fiscalYear})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Banco Inicial (${state.fiscalYear})</div><div class="kpi-value">${fmtMoney(openingBank)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Ingresos ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Egresos ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo Banco Final</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cuentas por Cobrar (CxC)</div><div class="kpi-value">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cuentas por Pagar (CxP)</div><div class="kpi-value">${fmtMoney(totalPayables)}</div></div>
      </div>
      <div class="panel-box">
        <h3>Movimientos del Año ${state.fiscalYear} (${yearTx.length} registros)</h3>
        <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Detalle</th><th>Categoría</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead><tbody>
          ${yearTx.slice(0, 25).map((t) => `<tr><td>${t.tx_date}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.category}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>`).join("") || `<tr><td colspan="6">Año ${state.fiscalYear} en $0.00 (sin movimientos).</td></tr>`}
        </tbody></table></div>
      </div>`;
    return;
  }

  if (state.activeModule === "importMatrices") {
    const prev = state.importPreview;
    const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028];
    container.innerHTML = `
      <div class="page-header"><h2>Importar Matrices · ${ws?.name || "Condominio"}</h2></div>
      <div class="panel-box">
        <div class="form-grid">
          <label>Tipo de Matriz
            <select id="importTypeSelect">
              <option value="transactions" ${state.importType === "transactions" ? "selected" : ""}>Ingresos y Gastos (CSV)</option>
              <option value="units" ${state.importType === "units" ? "selected" : ""}>Unidades y Saldos Iniciales (CSV)</option>
              <option value="accounts" ${state.importType === "accounts" ? "selected" : ""}>Plan de Cuentas (CSV)</option>
            </select>
          </label>
          <label>Año por defecto (si no viene en el CSV)
            <select id="importYearSelect">
              ${years.map((y) => `<option value="${y}" ${Number(state.importYear) === y ? "selected" : ""}>${y}</option>`).join("")}
            </select>
          </label>
          <label>Archivo CSV <input type="file" id="importFileInput" accept=".csv,.txt" /></label>
          <button type="button" class="btn btn-outline-dark" id="downloadTplBtn">Descargar Plantilla CSV</button>
          <button type="button" class="btn btn-primary" id="validateImportBtn">Validar Vista Previa</button>
        </div>
        <label style="display:flex;flex-direction:column;gap:6px;margin-top:12px;font-size:13px;font-weight:600;">
          O pega aquí el contenido CSV (separado por coma o punto y coma):
          <textarea id="importCsvText" rows="5" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-family:monospace;"></textarea>
        </label>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Filas Válidas</div><div class="kpi-value">${prev.valid.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Errores</div><div class="kpi-value">${prev.errors.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Suma Débitos (CSV)</div><div class="kpi-value">${fmtMoney(prev.totalDebit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Suma Créditos (CSV)</div><div class="kpi-value">${fmtMoney(prev.totalCredit)}</div></div>
      </div>
      ${prev.errors.length ? `<div class="status-msg status-err"><strong>Observaciones:</strong><br>${prev.errors.slice(0, 15).join("<br>")}</div>` : ""}
      <div class="panel-box" style="margin-top:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;">Vista Previa (${prev.valid.length} filas)</h3>
          <button type="button" class="btn btn-success" id="commitImportBtn" ${prev.valid.length ? "" : "disabled"}>Guardar en Supabase</button>
        </div>
        <div class="table-wrap"><table><thead><tr>${
          state.importType === "transactions"
            ? "<th>Fecha</th><th>Año</th><th>Categoría</th><th>Concepto</th><th class='num'>Débito</th><th class='num'>Crédito</th>"
            : state.importType === "units"
              ? "<th>Unidad</th><th>Copropietario</th><th class='num'>Cuota</th><th class='num'>Saldo Inicial</th>"
              : "<th>Código</th><th>Nombre</th><th>Tipo</th><th>Naturaleza</th>"
        }</tr></thead><tbody>
          ${prev.valid.slice(0, 20).map((r) => state.importType === "transactions"
            ? `<tr><td>${r.tx_date}</td><td>${r.fiscal_year}</td><td>${r.category}</td><td>${r.concept}</td><td class="num">${fmtMoney(r.debit)}</td><td class="num">${fmtMoney(r.credit)}</td></tr>`
            : state.importType === "units"
              ? `<tr><td>${r.unit_code}</td><td>${r.owner_name}</td><td class="num">${fmtMoney(r.monthly_fee)}</td><td class="num">${fmtMoney(r.opening_receivable)}</td></tr>`
              : `<tr><td>${r.code}</td><td>${r.name}</td><td>${r.account_type}</td><td>${r.nature}</td></tr>`
          ).join("") || `<tr><td colspan="6">Sin filas validadas todavía.</td></tr>`}
        </tbody></table></div>
        <div id="importResultMsg" class="status-msg hidden"></div>
      </div>`;

    document.getElementById("importTypeSelect")?.addEventListener("change", (e) => {
      state.importType = e.target.value;
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      renderClientModule();
    });
    document.getElementById("importYearSelect")?.addEventListener("change", (e) => {
      state.importYear = Number(e.target.value);
    });
    document.getElementById("downloadTplBtn")?.addEventListener("click", () => downloadTemplateCSV(state.importType, state.importYear));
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
      const table = state.importType === "transactions" ? "condo_transactions" : state.importType === "units" ? "condo_units" : "condo_accounts";
      const { error } = await sb.from(table).insert(state.importPreview.valid);
      const resBox = document.getElementById("importResultMsg");
      if (error) {
        resBox.textContent = `Error al guardar: ${error.message}`;
        resBox.className = "status-msg status-err";
        resBox.classList.remove("hidden");
        return;
      }
      const count = state.importPreview.valid.length;
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      await loadWorkspaceData();
      renderClientModule();
      const afterBox = document.getElementById("importResultMsg");
      if (afterBox) {
        afterBox.textContent = `Importación completada: ${count} filas guardadas en ${table}.`;
        afterBox.classList.remove("hidden");
      }
    });
    return;
  }

  if (state.activeModule === "accounts") {
    container.innerHTML = `
      <div class="page-header"><h2>Plan de Cuentas (${state.accounts.length})</h2></div>
      <div class="panel-box">
        <h3>Incorporar Nueva Cuenta Contable</h3>
        <form id="newAccountForm" class="form-grid">
          <label>Código <input type="text" id="accCode" required placeholder="Ej. 5.1.04.06.09" /></label>
          <label>Nombre de Cuenta <input type="text" id="accName" required placeholder="Ej. MANTENIMIENTO GIMNASIO" /></label>
          <label>Tipo <select id="accType"><option value="activo">activo</option><option value="pasivo">pasivo</option><option value="ingreso">ingreso</option><option value="gasto">gasto</option></select></label>
          <label>Naturaleza <select id="accNature"><option value="deudora">deudora</option><option value="acreedora">acreedora</option></select></label>
          <button type="submit" class="btn btn-success">Crear Cuenta</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Código</th><th>Cuenta Contable</th><th>Tipo</th><th>Naturaleza</th></tr></thead><tbody>
        ${state.accounts.map((a) => `<tr><td><strong>${a.code}</strong></td><td>${a.name}</td><td>${a.account_type}</td><td>${a.nature}</td></tr>`).join("") || `<tr><td colspan="4">Sin cuentas registradas aún.</td></tr>`}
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
    return;
  }

  if (state.activeModule === "units") {
    container.innerHTML = `
      <div class="page-header"><h2>Unidades y Alícuotas (${state.units.length})</h2></div>
      <div class="panel-box">
        <form id="unitForm" class="form-grid">
          <label>Unidad <input type="text" id="unitCode" required placeholder="Ej. Depto 101" /></label>
          <label>Copropietario <input type="text" id="unitOwner" required placeholder="Nombre completo" /></label>
          <label>Cuota Mensual <input type="number" step="0.01" id="unitFee" required value="0.00" /></label>
          <label>Saldo Inicial <input type="number" step="0.01" id="unitOpening" value="0.00" /></label>
          <button type="submit" class="btn btn-success">Agregar Unidad</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Cuota Mensual</th><th class="num">Saldo Inicial</th></tr></thead><tbody>
        ${state.units.map((u) => `<tr><td><strong>${u.unit_code}</strong></td><td>${u.owner_name}</td><td class="num">${fmtMoney(u.monthly_fee)}</td><td class="num">${fmtMoney(u.opening_receivable)}</td></tr>`).join("") || `<tr><td colspan="4">Sin unidades registradas.</td></tr>`}
      </tbody></table></div></div>`;
    document.getElementById("unitForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await sb.from("condo_units").insert({
        workspace_id: state.activeWorkspaceId,
        unit_code: document.getElementById("unitCode").value.trim(),
        owner_name: document.getElementById("unitOwner").value.trim(),
        monthly_fee: parseFloat(document.getElementById("unitFee").value || "0"),
        opening_receivable: parseFloat(document.getElementById("unitOpening").value || "0")
      });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  if (state.activeModule === "transactions") {
    container.innerHTML = `
      <div class="page-header"><h2>Ingresos y Gastos · ${ws?.name || "Condominio"} (${state.fiscalYear})</h2></div>
      <div class="panel-box">
        <form id="txForm" class="form-grid">
          <label>Fecha <input type="date" id="txDate" required value="${state.fiscalYear}-01-10" /></label>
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
        ${yearTx.map((t) => `<tr><td>${t.tx_date}</td><td>${t.category}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.account_label || ""}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>`).join("") || `<tr><td colspan="7">Sin movimientos en ${state.fiscalYear}.</td></tr>`}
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
    const moraCount = cxcRows.filter((r) => r.balance > r.monthly_fee * 3).length;
    container.innerHTML = `
      <div class="page-header"><h2>Cartera y Cuentas por Cobrar · ${ws?.name || "Condominio"} (${state.fiscalYear})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Cartera / CxC</div><div class="kpi-value">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Unidades en Mora (&gt;3 cuotas)</div><div class="kpi-value">${moraCount}</div></div>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Saldo Inicial</th><th class="num">Pagos ${state.fiscalYear}</th><th class="num">Saldo Final</th><th>Cobro</th></tr></thead><tbody>
        ${cxcRows.map((r) => {
          const wa = encodeURIComponent(`Estimado(a) ${r.owner_name} (${r.unit_code}), su saldo pendiente en ${ws?.name || "el condominio"} es ${fmtMoney(r.balance)}.`);
          return `<tr><td><strong>${r.unit_code}</strong></td><td>${r.owner_name}</td><td class="num">${fmtMoney(r.opening)}</td><td class="num">${fmtMoney(r.payments)}</td><td class="num"><strong>${fmtMoney(r.balance)}</strong></td><td><a class="btn btn-success" style="padding:4px 8px;font-size:11px;" href="https://wa.me/?text=${wa}" target="_blank">WA</a></td></tr>`;
        }).join("") || `<tr><td colspan="6">Sin cartera registrada en ${state.fiscalYear}.</td></tr>`}
      </tbody></table></div></div>`;
    return;
  }

  if (state.activeModule === "payables") {
    container.innerHTML = `
      <div class="page-header"><h2>Cuentas por Pagar (Proveedores y Reembolsos) · ${ws?.name || "Condominio"} (${state.fiscalYear})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Adeudo Pendiente ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalPayables)}</div></div>
      </div>
      <div class="panel-box">
        <form id="cxpForm" class="form-grid">
          <label>Fecha <input type="date" id="cxpDate" required value="${state.fiscalYear}-03-20" /></label>
          <label>Proveedor / Empleado <input type="text" id="cxpVendor" required /></label>
          <label>Rubro <input type="text" id="cxpRubro" required /></label>
          <label>Nro. Factura <input type="text" id="cxpInvoice" /></label>
          <label>Detalle <input type="text" id="cxpDetail" /></label>
          <label>Valor USD <input type="number" step="0.01" id="cxpAmount" required /></label>
          <button type="submit" class="btn btn-primary">Registrar CxP</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor / Empleado</th><th>Rubro</th><th>Factura</th><th>Detalle</th><th class="num">Valor</th><th>Estado</th><th>Acción</th></tr></thead><tbody>
        ${state.payables.filter((p) => Number(p.year || state.fiscalYear) === Number(state.fiscalYear)).map((p) => `
          <tr><td>${p.date}</td><td><strong>${p.vendor}</strong></td><td>${p.rubro}</td><td>${p.invoice || ""}</td><td>${p.detail || ""}</td><td class="num">${fmtMoney(p.amount)}</td><td>${p.status}</td>
          <td>${p.status !== "pagada" ? `<button type="button" class="btn btn-success" style="padding:4px 8px;font-size:11px;" data-pay-cxp="${p.id}">Marcar Pagada</button>` : "✓"}</td></tr>
        `).join("") || `<tr><td colspan="8">Sin cuentas por pagar en ${state.fiscalYear}.</td></tr>`}
      </tbody></table></div></div>`;
    document.getElementById("cxpForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const dateVal = document.getElementById("cxpDate").value;
      const list = [...state.payables, {
        id: `cxp-${Date.now()}`, date: dateVal, year: Number(dateVal.slice(0, 4)),
        vendor: document.getElementById("cxpVendor").value.trim(),
        rubro: document.getElementById("cxpRubro").value.trim(),
        invoice: document.getElementById("cxpInvoice").value.trim(),
        detail: document.getElementById("cxpDetail").value.trim(),
        amount: parseFloat(document.getElementById("cxpAmount").value || "0"),
        status: "pendiente"
      }];
      savePayablesLocal(state.activeWorkspaceId, list);
      renderClientModule();
    });
    container.querySelectorAll("[data-pay-cxp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = state.payables.map((p) => p.id === btn.dataset.payCxp ? { ...p, status: "pagada" } : p);
        savePayablesLocal(state.activeWorkspaceId, list);
        renderClientModule();
      });
    });
    return;
  }

  if (state.activeModule === "reconciliation") {
    const stmt = state.bankStatementEnding !== null ? state.bankStatementEnding : currentBankBalance;
    const diff = stmt - currentBankBalance;
    container.innerHTML = `
      <div class="page-header"><h2>Cuadre Bancario · ${ws?.name || "Condominio"} (${state.fiscalYear})</h2></div>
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
        <h2>Balance y Anexos · ${ws?.name || "Condominio"} (${state.fiscalYear})</h2>
        <button type="button" class="btn btn-dark" onclick="window.print()">🖨️ Imprimir / PDF</button>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button type="button" class="btn ${state.reportTab === "consolidado" ? "btn-primary" : "btn-outline-dark"}" id="tabConsBtn">1. Reporte Consolidado</button>
        <button type="button" class="btn ${state.reportTab === "actividades" ? "btn-primary" : "btn-outline-dark"}" id="tabActBtn">2. Informe de Actividades</button>
      </div>
      ${state.reportTab === "consolidado" ? `
        <div class="panel-box">
          <h3>${ws?.name || "Condominio"} — Reporte Consolidado (${state.fiscalYear})</h3>
          <table><tbody>
            <tr><td>Saldo Inicial en Cajas / Bancos</td><td class="num"><strong>${fmtMoney(openingBank)}</strong></td></tr>
            <tr><td>(+) Total Ingresos del Período</td><td class="num">${fmtMoney(totalCredits)}</td></tr>
            <tr><td>(-) Total Egresos del Período</td><td class="num">${fmtMoney(totalDebits)}</td></tr>
            <tr><td>Saldo Final en Cajas / Bancos</td><td class="num"><strong>${fmtMoney(currentBankBalance)}</strong></td></tr>
            <tr><td>(+) Total Cuotas Pendientes de Cobro (CxC)</td><td class="num">${fmtMoney(totalReceivables)}</td></tr>
            <tr><td>(-) Total Adeudo a Proveedores (CxP)</td><td class="num">${fmtMoney(totalPayables)}</td></tr>
            <tr><td><strong>SALDO PROYECTADO</strong></td><td class="num"><strong>${fmtMoney(projected)}</strong></td></tr>
          </tbody></table>
        </div>
        <div class="panel-box">
          <h3>Anexo 1: Detalle de Ingresos y Egresos (${yearTx.length} movimientos)</h3>
          <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Categoría</th><th>Concepto</th><th>Detalle</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead><tbody>
            ${yearTx.map((t) => `<tr><td>${t.tx_date}</td><td>${t.category}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>`).join("") || `<tr><td colspan="6">Sin movimientos en ${state.fiscalYear}.</td></tr>`}
          </tbody></table></div>
        </div>
        <div class="panel-box">
          <h3>Anexo 2: Cuentas por Pagar Pendientes (${yearPayables.length})</h3>
          <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Rubro</th><th>Factura</th><th class="num">Valor</th></tr></thead><tbody>
            ${yearPayables.map((p) => `<tr><td>${p.date}</td><td>${p.vendor}</td><td>${p.rubro}</td><td>${p.invoice || ""}</td><td class="num">${fmtMoney(p.amount)}</td></tr>`).join("") || `<tr><td colspan="5">Sin cuentas por pagar pendientes en ${state.fiscalYear}.</td></tr>`}
          </tbody></table></div>
        </div>` : `
        <div class="panel-box">
          <h3>${ws?.name || "Condominio"} — Informe de Actividades ${state.fiscalYear}</h3>
          <textarea rows="8" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;">1. Mantenimiento preventivo de áreas comunales y equipos.
2. Limpieza integral, desinfección y gestión de desechos.
3. Conciliación de cartera de copropietarios y pagos a proveedores.
4. Revisión de balance consolidado del año fiscal ${state.fiscalYear}.</textarea>
        </div>`}
    `;
    document.getElementById("tabConsBtn")?.addEventListener("click", () => { state.reportTab = "consolidado"; renderClientModule(); });
    document.getElementById("tabActBtn")?.addEventListener("click", () => { state.reportTab = "actividades"; renderClientModule(); });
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