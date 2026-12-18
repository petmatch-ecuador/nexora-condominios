// ============================================================================
// NEXORA-CONDOMINIOS - LANDING + MÓDULOS COMPLETOS SEPARADOS + AÑO FISCAL
// + REPORTES CONSOLIDADOS E INFORME DE ACTIVIDADES + ADMIN CONSOLE
// ============================================================================

const PROJECT_SLUG = "nexora-condominios";
const SUPABASE_URL = "https://xnujorpjfmzzclirirtg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_62Q8bmjIM0c94VXJlOUXjg_7VVdOBXL";
const SUPER_ADMIN_EMAIL = "nexoraec@yahoo.com";
const WHATSAPP_PHONE = "593999140028";
const INACTIVITY_LIMIT_MS = 60 * 60 * 1000;

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: window.localStorage
  }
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
  adminLicenses: [],
  adminFilterStatus: "all",
  adminSearch: "",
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

function clearSupabaseLocalStorageTokens() {
  Object.keys(window.localStorage).forEach((key) => {
    if (key.startsWith("sb-") || key.includes("supabase")) {
      window.localStorage.removeItem(key);
    }
  });
}

function recordUserActivity() {
  state.lastActivityAt = Date.now();
}

async function enforceInactivityTimeout() {
  if (!state.user) return;
  const elapsed = Date.now() - state.lastActivityAt;
  if (elapsed >= INACTIVITY_LIMIT_MS) {
    try { await sb.auth.signOut(); } catch (_) {}
    clearSupabaseLocalStorageTokens();
    state.user = null;
    showLandingView();
    openAuthModal("login", "Sesión cerrada automáticamente tras 60 minutos de inactividad.");
  } else {
    const remainingMin = Math.max(1, Math.ceil((INACTIVITY_LIMIT_MS - elapsed) / 60000));
    const el = document.getElementById("sessionTimerLabel");
    if (el) el.textContent = `Sesión activa · Restan ~${remainingMin} min antes de auto-cierre`;
  }
}

