// ============================================================================
// NEXORA-CONDOMINIOS - ARCHIVO COMPLETO
// - Landing completa + modal limpio sin superposición
// - Año base 2021 con datos; otros años vacíos para registro
// - Plan de cuentas extensible (crear nuevas cuentas contables)
// - Cartera (CxC), Cuentas por Pagar (CxP), Cuadre Banco y Balance/PDF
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
  fiscalYear: 2021,
  reportTab: "consolidado",
  accounts: [],
  units: [],
  transactions: [],
  payables: [],
  adminLicenses: [],
  bankStatementEnding: null,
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
    if (Array.isArray(raw[wsId])) return raw[wsId];
    const seed = [
      { id: "cxp-1", date: "2021-12-15", vendor: "PROVEEDORES CIERRE 2020", rubro: "Cuentas por pagar", invoice: "SALDO-2020", detail: "Saldo inicial acumulado de proveedores", amount: 2743.43, year: 2021, status: "pendiente" },
      { id: "cxp-2", date: "2021-12-20", vendor: "ANTICIPOS COPROPIETARIOS", rubro: "Anticipos por cruzar", invoice: "ANT-2020", detail: "Anticipos registrados al cierre 2020", amount: 468.68, year: 2021, status: "pendiente" }
    ];
    raw[wsId] = seed;
    localStorage.setItem(STORAGE_PAYABLES_KEY, JSON.stringify(raw));
    return seed;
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
}