function initInactivityMonitor() {
  ["click", "mousemove", "pointerdown", "keydown", "input", "change", "wheel", "scroll", "touchstart"].forEach((ev) => {
    window.addEventListener(ev, recordUserActivity, { passive: true });
  });
  ["visibilitychange", "focus", "pageshow"].forEach((ev) => {
    window.addEventListener(ev, enforceInactivityTimeout);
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
  document.querySelectorAll("[data-auth-tab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.authTab === tab);
  });
  document.getElementById("loginForm")?.classList.toggle("hidden", tab !== "login");
  document.getElementById("demoForm")?.classList.toggle("hidden", tab !== "demo");
  const title = document.getElementById("authModalTitle");
  if (title) title.textContent = tab === "demo" ? "Crear Demo Gratuita (3 Días)" : "Iniciar Sesión";
}

function openAuthModal(tab = "login", message = "") {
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

  document.getElementById("authModal")?.addEventListener("click", (e) => {
    if (e.target.id === "authModal") closeAuthModal();
  });

  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab));
  });

  document.querySelectorAll("[data-whatsapp-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const text = encodeURIComponent(btn.dataset.whatsappMsg);
      window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${text}`, "_blank");
    });
  });

  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      showAuthMessage(`Error al iniciar sesión: ${error.message}`);
      return;
    }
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
    if (signUpError) {
      showAuthMessage(`No se pudo crear la cuenta demo: ${signUpError.message}. Puedes ir a "Iniciar Sesión" si ya tienes cuenta.`);
      return;
    }

    if (!signUpData.session) {
      showAuthMessage("Cuenta creada. Revisa tu correo para confirmar y luego inicia sesión para activar tu demo de 3 días.");
      return;
    }

    state.user = signUpData.user;
    const { error: rpcError } = await sb.rpc("create_condo_workspace_with_demo", {
      p_name: condoName,
      p_ruc: ruc,
      p_address: "",
      p_opening_bank: openingBank
    });

    if (rpcError) {
      showAuthMessage(`Error al inicializar condominio demo: ${rpcError.message}`);
      return;
    }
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

  const { data: wsList, error: wsErr } = await sb
    .from("condo_workspaces")
    .select("*")
    .order("created_at", { ascending: true });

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

  selector.onchange = async () => {
    state.activeWorkspaceId = selector.value;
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

  const badge = document.getElementById("licenseBadge");
  const banner = document.getElementById("licenseBanner");
  const lic = state.activeLicense;

  if (lic && badge && banner) {
    const expDate = new Date(lic.expires_at);
    const isExpired = expDate < new Date() || ["expired", "suspended"].includes(lic.status);
    badge.textContent = isExpired ? "Vencida" : `Plan: ${lic.plan_code} (${lic.status})`;

    if (isExpired) {
      banner.classList.remove("hidden");
      banner.innerHTML = `Tu licencia/demo ha vencido (${expDate.toLocaleDateString()}). Solicita activación por transferencia vía <a href="https://wa.me/${WHATSAPP_PHONE}" target="_blank">WhatsApp</a>.`;
    } else if (lic.status === "demo") {
      banner.classList.remove("hidden");
      banner.innerHTML = `Demo gratuita activa hasta el <strong>${expDate.toLocaleString()}</strong>. ¿Listo para plan Esencial o Corporativo? <a href="https://wa.me/${WHATSAPP_PHONE}" target="_blank">Contáctanos por WhatsApp</a>.`;
    } else {
      banner.classList.add("hidden");
    }
  }
}

function yearSelectorHTML() {
  const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
  return `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;">
      Año Fiscal:
      <select id="fiscalYearSelect" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;">
        ${years.map((y) => `<option value="${y}" ${Number(state.fiscalYear) === y ? "selected" : ""}>${y}</option>`).join("")}
      </select>
    </label>
  `;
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
  const openingBank = Number(ws?.opening_bank_balance || 0);
  const yearTx = getYearTransactions();

  const totalCredits = yearTx.reduce((acc, t) => acc + Number(t.credit || 0), 0);
  const totalDebits = yearTx.reduce((acc, t) => acc + Number(t.debit || 0), 0);
  const currentBankBalance = openingBank + totalCredits - totalDebits;
  const totalOpeningReceivable = state.units.reduce((acc, u) => acc + Number(u.opening_receivable || 0), 0);

  // 1. RESUMEN Y KPIs
  if (state.activeModule === "dashboard") {
    container.innerHTML = `
      <div class="page-header">
        <h2>Resumen Contable · ${ws?.name || ""}</h2>
        ${yearSelectorHTML()}
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Banco Inicial (Cierre 2020)</div><div class="kpi-value">${fmtMoney(openingBank)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Ingresos Año ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Egresos Año ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo Banco Actual</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
      </div>
      <div class="panel-box">
        <h3>Últimos Movimientos · Año ${state.fiscalYear} (${yearTx.length} registros)</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Fecha</th><th>Concepto</th><th>Detalle</th><th>Categoría</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead>
            <tbody>
              ${yearTx.slice(0, 15).map((t) => `
                <tr>
                  <td>${t.tx_date}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.category}</td>
                  <td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td>
                </tr>
              `).join("") || `<tr><td colspan="6">Sin movimientos registrados para ${state.fiscalYear}.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
    bindYearSelector();
    return;
  }

  // 2. PLAN DE CUENTAS
  if (state.activeModule === "accounts") {
    container.innerHTML = `
      <div class="page-header"><h2>Plan de Cuentas · ${ws?.name || ""}</h2></div>
      <div class="panel-box">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Código</th><th>Cuenta Contable</th><th>Tipo</th><th>Naturaleza</th></tr></thead>
            <tbody>
              ${state.accounts.map((a) => `<tr><td>${a.code}</td><td>${a.name}</td><td>${a.account_type}</td><td>${a.nature}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    return;
  }

  // 3. UNIDADES Y ALÍCUOTAS
  if (state.activeModule === "units") {
    container.innerHTML = `
      <div class="page-header"><h2>Unidades, Copropietarios y Alícuotas (${state.units.length})</h2></div>
      <div class="panel-box">
        <form id="unitForm" class="form-grid">
          <label>Unidad <input type="text" id="unitCode" required placeholder="Ej. 1N, ALM 6/7" /></label>
          <label>Copropietario <input type="text" id="unitOwner" required placeholder="Nombre completo" /></label>
          <label>Cuota Mensual <input type="number" step="0.01" id="unitFee" required value="66.88" /></label>
          <label>Saldo Inicial 2020 <input type="number" step="0.01" id="unitOpening" value="0.00" /></label>
          <button type="submit" class="btn btn-success">Agregar Unidad</button>
        </form>
      </div>
      <div class="panel-box">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Cuota Mensual</th><th class="num">Saldo Inicial</th></tr></thead>
            <tbody>
              ${state.units.map((u) => `
                <tr><td><strong>${u.unit_code}</strong></td><td>${u.owner_name}</td><td class="num">${fmtMoney(u.monthly_fee)}</td><td class="num">${fmtMoney(u.opening_receivable)}</td></tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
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

  // 4. INGRESOS Y GASTOS
  if (state.activeModule === "transactions") {
    container.innerHTML = `
      <div class="page-header"><h2>Ingresos y Gastos · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
      <div class="panel-box">
        <form id="txForm" class="form-grid">
          <label>Fecha <input type="date" id="txDate" required value="${state.fiscalYear}-01-04" /></label>
          <label>Categoría <select id="txCategory"><option value="INGRESOS">INGRESOS</option><option value="GASTOS">GASTOS</option></select></label>
          <label>Concepto <input type="text" id="txConcept" required placeholder="Ej. ALICUOTA 1N o PAGO CHEQUE" /></label>
          <label>Detalle / Unidad <input type="text" id="txDetail" placeholder="Ej. 1N_GALO CHIRIBOGA" /></label>
          <label>Cuenta <input type="text" id="txAccountLabel" placeholder="Alicuotas Condominio" /></label>
          <label>Débito (Egreso) <input type="number" step="0.01" id="txDebit" value="0.00" /></label>
          <label>Crédito (Ingreso) <input type="number" step="0.01" id="txCredit" value="0.00" /></label>
          <button type="submit" class="btn btn-primary">Guardar Movimiento</button>
        </form>
      </div>
      <div class="panel-box">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Fecha</th><th>Categoría</th><th>Concepto</th><th>Detalle</th><th>Cuenta</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead>
            <tbody>
              ${yearTx.map((t) => `
                <tr><td>${t.tx_date}</td><td>${t.category}</td><td>${t.concept}</td><td>${t.detail || ""}</td><td>${t.account_label || ""}</td><td class="num">${fmtMoney(t.debit)}</td><td class="num">${fmtMoney(t.credit)}</td></tr>
              `).join("") || `<tr><td colspan="7">Sin movimientos en ${state.fiscalYear}.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
    bindYearSelector();
    document.getElementById("txForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const txDate = document.getElementById("txDate").value;
      const dt = new Date(`${txDate}T12:00:00`);
      const months = ["ENERO","FEBRERO","MARZO","ABRIL","MAYO","JUNIO","JULIO","AGOSTO","SEPTIEMBRE","OCTUBRE","NOVIEMBRE","DICIEMBRE"];
      const { error } = await sb.from("condo_transactions").insert({
        workspace_id: state.activeWorkspaceId,
        created_by: state.user.id,
        tx_date: txDate,
        month_label: months[dt.getMonth()],
        fiscal_year: dt.getFullYear(),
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

  // 5. CARTERA Y MOROSIDAD (DIFERENCIADO)
  if (state.activeModule === "receivables") {
    const rows = state.units.map((u) => {
      const opening = Number(u.opening_receivable || 0);
      const annualCharge = Number(u.monthly_fee || 0) * 12;
      const payments = yearTx
        .filter((t) => t.category === "INGRESOS" && (t.detail || "").toUpperCase().includes(u.unit_code.toUpperCase()))
        .reduce((acc, t) => acc + Number(t.credit || 0), 0);
      const balance = opening + annualCharge - payments;
      return { ...u, opening, annualCharge, payments, balance };
    });

    const sumBalance = rows.reduce((a, r) => a + r.balance, 0);
    const sumPayments = rows.reduce((a, r) => a + r.payments, 0);
    const moraCount = rows.filter((r) => r.balance > r.monthly_fee * 3).length;

    container.innerHTML = `
      <div class="page-header"><h2>Cartera y Morosidad · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Inicial Cartera (2020)</div><div class="kpi-value">${fmtMoney(totalOpeningReceivable)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Pagos Recibidos ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(sumPayments)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo Total por Cobrar</div><div class="kpi-value">${fmtMoney(sumBalance)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Unidades en Mora (&gt;3 cuotas)</div><div class="kpi-value">${moraCount}</div></div>
      </div>
      <div class="panel-box">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Unidad</th><th>Copropietario</th><th class="num">Saldo Inicial</th><th class="num">Cuotas Año (12)</th><th class="num">Pagos ${state.fiscalYear}</th><th class="num">Saldo Final</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody>
              ${rows.map((r) => {
                const status = r.balance <= 0 ? "Al día / Anticipo" : (r.balance > r.monthly_fee * 3 ? "En mora" : "Pendiente");
                const waText = encodeURIComponent(`Estimado(a) ${r.owner_name} (${r.unit_code}), su saldo pendiente de alícuotas en ${ws?.name || ""} es de ${fmtMoney(r.balance)}.`);
                return `
                  <tr>
                    <td><strong>${r.unit_code}</strong></td><td>${r.owner_name}</td>
                    <td class="num">${fmtMoney(r.opening)}</td><td class="num">${fmtMoney(r.annualCharge)}</td>
                    <td class="num">${fmtMoney(r.payments)}</td><td class="num"><strong>${fmtMoney(r.balance)}</strong></td>
                    <td>${status}</td>
                    <td><a class="btn btn-success" style="padding:4px 8px;font-size:11px;" href="https://wa.me/?text=${waText}" target="_blank">Cobrar WA</a></td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    bindYearSelector();
    return;
  }

  // 6. CUADRE BANCO (DIFERENCIADO)
  if (state.activeModule === "reconciliation") {
    const bankStmt = state.bankStatementEnding !== null ? state.bankStatementEnding : currentBankBalance;
    const diff = bankStmt - currentBankBalance;

    container.innerHTML = `
      <div class="page-header"><h2>Cuadre y Conciliación Bancaria · ${ws?.name || ""}</h2>${yearSelectorHTML()}</div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Inicial Banco (31/12/2020)</div><div class="kpi-value">${fmtMoney(openingBank)}</div></div>
        <div class="kpi-card"><div class="kpi-label">(+) Ingresos en Libros ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">(-) Egresos en Libros ${state.fiscalYear}</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo Final en Libros</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
      </div>
      <div class="panel-box">
        <h3>Comparación contra Estado de Cuenta Bancario</h3>
        <div class="form-grid" style="margin-bottom:14px;">
          <label>Saldo Final Estado de Cuenta Bancario (USD)
            <input type="number" step="0.01" id="bankStmtInput" value="${bankStmt.toFixed(2)}" />
          </label>
          <button type="button" class="btn btn-primary" id="calcReconBtn">Calcular Diferencia</button>
          <div>
            <strong>Diferencia por conciliar:</strong>
            <div style="font-size:20px;font-weight:800;color:${Math.abs(diff) < 0.01 ? "#15803d" : "#b91c1c"};">
              ${fmtMoney(diff)} ${Math.abs(diff) < 0.01 ? "✓ Cuadrado" : "(Revisar cheques/depósitos en tránsito)"}
            </div>
          </div>
        </div>
        <h4>Detalle de Balance 2020 (Saldos de Apertura)</h4>
        <table>
          <thead><tr><th>Cuenta de Apertura</th><th class="num">Valor al 31/12/2020</th></tr></thead>
          <tbody>
            <tr><td>Efectivo y equivalentes de efectivo</td><td class="num">${fmtMoney(3309.03)}</td></tr>
            <tr><td>Cuentas por cobrar a copropietarios (corriente + mora)</td><td class="num">${fmtMoney(53818.09)}</td></tr>
            <tr><td>Cuentas por pagar a proveedores</td><td class="num">${fmtMoney(2743.43)}</td></tr>
            <tr><td>Anticipo de copropietarios</td><td class="num">${fmtMoney(468.68)}</td></tr>
            <tr><td>Provisión 5% Ley de Propiedad Horizontal</td><td class="num">${fmtMoney(10995.12)}</td></tr>
          </tbody>
        </table>
      </div>
    `;
    bindYearSelector();
    document.getElementById("calcReconBtn")?.addEventListener("click", () => {
      state.bankStatementEnding = parseFloat(document.getElementById("bankStmtInput").value || "0");
      renderClientModule();
    });
    return;
  }

  // 7. BALANCE Y ANEXOS (2 REPORTES BASADOS EN LOS PDFs MODELO)
  if (state.activeModule === "reports") {
    const groupSum = (cat) => {
      const map = {};
      yearTx.filter((t) => t.category === cat).forEach((t) => {
        const key = (t.account_label || "OTROS").trim();
        const val = cat === "INGRESOS" ? Number(t.credit || 0) : Number(t.debit || 0);
        map[key] = (map[key] || 0) + val;
      });
      return Object.entries(map);
    };

    const incGroups = groupSum("INGRESOS");
    const expGroups = groupSum("GASTOS");
    const projected = currentBankBalance + totalOpeningReceivable - 2743.43;

    container.innerHTML = `
      <div class="page-header">
        <h2>Balance y Reportes Oficiales · ${ws?.name || ""}</h2>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          ${yearSelectorHTML()}
          <button type="button" class="btn btn-dark" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
        </div>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button type="button" class="btn ${state.reportTab === "consolidado" ? "btn-primary" : "btn-outline-dark"}" id="tabConsolidadoBtn">1. Reporte Consolidado Económico</button>
        <button type="button" class="btn ${state.reportTab === "actividades" ? "btn-primary" : "btn-outline-dark"}" id="tabActividadesBtn">2. Informe de Actividades y Anexos</button>
      </div>

      ${state.reportTab === "consolidado" ? `
        <div class="panel-box">
          <h3 style="margin-top:0;">${ws?.name || ""} — Reporte Consolidado del Condominio (Año ${state.fiscalYear})</h3>
          <table>
            <thead><tr><th>Detalle / Rubro</th><th class="num">Total USD</th></tr></thead>
            <tbody>
              <tr><td><strong>SALDO INICIAL (Cierre Año Anterior)</strong></td><td class="num"><strong>${fmtMoney(openingBank)}</strong></td></tr>
              <tr><td colspan="2"><strong>INGRESOS ${state.fiscalYear}</strong></td></tr>
              ${incGroups.map(([k, v]) => `<tr><td style="padding-left:24px;">${k}</td><td class="num">${fmtMoney(v)}</td></tr>`).join("") || `<tr><td colspan="2" style="padding-left:24px;">Sin ingresos registrados</td></tr>`}
              <tr><td><strong>TOTAL INGRESOS</strong></td><td class="num"><strong>${fmtMoney(totalCredits)}</strong></td></tr>
              <tr><td colspan="2"><strong>EGRESOS ${state.fiscalYear}</strong></td></tr>
              ${expGroups.map(([k, v]) => `<tr><td style="padding-left:24px;">${k}</td><td class="num">${fmtMoney(v)}</td></tr>`).join("") || `<tr><td colspan="2" style="padding-left:24px;">Sin egresos registrados</td></tr>`}
              <tr><td><strong>TOTAL EGRESOS</strong></td><td class="num"><strong>${fmtMoney(totalDebits)}</strong></td></tr>
              <tr><td><strong>SALDO FINAL EN CAJAS / BANCOS</strong></td><td class="num"><strong>${fmtMoney(currentBankBalance)}</strong></td></tr>
              <tr><td>(+) Total Cuotas Pendientes de Cobro (Base Inicial)</td><td class="num">${fmtMoney(totalOpeningReceivable)}</td></tr>
              <tr><td>(-) Total Adeudo a Proveedores (Base Cierre 2020)</td><td class="num">${fmtMoney(2743.43)}</td></tr>
              <tr><td><strong>SALDO PROYECTADO</strong></td><td class="num"><strong>${fmtMoney(projected)}</strong></td></tr>
            </tbody>
          </table>
        </div>
      ` : `
        <div class="panel-box">
          <h3 style="margin-top:0;">${ws?.name || ""} — Informe Anual de Actividades ${state.fiscalYear}</h3>
          <p style="color:#475569;">Formato ejecutivo listo para presentar en asamblea de copropietarios (similar al modelo de actividades con anexos fotográficos).</p>
          <textarea id="activityNotes" rows="8" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-family:inherit;">1. MANTENIMIENTO DE ASCENSORES: Revisión preventiva mensual ejecutada sin novedades.
2. LIMPIEZA Y ÁREAS COMUNALES: Servicio de limpieza integral de pasillos, recepción y cuartos de basura.
3. REPARACIONES Y SUMINISTROS: Compra de materiales eléctricos, plomería y ferretería para áreas comunes.
4. COBRO DE ALÍCUOTAS: Seguimiento y gestión de cobranza de cartera corriente y en mora.</textarea>
          <div style="margin-top:12px;">
            <label style="font-weight:600;font-size:13px;">Adjuntar evidencias fotográficas (para vista de impresión PDF):
              <input type="file" id="activityPhotosInput" accept="image/*" multiple style="margin-left:8px;" />
            </label>
            <div id="activityPhotosGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-top:12px;"></div>
          </div>
        </div>
      `}
    `;
    bindYearSelector();
    document.getElementById("tabConsolidadoBtn")?.addEventListener("click", () => { state.reportTab = "consolidado"; renderClientModule(); });
    document.getElementById("tabActividadesBtn")?.addEventListener("click", () => { state.reportTab = "actividades"; renderClientModule(); });
    document.getElementById("activityPhotosInput")?.addEventListener("change", (e) => {
      const grid = document.getElementById("activityPhotosGrid");
      grid.innerHTML = "";
      Array.from(e.target.files || []).forEach((file) => {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(file);
        img.style.cssText = "width:100%;height:150px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;";
        grid.appendChild(img);
      });
    });
  }
}

async function loadAdminLicenses() {
  const { data } = await sb.rpc("admin_list_condo_licenses");
  state.adminLicenses = data || [];
  const now = Date.now();
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
  document.getElementById("cntAll").textContent = `Todas: ${state.adminLicenses.length}`;
  document.getElementById("cntPending").textContent = `Pendientes: ${state.adminLicenses.filter((x) => x.status === "pending_payment").length}`;
  document.getElementById("cntExpiring").textContent = `Por vencer: ${state.adminLicenses.filter((x) => { const d = new Date(x.expires_at).getTime() - now; return d >= 0 && d <= threeDaysMs && x.status !== "expired"; }).length}`;
  document.getElementById("cntExpired").textContent = `Vencidas: ${state.adminLicenses.filter((x) => x.status === "expired" || new Date(x.expires_at).getTime() < now).length}`;
}

function renderAdminView() {
  const container = document.getElementById("moduleContent");
  const q = state.adminSearch.toLowerCase();
  const filtered = state.adminLicenses.filter((item) =>
    (item.workspace_name || "").toLowerCase().includes(q) ||
    (item.owner_email || "").toLowerCase().includes(q) ||
    (item.ruc || "").toLowerCase().includes(q)
  );
  container.innerHTML = `
    <div class="page-header"><h2>License Management Console · ${PROJECT_SLUG}</h2></div>
    <div class="panel-box">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Condominio</th><th>Correo Cliente</th><th>Plan</th><th>Estado</th><th>Vencimiento</th><th class="num">Monto</th></tr></thead>
          <tbody>
            ${filtered.map((row) => `
              <tr><td><strong>${row.workspace_name}</strong></td><td>${row.owner_email}</td><td>${row.plan_code}</td><td>${row.status}</td><td>${(row.expires_at || "").slice(0, 10)}</td><td class="num">${fmtMoney(row.amount_usd)}</td></tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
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