function initLandingAndAuthEvents() {
  document.getElementById("openLoginBtn")?.addEventListener("click", () => openAuthModal("login"));
  document.getElementById("openDemoHeaderBtn")?.addEventListener("click", () => openAuthModal("demo"));
  document.getElementById("openDemoHeroBtn")?.addEventListener("click", () => openAuthModal("demo"));
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", closeAuthModal);
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab)));
  document.querySelectorAll("[data-whatsapp-msg]").forEach((btn) => {
    btn.addEventListener("click", () => window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(btn.dataset.whatsappMsg)}`, "_blank"));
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
    document.getElementById("moduleContent").innerHTML = `<div class="status-msg">Error cargando condominios: ${wsErr.message}</div>`;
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
  selector.onchange = async () => { state.activeWorkspaceId = selector.value; await loadWorkspaceData(); renderClientModule(); };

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
      : `Demo activa hasta <strong>${expDate.toLocaleString()}</strong> · Año base cargado: <strong>2021</strong> (demás años vacíos para registro).`;
  }
}

function yearSelectorHTML() {
  const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
  return `<label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;">Año Fiscal:
    <select id="fiscalYearSelect" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;">
      ${years.map((y) => `<option value="${y}" ${Number(state.fiscalYear) === y ? "selected" : ""}>${y}</option>`).join("")}
    </select>
  </label>`;
}

function bindYearSelector() {
  document.getElementById("fiscalYearSelect")?.addEventListener("change", (e) => {
    state.fiscalYear = Number(e.target.value);
    renderClientModule();
  });
}

function renderClientModule() {
  const container = document.getElementById("moduleContent");
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const yearTx = getYearTransactions();
  const is2021 = Number(state.fiscalYear) === 2021;

  const openingBank = is2021 ? Number(ws?.opening_bank_balance || 0) : 0;
  const totalCredits = yearTx.reduce((a, t) => a + Number(t.credit || 0), 0);
  const totalDebits = yearTx.reduce((a, t) => a + Number(t.debit || 0), 0);
  const currentBankBalance = openingBank + totalCredits - totalDebits;

  const yearPayables = state.payables.filter((p) => Number(p.year || 2021) === Number(state.fiscalYear) && p.status !== "pagada");
  const totalPayables = yearPayables.reduce((a, p) => a + Number(p.amount || 0), 0);

  const cxcRows = state.units.map((u) => {
    const opening = is2021 ? Number(u.opening_receivable || 0) : 0;
    const annualCharge = yearTx.length > 0 ? Number(u.monthly_fee || 0) * 12 : 0;
    const payments = yearTx
      .filter((t) => t.category === "INGRESOS" && (t.detail || "").toUpperCase().includes(u.unit_code.toUpperCase()))
      .reduce((a, t) => a + Number(t.credit || 0), 0);
    const balance = opening + annualCharge - payments;
    return { ...u, opening, annualCharge, payments, balance };
  });
  const totalReceivables = cxcRows.reduce((a, r) => a + r.balance, 0);

  if (state.activeModule === "dashboard") {
    container.innerHTML = `
      <div class="page-header"><h2>Resumen Contable · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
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
          ${yearTx.slice(0, 20).map((t) => `<tr><td>${t.tx_date}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.category}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>`).join("") || `<tr><td colspan="6">Año ${state.fiscalYear} sin registros. Listo para ingresar datos.</td></tr>`}
        </tbody></table></div>
      </div>`;
    bindYearSelector();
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
    return;
  }

  if (state.activeModule === "units") {
    container.innerHTML = `
      <div class="page-header"><h2>Unidades y Alícuotas (${state.units.length})</h2></div>
      <div class="panel-box">
        <form id="unitForm" class="form-grid">
          <label>Unidad <input type="text" id="unitCode" required /></label>
          <label>Copropietario <input type="text" id="unitOwner" required /></label>
          <label>Cuota Mensual <input type="number" step="0.01" id="unitFee" required value="66.88" /></label>
          <label>Saldo Inicial 2021 <input type="number" step="0.01" id="unitOpening" value="0.00" /></label>
          <button type="submit" class="btn btn-success">Agregar Unidad</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Cuota Mensual</th><th class="num">Saldo Inicial</th></tr></thead><tbody>
        ${state.units.map((u) => `<tr><td><strong>${u.unit_code}</strong></td><td>${u.owner_name}</td><td class="num">${fmtMoney(u.monthly_fee)}</td><td class="num">${fmtMoney(u.opening_receivable)}</td></tr>`).join("")}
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
      <div class="page-header"><h2>Ingresos y Gastos · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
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
    bindYearSelector();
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
      <div class="page-header"><h2>Cartera y Cuentas por Cobrar · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Cartera / CxC</div><div class="kpi-value">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Unidades en Mora (&gt;3 cuotas)</div><div class="kpi-value">${moraCount}</div></div>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Saldo Inicial</th><th class="num">Cargos Año</th><th class="num">Pagos</th><th class="num">Saldo Final</th><th>Cobro</th></tr></thead><tbody>
        ${cxcRows.map((r) => {
          const wa = encodeURIComponent(`Estimado(a) ${r.owner_name} (${r.unit_code}), su saldo pendiente en ${ws?.name || ""} es ${fmtMoney(r.balance)}.`);
          return `<tr><td><strong>${r.unit_code}</strong></td><td>${r.owner_name}</td><td class="num">${fmtMoney(r.opening)}</td><td class="num">${fmtMoney(r.annualCharge)}</td><td class="num">${fmtMoney(r.payments)}</td><td class="num"><strong>${fmtMoney(r.balance)}</strong></td><td><a class="btn btn-success" style="padding:4px 8px;font-size:11px;" href="https://wa.me/?text=${wa}" target="_blank">WA</a></td></tr>`;
        }).join("")}
      </tbody></table></div></div>`;
    bindYearSelector();
    return;
  }

  if (state.activeModule === "payables") {
    container.innerHTML = `
      <div class="page-header"><h2>Cuentas por Pagar (Proveedores y Reembolsos) · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Adeudo Pendiente ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalPayables)}</div></div>
      </div>
      <div class="panel-box">
        <form id="cxpForm" class="form-grid">
          <label>Fecha <input type="date" id="cxpDate" required value="${state.fiscalYear}-03-20" /></label>
          <label>Proveedor / Empleado <input type="text" id="cxpVendor" required placeholder="Ej. EMPRESA ELECTRICA QUITO" /></label>
          <label>Rubro <input type="text" id="cxpRubro" required placeholder="Ej. Energía Eléctrica" /></label>
          <label>Nro. Factura <input type="text" id="cxpInvoice" placeholder="001-999-123" /></label>
          <label>Detalle <input type="text" id="cxpDetail" /></label>
          <label>Valor USD <input type="number" step="0.01" id="cxpAmount" required /></label>
          <button type="submit" class="btn btn-primary">Registrar CxP</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor / Empleado</th><th>Rubro</th><th>Factura</th><th>Detalle</th><th class="num">Valor</th><th>Estado</th><th>Acción</th></tr></thead><tbody>
        ${state.payables.filter((p) => Number(p.year || 2021) === Number(state.fiscalYear)).map((p) => `
          <tr><td>${p.date}</td><td><strong>${p.vendor}</strong></td><td>${p.rubro}</td><td>${p.invoice || ""}</td><td>${p.detail || ""}</td><td class="num">${fmtMoney(p.amount)}</td><td>${p.status}</td>
          <td>${p.status !== "pagada" ? `<button type="button" class="btn btn-success" style="padding:4px 8px;font-size:11px;" data-pay-cxp="${p.id}">Marcar Pagada</button>` : "✓"}</td></tr>
        `).join("") || `<tr><td colspan="8">Sin cuentas por pagar en ${state.fiscalYear}.</td></tr>`}
      </tbody></table></div></div>`;
    bindYearSelector();
    document.getElementById("cxpForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const dateVal = document.getElementById("cxpDate").value;
      const list = [...state.payables, {
        id: `cxp-${Date.now()}`,
        date: dateVal,
        year: Number(dateVal.slice(0, 4)),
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
      <div class="page-header"><h2>Cuadre Bancario · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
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
    bindYearSelector();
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
        <h2>Balance y Reportes Oficiales · ${ws?.name || ""}</h2>
        <div style="display:flex;gap:10px;align-items:center;">${yearSelectorHTML()}<button type="button" class="btn btn-dark" onclick="window.print()">🖨️ Imprimir / PDF</button></div>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button type="button" class="btn ${state.reportTab === "consolidado" ? "btn-primary" : "btn-outline-dark"}" id="tabConsBtn">1. Reporte Consolidado</button>
        <button type="button" class="btn ${state.reportTab === "actividades" ? "btn-primary" : "btn-outline-dark"}" id="tabActBtn">2. Informe de Actividades</button>
      </div>
      ${state.reportTab === "consolidado" ? `
        <div class="panel-box">
          <h3>${ws?.name || ""} — Reporte Consolidado (${state.fiscalYear})</h3>
          <table><tbody>
            <tr><td>Saldo Inicial</td><td class="num"><strong>${fmtMoney(openingBank)}</strong></td></tr>
            <tr><td>(+) Total Ingresos</td><td class="num">${fmtMoney(totalCredits)}</td></tr>
            <tr><td>(-) Total Egresos</td><td class="num">${fmtMoney(totalDebits)}</td></tr>
            <tr><td>Saldo Final en Cajas / Bancos</td><td class="num"><strong>${fmtMoney(currentBankBalance)}</strong></td></tr>
            <tr><td>(+) Total Cuotas Pendientes de Cobro (CxC)</td><td class="num">${fmtMoney(totalReceivables)}</td></tr>
            <tr><td>(-) Total Adeudo a Proveedores (CxP)</td><td class="num">${fmtMoney(totalPayables)}</td></tr>
            <tr><td><strong>SALDO PROYECTADO</strong></td><td class="num"><strong>${fmtMoney(projected)}</strong></td></tr>
          </tbody></table>
        </div>` : `
        <div class="panel-box">
          <h3>${ws?.name || ""} — Informe de Actividades ${state.fiscalYear}</h3>
          <textarea rows="7" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;">1. Mantenimiento preventivo de ascensores, puertas y áreas comunales.
2. Limpieza integral, desinfección y gestión de desechos.
3. Conciliación de cartera de copropietarios y pagos a proveedores.</textarea>
        </div>`}
    `;
    bindYearSelector();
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